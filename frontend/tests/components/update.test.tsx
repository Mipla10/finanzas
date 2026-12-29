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
import { createMemoryRouter } from "react-router";
import type { RegisterSWOptions } from "vite-plugin-pwa/types";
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
import { App } from "@/app/App";
import { routes } from "@/app/routes";
import { reloadPage } from "@/session/reloadPage";
import { homeHandlers } from "../support/home-handlers";

/** El service worker simulado: la prueba decide cuándo llega una versión. */
const worker = vi.hoisted(() => ({
	options: {} as RegisterSWOptions,
	announce: () => {},
	activate: vi.fn(),
}));
vi.mock("virtual:pwa-register/react", async () => {
	const { useState } = await import("react");
	return {
		useRegisterSW(options: RegisterSWOptions) {
			const needRefresh = useState(false);
			worker.options = options;
			worker.announce = () => needRefresh[1](true);
			return {
				needRefresh,
				offlineReady: [false, () => {}],
				updateServiceWorker: worker.activate,
			};
		},
	};
});
vi.mock("@/session/reloadPage", () => ({ reloadPage: vi.fn() }));

const BASE_URL = "http://api.test";
const API = `${BASE_URL}/api/v1`;
const server = setupServer();
let balancesRequests = 0;

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	balancesRequests = 0;
	server.events.on("request:start", ({ request }) => {
		if (request.url.endsWith("/balances")) {
			balancesRequests += 1;
		}
	});
	server.use(
		...homeHandlers(BASE_URL),
		http.get(`${API}/health`, () => HttpResponse.json({ status: "ok" })),
		...["accounts", "merchants", "categories/usage"].map((path) =>
			http.get(`${API}/${path}`, () => HttpResponse.json({ items: [] })),
		),
	);
	localStorage.setItem("finanzas.v1.password", "demo-password-1234");
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
	server.events.removeAllListeners();
	server.resetHandlers();
	localStorage.clear();
	Reflect.deleteProperty(navigator, "serviceWorker");
	vi.clearAllMocks();
	vi.useRealTimers();
});
afterAll(() => server.close());

/** Un navegador que ya tiene la app instalada. */
function installApp({ isWaiting }: { isWaiting: boolean }) {
	const registration = {
		waiting: isWaiting ? {} : null,
		update: vi.fn(() => Promise.resolve()),
	};
	Object.defineProperty(navigator, "serviceWorker", {
		configurable: true,
		value: { getRegistration: () => Promise.resolve(registration) },
	});
	return registration;
}
const settle = () =>
	act(() => new Promise((resolve) => setTimeout(resolve, 40)));
async function open(path = "/") {
	const router = createMemoryRouter(routes, { initialEntries: [path] });
	render(<App apiUrl={BASE_URL} router={router} />);
	await screen.findByRole("navigation");
	await settle();
}
const arrive = () => act(() => worker.announce());
/** El service worker nuevo tomó el control de esta ventana. */
const takeOver = () => act(() => worker.options.onNeedReload?.());
/** El aviso está en la pantalla y en la hoja: vale el que no está bloqueado. */
function active() {
	const shell = document.querySelector<HTMLElement>("[data-shell]");
	return within(
		shell && !shell.inert
			? shell
			: screen.getByRole("dialog", { name: "Registrar" }),
	);
}
const updateButton = () =>
	active().getByRole("button", { name: "Actualizar la app" });
const QUESTION = "Perderás lo que escribiste. ¿Actualizar igual?";

