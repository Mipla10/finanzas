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
import type { MovementOut, VersionOut, VoidedOut } from "@/api/types";
import { App } from "@/app/App";
import { routes } from "@/app/routes";
import { homeHandlers } from "../support/home-handlers";

const BASE_URL = "http://api.test";
const server = setupServer();
const ref = (name: string) => ({ id: name, name });

let movement: MovementOut;
let versions: VersionOut[];
let voided: VoidedOut | null;
let failure: { status: number; path: "detail" | "history" | "both" } | null;

const EXPENSE: MovementOut = {
	id: "m1",
	type: "expense",
	amount_cents: 2_500_000,
	date: "2026-12-10",
	from_account: ref("Banco Demo"),
	to_account: null,
	category: ref("Alimentación"),
	adjustment_direction: null,
	merchant: "Tienda Demo",
	note: "Almuerzo",
	voided: false,
	voided_at: null,
	void_reason: null,
	version: 1,
	created_at: "2026-12-10T13:05:00-05:00",
};

/** Una versión con los datos del movimiento, salvo lo que se cambie. */
const version = (
	number: number,
	created_at: string,
	changes: Partial<VersionOut> = {},
): VersionOut => ({
	version: number,
	created_at,
	changed_fields: [],
	amount_cents: movement.amount_cents,
	date: movement.date,
	from_account: movement.from_account,
	to_account: movement.to_account,
	category: movement.category,
	merchant: movement.merchant,
	note: movement.note,
	...changes,
});

