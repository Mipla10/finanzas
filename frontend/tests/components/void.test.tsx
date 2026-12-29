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
} from "vitest";
import type { MovementOut, VoidRequest, WarningOut } from "@/api/types";
import { App } from "@/app/App";
import { routes } from "@/app/routes";
import { homeHandlers } from "../support/home-handlers";

const BASE_URL = "http://api.test";
const server = setupServer();

let movement: MovementOut;
let sent: VoidRequest[];
let respond: (body: VoidRequest) => Response | Promise<Response>;

function voided(body: VoidRequest, warnings: WarningOut[] = []) {
	movement = {
		...movement,
		voided: true,
		voided_at: "2026-12-11T09:30:00-05:00",
		void_reason: body.reason ?? null,
	};
	return HttpResponse.json({ movement, warnings });
}
const rejected = (message: string) =>
	HttpResponse.json(
		{ error: { type: "conflict", field: null, message, details: [] } },
		{ status: 409 },
	);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	localStorage.setItem("finanzas.v1.password", "demo-password-1234");
	movement = {
		id: "m1",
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
		created_at: "2026-12-10T13:05:00-05:00",
	};
	sent = [];
	respond = (body) => voided(body);
	server.use(
		http.get(`${BASE_URL}/api/v1/health`, () =>
			HttpResponse.json({ status: "ok" }),
		),
		http.get(`${BASE_URL}/api/v1/merchants`, () =>
			HttpResponse.json({ items: [] }),
		),
		http.get(`${BASE_URL}/api/v1/movements/m1`, () =>
			HttpResponse.json(movement),
		),
		http.get(`${BASE_URL}/api/v1/movements/m1/history`, () =>
			HttpResponse.json({
				movement_id: "m1",
				versions: [],
				voided: movement.voided_at && {
					at: movement.voided_at,
					reason: movement.void_reason,
				},
			}),
		),
		http.post(`${BASE_URL}/api/v1/movements/m1/void`, async ({ request }) => {
			const body = (await request.json()) as VoidRequest;
			sent.push(body);
			return respond(body);
		}),
		...homeHandlers(BASE_URL),
	);
});
afterEach(() => {
	server.resetHandlers();
	localStorage.clear();
});
afterAll(() => server.close());

const settle = () =>
	act(() => new Promise((resolve) => setTimeout(resolve, 60)));
const dialog = () => within(screen.getByRole("dialog"));
const reason = () => dialog().getByLabelText("Motivo (opcional)");
const confirm = () =>
	dialog().getByRole("button", { name: /^(Anular|Anulando|conectando)/ });
const trigger = () => screen.queryByRole("button", { name: "Anular" });

async function openScreen() {
	const router = createMemoryRouter(routes, {
		initialEntries: ["/movimientos/m1"],
	});
	render(<App apiUrl={BASE_URL} router={router} />);
	await screen.findByRole("region", { name: "Historial" });
	await settle();
}
async function openDialog() {
	await openScreen();
	fireEvent.click(trigger() as HTMLElement);
	await screen.findByRole("dialog");
}

describe("void a movement", () => {
	it("asks for confirmation and explains that it is final", async () => {
		await openDialog();

		expect(dialog().getByText("¿Anular este movimiento?")).toBeVisible();
		expect(dialog().getByText(/Es definitivo/)).toBeVisible();
		expect(sent).toEqual([]);

		fireEvent.click(dialog().getByRole("button", { name: "Cancelar" }));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(sent).toEqual([]);
		expect(trigger()).toBeVisible();
	});

	it("the reason is optional", async () => {
		await openDialog();
		fireEvent.click(confirm());

		expect(await screen.findByText("Movimiento anulado")).toBeVisible();
		expect(sent).toEqual([{ reason: null }]);
	});

	it("sends the reason, and the screen then shows it voided and offers nothing", async () => {
		await openDialog();
		fireEvent.change(reason(), { target: { value: " Registrado dos veces " } });
		fireEvent.click(confirm());

		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(sent).toEqual([{ reason: "Registrado dos veces" }]);
		expect(await screen.findByText("Anulado")).toBeVisible();
		expect(screen.getByText("Registrado dos veces")).toBeVisible();
		expect(trigger()).toBeNull();
		expect(screen.queryByRole("link", { name: "Corregir" })).toBeNull();
	});

	it("shows the balance warnings", async () => {
		respond = (body) =>
			voided(body, [
				{
					code: "negative_balance",
					account: { id: "a1", name: "Banco Demo" },
					balance_cents: -500_000,
					message: "La cuenta Banco Demo quedó con saldo negativo.",
				},
			]);
		await openDialog();
		fireEvent.click(confirm());

		expect(
			await screen.findByText(
				"La cuenta Banco Demo quedó con saldo negativo. Saldo: -$ 5.000",
			),
		).toBeVisible();
	});

	it("an adjustment can be voided too", async () => {
		movement = {
			...movement,
			type: "adjustment",
			category: null,
			adjustment_direction: "in",
		};
		await openDialog();
		fireEvent.click(confirm());

		expect(await screen.findByText("Movimiento anulado")).toBeVisible();
	});

	it("there is no way to delete a movement", async () => {
		await openDialog();

		expect(
			screen.queryAllByRole("button", {
				name: /borrar|eliminar/i,
				hidden: true,
			}),
		).toEqual([]);
	});
});

describe("when it is not voided", () => {
	it("a double tap sends one, and it cannot be closed meanwhile", async () => {
		respond = async (body) => {
			await delay(40);
			return voided(body);
		};
		await openDialog();
		fireEvent.click(confirm());
		fireEvent.click(confirm());
		expect(
			await dialog().findByRole("button", { name: "Anulando…" }),
		).toBeDisabled();
		fireEvent.keyDown(reason(), { key: "Escape" });
		expect(screen.getByRole("dialog")).toBeVisible();

		await screen.findByText("Movimiento anulado");
		expect(sent).toHaveLength(1);
	});

	it("shows the core's rejection and keeps the reason", async () => {
		respond = () => rejected("Motivo del núcleo.");
		await openDialog();
		fireEvent.change(reason(), { target: { value: "Repetido" } });
		fireEvent.click(confirm());

		expect(await dialog().findByText("Motivo del núcleo.")).toBeVisible();
		expect(reason()).toHaveValue("Repetido");

		// Se puede volver a intentar.
		respond = (body) => voided(body);
		fireEvent.click(confirm());
		expect(await screen.findByText("Movimiento anulado")).toBeVisible();
	});

	it("without an answer it says so, and does not insist", async () => {
		respond = () => HttpResponse.error();
		await openDialog();
		fireEvent.click(confirm());

		expect(await dialog().findByText(/^No sabemos si se guardó/)).toBeVisible();
		await settle();
		expect(sent).toHaveLength(1);
	});

	it("without connection it does not send, and says why", async () => {
		await openDialog();
		act(() => {
			window.dispatchEvent(new Event("offline"));
		});

		expect(confirm()).toBeDisabled();
		expect(dialog().getByText(/^Sin conexión/)).toBeVisible();
	});
});