describe("a new version arrives while the app is open (RF-25)", () => {
	it("without one, says nothing", async () => {
		await open();
		expect(screen.queryByText("Hay una versión nueva")).toBeNull();
	});

	it("shows a notice, and only updates and reloads after touching it", async () => {
		await open();
		await arrive();
		expect(active().getByText("Hay una versión nueva")).toBeVisible();
		expect(worker.activate).not.toHaveBeenCalled();

		fireEvent.click(updateButton());
		expect(worker.activate).toHaveBeenCalledTimes(1);
		expect(reloadPage).not.toHaveBeenCalled();
		await takeOver();
		expect(reloadPage).toHaveBeenCalledTimes(1);
	});

	it("S002 CL-41: with something written it never reloads by itself, and asks before losing it", async () => {
		await open();
		fireEvent.click(
			screen.getByRole("button", { name: "Registrar movimiento" }),
		);
		const sheet = await screen.findByRole("dialog", { name: "Registrar" });
		const amount = within(sheet).getByLabelText("Monto");
		fireEvent.change(amount, { target: { value: "25000" } });
		await arrive();
		expect(active().getByText("Hay una versión nueva")).toBeVisible();
		expect(amount).toHaveValue("25000");

		// Otra ventana de la app la activó: esta tampoco se recarga sola.
		await takeOver();
		expect(reloadPage).not.toHaveBeenCalled();

		fireEvent.click(updateButton());
		const question = await screen.findByRole("alertdialog");
		expect(within(question).getByText(QUESTION)).toBeVisible();
		fireEvent.click(
			within(question).getByRole("button", { name: "Seguir escribiendo" }),
		);
		await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
		expect(reloadPage).not.toHaveBeenCalled();
		expect(amount).toHaveValue("25000");

		fireEvent.click(updateButton());
		fireEvent.click(
			within(await screen.findByRole("alertdialog")).getByRole("button", {
				name: "Actualizar",
			}),
		);
		expect(reloadPage).toHaveBeenCalledTimes(1);
	});

	it("also asks in the screen to create an account", async () => {
		await open("/cuentas/nueva");
		fireEvent.change(screen.getByLabelText("Nombre"), {
			target: { value: "Cuenta Demo" },
		});
		await arrive();
		fireEvent.click(updateButton());

		expect(await screen.findByText(QUESTION)).toBeVisible();
		expect(worker.activate).not.toHaveBeenCalled();
	});

	it("does not ask with an untouched form, nor after closing it", async () => {
		await open();
		const plus = screen.getByRole("button", { name: "Registrar movimiento" });
		fireEvent.click(plus);
		const sheet = await screen.findByRole("dialog", { name: "Registrar" });
		fireEvent.change(within(sheet).getByLabelText("Monto"), {
			target: { value: "25000" },
		});
		await settle();
		fireEvent.click(within(sheet).getByRole("button", { name: "Cerrar" }));
		await settle();
		fireEvent.click(plus);
		await arrive();
		fireEvent.click(updateButton());

		expect(screen.queryByRole("alertdialog")).toBeNull();
		expect(worker.activate).toHaveBeenCalledTimes(1);
	});

	it("looks for a new version when coming back to the app", async () => {
		const registration = installApp({ isWaiting: false });
		await open();
		act(() =>
			worker.options.onRegisteredSW?.(
				"/sw.js",
				registration as unknown as ServiceWorkerRegistration,
			),
		);
		expect(registration.update).not.toHaveBeenCalled();

		act(() => {
			document.dispatchEvent(new Event("visibilitychange"));
		});
		expect(registration.update).toHaveBeenCalledTimes(1);
		await settle();
	});
});

describe("a new version was already waiting when opening the app", () => {
	const renderApp = () =>
		render(
			<App
				apiUrl={BASE_URL}
				router={createMemoryRouter(routes, { initialEntries: ["/"] })}
			/>,
		);

	it("S002 CL-28: activates it before showing or asking for any data", async () => {
		installApp({ isWaiting: true });
		renderApp();
		await settle();
		await arrive();

		expect(worker.activate).toHaveBeenCalledTimes(1);
		await takeOver();
		expect(reloadPage).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole("navigation")).toBeNull();
		expect(balancesRequests).toBe(0);
	});

	it("if it cannot be activated, the app opens anyway and shows the notice", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		installApp({ isWaiting: true });
		renderApp();
		await settle();
		await arrive();
		await act(() => vi.advanceTimersByTimeAsync(3000));

		expect(await screen.findByRole("navigation")).toBeVisible();
		expect(active().getByText("Hay una versión nueva")).toBeVisible();
		// Llegó tarde: ya puede haber algo escrito.
		await takeOver();
		expect(reloadPage).not.toHaveBeenCalled();
	});
});
