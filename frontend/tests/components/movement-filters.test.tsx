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

const BASE_URL = "http://api.test";
const PAGE = "limit=50&offset=0";
const POCKETS_NOTICE = /no incluye sus bolsillos/;
const server = setupServer();

let searches: string[];
let isEmpty: boolean;
let isUnauthorized: boolean;

const account = (id: string, name: string, type: string, archived = false) => ({
	id,
	name,
	type,
	parent_id: type === "pocket" ? "b1" : null,
	initial_balance_cents: 0,
	start_date: "2026-01-01",
	archived,
	created_at: "2026-01-01T10:00:00-05:00",
});
const category = (
	id: string,
	name: string,
	kind: string,
	archived = false,
) => ({
	id,
	name,
	kind,
	archived,
	created_at: "2026-01-01T10:00:00-05:00",
});

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	// 22:30 del 31 de enero en Bogotá; en UTC ya es febrero.
	vi.setSystemTime(new Date("2027-02-01T03:30:00Z"));
	searches = [];
	isEmpty = false;
	isUnauthorized = false;
	server.use(
		http.get(`${BASE_URL}/api/v1/health`, () =>
			HttpResponse.json({ status: "ok" }),
		),
		http.get(`${BASE_URL}/api/v1/merchants`, () =>
			HttpResponse.json({ items: [] }),
		),
		http.all(
			`${BASE_URL}/api/v1/session`,
			() => new HttpResponse(null, { status: 204 }),
		),
		http.get(`${BASE_URL}/api/v1/balances`, () =>
			HttpResponse.json({ accounts: [], groups: [], total_cents: 0 }),
		),
		http.get(`${BASE_URL}/api/v1/accounts`, () =>
			HttpResponse.json({
				items: [
					account("b1", "Banco Demo", "bank"),
					account("p1", "Viajes Demo", "pocket"),
					account("w1", "Billetera Vieja Demo", "digital_wallet", true),
				],
			}),
		),
		http.get(`${BASE_URL}/api/v1/categories`, ({ request }) => {
			expect(new URL(request.url).search).toBe("?include_archived=true");
			return HttpResponse.json({
				items: [
					category("c1", "Alimentación", "expense"),
					category("i1", "Otros", "income"),
					category("c2", "Otros", "expense"),
					category("c3", "Gimnasio Demo", "expense", true),
				],
			});
		}),
		http.get(`${BASE_URL}/api/v1/movements`, ({ request }) => {
			searches.push(new URL(request.url).search.slice(1));
			if (isUnauthorized) {
				return HttpResponse.json(
					{ error: { code: "unauthorized", message: "No autorizado." } },
					{ status: 401 },
				);
			}
			const items = isEmpty
				? []
				: [
						{
							id: "m1",
							type: "expense",
							amount_cents: 2_500_000,
							date: "2027-01-31",
							from_account: { id: "b1", name: "Banco Demo" },
							to_account: null,
							category: { id: "c1", name: "Alimentación" },
							adjustment_direction: null,
							merchant: null,
							note: null,
							voided: false,
							voided_at: null,
							void_reason: null,
							version: 1,
							created_at: "2027-01-31T10:00:00-05:00",
						},
					];
			return HttpResponse.json({
				items,
				totals: {
					income_cents: 0,
					yield_cents: 0,
					expense_cents: 2_500_000,
					net_cents: -2_500_000,
				},
				page: { limit: 50, offset: 0, total_items: items.length },
			});
		}),
	);
	localStorage.setItem("finanzas.v1.hasSession", "1");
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

async function openMovements() {
	const router = createMemoryRouter(routes, {
		initialEntries: ["/movimientos"],
	});
	render(<App apiUrl={BASE_URL} router={router} />);
	await within(await screen.findByRole("main")).findByRole("checkbox", {
		name: /^Alimentación/,
		hidden: true,
	});
	await within(screen.getByRole("main")).findByRole("checkbox", {
		name: /^Banco Demo/,
		hidden: true,
	});
	await settle();
	return router;
}
const main = () => within(screen.getByRole("main"));
/** Dentro de lo plegado: por eso puede estar oculto. */
const check = (name: string | RegExp) =>
	main().getByRole("checkbox", { name, hidden: true });
const period = (name: string) => main().getByRole("radio", { name });
async function touch(element: HTMLElement) {
	fireEvent.click(element);
	await settle();
}
async function pickDay(label: string, day: string) {
	fireEvent.change(main().getByLabelText(label), { target: { value: day } });
	await settle();
}

