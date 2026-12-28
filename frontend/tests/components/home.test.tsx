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
import type { BalancesOut, MovementOut, TotalsOut } from "@/api/types";
import { App } from "@/app/App";
import { routes } from "@/app/routes";

const BASE_URL = "http://api.test";
const FAILED = "Algo salió mal en el servidor. Intenta de nuevo en un momento.";
const server = setupServer();

let balances: BalancesOut;
let totals: TotalsOut;
let movements: MovementOut[];
let searches: string[];
let balanceLoads: number;
let isBroken: boolean;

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

const broken = () => new HttpResponse("", { status: 500 });

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	// Solo el reloj: 22:30 del 10 de diciembre en Bogotá; en UTC ya es 11.
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(new Date("2026-12-11T03:30:00Z"));
	balances = {
		accounts: [
			{
				id: "a1",
				name: "Banco Demo",
				type: "bank",
				parent_id: null,
				archived: false,
				balance_cents: 170_000_050,
			},
		],
		groups: [],
		total_cents: 170_000_050,
	};
	// Números que no cuadran entre sí a propósito: la web no debe recalcularlos.
	totals = {
		income_cents: 300_000_000,
		yield_cents: 100,
		expense_cents: 120_000_000,
		net_cents: 7_700,
	};
	movements = [movement("m1")];
	searches = [];
	balanceLoads = 0;
	isBroken = false;
	server.use(
		http.get(`${BASE_URL}/api/v1/health`, () =>
			HttpResponse.json({ status: "ok" }),
		),
		http.get(`${BASE_URL}/api/v1/merchants`, () =>
			HttpResponse.json({ items: [] }),
		),
		http.get(`${BASE_URL}/api/v1/balances`, () => {
			balanceLoads += 1;
			return isBroken ? broken() : HttpResponse.json(balances);
		}),
		http.get(`${BASE_URL}/api/v1/movements`, ({ request }) => {
			const { search, searchParams } = new URL(request.url);
			searches.push(search);
			if (isBroken) {
				return broken();
			}
			return HttpResponse.json({
				items: movements.slice(0, Number(searchParams.get("limit"))),
				totals,
				page: { limit: 10, offset: 0, total_items: movements.length },
			});
		}),
	);
	localStorage.setItem("finanzas.v1.password", "demo-password-1234");
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
	vi.useRealTimers();
	server.resetHandlers();
	localStorage.clear();
	vi.restoreAllMocks();
});
afterAll(() => server.close());

const settle = () =>
	act(() => new Promise((resolve) => setTimeout(resolve, 40)));
/** Ya llegaron las tres respuestas, buenas o malas. */
async function loaded() {
	await waitFor(() =>
		expect(screen.queryByText("Cargando tus datos…")).toBeNull(),
	);
	await settle();
}
const section = (name: string) => within(screen.getByRole("region", { name }));
const amountOf = (label: string) =>
	section("Este mes").getByText(label).nextElementSibling;
const rows = () => section("Últimos movimientos").getAllByRole("listitem");
const refresh = () => screen.getByRole("button", { name: /^Actualiza/ });

async function openHome() {
	const router = createMemoryRouter(routes);
	render(<App apiUrl={BASE_URL} router={router} />);
	await screen.findByRole("heading", { level: 1, name: "Inicio" });
	await loaded();
	return router;
}

