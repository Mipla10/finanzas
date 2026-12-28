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
import { homeHandlers } from "../support/home-handlers";

const BASE_URL = "http://api.test";
const server = setupServer();

let names: string[];
let kinds: (string | null)[];
let respond: () => Response | Promise<Response>;

function usage() {
	return HttpResponse.json({
		items: names.map((name, index) => ({
			id: `c-${name}`,
			name,
			kind: "expense",
			uses_last_90_days: names.length - index,
		})),
	});
}

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	// Ni alfabético ni por longitud: solo puede salir del orden del núcleo.
	names = ["Transporte", "Alimentación", "Ñapa", "Domicilios"];
	kinds = [];
	respond = usage;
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
		http.get(`${BASE_URL}/api/v1/categories/usage`, ({ request }) => {
			kinds.push(new URL(request.url).searchParams.get("kind"));
			return respond();
		}),
	);
	localStorage.setItem("finanzas.v1.password", "demo-password-1234");
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
	server.resetHandlers();
	localStorage.clear();
	vi.restoreAllMocks();
});
afterAll(() => server.close());

const settle = () =>
	act(() => new Promise((resolve) => setTimeout(resolve, 40)));
const sheet = () => within(screen.getByRole("dialog"));
const group = () => within(sheet().getByRole("group", { name: "Categoría" }));
const options = () => group().getAllByRole<HTMLInputElement>("radio");
const option = (name: string) => group().getByRole("radio", { name });
const labels = () => options().map((x) => x.closest("label")?.textContent);

async function openApp() {
	const router = createMemoryRouter(routes);
	render(<App apiUrl={BASE_URL} router={router} />);
	await screen.findByRole("navigation");
	await settle();
	return router;
}

function openSheet() {
	fireEvent.click(screen.getByRole("button", { name: "Registrar movimiento" }));
}

describe("category grid", () => {
	it("asks for the expense categories when the sheet opens and keeps the server order", async () => {
		await openApp();
		expect(kinds).toEqual([]);

		openSheet();
		await waitFor(() => expect(options()).toHaveLength(4));
		expect(kinds).toEqual(["expense"]);
		expect(labels()).toEqual([
			"Transporte",
			"Alimentación",
			"Ñapa",
			"Domicilios",
		]);
	});

	it("chooses a category with one tap, and another tap changes it", async () => {
		await openApp();
		openSheet();
		await waitFor(() => expect(options()).toHaveLength(4));
		expect(options().filter((x) => x.checked)).toEqual([]);

		fireEvent.click(screen.getByText("Ñapa"));
		expect(option("Ñapa")).toBeChecked();

		fireEvent.click(screen.getByText("Transporte"));
		expect(option("Transporte")).toBeChecked();
		expect(options().filter((x) => x.checked)).toHaveLength(1);
	});

	// jsdom no calcula tamaños: los píxeles reales se miden en las pruebas E2E.
	it("offers options of at least 44 px", async () => {
		await openApp();
		openSheet();
		await waitFor(() => expect(options()).toHaveLength(4));

		for (const item of options()) {
			expect(item.closest("label")).toHaveClass("min-h-12");
		}
	});

	it("lets me type the amount while the categories arrive", async () => {
		let answer = () => {};
		respond = () =>
			new Promise((resolve) => {
				answer = () => resolve(usage());
			});
		await openApp();
		openSheet();
		await settle();
		expect(group().getByText("Cargando categorías…")).toBeInTheDocument();
		const amount = sheet().getByLabelText("Monto");
		fireEvent.change(amount, { target: { value: "25000" } });

		answer();
		await waitFor(() => expect(options()).toHaveLength(4));
		expect(amount).toHaveValue("25000");
		expect(amount).toHaveFocus();
	});

	it("asks again on every opening and shows the known ones meanwhile", async () => {
		const router = await openApp();
		openSheet();
		await waitFor(() => expect(options()).toHaveLength(4));
		fireEvent.click(screen.getByText("Ñapa"));
		await act(() => router.navigate(-1));

		names = ["Ñapa", "Transporte", "Alimentación", "Domicilios"];
		openSheet();
		expect(options()).toHaveLength(4);
		expect(options().filter((x) => x.checked)).toEqual([]);
		await waitFor(() => expect(labels()[0]).toBe("Ñapa"));
		expect(kinds).toEqual(["expense", "expense"]);
	});

	it("shows the server error and retries without losing the amount", async () => {
		respond = () =>
			HttpResponse.json(
				{
					error: {
						type: "internal",
						field: null,
						message: "Ocurrió un error inesperado. Intenta de nuevo.",
						details: [],
					},
				},
				{ status: 500 },
			);
		await openApp();
		openSheet();
		fireEvent.change(sheet().getByLabelText("Monto"), {
			target: { value: "25000" },
		});
		await group().findByText("Ocurrió un error inesperado. Intenta de nuevo.");

		respond = usage;
		fireEvent.click(group().getByRole("button", { name: "Reintentar" }));
		await waitFor(() => expect(options()).toHaveLength(4));
		expect(sheet().getByLabelText("Monto")).toHaveValue("25000");
	});

	it("without connection says that they will appear later instead of loading forever", async () => {
		await openApp();
		act(() => {
			window.dispatchEvent(new Event("offline"));
		});
		openSheet();
		await settle();

		expect(
			group().getByText("Las categorías aparecerán cuando vuelva la conexión."),
		).toBeInTheDocument();
		expect(kinds).toEqual([]);

		act(() => {
			window.dispatchEvent(new Event("online"));
		});
		await waitFor(() => expect(options()).toHaveLength(4));
	});

	it("without categories offers to create them, and «atrás» does not reopen the sheet", async () => {
		names = [];
		const router = await openApp();
		openSheet();
		await group().findByText("No tienes categorías de gasto.");

		fireEvent.click(group().getByRole("link", { name: "Crear categorías" }));
		await screen.findByRole("heading", { level: 1, name: "Categorías" });
		expect(router.state.location.pathname).toBe("/mas/categorias");
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

		await act(() => router.navigate(-1));
		await screen.findByRole("heading", { level: 1, name: "Inicio" });
		expect(screen.queryByRole("dialog")).toBeNull();
	});
});
