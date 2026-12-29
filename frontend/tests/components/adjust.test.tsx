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
import type { AdjustmentOut, MovementOut } from "@/api/types";
import { App } from "@/app/App";
import { routes } from "@/app/routes";

const BASE_URL = "http://api.test";
const server = setupServer();

let balance: number;
let sent: { path: string; body: unknown }[];
let balanceLoads: number;
let movementLoads: number;
let respond: () => Response | Promise<Response>;

const ACCOUNTS = [
	{ id: "b1", name: "Banco Demo", type: "bank", parent_id: null },
	{ id: "p1", name: "Viajes Demo", type: "pocket", parent_id: "b1" },
	{ id: "b2", name: "Banco Solo Demo", type: "bank", parent_id: null },
].map((account) => ({
	...account,
	initial_balance_cents: 0,
	start_date: "2026-01-01",
	archived: false,
	created_at: "2026-01-01T10:00:00-05:00",
}));

function adjusted(changes: Partial<MovementOut> = {}): AdjustmentOut {
	return {
		status: "adjusted",
		movement: {
			id: "m9",
			type: "adjustment",
			// No es la resta de lo que se ve: la web debe mostrar lo del núcleo.
			amount_cents: 1_234_500,
			date: "2026-12-11",
			from_account: null,
			to_account: { id: "b1", name: "Banco Demo" },
			category: null,
			adjustment_direction: "in",
			merchant: null,
			note: null,
			voided: false,
			voided_at: null,
			void_reason: null,
			version: 1,
			created_at: "2026-12-11T10:00:00-05:00",
			...changes,
		},
		warnings: [],
	};
}
const created = (body: AdjustmentOut) => () =>
	HttpResponse.json(body, { status: 201 });
const rejected = (field: string | null, message: string) => () =>
	HttpResponse.json(
		{ error: { type: "validation_error", field, message, details: [] } },
		{ status: 422 },
	);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	balance = 170_000_050;
	sent = [];
	balanceLoads = 0;
	movementLoads = 0;
	respond = created(adjusted());
	server.use(
		http.get(`${BASE_URL}/api/v1/health`, () =>
			HttpResponse.json({ status: "ok" }),
		),
		http.get(`${BASE_URL}/api/v1/merchants`, () =>
			HttpResponse.json({ items: [] }),
		),
		http.get(`${BASE_URL}/api/v1/categories`, () =>
			HttpResponse.json({ items: [] }),
		),
		http.get(`${BASE_URL}/api/v1/accounts`, () =>
			HttpResponse.json({ items: ACCOUNTS }),
		),
		http.post(
			`${BASE_URL}/api/v1/session`,
			() => new HttpResponse(null, { status: 204 }),
		),
		http.get(`${BASE_URL}/api/v1/balances`, () => {
			balanceLoads += 1;
			return HttpResponse.json({
				accounts: ACCOUNTS.map((account) => ({
					...account,
					balance_cents: balance,
				})),
				groups: [],
				total_cents: 0,
			});
		}),
		http.get(`${BASE_URL}/api/v1/movements`, () => {
			movementLoads += 1;
			return HttpResponse.json({
				items: [],
				totals: {
					income_cents: 0,
					yield_cents: 0,
					expense_cents: 0,
					net_cents: 0,
				},
				page: { limit: 50, offset: 0, total_items: 0 },
			});
		}),
		http.post(
			`${BASE_URL}/api/v1/accounts/:id/adjustments`,
			async ({ request }) => {
				sent.push({
					path: new URL(request.url).pathname,
					body: await request.json(),
				});
				return respond();
			},
		),
	);
	localStorage.setItem("finanzas.v1.hasSession", "1");
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
	server.resetHandlers();
	localStorage.clear();
	vi.restoreAllMocks();
});
afterAll(() => server.close());

const settle = () =>
	act(() => new Promise((resolve) => setTimeout(resolve, 60)));
const dialog = () => within(screen.getByRole("dialog"));
const field = () => dialog().getByLabelText("Saldo real");
const confirm = () => dialog().getByRole("button", { name: "Ajustar" });
const text = () =>
	screen.getByRole("dialog").textContent?.replaceAll("\u00a0", " ") ?? "";
