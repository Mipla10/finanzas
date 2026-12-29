import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { delay, HttpResponse, http } from "msw";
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
import type {
	AccountOut,
	CategoryOut,
	CorrectionOut,
	MovementCorrection,
	MovementOut,
	WarningOut,
} from "@/api/types";
import { App } from "@/app/App";
import { routes } from "@/app/routes";
import { homeHandlers } from "../support/home-handlers";

const BASE_URL = "http://api.test";
const LAST = "finanzas.v1.lastAccounts";
const UNKNOWN =
	"No sabemos si se guardó. Revisa tus movimientos antes de volver a intentarlo.";
const server = setupServer();
const ref = (id: string, name: string) => ({ id, name });

let movement: MovementOut;
let accounts: AccountOut[];
let categories: CategoryOut[];
let patches: MovementCorrection[];
let detailLoads: number;
let historyLoads: number;
let respond: () => Response | Promise<Response>;

const EXPENSE: MovementOut = {
	id: "m1",
	type: "expense",
	amount_cents: 2_500_050,
	date: "2026-12-09",
	from_account: ref("a1", "Banco Demo"),
	to_account: null,
	category: ref("c1", "Alimentación"),
	adjustment_direction: null,
	merchant: "Tienda Demo",
	note: "Almuerzo",
	voided: false,
	voided_at: null,
	void_reason: null,
	version: 1,
	created_at: "2026-12-09T13:05:00-05:00",
};
const account = (id: string, name: string, archived = false): AccountOut => ({
	id,
	name,
	type: "bank",
	parent_id: null,
	initial_balance_cents: 0,
	start_date: "2026-01-01",
	archived,
	created_at: "2026-01-01T10:00:00-05:00",
});
const category = (
	id: string,
	name: string,
	changes: Partial<CategoryOut> = {},
): CategoryOut => ({
	id,
	name,
	kind: "expense",
	archived: false,
	created_at: "2026-01-01T10:00:00-05:00",
	...changes,
});

function corrected({
	changed = true,
	warnings = [] as WarningOut[],
	...changes
}: Partial<MovementOut> & { changed?: boolean; warnings?: WarningOut[] } = {}) {
	movement = { ...movement, ...changes };
	const body: CorrectionOut = { movement, changed, warnings };
	return HttpResponse.json(body);
}

function rejected(status: number, field: string | null, message: string) {
	return HttpResponse.json(
		{ error: { type: "invalid_data", field, message, details: [] } },
		{ status },
	);
}

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(new Date("2026-12-11T15:00:00Z"));
	localStorage.setItem("finanzas.v1.password", "demo-password-1234");
	movement = EXPENSE;
	accounts = [
		account("a1", "Banco Demo"),
		account("a2", "Billetera Demo"),
		account("a3", "Cuenta Vieja Demo", true),
		account("a4", "Otra Vieja Demo", true),
	];
	categories = [
		category("c1", "Alimentación"),
		category("c2", "Transporte"),
		category("c3", "Categoría Vieja", { archived: true }),
		category("c4", "Otra Vieja", { archived: true }),
		category("c5", "Salario", { kind: "income" }),
	];
	patches = [];
	detailLoads = 0;
	historyLoads = 0;
	respond = () => corrected();
	server.use(
		http.get(`${BASE_URL}/api/v1/health`, () =>
			HttpResponse.json({ status: "ok" }),
		),
		http.get(`${BASE_URL}/api/v1/merchants`, () =>
			HttpResponse.json({ items: [] }),
		),
		http.get(`${BASE_URL}/api/v1/accounts`, () =>
			HttpResponse.json({ items: accounts }),
		),
		http.get(`${BASE_URL}/api/v1/categories`, () =>
			HttpResponse.json({ items: categories }),
		),
		http.get(`${BASE_URL}/api/v1/movements/m1`, () => {
			detailLoads += 1;
			return HttpResponse.json(movement);
		}),
		http.get(`${BASE_URL}/api/v1/movements/m1/history`, () => {
			historyLoads += 1;
			return HttpResponse.json({
				movement_id: "m1",
				versions: [],
				voided: null,
			});
		}),
		http.patch(`${BASE_URL}/api/v1/movements/m1`, async ({ request }) => {
			patches.push((await request.json()) as MovementCorrection);
			return respond();
		}),
		...homeHandlers(BASE_URL),
	);
});
afterEach(() => {
	vi.useRealTimers();
	server.resetHandlers();
	localStorage.clear();
});
afterAll(() => server.close());