describe("home", () => {
	it("shows the total balance exactly as the core gives it", async () => {
		await openHome();

		expect(section("Saldo total").getByText("$ 1.700.000,50")).toBeVisible();
	});

	it("shows the month's expense, income and net as they come in the totals", async () => {
		await openHome();

		expect(amountOf("Ingresos")).toHaveTextContent(/^\+\$ 3\.000\.000$/);
		expect(amountOf("Gastos")).toHaveTextContent(/^−\$ 1\.200\.000$/);
		expect(amountOf("Neto")).toHaveTextContent(/^\$ 77$/);
	});

	it("asks for the month in Bogotá, and apart for the latest ten of any month", async () => {
		await openHome();

		expect([...searches].sort()).toEqual([
			"?date_from=2026-12-01&date_to=2026-12-31&limit=1",
			"?limit=10",
		]);
	});

	it("does not put a sign on a zero", async () => {
		totals = {
			income_cents: 0,
			yield_cents: 0,
			expense_cents: 0,
			net_cents: -500,
		};
		await openHome();

		expect(amountOf("Ingresos")).toHaveTextContent(/^\$ 0$/);
		expect(amountOf("Gastos")).toHaveTextContent(/^\$ 0$/);
		expect(amountOf("Neto")).toHaveTextContent(/^-\$ 5$/);
	});

	it("shows the latest movements in the core's order, also from other months", async () => {
		movements = [
			movement("m1", { merchant: "Tienda Demo" }),
			movement("m2", {
				type: "income",
				date: "2026-12-09",
				from_account: null,
				to_account: { id: "a1", name: "Banco Demo" },
				category: { id: "c2", name: "Salario Demo" },
			}),
			movement("m3", {
				type: "transfer",
				date: "2026-11-24",
				to_account: { id: "a2", name: "Billetera Demo" },
				category: null,
			}),
			movement("m4", {
				type: "yield",
				date: "2026-11-24",
				from_account: null,
				to_account: { id: "a1", name: "Banco Demo" },
				category: null,
			}),
			movement("m5", {
				type: "adjustment",
				date: "2025-12-24",
				category: null,
				adjustment_direction: "out",
			}),
		];
		await openHome();

		expect(
			rows().map((row) => row.textContent?.replaceAll("\u00a0", " ")),
		).toEqual([
			"Alimentación Gasto · Tienda Demo −$ 25.000 hoy",
			"Salario Demo Ingreso +$ 25.000 ayer",
			"Banco Demo → Billetera Demo Transferencia $ 25.000 mar. 24 nov.",
			"Banco Demo Rendimiento +$ 25.000 mar. 24 nov.",
			"Banco Demo Ajuste −$ 25.000 mié. 24 dic. 2025",
		]);
	});

	it("shows ten at most and leads to each one and to the full list", async () => {
		movements = Array.from({ length: 12 }, (_, i) => movement(`m${i}`));
		const router = await openHome();

		expect(rows()).toHaveLength(10);
		expect(within(rows()[3]).getByRole("link")).toHaveAttribute(
			"href",
			"/movimientos/m3",
		);
		fireEvent.click(screen.getByRole("link", { name: "Ver todos" }));
		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/movimientos"),
		);
	});

	it("«Actualizar» asks for everything again", async () => {
		await openHome();
		expect(balanceLoads).toBe(1);
		searches = [];
		balances = { ...balances, total_cents: 100 };
		fireEvent.click(refresh());

		expect(
			await section("Saldo total").findByText("$ 1", { exact: true }),
		).toBeVisible();
		expect(balanceLoads).toBe(2);
		expect(searches).toHaveLength(2);
		await waitFor(() => expect(refresh()).toBeEnabled());
	});

	it("coming back in another month shows the new month", async () => {
		await openHome();
		searches = [];
		vi.setSystemTime(new Date("2027-01-01T15:00:00Z"));
		act(() => {
			document.dispatchEvent(new Event("visibilitychange"));
		});

		await waitFor(() =>
			expect(searches).toContain(
				"?date_from=2027-01-01&date_to=2027-01-31&limit=1",
			),
		);
		await settle();
	});

	it("says that it is loading, and does not show a balance that it does not know", async () => {
		const router = createMemoryRouter(routes);
		render(<App apiUrl={BASE_URL} router={router} />);

		expect(await screen.findByText("Cargando tus datos…")).toBeVisible();
		expect(screen.queryByText(/\$/)).toBeNull();
		await loaded();
		expect(screen.getByText("$ 1.700.000,50")).toBeVisible();
	});

	it("explains an error once and lets me try again", async () => {
		isBroken = true;
		await openHome();

		expect(screen.getByRole("alert")).toHaveTextContent(FAILED);
		expect(screen.queryByText(/\$/)).toBeNull();

		isBroken = false;
		fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
		expect(await screen.findByText("$ 1.700.000,50")).toBeVisible();
		await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
		await settle();
	});

	it("keeps the last data if updating fails, but says so", async () => {
		await openHome();
		isBroken = true;
		fireEvent.click(refresh());

		expect(await screen.findByRole("alert")).toHaveTextContent(
			"No se pudo actualizar: estos datos pueden ser viejos.",
		);
		expect(screen.getByText("$ 1.700.000,50")).toBeVisible();
		await settle();
	});

	it("without movements, says how to register the first one", async () => {
		movements = [];
		await openHome();

		expect(
			screen.getByText(
				"Aún no tienes movimientos. Toca «+» para registrar el primero.",
			),
		).toBeVisible();
		expect(screen.queryByRole("link", { name: "Ver todos" })).toBeNull();
	});

	it("without accounts, invites me to create one", async () => {
		movements = [];
		balances = { accounts: [], groups: [], total_cents: 0 };
		await openHome();

		expect(
			screen.getByRole("link", { name: "Crear una cuenta" }),
		).toHaveAttribute("href", "/cuentas/nueva");
		expect(screen.queryByText(/Toca «\+»/)).toBeNull();
	});
});