const write = (value: string) =>
	fireEvent.change(field(), { target: { value } });

async function openAdjust(id = "b1") {
	const router = createMemoryRouter(routes, {
		initialEntries: [`/cuentas/${id}`],
	});
	render(<App apiUrl={BASE_URL} router={router} />);
	const button = await screen.findByRole("button", { name: "Ajustar" });
	await settle();
	fireEvent.click(button);
	await screen.findByRole("dialog");
	return router;
}

describe("adjust to the real balance", () => {
	it("shows the own balance as a reference and is ready to write", async () => {
		await openAdjust();

		expect(text()).toContain("$ 1.700.000,50");
		expect(field()).toHaveFocus();
	});

	it("S002 CL-21: in a bank with pockets it clarifies that only its own balance counts", async () => {
		await openAdjust("b1");
		expect(dialog().getByText(/sin sus bolsillos/)).toBeVisible();
	});

	it.each(["b2", "p1"])(
		"says nothing about pockets where there are none (%s)",
		async (id) => {
			await openAdjust(id);
			expect(dialog().queryByText(/bolsillos/)).toBeNull();
		},
	);

	it("shows no difference before confirming, only what the core has and what I write", async () => {
		await openAdjust();
		write("1.500.000");
		await settle();

		expect(text().match(/\$ [\d.,]+/g)).toEqual([
			"$ 1.700.000,50",
			"$ 1.500.000",
		]);
		expect(sent).toEqual([]);
	});

	it("sends the real balance and shows the adjustment that the core made", async () => {
		await openAdjust();
		write("1.500.000");
		const loadsBefore = [balanceLoads, movementLoads];
		fireEvent.click(confirm());

		expect(
			await dialog().findByText("Ajuste creado: entrada de $ 12.345."),
		).toBeVisible();
		expect(sent).toEqual([
			{
				path: "/api/v1/accounts/b1/adjustments",
				body: { real_balance_cents: 150_000_000 },
			},
		]);
		// El saldo y la lista de atrás se vuelven a pedir.
		await settle();
		expect([balanceLoads, movementLoads]).toEqual(
			loadsBefore.map((loads) => loads + 1),
		);

		fireEvent.click(dialog().getByRole("button", { name: "Listo" }));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	});

	it("accepts a negative balance with «±» and shows an outgoing one with its warning", async () => {
		const answer = adjusted({ adjustment_direction: "out" });
		respond = created({
			...answer,
			warnings: [
				{
					code: "negative_balance",
					account: { id: "b1", name: "Banco Demo" },
					balance_cents: -500_000,
					message: "Banco Demo quedó con saldo negativo.",
				},
			],
		} as AdjustmentOut);
		await openAdjust();
		write("5.000");
		fireEvent.click(dialog().getByRole("button", { name: "Cambiar signo" }));
		fireEvent.click(confirm());

		expect(
			await dialog().findByText("Ajuste creado: salida de $ 12.345."),
		).toBeVisible();
		expect(sent[0].body).toEqual({ real_balance_cents: -500_000 });
		expect(
			dialog().getByText(
				"Banco Demo quedó con saldo negativo. Saldo: -$ 5.000",
			),
		).toBeVisible();
	});

	it("zero is a valid real balance", async () => {
		await openAdjust();
		write("0");
		fireEvent.click(confirm());

		await dialog().findByText(/^Ajuste creado/);
		expect(sent[0].body).toEqual({ real_balance_cents: 0 });
	});

	it("S002 CL-22: if it already matches, says so with the core's balance", async () => {
		respond = () =>
			HttpResponse.json({
				status: "already_balanced",
				movement: null,
				balance_cents: 7_700,
				warnings: [],
			});
		await openAdjust();
		write("1.700.000,50");
		fireEvent.click(confirm());

		expect(
			await dialog().findByText(
				"La cuenta ya cuadra: su saldo es $ 77. No se creó ningún ajuste.",
			),
		).toBeVisible();
	});

	it("without a valid amount it sends nothing and says why", async () => {
		await openAdjust();
		fireEvent.click(confirm());
		expect(dialog().getByRole("alert")).toHaveTextContent("Escribe un monto.");

		write("25.5");
		fireEvent.click(confirm());
		await settle();
		expect(sent).toEqual([]);
		expect(field()).toHaveFocus();
	});

	it("a double tap sends one", async () => {
		await openAdjust();
		write("1.000");
		const form = field().closest("form") as HTMLFormElement;
		fireEvent.submit(form);
		fireEvent.submit(form);

		await dialog().findByText(/^Ajuste creado/);
		expect(sent).toHaveLength(1);
	});

	it("while saving it cannot be closed, so the result is not lost", async () => {
		let release = () => {};
		respond = () =>
			new Promise((resolve) => {
				release = () => resolve(created(adjusted())());
			});
		await openAdjust();
		write("1.000");
		fireEvent.click(confirm());
		expect(
			await dialog().findByRole("button", { name: "Ajustando…" }),
		).toBeDisabled();
		await waitFor(() => expect(sent).toHaveLength(1));
		fireEvent.keyDown(field(), { key: "Escape" });
		expect(screen.getByRole("dialog")).toBeVisible();

		release();
		await dialog().findByText(/^Ajuste creado/);
	});

	it.each(["real_balance_cents", null])(
		"shows the core's rejection and keeps what I wrote (field %s)",
		async (name) => {
			respond = rejected(name, "Motivo del núcleo.");
			await openAdjust();
			write("1.000");
			fireEvent.click(confirm());

			expect(await dialog().findByText("Motivo del núcleo.")).toBeVisible();
			expect(field()).toHaveValue("1.000");
			// Se puede corregir y volver a intentar.
			respond = created(adjusted());
			write("2.000");
			await waitFor(() =>
				expect(dialog().queryByText("Motivo del núcleo.")).toBeNull(),
			);
			fireEvent.click(confirm());
			await dialog().findByText(/^Ajuste creado/);
		},
	);

	it("if the network is cut it says that it does not know, reloads, and does not insist", async () => {
		respond = () => HttpResponse.error();
		await openAdjust();
		write("1.000");
		const loadsBefore = movementLoads;
		fireEvent.click(confirm());

		expect(await dialog().findByText(/^No sabemos si se guardó/)).toBeVisible();
		expect(
			dialog().getByRole("link", { name: "Ver movimientos" }),
		).toHaveAttribute("href", "/movimientos");
		await settle();
		expect(sent).toHaveLength(1);
		expect(movementLoads).toBeGreaterThan(loadsBefore);
		expect(field()).toHaveValue("1.000");
	});

	it("without connection it lets me write but not send, and says why", async () => {
		await openAdjust();
		act(() => {
			window.dispatchEvent(new Event("offline"));
		});
		write("1.000");

		expect(confirm()).toBeDisabled();
		expect(dialog().getByText(/^Sin conexión/)).toBeVisible();
		expect(field()).toHaveValue("1.000");
	});

	it("an expired session asks for the password on top and keeps what I wrote", async () => {
		respond = () =>
			HttpResponse.json(
				{
					error: {
						type: "unauthorized",
						field: null,
						message: "No autorizado.",
						details: [],
					},
				},
				{ status: 401 },
			);
		await openAdjust();
		write("1.000");
		fireEvent.click(confirm());

		fireEvent.change(await screen.findByLabelText("Contraseña"), {
			target: { value: "demo-password-1234" },
		});
		respond = created(adjusted());
		fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
		await waitFor(() =>
			expect(screen.queryByLabelText("Contraseña")).toBeNull(),
		);
		await settle();
		expect(field()).toHaveValue("1.000");
	});

	it("opening it again starts empty", async () => {
		await openAdjust();
		write("1.000");
		fireEvent.click(dialog().getByRole("button", { name: "Cerrar" }));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		fireEvent.click(screen.getByRole("button", { name: "Ajustar" }));
		await screen.findByRole("dialog");

		expect(field()).toHaveValue("");
	});
});