const settle = () =>
	act(() => new Promise((resolve) => setTimeout(resolve, 60)));
const main = () => within(screen.getByRole("main"));
const title = () => main().getByRole("heading", { level: 1 });
const field = (name: string) => within(main().getByRole("group", { name }));
const amount = () => main().getByLabelText("Monto");
const save = () =>
	main().getByRole<HTMLButtonElement>("button", {
		name: /^(Guardar|Guardando|conectando)/,
	});
const pick = (group: string, name: string | RegExp) =>
	fireEvent.click(field(group).getByRole("radio", { name }));
const options = (group: string) =>
	field(group)
		.getAllByRole("radio")
		.map((radio) => radio.closest("label")?.textContent);

/** Llega como en la app: del detalle a «Corregir». */
async function open() {
	const router = createMemoryRouter(routes, {
		initialEntries: ["/movimientos", "/movimientos/m1"],
	});
	render(<App apiUrl={BASE_URL} router={router} />);
	fireEvent.click(await screen.findByRole("link", { name: "Corregir" }));
	await main().findByLabelText("Monto");
	await settle();
	return router;
}
async function openDirectly() {
	const router = createMemoryRouter(routes, {
		initialEntries: ["/movimientos/m1/corregir"],
	});
	render(<App apiUrl={BASE_URL} router={router} />);
	await screen.findByRole("main");
	await settle();
	await waitFor(() =>
		expect(
			main().queryByText(/^(Cargando|Verás) los datos del movimiento/),
		).toBeNull(),
	);
	return router;
}

describe("the form starts with the current data", () => {
	it("an expense arrives filled in", async () => {
		await open();

		expect(title()).toHaveTextContent("Corregir movimiento");
		expect(amount()).toHaveValue("25.000,50");
		expect(
			field("Categoría").getByRole("radio", { name: "Alimentación" }),
		).toBeChecked();
		expect(
			field("Cuenta").getByRole("radio", { name: "Banco Demo" }),
		).toBeChecked();
		expect(main().getByLabelText("Otra fecha")).toHaveValue("2026-12-09");
		expect(main().getByLabelText("Comercio")).toHaveValue("Tienda Demo");
		expect(main().getByLabelText("Nota")).toHaveValue("Almuerzo");
		expect(save()).toHaveTextContent("Guardar cambios");
	});

	it("the type is shown but cannot be changed", async () => {
		await open();

		expect(main().queryByRole("group", { name: "Tipo" })).toBeNull();
		expect(main().queryByRole("radio", { name: "Ingreso" })).toBeNull();
		expect(main().getByText("Gasto")).toBeVisible();
		expect(main().getByText(/El tipo no se puede cambiar/)).toBeVisible();
	});

	it("a transfer arrives with its two accounts, whatever was used last", async () => {
		localStorage.setItem(
			LAST,
			JSON.stringify({ transfer: { from: "a1", to: "a2" } }),
		);
		movement = {
			...EXPENSE,
			type: "transfer",
			from_account: ref("a2", "Billetera Demo"),
			to_account: ref("a1", "Banco Demo"),
			category: null,
		};
		await open();

		expect(
			field("Cuenta de origen").getByRole("radio", { name: "Billetera Demo" }),
		).toBeChecked();
		expect(
			field("Cuenta de destino").getByRole("radio", { name: "Banco Demo" }),
		).toBeChecked();
		expect(main().queryByRole("group", { name: "Categoría" })).toBeNull();
		expect(save()).toHaveTextContent("Guardar cambios");
	});

	it("what I wrote survives coming back to the app", async () => {
		await open();
		fireEvent.change(amount(), { target: { value: "31.000" } });
		movement = { ...movement, amount_cents: 100 };
		const before = detailLoads;

		act(() => {
			document.dispatchEvent(new Event("visibilitychange"));
			window.dispatchEvent(new Event("visibilitychange"));
		});
		await settle();

		expect(detailLoads).toBeGreaterThan(before);
		expect(amount()).toHaveValue("31.000");
	});
});