describe("movement filters", () => {
	it("starts without filters", async () => {
		await openMovements();

		expect(period("Todo")).toBeChecked();
		expect(searches).toEqual([PAGE]);
	});

	it("«Este mes» and «Mes pasado» are those of Bogotá, also across the year", async () => {
		await openMovements();

		await touch(period("Este mes"));
		expect(searches.at(-1)).toBe(
			`date_from=2027-01-01&date_to=2027-01-31&${PAGE}`,
		);
		await touch(period("Mes pasado"));
		expect(searches.at(-1)).toBe(
			`date_from=2026-12-01&date_to=2026-12-31&${PAGE}`,
		);
		await touch(period("Todo"));
		expect(searches.at(-1)).toBe(PAGE);
	});

	it("a custom range starts from the dates in sight and takes one end or both", async () => {
		await openMovements();
		expect(main().queryByLabelText("Desde")).toBeNull();

		await touch(period("Mes pasado"));
		await touch(period("Otro rango"));
		expect(main().getByLabelText("Desde")).toHaveValue("2026-12-01");
		expect(main().getByLabelText("Hasta")).toHaveValue("2026-12-31");

		await pickDay("Desde", "2026-11-15");
		expect(searches.at(-1)).toBe(
			`date_from=2026-11-15&date_to=2026-12-31&${PAGE}`,
		);
		await pickDay("Hasta", "");
		expect(searches.at(-1)).toBe(`date_from=2026-11-15&${PAGE}`);
	});

	it("an inverted range is explained next to the dates, and nothing is asked", async () => {
		await openMovements();
		await touch(period("Este mes"));
		await touch(period("Otro rango"));
		searches = [];
		await pickDay("Hasta", "2026-06-01");

		expect(main().getByRole("alert")).toHaveTextContent(
			"La fecha inicial no puede ser posterior a la final.",
		);
		expect(searches).toEqual([]);
		// Lo de antes no puede pasar por el resultado de este rango.
		expect(main().queryByText("Totales")).toBeNull();

		await pickDay("Desde", "2026-05-01");
		expect(main().queryByRole("alert")).toBeNull();
		expect(searches).toEqual([
			`date_from=2026-05-01&date_to=2026-06-01&${PAGE}`,
		]);
	});

	it("sends accounts, categories, types and voided as parameters", async () => {
		await openMovements();
		await touch(check(/^Viajes Demo/));
		await touch(check(/^Billetera Vieja Demo/));
		await touch(check(/^Alimentación/));
		await touch(check("Gasto"));
		await touch(check("Ajuste"));
		await touch(check("Mostrar anulados"));

		expect(searches.at(-1)).toBe(
			`account_id=p1&account_id=w1&category_id=c1&type=expense&type=adjustment&include_voided=true&${PAGE}`,
		);

		await touch(check(/^Viajes Demo/));
		await touch(check("Gasto"));
		await touch(check("Mostrar anulados"));
		expect(searches.at(-1)).toBe(
			`account_id=w1&category_id=c1&type=adjustment&${PAGE}`,
		);
	});

	it("tells apart two categories with the same name, and marks the archived ones", async () => {
		await openMovements();

		expect(check("Otros Gasto")).toHaveAttribute("value", "c2");
		expect(check("Otros Ingreso")).toHaveAttribute("value", "i1");
		expect(check("Gimnasio Demo Archivada · Gasto")).toBeInTheDocument();
		expect(
			check("Billetera Vieja Demo Archivada · Billetera digital"),
		).toBeInTheDocument();
	});

	it("choosing a bank says that its pockets are not included", async () => {
		await openMovements();
		await touch(check(/^Viajes Demo/));
		expect(main().queryByText(POCKETS_NOTICE)).toBeNull();

		await touch(check(/^Banco Demo/));
		// A la vista aunque los filtros estén plegados.
		expect(main().getByText(POCKETS_NOTICE).closest("details")).toBeNull();

		await touch(check(/^Banco Demo/));
		expect(main().queryByText(POCKETS_NOTICE)).toBeNull();
	});

	it("folded, it still says which filters are on", async () => {
		await openMovements();
		const summary = () =>
			main().getByText("Filtros").closest("summary") as HTMLElement;
		expect(summary()).toHaveTextContent(/^FiltrosNinguno$/);

		await touch(check(/^Banco Demo/));
		await touch(check("Otros Ingreso"));
		await touch(check("Ajuste"));
		await touch(check("Mostrar anulados"));
		expect(summary()).toHaveTextContent(
			/^FiltrosBanco Demo · Otros · Ajuste · Anulados$/,
		);
	});

	it("S002 CL-48: leaving the tab and coming back keeps the filters and asks from the start", async () => {
		const router = await openMovements();
		await touch(period("Este mes"));
		await touch(check(/^Banco Demo/));

		await act(() => router.navigate("/cuentas"));
		await settle();
		searches = [];
		await act(() => router.navigate("/movimientos"));
		await settle();

		expect(period("Este mes")).toBeChecked();
		expect(check(/^Banco Demo/)).toBeChecked();
		expect(searches).toEqual([
			`date_from=2027-01-01&date_to=2027-01-31&account_id=b1&${PAGE}`,
		]);
	});

	it("without results, one touch removes every filter", async () => {
		await openMovements();
		isEmpty = true;
		await touch(period("Mes pasado"));
		await touch(check("Ajuste"));
		const message = main().getByText(
			"Ningún movimiento coincide con los filtros.",
		);
		isEmpty = false;
		await touch(
			within(message.parentElement as HTMLElement).getByRole("button", {
				name: "Quitar filtros",
			}),
		);

		expect(searches.at(-1)).toBe(PAGE);
		expect(period("Todo")).toBeChecked();
		expect(check("Ajuste")).not.toBeChecked();
		expect(main().getByText("Totales")).toBeVisible();
	});

	it("signing out forgets the filters; an expired session does not", async () => {
		const router = await openMovements();
		await touch(check("Ajuste"));
		const enter = async () => {
			fireEvent.change(await screen.findByLabelText("Contraseña"), {
				target: { value: "demo-password-1234" },
			});
			fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
			await waitFor(() =>
				expect(screen.queryByLabelText("Contraseña")).toBeNull(),
			);
			await settle();
		};

		isUnauthorized = true;
		await touch(check("Gasto"));
		isUnauthorized = false;
		await enter();
		expect(check("Ajuste")).toBeChecked();
		expect(check("Gasto")).toBeChecked();

		await act(() => router.navigate("/mas"));
		fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
		await enter();
		await act(() => router.navigate("/movimientos"));
		await settle();
		expect(check("Ajuste")).not.toBeChecked();
		expect(searches.at(-1)).toBe(PAGE);
	});
});
