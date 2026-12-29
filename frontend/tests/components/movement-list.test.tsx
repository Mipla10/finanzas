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
import { createMemoryRouter, type RouteObject } from "react-router";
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
import type { MovementOut, TotalsOut } from "@/api/types";
import { App } from "@/app/App";
import { routes } from "@/app/routes";
import { MovementList } from "@/features/movements/MovementList";

const BASE_URL = "http://api.test";
const FAILED = "Algo salió mal en el servidor. Intenta de nuevo en un momento.";
const server = setupServer();

let movements: MovementOut[];
let totals: TotalsOut;
let searches: string[];
let isBroken: boolean;
/** ¿Está a la vista el final de la lista? jsdom no calcula posiciones. */
let isEndVisible: boolean;
let observers: Set<FakeObserver>;

class FakeObserver {
	constructor(private readonly callback: IntersectionObserverCallback) {}
	observe() {
		observers.add(this);
		// Como el navegador: avisa de cómo está nada más empezar a mirar.
		queueMicrotask(() => this.notify());
	}
	disconnect() {
		observers.delete(this);
	}
	notify() {
		if (observers.has(this)) {
			this.callback(
				[{ isIntersecting: isEndVisible } as IntersectionObserverEntry],
				this as unknown as IntersectionObserver,
			);
		}
	}
}

function movement(id: string, changes: Partial<MovementOut> = {}): MovementOut {
	return {
		id,
		type: "expense",
		amount_cents: 2_500_000,
		date: "2026-12-10",
		from_account: { id: "a1", name: "Banco Demo" },
		to_account: null,
		category: { id: "c1", name: "Alimentación" },
		adjustment_direction: null,
		merchant: null,
		note: null,
		voided: false,
		voided_at: null,
		void_reason: null,
		version: 1,
		created_at: "2026-12-10T10:00:00-05:00",
		...changes,
	};
}
const many = (count: number) =>
	Array.from({ length: count }, (_, i) =>
		movement(`m${i}`, { merchant: `Tienda ${i}` }),
	);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	// 22:30 del 10 de diciembre en Bogotá; en UTC ya es 11.
	vi.setSystemTime(new Date("2026-12-11T03:30:00Z"));
	observers = new Set();
	isEndVisible = false;
	vi.stubGlobal("IntersectionObserver", FakeObserver);
	movements = [movement("m1")];
	// No cuadran a propósito: la web no debe recalcularlos.
	totals = {
		income_cents: 300_000_000,
		yield_cents: 1_100,
		expense_cents: 120_000_000,
		net_cents: 7_700,
	};
	searches = [];
	isBroken = false;
	server.use(
		http.get(`${BASE_URL}/api/v1/health`, () =>
			HttpResponse.json({ status: "ok" }),
		),
		http.get(`${BASE_URL}/api/v1/merchants`, () =>
			HttpResponse.json({ items: [] }),
		),
		http.get(`${BASE_URL}/api/v1/balances`, () =>
			HttpResponse.json({ accounts: [], groups: [], total_cents: 0 }),
		),
		http.get(`${BASE_URL}/api/v1/accounts`, () =>
			HttpResponse.json({ items: [] }),
		),
		http.get(`${BASE_URL}/api/v1/categories`, () =>
			HttpResponse.json({ items: [] }),
		),
		http.get(`${BASE_URL}/api/v1/movements`, ({ request }) => {
			const { search, searchParams } = new URL(request.url);
			searches.push(search);
			if (isBroken) {
				return new HttpResponse("", { status: 500 });
			}
			const limit = Number(searchParams.get("limit"));
			const offset = Number(searchParams.get("offset"));
			return HttpResponse.json({
				items: movements.slice(offset, offset + limit),
				totals,
				page: { limit, offset, total_items: movements.length },
			});
		}),
	);
	localStorage.setItem("finanzas.v1.password", "demo-password-1234");
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	server.resetHandlers();
	localStorage.clear();
	vi.restoreAllMocks();
});
afterAll(() => server.close());