describe("archived options", () => {
	it("S002 CL-20: the current archived category is marked, chosen and can be chosen again", async () => {
		movement = { ...EXPENSE, category: ref("c3", "Categoría Vieja") };
		await open();

		expect(options("Categoría")).toEqual([
			"Alimentación",
			"Transporte",
			"Categoría Vieja Archivada",
		]);
		const old = () =>
			field("Categoría").getByRole("radio", { name: /Categoría Vieja/ });
		expect(old()).toBeChecked();

		pick("Categoría", "Transporte");
		expect(old()).not.toBeChecked();
		pick("Categoría", /Categoría Vieja/);
		expect(old()).toBeChecked();

		fireEvent.click(save());
		await waitFor(() => expect(patches).toHaveLength(1));
		expect(patches[0].category_id).toBe("c3");
	});

	it("the current archived account too, and no other archived one", async () => {
		movement = { ...EXPENSE, from_account: ref("a3", "Cuenta Vieja Demo") };
		await open();

		expect(options("Cuenta")).toEqual([
			"Banco Demo",
			"Billetera Demo",
			"Cuenta Vieja Demo Archivada",
		]);
		expect(
			field("Cuenta").getByRole("radio", { name: /Cuenta Vieja Demo/ }),
		).toBeChecked();

		fireEvent.click(save());
		await waitFor(() => expect(patches).toHaveLength(1));
		expect(patches[0].from_account_id).toBe("a3");
	});
});

describe("save the correction", () => {
	it("sends the data, says what was saved and returns to the updated detail", async () => {
		respond = () =>
			corrected({
				amount_cents: 3_000_000,
				category: ref("c2", "Transporte"),
				merchant: null,
			});
		const router = await open();
		const before = { detail: detailLoads, history: historyLoads };
		fireEvent.change(amount(), { target: { value: "30000" } });
		pick("Categoría", "Transporte");
		pick("Cuenta", "Billetera Demo");
		pick("Fecha", "Ayer");
		fireEvent.change(main().getByLabelText("Comercio"), {
			target: { value: " " },
		});
		fireEvent.click(save());

		expect(
			await screen.findByText("Cambios guardados: $ 30.000 · Transporte"),
		).toBeVisible();
		// Sin el tipo: no se puede cambiar. `null` borra el comercio.
		expect(patches).toEqual([
			{
				amount_cents: 3_000_000,
				date: "2026-12-10",
				from_account_id: "a2",
				to_account_id: null,
				category_id: "c2",
				merchant: null,
				note: "Almuerzo",
			},
		]);
		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/movimientos/m1"),
		);
		await settle();
		expect(main().getByText("Transporte")).toBeVisible();
		expect(detailLoads).toBeGreaterThan(before.detail);
		expect(historyLoads).toBeGreaterThan(before.history);

		// «Atrás» no vuelve al formulario ya guardado.
		await act(() => router.navigate(-1));
		expect(router.state.location.pathname).toBe("/movimientos");
	});

	it("always sends it, even if nothing changed, and tells what the core says", async () => {
		respond = () => corrected({ changed: false });
		const router = await open();
		fireEvent.click(save());

		expect(
			await screen.findByText("No hubo cambios: el movimiento sigue igual."),
		).toBeVisible();
		expect(patches).toHaveLength(1);
		expect(patches[0]).toMatchObject({
			amount_cents: 2_500_050,
			date: "2026-12-09",
			merchant: "Tienda Demo",
		});
		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/movimientos/m1"),
		);
	});

	it("shows the balance warnings", async () => {
		respond = () =>
			corrected({
				warnings: [
					{
						code: "negative_balance",
						account: ref("a1", "Banco Demo"),
						balance_cents: -500_000,
						message: "«Banco Demo» quedó con saldo negativo.",
					},
				],
			});
		await open();
		fireEvent.click(save());

		expect(
			await screen.findByText(
				"«Banco Demo» quedó con saldo negativo. Saldo: -$ 5.000",
			),
		).toBeVisible();
	});

	it("a double tap sends one correction", async () => {
		respond = async () => {
			await delay(30);
			return corrected();
		};
		await open();
		fireEvent.click(save());
		fireEvent.click(save());
		await settle();
		await settle();

		expect(patches).toHaveLength(1);
	});

	it("does not change the accounts remembered for new movements", async () => {
		const remembered = JSON.stringify({ expense: "a1" });
		localStorage.setItem(LAST, remembered);
		await open();
		pick("Cuenta", "Billetera Demo");
		fireEvent.click(save());
		await screen.findByText(/^Cambios guardados/);

		expect(localStorage.getItem(LAST)).toBe(remembered);
	});

	it("opened from its address, it also ends in the detail", async () => {
		const router = await openDirectly();
		fireEvent.click(save());

		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/movimientos/m1"),
		);
	});
});

