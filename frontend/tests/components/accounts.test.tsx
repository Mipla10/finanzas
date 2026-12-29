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
import type { AccountBalanceOut, BalancesOut } from "@/api/types";
import { App } from "@/app/App";
import { routes } from "@/app/routes";

const BASE_URL = "http://api.test";
const server = setupServer();

let balances: BalancesOut;
let isBroken: boolean;

function account(
	id: string,
	name: string,
	changes: Partial<AccountBalanceOut> = {},
): AccountBalanceOut {
	return {
		id,
		name,
		type: "bank",
		parent_id: null,
		archived: false,
		balance_cents: 100_000,
		...changes,
	};
}
const pocket = (
	id: string,
	name: string,
	changes: Partial<AccountBalanceOut> = {},
) => account(id, name, { type: "pocket", parent_id: "b1", ...changes });

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	// El bolsillo llega separado de su banco, y ni el subtotal ni el total cuadran
	// a propósito: la web agrupa, pero no debe recalcular.
	balances = {
		accounts: [
			account("b1", "Banco Demo", { balance_cents: 50_000_000 }),
			account("w1", "Billetera Demo", {
				type: "digital_wallet",
				balance_cents: 7_500_050,
			}),
			pocket("p1", "Viajes Demo", { balance_cents: 20_000_000 }),
			account("c1", "Efectivo Demo", { type: "cash", balance_cents: 0 }),
		],
		groups: [{ bank_id: "b1", name: "Banco Demo", subtotal_cents: 1_100 }],
		total_cents: 2_200,
	};
	isBroken = false;
	server.use(
		http.get(`${BASE_URL}/api/v1/health`, () =>
			HttpResponse.json({ status: "ok" }),
		),
		http.get(`${BASE_URL}/api/v1/merchants`, () =>
			HttpResponse.json({ items: [] }),
		),
		http.get(`${BASE_URL}/api/v1/balances`, () =>
			isBroken
				? new HttpResponse("", { status: 500 })
				: HttpResponse.json(balances),
		),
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

async function openAccounts() {
	const router = createMemoryRouter(routes, { initialEntries: ["/cuentas"] });
	render(<App apiUrl={BASE_URL} router={router} />);
	await screen.findByRole("heading", { level: 1, name: "Cuentas" });
	await waitFor(() =>
		expect(screen.queryByText("Cargando tus cuentas…")).toBeNull(),
	);
	await settle();
	return router;
}

const plain = (element: Element) =>
	element.textContent?.replaceAll("\u00a0", " ");
const region = (name: string) => screen.getByRole("region", { name });
/** Solo las cuentas: ni «Crear una cuenta» ni «Cuentas archivadas». */
const linksOf = (element: HTMLElement) =>
	within(element)
		.getAllByRole("link")
		.filter((link) => !/nueva|archivadas/.test(link.getAttribute("href") ?? ""))
		.map(plain);
const main = () => screen.getByRole("main");

describe("accounts", () => {
	it("shows the pockets under their bank, with the core's subtotal", async () => {
		await openAccounts();

		expect(linksOf(region("Banco Demo"))).toEqual([
			"Banco Demo Banco $ 500.000",
			"Viajes Demo Bolsillo $ 200.000",
		]);
		expect(
			within(region("Banco Demo")).getByText("Subtotal").nextElementSibling,
		).toHaveTextContent(/^\$ 11$/);
	});

	it("shows the other accounts on their own, in the core's order", async () => {
		await openAccounts();

		expect(linksOf(main())).toEqual([
			"Banco Demo Banco $ 500.000",
			"Viajes Demo Bolsillo $ 200.000",
			"Billetera Demo Billetera digital $ 75.000,50",
			"Efectivo Demo Efectivo $ 0",
		]);
	});

	it("shows the general total exactly as the core gives it", async () => {
		await openAccounts();

		expect(
			within(region("Saldo total")).getByText("$ 22", { exact: true }),
		).toBeVisible();
	});

	it("a bank without visible pockets does not repeat its balance as a subtotal", async () => {
		balances.accounts = [account("b1", "Banco Demo")];
		await openAccounts();

		expect(linksOf(main())).toEqual(["Banco Demo Banco $ 1.000"]);
		expect(screen.queryByText("Subtotal")).toBeNull();
	});

	it("marks the archived accounts that still have money", async () => {
		balances.accounts.push(
			account("w2", "Billetera Vieja Demo", {
				type: "digital_wallet",
				archived: true,
			}),
			pocket("p2", "Ahorro Viejo Demo", { archived: true }),
		);
		await openAccounts();

		expect(linksOf(main())).toEqual([
			"Banco Demo Banco $ 500.000",
			"Viajes Demo Bolsillo $ 200.000",
			"Ahorro Viejo Demo Archivada · Bolsillo $ 1.000",
			"Billetera Demo Billetera digital $ 75.000,50",
			"Efectivo Demo Efectivo $ 0",
			"Billetera Vieja Demo Archivada · Billetera digital $ 1.000",
		]);
	});

	it("does not lose a pocket whose archived bank is at zero", async () => {
		// El núcleo oculta el banco, pero sigue mandando su grupo.
		balances.accounts = [pocket("p1", "Viajes Demo", { archived: true })];
		await openAccounts();

		expect(linksOf(region("Banco Demo"))).toEqual([
			"Viajes Demo Archivada · Bolsillo $ 1.000",
		]);
	});

	it("a group whose accounts are all hidden does not leave an empty box", async () => {
		balances.accounts = [account("c1", "Efectivo Demo", { type: "cash" })];
		await openAccounts();

		expect(screen.queryByRole("region", { name: "Banco Demo" })).toBeNull();
	});

	it("negative balances carry a sign", async () => {
		balances = {
			accounts: [
				account("b1", "Banco Demo", { balance_cents: -500_000 }),
				pocket("p1", "Viajes Demo"),
			],
			groups: [{ bank_id: "b1", name: "Banco Demo", subtotal_cents: -400_000 }],
			total_cents: -300_000,
		};
		await openAccounts();

		expect(linksOf(main())[0]).toBe("Banco Demo Banco -$ 5.000");
		expect(within(region("Banco Demo")).getByText("-$ 4.000")).toBeVisible();
		expect(within(region("Saldo total")).getByText("-$ 3.000")).toBeVisible();
	});

	it("touching an account opens its screen", async () => {
		const router = await openAccounts();
		fireEvent.click(screen.getByRole("link", { name: /^Viajes Demo/ }));

		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/cuentas/p1"),
		);
	});

	it("without accounts, invites me to create one", async () => {
		balances = { accounts: [], groups: [], total_cents: 0 };
		await openAccounts();

		expect(
			screen.getByRole("link", { name: "Crear una cuenta" }),
		).toHaveAttribute("href", "/cuentas/nueva");
		expect(screen.queryByRole("region", { name: "Saldo total" })).toBeNull();
	});

	it("explains an error and lets me try again", async () => {
		isBroken = true;
		await openAccounts();

		expect(screen.getByRole("alert")).toHaveTextContent(
			"Algo salió mal en el servidor. Intenta de nuevo en un momento.",
		);
		expect(screen.queryByText(/\$/)).toBeNull();

		isBroken = false;
		fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
		expect(
			await screen.findByRole("region", { name: "Saldo total" }),
		).toBeVisible();
		await settle();
	});
});
