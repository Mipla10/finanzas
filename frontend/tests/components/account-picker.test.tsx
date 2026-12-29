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
import type { AccountOut, AccountType } from "@/api/types";
import { App } from "@/app/App";
import { routes } from "@/app/routes";
import { homeHandlers } from "../support/home-handlers";

const BASE_URL = "http://api.test";
const LAST = "finanzas.v1.lastAccounts";
const server = setupServer();

let accounts: AccountOut[];
let queries: string[];

function account(
	id: string,
	name: string,
	type: AccountType,
	extra: Partial<AccountOut> = {},
): AccountOut {
	return {
		id,
		name,
		type,
		parent_id: null,
		initial_balance_cents: 0,
		start_date: "2026-11-01",
		archived: false,
		created_at: "2026-11-01T10:00:00-05:00",
		...extra,
	};
}

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	accounts = [
		account("bank", "Banco Demo", "bank"),
		account("pocket", "Ahorro Demo", "pocket", { parent_id: "bank" }),
		account("wallet", "Billetera Demo", "digital_wallet"),
		account("old", "Cuenta Vieja Demo", "cash", { archived: true }),
	];
	queries = [];
	server.use(
		...homeHandlers(BASE_URL),
		http.get(`${BASE_URL}/api/v1/health`, () =>
			HttpResponse.json({ status: "ok" }),
		),
		http.get(`${BASE_URL}/api/v1/merchants`, () =>
			HttpResponse.json({ items: [] }),
		),
		http.get(`${BASE_URL}/api/v1/categories/usage`, () =>
			HttpResponse.json({ items: [] }),
		),
		http.get(`${BASE_URL}/api/v1/accounts`, ({ request }) => {
			queries.push(new URL(request.url).search);
			return HttpResponse.json({ items: accounts });
		}),
	);
	localStorage.clear();
	localStorage.setItem("finanzas.v1.password", "demo-password-1234");
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
	server.resetHandlers();
	vi.restoreAllMocks();
});
afterAll(() => server.close());

const settle = () =>
	act(() => new Promise((resolve) => setTimeout(resolve, 40)));
const group = () => within(screen.getByRole("group", { name: "Cuenta" }));
const options = () => group().getAllByRole<HTMLInputElement>("radio");
const chosen = () =>
	options()
		.filter((x) => x.checked)
		.map((x) => x.value);

async function openApp() {
	const router = createMemoryRouter(routes);
	render(<App apiUrl={BASE_URL} router={router} />);
	await screen.findByRole("navigation");
	await settle();
	return router;
}

async function openSheet() {
	fireEvent.click(screen.getByRole("button", { name: "Registrar movimiento" }));
	await waitFor(() => expect(options().length).toBeGreaterThan(0));
}

describe("account picker", () => {
	it("asks for the accounts when the sheet opens and shows only the active ones, in order", async () => {
		await openApp();
		expect(queries).toEqual([]);

		await openSheet();
		expect(queries).toEqual(["?include_archived=true"]);
		expect(options().map((x) => x.value)).toEqual(["bank", "pocket", "wallet"]);
	});

	it("shows which accounts are pockets and of which bank", async () => {
		await openApp();
		await openSheet();

		expect(
			group().getByRole("radio", {
				name: "Ahorro Demo Bolsillo de Banco Demo",
			}),
		).toBeInTheDocument();
		expect(group().getByRole("radio", { name: "Banco Demo" })).toBeVisible();
	});

	it("proposes the last account used for an expense, not for other types", async () => {
		localStorage.setItem(
			LAST,
			JSON.stringify({ expense: "wallet", income: "pocket" }),
		);
		await openApp();
		await openSheet();

		expect(chosen()).toEqual(["wallet"]);
	});

	it("S002 CL-12: if the last account is archived, proposes the first active one", async () => {
		localStorage.setItem(LAST, JSON.stringify({ expense: "old" }));
		await openApp();
		await openSheet();

		expect(chosen()).toEqual(["bank"]);
	});

	it("S002 CL-13: without accounts invites me to create one", async () => {
		accounts = [];
		const router = await openApp();
		fireEvent.click(
			screen.getByRole("button", { name: "Registrar movimiento" }),
		);
		await screen.findByText("Aún no tienes cuentas.");

		fireEvent.click(group().getByRole("link", { name: "Crear una cuenta" }));
		await screen.findByRole("heading", { level: 1, name: "Nueva cuenta" });
		expect(router.state.location.pathname).toBe("/cuentas/nueva");
	});

	it("changes the account with one tap, and choosing does not change what is remembered", async () => {
		const remembered = JSON.stringify({ expense: "wallet" });
		localStorage.setItem(LAST, remembered);
		const router = await openApp();
		await openSheet();

		fireEvent.click(screen.getByText("Ahorro Demo"));
		expect(chosen()).toEqual(["pocket"]);
		expect(localStorage.getItem(LAST)).toBe(remembered);

		await act(() => router.navigate(-1));
		await openSheet();
		expect(chosen()).toEqual(["wallet"]);
	});

	it("falls back to an active account if the chosen one is archived meanwhile", async () => {
		await openApp();
		await openSheet();
		fireEvent.click(screen.getByText("Billetera Demo"));
		expect(chosen()).toEqual(["wallet"]);

		accounts = accounts.map((x) =>
			x.id === "wallet" ? { ...x, archived: true } : x,
		);
		act(() => {
			document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
		});
		await waitFor(() => expect(options()).toHaveLength(2));
		expect(chosen()).toEqual(["bank"]);
	});
});