describe("when it is not saved", () => {
	it("an invalid amount is not sent", async () => {
		await open();
		fireEvent.change(amount(), { target: { value: "" } });
		fireEvent.click(save());
		await settle();

		expect(main().getByText("Escribe un monto.")).toBeVisible();
		expect(patches).toEqual([]);
	});

	it("a transfer to the same account is not sent, even if it is archived", async () => {
		accounts = [account("a3", "Cuenta Vieja Demo", true), accounts[0]];
		movement = {
			...EXPENSE,
			type: "transfer",
			from_account: ref("a3", "Cuenta Vieja Demo"),
			to_account: ref("a1", "Banco Demo"),
			category: null,
		};
		await open();
		pick("Cuenta de origen", "Banco Demo");

		expect(
			main().getByText(
				"La cuenta de destino debe ser distinta de la de origen.",
			),
		).toBeVisible();
		expect(save()).toBeDisabled();
	});

	it("a rejection keeps what I wrote and appears next to its field", async () => {
		respond = () => rejected(422, "date", "Mensaje sobre la fecha.");
		const router = await open();
		fireEvent.change(amount(), { target: { value: "31.000" } });
		fireEvent.click(save());

		expect(
			await field("Fecha").findByText("Mensaje sobre la fecha."),
		).toBeVisible();
		expect(amount()).toHaveValue("31.000");
		expect(router.state.location.pathname).toBe("/movimientos/m1/corregir");
	});

	it("without an answer it says that it does not know if it was saved", async () => {
		respond = () => HttpResponse.error();
		await open();
		fireEvent.click(save());

		expect(await main().findByText(UNKNOWN)).toBeVisible();
		expect(main().getByRole("link", { name: "Ver movimientos" })).toBeVisible();
		expect(patches).toHaveLength(1);
	});

	it("if I left while it was saving, I still learn that it failed", async () => {
		respond = async () => {
			await delay(80);
			return rejected(409, null, "El movimiento está anulado.");
		};
		const router = await open();
		fireEvent.click(save());
		await act(() => router.navigate("/cuentas"));

		expect(
			await screen.findByText(
				"No se guardó la corrección: El movimiento está anulado.",
			),
		).toBeVisible();
		expect(router.state.location.pathname).toBe("/cuentas");
	});
});

describe("what cannot be corrected", () => {
	it.each([
		["an adjustment", { type: "adjustment", category: null } as const],
		["a voided one", { voided: true } as const],
	])(
		"S002 CL-19: %s has no form, even from its address",
		async (_, changes) => {
			movement = { ...EXPENSE, ...changes };
			await openDirectly();

			expect(
				main().getByText("Este movimiento no se puede corregir."),
			).toBeVisible();
			expect(
				main().getByRole("link", { name: "Ver el movimiento" }),
			).toHaveAttribute("href", "/movimientos/m1");
			expect(main().queryByLabelText("Monto")).toBeNull();
		},
	);

	it("one that does not exist leads back to the list", async () => {
		server.use(
			http.get(`${BASE_URL}/api/v1/movements/m1`, () =>
				rejected(404, null, "No se encontró el recurso."),
			),
		);
		await openDirectly();

		expect(main().getByText("No encontramos este movimiento.")).toBeVisible();
	});
});