function use(changes: Partial<MovementOut>) {
	movement = { ...EXPENSE, ...changes };
	versions = [version(1, movement.created_at)];
	voided = movement.voided_at
		? { at: movement.voided_at, reason: movement.void_reason }
		: null;
}

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(new Date("2026-12-11T15:00:00Z"));
	localStorage.setItem("finanzas.v1.password", "demo-password-1234");
	use({});
	failure = null;
	const answer = (path: "detail" | "history", body: () => object) => () =>
		failure && (failure.path === "both" || failure.path === path)
			? HttpResponse.json(
					{
						error: {
							type: failure.status === 404 ? "not_found" : "internal",
							field: null,
							message: "Mensaje del núcleo.",
							details: [],
						},
					},
					{ status: failure.status },
				)
			: HttpResponse.json(body());
	server.use(
		http.get(`${BASE_URL}/api/v1/health`, () =>
			HttpResponse.json({ status: "ok" }),
		),
		http.get(`${BASE_URL}/api/v1/merchants`, () =>
			HttpResponse.json({ items: [] }),
		),
		http.get(
			`${BASE_URL}/api/v1/movements/m1`,
			answer("detail", () => movement),
		),
		http.get(
			`${BASE_URL}/api/v1/movements/m1/history`,
			answer("history", () => ({ movement_id: "m1", versions, voided })),
		),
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
async function open(path = "/movimientos/m1") {
	const router = createMemoryRouter(routes, { initialEntries: [path] });
	render(<App apiUrl={BASE_URL} router={router} />);
	await screen.findByRole("main");
	await settle();
	await waitFor(() => expect(main().queryByText(/^Cargando/)).toBeNull());
	return router;
}
const region = (name: string) => within(main().getByRole("region", { name }));
const plain = (element: Element | null) =>
	element?.textContent?.replaceAll("\u00a0", " ");
const data = () =>
	region("Datos")
		.getAllByRole("term")
		.map((term) => [plain(term), plain(term.nextElementSibling)]);
/** Cada paso del historial: su título, su momento y sus renglones. */
const steps = () =>
	[
		...main()
			.getByRole("region", { name: "Historial" })
			.querySelectorAll("ol > li"),
	].map((step) =>
		[...step.querySelectorAll("h3, time, p")].map((line) => plain(line)),
	);
const correct = () => main().queryByRole("link", { name: "Corregir" });
const voidButton = () => main().queryByRole("button", { name: "Anular" });

describe("movement data", () => {
	it("an expense shows all its data and that it is in force", async () => {
		await open();

		expect(region("Monto").getByText("−$ 25.000")).toBeVisible();
		expect(data()).toEqual([
			["Tipo", "Gasto"],
			["Estado", "Vigente"],
			["Fecha", "ayer"],
			["Cuenta", "Banco Demo"],
			["Categoría", "Alimentación"],
			["Comercio", "Tienda Demo"],
			["Nota", "Almuerzo"],
			["Registrado", "ayer, 1:05 p. m."],
		]);
	});

	it("a transfer names origin and destination, and skips what it lacks", async () => {
		use({
			type: "transfer",
			to_account: ref("Efectivo Demo"),
			category: null,
			merchant: null,
			note: null,
		});
		await open();

		expect(region("Monto").getByText("$ 25.000")).toBeVisible();
		expect(data()).toEqual([
			["Tipo", "Transferencia"],
			["Estado", "Vigente"],
			["Fecha", "ayer"],
			["Origen", "Banco Demo"],
			["Destino", "Efectivo Demo"],
			["Registrado", "ayer, 1:05 p. m."],
		]);
	});

	it("an income shows the account that received it", async () => {
		use({
			type: "income",
			from_account: null,
			to_account: ref("Billetera Demo"),
			category: ref("Salario"),
		});
		await open();

		expect(region("Monto").getByText("+$ 25.000")).toBeVisible();
		expect(data()).toContainEqual(["Cuenta", "Billetera Demo"]);
	});

	it("a voided one says when and why", async () => {
		use({
			voided: true,
			voided_at: "2026-12-11T09:30:00-05:00",
			void_reason: "Registrado dos veces",
		});
		await open();

		expect(data()).toEqual(
			expect.arrayContaining([
				["Estado", "Anulado"],
				["Anulado el", "hoy, 9:30 a. m."],
				["Motivo", "Registrado dos veces"],
			]),
		);
		expect(region("Monto").getByText("−$ 25.000")).toHaveClass("line-through");
	});

	it("a voided one without a reason says so", async () => {
		use({ voided: true, voided_at: "2026-12-11T09:30:00-05:00" });
		await open();

		expect(data()).toContainEqual(["Motivo", "Sin motivo"]);
	});
});

describe("allowed actions", () => {
	it("a movement in force can be corrected and voided", async () => {
		const router = await open();

		expect(voidButton()).toBeVisible();
		fireEvent.click(correct() as HTMLElement);
		await settle();
		expect(router.state.location.pathname).toBe("/movimientos/m1/corregir");
	});

	it("S002 CL-19: an adjustment in force can be voided but not corrected", async () => {
		use({ type: "adjustment", category: null, adjustment_direction: "out" });
		await open();

		expect(region("Monto").getByText("−$ 25.000")).toBeVisible();
		expect(voidButton()).toBeVisible();
		expect(correct()).toBeNull();
	});

	it.each(["expense", "adjustment"] as const)(
		"S002 CL-19: a voided %s offers neither",
		async (type) => {
			use({ type, voided: true, voided_at: "2026-12-11T09:30:00-05:00" });
			await open();

			expect(data()).toContainEqual(["Estado", "Anulado"]);
			expect(correct()).toBeNull();
			expect(voidButton()).toBeNull();
		},
	);
});

describe("history", () => {
	it("a movement without changes only has its registration", async () => {
		await open();

		expect(steps()).toEqual([["Registro", "ayer, 1:05 p. m."]]);
	});

	it("goes in chronological order and tells before and after of each change", async () => {
		use({
			amount_cents: 3_000_000,
			date: "2026-12-10",
			category: ref("Transporte"),
			from_account: ref("Efectivo Demo"),
			merchant: "Tienda Demo",
			note: null,
			voided: true,
			voided_at: "2026-12-11T09:30:00-05:00",
			void_reason: "Registrado dos veces",
		});
		const first = {
			amount_cents: 2_500_000,
			date: "2026-12-09",
			category: ref("Alimentación"),
			from_account: ref("Banco Demo"),
			merchant: null,
			note: "Almuerzo",
		};
		versions = [
			version(1, "2026-12-10T13:05:00-05:00", first),
			version(2, "2026-12-10T18:00:00-05:00", {
				...first,
				amount_cents: 3_000_000,
				date: "2026-12-10",
				changed_fields: ["amount_cents", "date"],
			}),
			version(3, "2026-12-11T08:00:00-05:00", {
				changed_fields: ["from_account_id", "category_id", "merchant", "note"],
			}),
		];
		await open();

		expect(steps()).toEqual([
			["Registro", "ayer, 1:05 p. m."],
			[
				"Corrección",
				"ayer, 6:00 p. m.",
				"Monto: antes $ 25.000, ahora $ 30.000",
				"Fecha: antes mié. 9 dic., ahora ayer",
			],
			[
				"Corrección",
				"hoy, 8:00 a. m.",
				"Cuenta: antes Banco Demo, ahora Efectivo Demo",
				"Categoría: antes Alimentación, ahora Transporte",
				"Comercio: antes vacío, ahora Tienda Demo",
				"Nota: antes Almuerzo, ahora vacío",
			],
			["Anulación", "hoy, 9:30 a. m.", "Motivo: Registrado dos veces"],
		]);
	});

	it("in a transfer it says which of the two accounts changed", async () => {
		use({
			type: "transfer",
			to_account: ref("Efectivo Demo"),
			category: null,
		});
		versions = [
			version(1, "2026-12-10T13:05:00-05:00", {
				to_account: ref("Viajes Demo"),
			}),
			version(2, "2026-12-10T18:00:00-05:00", {
				changed_fields: ["to_account_id"],
			}),
		];
		await open();

		expect(steps()[1]).toContain(
			"Destino: antes Viajes Demo, ahora Efectivo Demo",
		);
	});
});

describe("when something fails", () => {
	it("a movement that does not exist leads back to the list", async () => {
		failure = { status: 404, path: "both" };
		await open();

		expect(main().getByText("No encontramos este movimiento.")).toBeVisible();
		expect(main().queryByRole("alert")).toBeNull();
		expect(
			main().getByRole("link", { name: "Ver mis movimientos" }),
		).toHaveAttribute("href", "/movimientos");
	});

	it("without its history it still shows the data, and I can retry", async () => {
		failure = { status: 500, path: "history" };
		await open();

		expect(data()).toContainEqual(["Cuenta", "Banco Demo"]);
		expect(main().getByRole("alert")).toHaveTextContent("Mensaje del núcleo.");
		expect(main().queryByRole("region", { name: "Historial" })).toBeNull();

		failure = null;
		fireEvent.click(main().getByRole("button", { name: "Reintentar" }));
		await settle();
		expect(steps()).toHaveLength(1);
	});
});
