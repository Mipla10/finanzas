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
import type { AccountCreate, AccountOut } from "@/api/types";
import { App } from "@/app/App";
import { routes } from "@/app/routes";
import { homeHandlers } from "../support/home-handlers";

const BASE_URL = "http://api.test";
const server = setupServer();

let accounts: AccountOut[];
/** Lo que se le pidió cambiar al núcleo: «POST /accounts», cuerpo. */
let sent: [string, unknown][];
let respond: (() => Response | Promise<Response>) | null;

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
const rejected = (field: string | null, message: string) => () =>
	HttpResponse.json(
		{ error: { type: "conflict", field, message, details: [] } },
		{ status: 409 },
	);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(new Date("2026-12-11T15:00:00Z"));
	localStorage.setItem("finanzas.v1.password", "demo-password-1234");
	accounts = [
		account("b1", "Banco Demo"),
		account("p1", "Viajes Demo", { type: "pocket", parent_id: "b1" }),
		account("w1", "Billetera Demo", { type: "digital_wallet" }),
		account("b2", "Banco Viejo Demo", { archived: true }),
		account("w2", "Billetera Vieja Demo", {
			type: "digital_wallet",
			archived: true,
		}),
	];
	sent = [];
	respond = null;
	const change = (id: string, changes: Partial<AccountOut>) => {
		accounts = accounts.map((item) =>
			item.id === id ? { ...item, ...changes } : item,
		);
		return HttpResponse.json(accounts.find((item) => item.id === id));
	};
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
			HttpResponse.json({ items: accounts }),
		),
		http.get(`${BASE_URL}/api/v1/balances`, () =>
			HttpResponse.json({
				accounts: accounts
					.filter(({ archived }) => !archived)
					.map((item) => ({ ...item, balance_cents: 0 })),
				groups: [],
				total_cents: 0,
			}),
		),
		http.post(`${BASE_URL}/api/v1/accounts`, async ({ request }) => {
			const body = (await request.json()) as AccountCreate;
			sent.push(["create", body]);
			if (respond) {
				return respond();
			}
			const created = account("n1", body.name, { type: body.type });
			accounts = [...accounts, created];
			return HttpResponse.json(created, { status: 201 });
		}),
		http.patch(
			`${BASE_URL}/api/v1/accounts/:id`,
			async ({ request, params }) => {
				const body = (await request.json()) as { name: string };
				sent.push([`rename ${params.id}`, body]);
				return respond?.() ?? change(String(params.id), body);
			},
		),
		http.post(`${BASE_URL}/api/v1/accounts/:id/:action`, ({ params }) => {
			sent.push([`${params.action} ${params.id}`, null]);
			return (
				respond?.() ??
				change(String(params.id), { archived: params.action === "archive" })
			);
		}),
		http.delete(`${BASE_URL}/api/v1/accounts/:id`, ({ params }) => {
			sent.push([`delete ${params.id}`, null]);
			if (respond) {
				return respond();
			}
			accounts = accounts.filter(({ id }) => id !== params.id);
			return new HttpResponse(null, { status: 204 });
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
const dialog = () => within(screen.getByRole("dialog"));
const group = (name: string) => within(main().getByRole("group", { name }));
const title = () => main().getByRole("heading", { level: 1 });
const type = (label: string, value: string) =>
	fireEvent.change(main().getByLabelText(label), { target: { value } });

async function open(path: string) {
	const router = createMemoryRouter(routes, { initialEntries: [path] });
	render(<App apiUrl={BASE_URL} router={router} />);
	await screen.findByRole("main");
	await settle();
	await waitFor(() => expect(main().queryByText(/^Cargando/)).toBeNull());
	return router;
}
async function openDialog(name: string) {
	fireEvent.click(main().getByRole("button", { name }));
	await screen.findByRole("dialog");
}
const press = (name: string) =>
	fireEvent.click(dialog().getByRole("button", { name }));
const dialogClosed = () =>
	waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

describe("create an account", () => {
	const create = () =>
		main().getByRole("button", { name: /^(Crear cuenta|Creando…)$/ });

	it("from Cuentas, with name, type, initial balance and today as start date", async () => {
		const router = await open("/cuentas");
		fireEvent.click(main().getByRole("link", { name: "Crear una cuenta" }));
		await settle();
		expect(title()).toHaveTextContent("Nueva cuenta");

		type("Nombre", " Efectivo Demo ");
		fireEvent.click(group("Tipo").getByRole("radio", { name: "Efectivo" }));
		type("Saldo inicial", "50.000");
		fireEvent.click(create());

		expect(
			await screen.findByText("Cuenta creada: Efectivo Demo"),
		).toBeVisible();
		expect(sent).toEqual([
			[
				"create",
				{
					name: "Efectivo Demo",
					type: "cash",
					parent_id: null,
					initial_balance_cents: 5_000_000,
					start_date: "2026-12-11",
				},
			],
		]);
		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/cuentas"),
		);
		expect(await main().findByText("Efectivo Demo")).toBeVisible();
	});

	it("the initial balance can be negative, and the start date another day", async () => {
		await open("/cuentas/nueva");
		type("Nombre", "Banco Nuevo Demo");
		type("Saldo inicial", "5.000");
		fireEvent.click(main().getByRole("button", { name: "Cambiar signo" }));
		type("Otra fecha", "2026-11-01");
		fireEvent.click(create());

		await waitFor(() => expect(sent).toHaveLength(1));
		expect(sent[0][1]).toMatchObject({
			initial_balance_cents: -500_000,
			start_date: "2026-11-01",
		});
	});

	it("asks for the parent bank only for a pocket, among the active banks", async () => {
		await open("/cuentas/nueva");
		expect(
			main().queryByRole("group", { name: "Banco del bolsillo" }),
		).toBeNull();

		fireEvent.click(group("Tipo").getByRole("radio", { name: "Bolsillo" }));
		const banks = group("Banco del bolsillo").getAllByRole("radio");
		expect(banks.map((bank) => bank.closest("label")?.textContent)).toEqual([
			"Banco Demo",
		]);

		type("Nombre", "Ahorro Demo");
		type("Saldo inicial", "0");
		fireEvent.click(create());
		expect(await main().findByText("Elige un banco.")).toBeVisible();
		expect(sent).toEqual([]);

		fireEvent.click(banks[0]);
		fireEvent.click(create());
		await waitFor(() => expect(sent).toHaveLength(1));
		expect(sent[0][1]).toMatchObject({ type: "pocket", parent_id: "b1" });
	});

	it("a bank chosen before changing the type is not sent", async () => {
		await open("/cuentas/nueva");
		fireEvent.click(group("Tipo").getByRole("radio", { name: "Bolsillo" }));
		fireEvent.click(
			group("Banco del bolsillo").getByRole("radio", { name: "Banco Demo" }),
		);
		fireEvent.click(group("Tipo").getByRole("radio", { name: "Efectivo" }));
		type("Nombre", "Efectivo Demo");
		type("Saldo inicial", "0");
		fireEvent.click(create());

		await waitFor(() => expect(sent).toHaveLength(1));
		expect(sent[0][1]).toMatchObject({ type: "cash", parent_id: null });
	});

	it("says what is missing without sending anything", async () => {
		await open("/cuentas/nueva");
		fireEvent.click(create());

		expect(await main().findByText("Escribe un nombre.")).toBeVisible();
		expect(main().getByText("Escribe un monto.")).toBeVisible();
		expect(sent).toEqual([]);
	});

	it("shows the core's rejection next to its field and keeps what I wrote", async () => {
		respond = rejected("name", "Ya tienes una cuenta con ese nombre.");
		await open("/cuentas/nueva");
		type("Nombre", "Banco Demo");
		type("Saldo inicial", "0");
		fireEvent.click(create());

		expect(
			await main().findByText("Ya tienes una cuenta con ese nombre."),
		).toBeVisible();
		expect(main().getByLabelText("Nombre")).toHaveValue("Banco Demo");
		expect(main().getByLabelText("Nombre")).toBeInvalid();
	});

	it("a double tap creates one", async () => {
		respond = async () => {
			await delay(40);
			return HttpResponse.json(account("n1", "Banco Nuevo Demo"), {
				status: 201,
			});
		};
		await open("/cuentas/nueva");
		type("Nombre", "Banco Nuevo Demo");
		type("Saldo inicial", "0");
		fireEvent.click(create());
		fireEvent.click(create());
		await screen.findByText(/^Cuenta creada/);

		expect(sent).toHaveLength(1);
	});

	it("without an answer it sends me to check my accounts, not my movements", async () => {
		respond = () => HttpResponse.error();
		await open("/cuentas/nueva");
		type("Nombre", "Banco Nuevo Demo");
		type("Saldo inicial", "0");
		fireEvent.click(create());

		expect(
			await main().findByText(
				"No sabemos si se guardó. Revisa tus cuentas antes de volver a intentarlo.",
			),
		).toBeVisible();
		expect(main().getByRole("link", { name: "Ver cuentas" })).toHaveAttribute(
			"href",
			"/cuentas",
		);
	});
});

describe("change an account", () => {
	it("renames it, with the current name already written", async () => {
		await open("/cuentas/w1");
		await openDialog("Renombrar");
		expect(dialog().getByLabelText("Nombre")).toHaveValue("Billetera Demo");
		fireEvent.change(dialog().getByLabelText("Nombre"), {
			target: { value: "Billetera Nueva Demo" },
		});
		press("Guardar");

		await dialogClosed();
		expect(sent).toEqual([["rename w1", { name: "Billetera Nueva Demo" }]]);
		await waitFor(() =>
			expect(title()).toHaveTextContent("Billetera Nueva Demo"),
		);
	});

	it("an empty name is not sent", async () => {
		await open("/cuentas/w1");
		await openDialog("Renombrar");
		fireEvent.change(dialog().getByLabelText("Nombre"), {
			target: { value: "  " },
		});
		press("Guardar");

		expect(dialog().getByText("Escribe un nombre.")).toBeVisible();
		expect(sent).toEqual([]);
	});

	it("the initial balance and date cannot be edited: it offers an adjustment", async () => {
		await open("/cuentas/w1");

		expect(
			main().getByText(
				/saldo inicial y la fecha de inicio no se pueden cambiar/,
			),
		).toHaveTextContent("Ajustar");
		expect(main().getByRole("button", { name: "Ajustar" })).toBeVisible();
		await openDialog("Renombrar");
		expect(dialog().getAllByRole("textbox")).toHaveLength(1);
	});

	it("archives it and offers to unarchive it", async () => {
		await open("/cuentas/w1");
		await openDialog("Archivar");
		press("Archivar");

		await dialogClosed();
		expect(sent).toEqual([["archive w1", null]]);
		expect(await main().findByText("Archivada")).toBeVisible();
		expect(main().queryByRole("button", { name: "Ajustar" })).toBeNull();

		await openDialog("Desarchivar");
		press("Desarchivar");
		await dialogClosed();
		expect(sent[1]).toEqual(["unarchive w1", null]);
		expect(await main().findByText("Activa")).toBeVisible();
	});

	it("S002 CL-23: shows which pockets have to be archived first", async () => {
		const message = "Primero archiva sus bolsillos activos: Viajes Demo.";
		respond = rejected(null, message);
		await open("/cuentas/b1");
		await openDialog("Archivar");
		press("Archivar");

		expect(await dialog().findByText(message)).toBeVisible();
		press("Cancelar");
		await dialogClosed();
		expect(main().getByText("Activa")).toBeVisible();
	});

	it("deletes it after confirming, and returns to the accounts", async () => {
		const router = await open("/cuentas/w1");
		await openDialog("Borrar");
		expect(dialog().getByText(/Es definitivo/)).toBeVisible();
		expect(sent).toEqual([]);
		press("Borrar");

		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/cuentas"),
		);
		expect(sent).toEqual([["delete w1", null]]);
		expect(screen.getByText("Cuenta borrada: Billetera Demo")).toBeVisible();
		await settle();
		expect(main().queryByText("Billetera Demo")).toBeNull();
	});

	it("shows why a used account cannot be deleted", async () => {
		const message = "La cuenta ya se usó: archívala en vez de borrarla.";
		respond = rejected(null, message);
		const router = await open("/cuentas/w1");
		await openDialog("Borrar");
		press("Borrar");

		expect(await dialog().findByText(message)).toBeVisible();
		expect(router.state.location.pathname).toBe("/cuentas/w1");
	});
});

