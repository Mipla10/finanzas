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
import type { AccountOut } from "@/api/types";
import { App } from "@/app/App";
import { routes } from "@/app/routes";
import { homeHandlers } from "../support/home-handlers";

const BASE_URL = "http://api.test";
const LAST = "finanzas.v1.lastAccounts";
const SAME = "La cuenta de destino debe ser distinta de la de origen.";
const CATEGORIES = {
	expense: ["Mercado Demo", "Transporte Demo"],
	income: ["Salario Demo", "Ventas Demo"],
};
const server = setupServer();
let accountIds: string[];

function account(id: string): AccountOut {
	return {
		id,
		name: `Cuenta ${id}`,
		type: "bank",
		parent_id: null,
		initial_balance_cents: 0,
		start_date: "2026-11-01",
		archived: false,
		created_at: "2026-11-01T10:00:00-05:00",
	};
}

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	accountIds = ["a1", "a2", "a3"];
	server.use(
		...homeHandlers(BASE_URL),
		http.get(`${BASE_URL}/api/v1/health`, () =>
			HttpResponse.json({ status: "ok" }),
		),
		http.get(`${BASE_URL}/api/v1/merchants`, () =>
			HttpResponse.json({ items: [] }),
		),
		http.get(`${BASE_URL}/api/v1/categories/usage`, ({ request }) => {
			const kind = new URL(request.url).searchParams.get("kind") as
				| "expense"
				| "income";
			return HttpResponse.json({
				items: CATEGORIES[kind].map((name) => ({
					id: name,
					name,
					kind,
					uses_last_90_days: 0,
				})),
			});
		}),
		http.get(`${BASE_URL}/api/v1/accounts`, () =>
			HttpResponse.json({ items: accountIds.map(account) }),
		),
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

const group = (name: string) => screen.queryByRole("group", { name });
const radios = (name: string) =>
	within(screen.getByRole("group", { name })).getAllByRole<HTMLInputElement>(
		"radio",
	);
const chosen = (name: string) => radios(name).find((x) => x.checked)?.value;
const save = () =>
	screen.getByRole("button", { name: /^(Guardar|Transferir a)/ });
const amount = () => screen.getByLabelText("Monto");

function pick(groupName: string, value: string) {
	const radio = radios(groupName).find((x) => x.value === value);
	if (!radio) {
		throw new Error(`No hay «${value}» en «${groupName}».`);
	}
	fireEvent.click(radio);
}

async function openSheet() {
	render(<App apiUrl={BASE_URL} router={createMemoryRouter(routes)} />);
	await screen.findByRole("navigation");
	fireEvent.click(screen.getByRole("button", { name: "Registrar movimiento" }));
	await screen.findByRole("group", { name: "Cuenta" });
	await waitFor(() => expect(radios("Cuenta").length).toBeGreaterThan(0));
	await screen.findByText("Mercado Demo");
}

describe("type switch", () => {
	it("starts as an expense and offers the four types, without «ajuste»", async () => {
		await openSheet();

		expect(radios("Tipo").map((x) => x.closest("label")?.textContent)).toEqual([
			"Gasto",
			"Ingreso",
			"Transferencia",
			"Rendimiento",
		]);
		expect(chosen("Tipo")).toBe("expense");
		expect(screen.queryByText(/ajuste/i)).toBeNull();
		for (const radio of radios("Tipo")) {
			expect(radio.closest("label")).toHaveClass("min-h-11");
		}
	});

	it("S002 CL-18: from expense to income keeps the amount and shows income categories", async () => {
		await openSheet();
		fireEvent.change(amount(), { target: { value: "25.000" } });
		pick("Categoría", "Mercado Demo");

		pick("Tipo", "income");
		await screen.findByText("Salario Demo");
		expect(amount()).toHaveValue("25.000");
		expect(radios("Categoría").map((x) => x.value)).toEqual(CATEGORIES.income);
		expect(chosen("Categoría")).toBeUndefined();
	});

	it("remembers the category of each type if I come back", async () => {
		await openSheet();
		pick("Categoría", "Transporte Demo");
		pick("Tipo", "income");
		await screen.findByText("Salario Demo");
		pick("Categoría", "Ventas Demo");

		pick("Tipo", "expense");
		await screen.findByText("Mercado Demo");
		expect(chosen("Categoría")).toBe("Transporte Demo");
	});

	it.each(["transfer", "yield"])("%s shows no categories", async (type) => {
		await openSheet();
		fireEvent.change(amount(), { target: { value: "25.000" } });
		pick("Tipo", type);

		expect(group("Categoría")).toBeNull();
		expect(amount()).toHaveValue("25.000");
	});

	it("proposes the last account of each type", async () => {
		localStorage.setItem(
			LAST,
			JSON.stringify({ expense: "a2", income: "a3", yield: "a1" }),
		);
		await openSheet();

		expect(chosen("Cuenta")).toBe("a2");
		pick("Tipo", "income");
		expect(chosen("Cuenta")).toBe("a3");
		pick("Tipo", "yield");
		expect(chosen("Cuenta")).toBe("a1");
	});

	it("does not carry the account chosen for one type to another", async () => {
		await openSheet();
		pick("Cuenta", "a3");
		pick("Tipo", "income");
		expect(chosen("Cuenta")).toBe("a1");

		pick("Tipo", "expense");
		expect(chosen("Cuenta")).toBe("a3");
	});
});

describe("transfer", () => {
	it("asks for origin and destination, proposing two different accounts", async () => {
		await openSheet();
		pick("Tipo", "transfer");

		expect(group("Cuenta")).toBeNull();
		expect(chosen("Cuenta de origen")).toBe("a1");
		expect(chosen("Cuenta de destino")).toBe("a2");
		expect(screen.queryByText(SAME)).toBeNull();
		expect(save()).toBeEnabled();
	});

	it("proposes the last origin and destination", async () => {
		localStorage.setItem(
			LAST,
			JSON.stringify({ transfer: { from: "a3", to: "a1" } }),
		);
		await openSheet();
		pick("Tipo", "transfer");

		expect(chosen("Cuenta de origen")).toBe("a3");
		expect(chosen("Cuenta de destino")).toBe("a1");
	});

	it("proposes different accounts even if the last origin was archived", async () => {
		localStorage.setItem(
			LAST,
			JSON.stringify({ transfer: { from: "archivada", to: "a1" } }),
		);
		await openSheet();
		pick("Tipo", "transfer");

		expect(chosen("Cuenta de destino")).toBe("a1");
		expect(chosen("Cuenta de origen")).toBe("a2");
	});

	it("S002 CL-14: with the same account it explains why and does not let me save", async () => {
		await openSheet();
		pick("Tipo", "transfer");
		pick("Cuenta de origen", "a2");

		// No mueve el destino en silencio: lo dice y espera mi decisión.
		expect(chosen("Cuenta de origen")).toBe("a2");
		expect(chosen("Cuenta de destino")).toBe("a2");
		expect(screen.getByRole("alert")).toHaveTextContent(SAME);
		expect(save()).toBeDisabled();

		pick("Cuenta de destino", "a1");
		expect(screen.queryByRole("alert")).toBeNull();
		expect(save()).toBeEnabled();
	});

	it("leaving the transfer clears its problem", async () => {
		await openSheet();
		pick("Tipo", "transfer");
		pick("Cuenta de origen", "a2");
		pick("Tipo", "expense");

		expect(screen.queryByText(SAME)).toBeNull();
		expect(save()).toBeEnabled();
	});

	it("with a single account explains that two are needed", async () => {
		accountIds = ["a1"];
		await openSheet();
		pick("Tipo", "transfer");

		expect(
			screen.getByText("Para transferir necesitas dos cuentas activas."),
		).toBeInTheDocument();
		expect(group("Cuenta de destino")).toBeNull();
		expect(save()).toBeDisabled();
	});
});

describe("save button", () => {
	it("is disabled without connection", async () => {
		await openSheet();
		expect(save()).toBeEnabled();

		act(() => {
			window.dispatchEvent(new Event("offline"));
		});
		expect(save()).toBeDisabled();
	});
});
