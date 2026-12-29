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
import type { AccountOut, BalancesOut } from "@/api/types";
import { App } from "@/app/App";
import { routes } from "@/app/routes";

const BASE_URL = "http://api.test";
const PAGE = "limit=50&offset=0";
const server = setupServer();

let accounts: AccountOut[];
let balances: BalancesOut;
let searches: string[];
let isBroken: boolean;
let isEmpty: boolean;

const account = (
	id: string,
	name: string,
	changes: Partial<AccountOut> = {},
): AccountOut => ({
	id,
	name,
	type: "bank",
	parent_id: null,
	initial_balance_cents: 100_000_000,
	start_date: "2026-01-15",
	archived: false,
	created_at: "2026-01-15T10:00:00-05:00",
	...changes,
});
const balanceOf = (
	{ id, name, type, parent_id, archived }: AccountOut,
	balance_cents: number,
) => ({ id, name, type, parent_id, archived, balance_cents });

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(new Date("2026-12-11T15:00:00Z"));
	const bank = account("b1", "Banco Demo");
	const pocket = account("p1", "Viajes Demo", {
		type: "pocket",
		parent_id: "b1",
		initial_balance_cents: -50_000,
		start_date: "2025-12-24",
	});
	const old = account("w1", "Billetera Vieja Demo", {
		type: "digital_wallet",
		archived: true,
	});
	const empty = account("w2", "Billetera Vacía Demo", {
		type: "digital_wallet",
		archived: true,
	});
	accounts = [bank, pocket, old, empty];
	// El núcleo no manda la archivada en cero.
	balances = {
		accounts: [
			balanceOf(bank, 170_000_050),
			balanceOf(pocket, -200_000),
			balanceOf(old, 300_000),
		],
		groups: [{ bank_id: "b1", name: "Banco Demo", subtotal_cents: 999_900 }],
		total_cents: 888_800,
	};
	searches = [];
	isBroken = false;
	isEmpty = false;
	const answer = (body: () => object) => () =>
		isBroken
			? new HttpResponse("", { status: 500 })
			: HttpResponse.json(body());
	server.use(
		http.get(`${BASE_URL}/api/v1/health`, () =>
			HttpResponse.json({ status: "ok" }),
		),
		http.get(`${BASE_URL}/api/v1/merchants`, () =>
			HttpResponse.json({ items: [] }),
		),
		http.get(
			`${BASE_URL}/api/v1/balances`,
			answer(() => balances),
		),
		http.get(
			`${BASE_URL}/api/v1/accounts`,
			answer(() => ({ items: accounts })),
		),
		http.get(`${BASE_URL}/api/v1/categories`, () =>
			HttpResponse.json({
				items: [
					{
						id: "c1",
						name: "Alimentación",
						kind: "expense",
						archived: false,
						created_at: "2026-01-01T10:00:00-05:00",
					},
				],
			}),
		),
		http.get(`${BASE_URL}/api/v1/movements`, ({ request }) => {
			searches.push(new URL(request.url).search.slice(1));
			const items = isEmpty
				? []
				: [
						{
							id: "m1",
							type: "expense",
							amount_cents: 2_500_000,
							date: "2026-12-11",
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
							created_at: "2026-12-11T10:00:00-05:00",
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
	act(() => new Promise((resolve) => setTimeout(resolve, 60)));
const main = () => within(screen.getByRole("main"));
async function open(path: string) {
	const router = createMemoryRouter(routes, { initialEntries: [path] });
	render(<App apiUrl={BASE_URL} router={router} />);
	await screen.findByRole("main");
	await waitFor(() => expect(main().queryByText(/^Cargando/)).toBeNull());
	await settle();
	return router;
}
const title = () => main().getByRole("heading", { level: 1 });
const region = (name: string) => within(main().getByRole("region", { name }));
const plain = (element: Element | null) =>
	element?.textContent?.replaceAll("\u00a0", " ");
const data = () =>
	region("Datos")
		.getAllByRole("term")
		.map((term) => [plain(term), plain(term.nextElementSibling)]);
const check = (name: string | RegExp) =>
	main().getByRole("checkbox", { name, hidden: true });
async function touch(element: HTMLElement) {
	fireEvent.click(element);
	await settle();
}

describe("account screen", () => {
	it("shows the name, type, own balance, initial balance, start date and state", async () => {
		await open("/cuentas/b1");

		expect(title()).toHaveTextContent("Banco Demo");
		// Ni el subtotal con bolsillos ni el total.
		expect(region("Saldo propio").getByText("$ 1.700.000,50")).toBeVisible();
		expect(data()).toEqual([
			["Tipo", "Banco"],
			["Saldo inicial", "$ 1.000.000"],
			["Fecha de inicio", "jue. 15 ene."],
			["Estado", "Activa"],
		]);
	});

	it("a pocket says which bank it belongs to, and negatives carry a sign", async () => {
		await open("/cuentas/p1");

		expect(region("Saldo propio").getByText("-$ 2.000")).toBeVisible();
		expect(data()).toEqual([
			["Tipo", "Bolsillo"],
			["Banco", "Banco Demo"],
			["Saldo inicial", "-$ 500"],
			["Fecha de inicio", "mié. 24 dic. 2025"],
			["Estado", "Activa"],
		]);
	});

	it("shows only its movements", async () => {
		await open("/cuentas/p1");

		expect(searches).toEqual([`account_id=p1&${PAGE}`]);
		expect(region("Hoy").getByText("Alimentación")).toBeVisible();
		expect(region("Totales").getByText("Gastos")).toBeVisible();
	});

	it("only a bank says that its pockets are not included", async () => {
		const router = await open("/cuentas/b1");
		expect(main().getByText(/no incluyen los de sus bolsillos/)).toBeVisible();

		await act(() => router.navigate("/cuentas/p1"));
		await settle();
		expect(main().queryByText(/no incluyen los de sus bolsillos/)).toBeNull();
	});

	it("filters by dates, categories, types and voided, but not by account", async () => {
		await open("/cuentas/b1");
		expect(main().queryByRole("group", { name: "Cuentas" })).toBeNull();

		await touch(main().getByRole("radio", { name: "Este mes" }));
		await touch(check(/^Alimentación/));
		await touch(check("Gasto"));
		await touch(check("Mostrar anulados"));

		const sent = new URLSearchParams(searches.at(-1));
		expect([...sent.entries()].sort()).toEqual([
			["account_id", "b1"],
			["category_id", "c1"],
			["date_from", "2026-12-01"],
			["date_to", "2026-12-31"],
			["include_voided", "true"],
			["limit", "50"],
			["offset", "0"],
			["type", "expense"],
		]);
	});

	it("S002 CL-49: its filters do not change those of the Movimientos tab, nor the other way round", async () => {
		const router = await open("/movimientos");
		await touch(check("Ajuste"));

		await act(() => router.navigate("/cuentas/b1"));
		await settle();
		expect(check("Ajuste")).not.toBeChecked();
		expect(searches.at(-1)).toBe(`account_id=b1&${PAGE}`);
		await touch(check("Gasto"));

		await act(() => router.navigate("/movimientos"));
		await settle();
		expect(check("Ajuste")).toBeChecked();
		expect(check("Gasto")).not.toBeChecked();
		expect(searches.at(-1)).toBe(`type=adjustment&${PAGE}`);
	});

	it("another account starts with its own filters clean", async () => {
		const router = await open("/cuentas/b1");
		await touch(check("Gasto"));
		await act(() => router.navigate("/cuentas/p1"));
		await settle();

		expect(check("Gasto")).not.toBeChecked();
		expect(searches.at(-1)).toBe(`account_id=p1&${PAGE}`);
	});

	it("S002 CL-38: an archived account does not offer «Ajustar»; an active one does", async () => {
		const router = await open("/cuentas/w1");
		expect(data()).toContainEqual(["Estado", "Archivada"]);
		expect(region("Saldo propio").getByText("$ 3.000")).toBeVisible();
		expect(main().queryByRole("button", { name: "Ajustar" })).toBeNull();

		await act(() => router.navigate("/cuentas/b1"));
		await settle();
		expect(main().getByRole("button", { name: "Ajustar" })).toBeVisible();
	});

	it("an archived account that the core leaves out of the balances is at zero", async () => {
		await open("/cuentas/w2");

		expect(region("Saldo propio").getByText("$ 0")).toBeVisible();
	});

	it("an archived account without movements does not invite to register", async () => {
		isEmpty = true;
		await open("/cuentas/w1");

		expect(main().getByText("Esta cuenta no tiene movimientos.")).toBeVisible();
	});

	it("without movements, says so; with filters, offers to remove them", async () => {
		isEmpty = true;
		await open("/cuentas/b1");
		expect(
			main().getByText(
				"Esta cuenta aún no tiene movimientos. Toca «+» para registrar el primero.",
			),
		).toBeVisible();

		await touch(check("Gasto"));
		const message = main().getByText(
			"Ningún movimiento coincide con los filtros.",
		);
		await touch(
			within(message.parentElement as HTMLElement).getByRole("button", {
				name: "Quitar filtros",
			}),
		);
		expect(check("Gasto")).not.toBeChecked();
	});

	it("an address of an account that does not exist leads back to the accounts", async () => {
		await open("/cuentas/no-existe");

		expect(main().getByText("No encontramos esta cuenta.")).toBeVisible();
		expect(
			main().getByRole("link", { name: "Ver mis cuentas" }),
		).toHaveAttribute("href", "/cuentas");
		expect(searches).toEqual([]);
	});

	it("explains an error once and lets me try again", async () => {
		isBroken = true;
		await open("/cuentas/b1");
		expect(main().getAllByRole("alert")).toHaveLength(1);

		isBroken = false;
		fireEvent.click(main().getByRole("button", { name: "Reintentar" }));
		await waitFor(() => expect(title()).toHaveTextContent("Banco Demo"));
		await settle();
		expect(main().queryByRole("alert")).toBeNull();
	});
});