describe("archived accounts", () => {
	const row = (name: string) =>
		within(main().getByText(name).closest("li") as HTMLElement);

	it("are listed apart, from Cuentas", async () => {
		await open("/cuentas");
		fireEvent.click(main().getByRole("link", { name: "Cuentas archivadas" }));
		await settle();

		expect(title()).toHaveTextContent("Cuentas archivadas");
		expect(main().getByText("Banco Viejo Demo")).toBeVisible();
		expect(main().getByText("Billetera Vieja Demo")).toBeVisible();
		expect(main().queryByText("Banco Demo")).toBeNull();
	});

	it("can be unarchived and deleted there", async () => {
		await open("/cuentas/archivadas");
		fireEvent.click(
			row("Banco Viejo Demo").getByRole("button", { name: "Desarchivar" }),
		);
		press("Desarchivar");
		await waitFor(() =>
			expect(main().queryByText("Banco Viejo Demo")).toBeNull(),
		);

		fireEvent.click(
			row("Billetera Vieja Demo").getByRole("button", { name: "Borrar" }),
		);
		press("Borrar");
		await dialogClosed();
		expect(
			await main().findByText("No tienes cuentas archivadas."),
		).toBeVisible();
		expect(sent.map(([what]) => what)).toEqual(["unarchive b2", "delete w2"]);
	});
});
