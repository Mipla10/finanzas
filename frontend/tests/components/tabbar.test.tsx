import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { ChartPie } from "lucide-react";
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { createBrowserRouter, MemoryRouter } from "react-router";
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
import { TABS } from "@/app/nav";
import { routes } from "@/app/routes";
import { TabBar } from "@/components/TabBar";
import { homeHandlers } from "../support/home-handlers";

const BASE_URL = "http://api.test";
const server = setupServer(
	...homeHandlers(BASE_URL),
	http.get(`${BASE_URL}/api/v1/health`, () =>
		HttpResponse.json({ status: "ok" }),
	),
	http.get(`${BASE_URL}/api/v1/merchants`, () =>
		HttpResponse.json({ items: [] }),
	),
);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	localStorage.setItem("finanzas.v1.password", "demo-password-1234");
	// jsdom no dibuja, así que tampoco sabe desplazarse.
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
	localStorage.clear();
	vi.restoreAllMocks();
});
afterAll(() => server.close());

async function openApp(path: string) {
	window.history.pushState(null, "", path);
	const router = createBrowserRouter(routes);
	render(<App apiUrl={BASE_URL} router={router} />);
	// Espera la respuesta de /health para que no se cuele en otro test.
	await waitFor(() => expect(screen.getByRole("status")).toBeEmptyDOMElement());
}

const bar = () => screen.getByRole("navigation", { name: "Principal" });
const tab = (name: string) => within(bar()).getByRole("link", { name });
const heading = (name: string) =>
	screen.findByRole("heading", { level: 1, name });

describe("tab bar", () => {
	it("has four tabs and a central «+» button", async () => {
		await openApp("/");

		const items = within(bar()).getAllByRole("link");
		expect(items.map((item) => item.textContent)).toEqual([
			"Inicio",
			"Movimientos",
			"Cuentas",
			"Más",
		]);
		const [left, right] = within(bar()).getAllByRole("list");
		const plus = within(bar()).getByRole("button", {
			name: "Registrar movimiento",
		});
		expect(within(left).getAllByRole("link")).toHaveLength(2);
		expect(within(right).getAllByRole("link")).toHaveLength(2);
		expect(left.nextElementSibling).toBe(plus);
		expect(plus.nextElementSibling).toBe(right);
	});

	// jsdom no calcula tamaños: aquí se comprueban las reglas de las que
	// dependen; los píxeles reales a 360 px se miden en las pruebas E2E.
	it("fits a fifth tab without moving the «+» or changing the others", () => {
		const onRegister = vi.fn();
		render(
			<MemoryRouter>
				<TabBar
					tabs={[
						...TABS,
						{
							id: "reports",
							label: "Reportes",
							path: "/reportes",
							icon: ChartPie,
						},
					]}
					onRegister={onRegister}
				/>
			</MemoryRouter>,
		);

		const [left, right] = within(bar()).getAllByRole("list");
		const labels = (list: HTMLElement) =>
			within(list)
				.getAllByRole("link")
				.map((link) => link.textContent);
		expect(labels(left)).toEqual(["Inicio", "Movimientos"]);
		expect(labels(right)).toEqual(["Cuentas", "Más", "Reportes"]);
		// Los dos lados miden lo mismo: el «+» queda en el centro exacto.
		for (const side of [left, right]) {
			expect(side).toHaveClass("flex-1", "basis-0", "min-w-0");
		}
		for (const link of within(bar()).getAllByRole("link")) {
			expect(link).toHaveClass("min-h-11", "min-w-11");
		}

		fireEvent.click(
			within(bar()).getByRole("button", { name: "Registrar movimiento" }),
		);
		expect(onRegister).toHaveBeenCalledTimes(1);
	});

	it("respects the safe area of the iPhone", async () => {
		await openApp("/");
		expect(bar().className).toContain("env(safe-area-inset-bottom)");
	});
});

describe("navigation", () => {
	it("moves between tabs changing the route and marking the current one", async () => {
		await openApp("/");
		await heading("Inicio");
		expect(tab("Inicio")).toHaveAttribute("aria-current", "page");

		for (const [name, path] of [
			["Movimientos", "/movimientos"],
			["Cuentas", "/cuentas"],
			["Más", "/mas"],
			["Inicio", "/"],
		]) {
			fireEvent.click(tab(name));
			await heading(name);
			expect(window.location.pathname).toBe(path);
			expect(tab(name)).toHaveAttribute("aria-current", "page");
			expect(bar().querySelectorAll("[aria-current]")).toHaveLength(1);
		}
	});

	it("«atrás» returns to the previous screen", async () => {
		await openApp("/");
		fireEvent.click(tab("Movimientos"));
		await heading("Movimientos");
		fireEvent.click(tab("Cuentas"));
		await heading("Cuentas");

		act(() => window.history.back());
		await heading("Movimientos");
		act(() => window.history.back());
		await heading("Inicio");
	});

	it.each([
		["/", "Inicio", "Inicio"],
		["/movimientos", "Movimientos", "Movimientos"],
		["/movimientos/m1", "Movimiento", "Movimientos"],
		["/movimientos/m1/corregir", "Corregir movimiento", "Movimientos"],
		["/cuentas", "Cuentas", "Cuentas"],
		["/cuentas/nueva", "Nueva cuenta", "Cuentas"],
		["/cuentas/archivadas", "Cuentas archivadas", "Cuentas"],
		["/cuentas/a1", "Cuenta", "Cuentas"],
		["/mas", "Más", "Más"],
		["/mas/categorias", "Categorías", "Más"],
	])("%s shows «%s» with the tab «%s» marked", async (path, title, tabName) => {
		await openApp(path);

		await heading(title);
		expect(tab(tabName)).toHaveAttribute("aria-current", "page");
	});

	it("sends an unknown address to Inicio", async () => {
		await openApp("/no-existe");

		await heading("Inicio");
		expect(window.location.pathname).toBe("/");
	});

	it("shows no screen behind the login until I enter", async () => {
		localStorage.clear();
		window.history.pushState(null, "", "/cuentas");
		render(<App apiUrl={BASE_URL} router={createBrowserRouter(routes)} />);

		await screen.findByRole("button", { name: "Entrar" });
		expect(screen.queryByRole("navigation")).toBeNull();
		expect(screen.queryByRole("heading", { name: "Cuentas" })).toBeNull();
	});
});
