import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { createBrowserRouter, type RouteObject } from "react-router";
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import type { ApiClient } from "@/api/client";
import { App } from "@/app/App";
import { routes } from "@/app/routes";
import { useSession } from "@/session/SessionProvider";
import { homeHandlers } from "../support/home-handlers";

const BASE_URL = "http://api.test";
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	server.use(
		...homeHandlers(BASE_URL),
		http.get(`${BASE_URL}/api/v1/health`, () =>
			HttpResponse.json({ status: "ok" }),
		),
		http.get(`${BASE_URL}/api/v1/accounts`, () =>
			HttpResponse.json({ items: [] }),
		),
		http.get(`${BASE_URL}/api/v1/merchants`, () =>
			HttpResponse.json({ items: [] }),
		),
		http.get(`${BASE_URL}/api/v1/categories/usage`, () =>
			HttpResponse.json({ items: [] }),
		),
	);
	localStorage.setItem("finanzas.v1.hasSession", "1");
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
	server.resetHandlers();
	localStorage.clear();
	vi.restoreAllMocks();
});
afterAll(() => server.close());

const NAME = "Registrar";
const sheet = () => screen.getByRole("dialog", { name: NAME });
/** Oculta no tiene nombre accesible: se busca por su título. */
function hiddenSheet() {
	const element = screen.getByText(NAME).closest<HTMLElement>("[role=dialog]");
	if (!element) {
		throw new Error("La hoja de registro debe existir siempre.");
	}
	return element;
}
const amount = () => within(hiddenSheet()).getByLabelText("Monto");
const plus = () => screen.getByRole("button", { name: "Registrar movimiento" });
const heading = (name: string) =>
	screen.findByRole("heading", { level: 1, name });

let sessionApi: ApiClient | undefined;
function ApiSpy() {
	sessionApi = useSession().api;
	return null;
}

async function openApp(path = "/", appRoutes = routes) {
	window.history.pushState(null, "", path);
	render(<App apiUrl={BASE_URL} router={createBrowserRouter(appRoutes)} />);
	await screen.findByRole("navigation");
	await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
}

async function expectClosed() {
	await waitFor(() => expect(hiddenSheet()).not.toBeVisible());
}

/** Espera a que la entrada del historial ya esté puesta. */
async function openSheet() {
	fireEvent.click(plus());
	await waitFor(() =>
		expect(window.history.state?.usr?.registerSheet).toBe(true),
	);
}

describe("register sheet", () => {
	it("already exists, hidden, before touching «+»", async () => {
		await openApp();

		expect(hiddenSheet()).not.toBeVisible();
		expect(amount()).toBeInTheDocument();
	});

	it("focuses the amount inside the same tap, with the sheet already visible", async () => {
		await openApp();
		const field = amount();
		const focus = vi.spyOn(field, "focus");
		let insideTap = false;
		const seen: { insideTap: boolean; visible: boolean }[] = [];
		focus.mockImplementation(() => {
			seen.push({ insideTap, visible: !hiddenSheet().hidden });
			HTMLElement.prototype.focus.call(field);
		});

		const button = plus();
		window.addEventListener("click", () => (insideTap = true), {
			capture: true,
			once: true,
		});
		window.addEventListener("click", () => (insideTap = false), {
			once: true,
		});
		fireEvent.click(button);

		expect(seen).toEqual([{ insideTap: true, visible: true }]);
		expect(amount()).toBe(field);
		expect(field).toHaveFocus();
		await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
		expect(field).toHaveFocus();
	});

	it("blocks what is behind while it is open", async () => {
		await openApp();
		const background = screen.getByRole("navigation").closest("[data-shell]");
		expect(background).not.toHaveAttribute("inert");

		await openSheet();
		expect(background).toHaveAttribute("inert");
		expect(background).not.toContainElement(sheet());
	});

	it("S002 CL-37: opening adds one history entry and «atrás» closes the sheet on the same screen", async () => {
		await openApp("/cuentas");
		await openSheet();
		expect(sheet()).toBeVisible();
		expect(window.location.pathname).toBe("/cuentas");

		act(() => window.history.back());
		await expectClosed();
		expect(window.location.pathname).toBe("/cuentas");
		await heading("Cuentas");
	});

	it.each([
		[
			"the close button",
			() => fireEvent.click(screen.getByRole("button", { name: "Cerrar" })),
		],
		["Escape", () => fireEvent.keyDown(amount(), { key: "Escape" })],
	])("%s closes it and removes its history entry", async (_name, close) => {
		await openApp("/");
		fireEvent.click(screen.getByRole("link", { name: "Cuentas" }));
		await heading("Cuentas");
		await openSheet();

		close();
		await expectClosed();
		await waitFor(() =>
			expect(window.history.state?.usr?.registerSheet).toBeUndefined(),
		);
		await heading("Cuentas");

		// Un solo «atrás» más ya sale de Cuentas: la hoja no dejó rastro.
		act(() => window.history.back());
		await heading("Inicio");
	});

	it("starts empty every time it is opened", async () => {
		await openApp();
		await openSheet();
		fireEvent.change(amount(), { target: { value: "25000" } });
		expect(amount()).toHaveValue("25000");

		act(() => window.history.back());
		await expectClosed();
		await waitFor(() => expect(amount()).toHaveValue(""));

		await openSheet();
		expect(amount()).toHaveValue("");
		expect(amount()).toHaveFocus();
	});

	it("keeps what I typed if the connection fails meanwhile", async () => {
		await openApp();
		await openSheet();
		fireEvent.change(amount(), { target: { value: "25000" } });

		act(() => {
			window.dispatchEvent(new Event("offline"));
		});
		expect(within(sheet()).getByText(/Sin conexión/)).toBeInTheDocument();
		expect(amount()).toHaveValue("25000");
	});

	it("S002 CL-25: a 401 puts the login over the open sheet, which keeps the amount", async () => {
		let hasNewSession = false;
		server.use(
			http.post(`${BASE_URL}/api/v1/session`, () => {
				hasNewSession = true;
				return new HttpResponse(null, { status: 204 });
			}),
			http.get(`${BASE_URL}/api/v1/balances`, () =>
				hasNewSession
					? HttpResponse.json({ accounts: [], groups: [], total_cents: 0 })
					: HttpResponse.json({}, { status: 401 }),
			),
		);
		await openApp("/", [
			{
				...routes[0],
				children: [{ path: "/", element: <ApiSpy /> }],
			} as RouteObject,
		]);
		await openSheet();
		fireEvent.change(amount(), { target: { value: "25000" } });

		await act(async () => {
			await sessionApi?.request("GET", "/balances").catch(() => {});
		});
		const login = await screen.findByRole("dialog", { name: "Finanzas" });
		fireEvent.change(within(login).getByLabelText("Contraseña"), {
			target: { value: "new-password-5678" },
		});
		fireEvent.click(within(login).getByRole("button", { name: "Entrar" }));

		await waitFor(() => expect(login).not.toBeInTheDocument());
		expect(sheet()).toBeVisible();
		expect(amount()).toHaveValue("25000");
	});

	it.each(["Inicio", "Movimientos", "Cuentas", "Más"])(
		"«+» is on the tab «%s» and opens the sheet there",
		async (tab) => {
			await openApp("/");
			fireEvent.click(screen.getByRole("link", { name: tab }));
			await heading(tab);

			await openSheet();
			expect(sheet()).toBeVisible();
			expect(amount()).toHaveFocus();
		},
	);
});