const settle = () =>
	act(() => new Promise((resolve) => setTimeout(resolve, 40)));
async function loaded() {
	await waitFor(() =>
		expect(screen.queryByText("Cargando tus movimientos…")).toBeNull(),
	);
	await settle();
}
async function openList(tree: RouteObject[] = routes) {
	const router = createMemoryRouter(tree, {
		initialEntries: ["/movimientos"],
	});
	render(<App apiUrl={BASE_URL} router={router} />);
	await waitFor(() => expect(searches.length).toBeGreaterThan(0));
	await loaded();
	return router;
}
const plain = (element: Element) =>
	element.textContent?.replaceAll("\u00a0", " ");
const region = (name: string) => within(screen.getByRole("region", { name }));
const rowsOf = (day: string) => region(day).getAllByRole("listitem").map(plain);
const totalOf = (label: string) =>
	region("Totales").getByText(label).nextElementSibling;
const count = () =>
	within(screen.getByRole("main")).getAllByRole("listitem").length;
async function reachTheEnd() {
	isEndVisible = true;
	await act(async () => {
		for (const observer of [...observers]) {
			observer.notify();
		}
		isEndVisible = false;
	});
	await settle();
}

describe("movement list", () => {
	it("groups by day in the core's order, with type, amount, category or accounts, and merchant", async () => {
		movements = [
			movement("m1", { merchant: "Tienda Demo" }),
			movement("m2", {
				type: "income",
				from_account: null,
				to_account: { id: "a1", name: "Banco Demo" },
				category: { id: "c2", name: "Salario Demo" },
			}),
			movement("m3", {
				type: "transfer",
				date: "2026-12-09",
				to_account: { id: "a2", name: "Billetera Demo" },
				category: null,
			}),
			movement("m4", {
				type: "yield",
				date: "2025-12-24",
				from_account: null,
				to_account: { id: "a1", name: "Banco Demo" },
				category: null,
			}),
		];
		await openList();

		expect(screen.getAllByRole("heading", { level: 2 }).map(plain)).toEqual([
			"Totales",
			"Hoy",
			"Ayer",
			"Mié. 24 dic. 2025",
		]);
		expect(rowsOf("Hoy")).toEqual([
			"Alimentación Gasto · Tienda Demo −$ 25.000",
			"Salario Demo Ingreso +$ 25.000",
		]);
		expect(rowsOf("Ayer")).toEqual([
			"Banco Demo → Billetera Demo Transferencia $ 25.000",
		]);
		expect(rowsOf("Mié. 24 dic. 2025")).toEqual([
			"Banco Demo Rendimiento +$ 25.000",
		]);
	});

	it("shows the totals as the core gives them, with the yields apart", async () => {
		await openList();

		expect(totalOf("Ingresos")).toHaveTextContent(/^\+\$ 3\.000\.000$/);
		expect(totalOf("Incluye rendimientos")).toHaveTextContent(/^\+\$ 11$/);
		expect(totalOf("Gastos")).toHaveTextContent(/^−\$ 1\.200\.000$/);
		expect(totalOf("Neto")).toHaveTextContent(/^\$ 77$/);
	});

	it("marks the voided ones and tells the adjustments apart", async () => {
		movements = [
			movement("m1", { voided: true, merchant: "Tienda Demo" }),
			movement("m2", {
				type: "adjustment",
				category: null,
				adjustment_direction: "out",
			}),
		];
		await openList();

		expect(rowsOf("Hoy")).toEqual([
			"Alimentación Anulado · Gasto · Tienda Demo −$ 25.000",
			"Banco Demo Ajuste −$ 25.000",
		]);
		expect(
			region("Totales").getByText(
				"Las transferencias, los ajustes y los anulados no suman aquí.",
			),
		).toBeVisible();
	});

	it("on reaching the end asks for the next fifty, without asking for the first ones again", async () => {
		movements = many(120);
		await openList();
		expect(searches).toEqual(["?limit=50&offset=0"]);
		expect(count()).toBe(50);

		await reachTheEnd();
		expect(searches).toEqual(["?limit=50&offset=0", "?limit=50&offset=50"]);
		expect(count()).toBe(100);
		// El mismo día en dos páginas es un solo grupo.
		expect(screen.getAllByRole("region", { name: "Hoy" })).toHaveLength(1);

		await reachTheEnd();
		expect(searches.at(-1)).toBe("?limit=50&offset=100");
		expect(count()).toBe(120);

		await reachTheEnd();
		expect(searches).toHaveLength(3);
		expect(screen.queryByRole("button", { name: "Cargar más" })).toBeNull();
	});

	it("keeps loading while the end is still in sight", async () => {
		movements = many(120);
		isEndVisible = true;
		await openList();

		await waitFor(() => expect(count()).toBe(120));
		expect(searches).toHaveLength(3);
		await settle();
	});

	it("does not repeat a movement that moved to the next page", async () => {
		movements = many(60);
		await openList();
		// Otro dispositivo registró uno: todo se corre un puesto.
		movements = [movement("nuevo"), ...movements];
		await reachTheEnd();

		expect(screen.getAllByText(/Tienda 49$/)).toHaveLength(1);
		expect(count()).toBe(60);
	});

	it("if the next page fails it keeps the list, does not insist, and lets me try again", async () => {
		movements = many(60);
		await openList();
		isBroken = true;
		isEndVisible = true;
		await reachTheEnd();
		isEndVisible = true;
		await settle();

		expect(searches).toHaveLength(2);
		expect(count()).toBe(50);
		expect(screen.getAllByRole("alert")).toHaveLength(1);
		expect(screen.getByRole("alert")).toHaveTextContent(FAILED);

		isBroken = false;
		fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
		await waitFor(() => expect(count()).toBe(60));
		expect(screen.queryByRole("alert")).toBeNull();
		await settle();
	});

	it("coming back to the tab starts again from the first page", async () => {
		movements = many(120);
		const router = await openList();
		await reachTheEnd();
		expect(count()).toBe(100);

		await act(() => router.navigate("/mas"));
		await settle();
		searches = [];
		await act(() => router.navigate("/movimientos"));
		await waitFor(() => expect(searches).toHaveLength(1));
		await loaded();

		expect(searches).toEqual(["?limit=50&offset=0"]);
		expect(count()).toBe(50);
	});

	it("touching one opens it", async () => {
		const router = await openList();
		fireEvent.click(screen.getByRole("link", { name: /^Alimentación/ }));

		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/movimientos/m1"),
		);
	});

	it("without movements, says how to register the first one", async () => {
		movements = [];
		await openList();

		expect(
			screen.getByText(
				"Aún no tienes movimientos. Toca «+» para registrar el primero.",
			),
		).toBeVisible();
		expect(screen.queryByRole("region", { name: "Totales" })).toBeNull();
		expect(screen.queryByRole("button", { name: "Quitar filtros" })).toBeNull();
	});

	it("S002 CL-27: a filter without results says so and offers to remove the filters", async () => {
		movements = [];
		const clear = vi.fn();
		await openList([
			{
				path: "*",
				element: (
					<MovementList
						filters={{ type: ["yield"], include_voided: true }}
						onClearFilters={clear}
					/>
				),
			},
		]);

		expect(searches).toEqual([
			"?type=yield&include_voided=true&limit=50&offset=0",
		]);
		expect(
			screen.getByText("Ningún movimiento coincide con los filtros."),
		).toBeVisible();
		fireEvent.click(screen.getByRole("button", { name: "Quitar filtros" }));
		expect(clear).toHaveBeenCalledOnce();
	});

	it("explains an error on opening and lets me try again", async () => {
		isBroken = true;
		await openList();
		expect(screen.getByRole("alert")).toHaveTextContent(FAILED);

		isBroken = false;
		fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
		expect(await screen.findByRole("region", { name: "Hoy" })).toBeVisible();
		await settle();
	});
});
