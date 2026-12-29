import { useQuery } from "@tanstack/react-query";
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
import { createBrowserRouter, type RouteObject } from "react-router";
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
	MovementCreate,
	MovementWithWarnings,
	WarningOut,
} from "@/api/types";
import { App } from "@/app/App";
import { routes } from "@/app/routes";
import { homeHandlers } from "../support/home-handlers";

const BASE_URL = "http://api.test";
const LAST = "finanzas.v1.lastAccounts";
const UNKNOWN =
	"No sabemos si se guardó. Revisa tus movimientos antes de volver a intentarlo.";
const NAMES: Record<string, string> = {
	a1: "Banco Demo",
	a2: "Billetera Demo",
	c1: "Alimentación",
	c2: "Salario Demo",
};
const server = setupServer();

let accountIds: string[];
let posts: MovementCreate[];
let respond: (body: MovementCreate) => Response | Promise<Response>;

const ref = (id?: string | null) => (id ? { id, name: NAMES[id] } : null);

function saved(body: MovementCreate, warnings: WarningOut[] = []) {
	const result: MovementWithWarnings = {
		movement: {
			id: "m1",
			type: body.type,
			amount_cents: body.amount_cents,
			date: body.date ?? "",
			from_account: ref(body.from_account_id),
			to_account: ref(body.to_account_id),
			category: ref(body.category_id),
			adjustment_direction: null,
			merchant: body.merchant ?? null,
			note: body.note ?? null,
			voided: false,
			voided_at: null,
			void_reason: null,
			version: 1,
			created_at: "2026-11-26T10:00:00-05:00",
		},
		warnings,
	};
	return HttpResponse.json(result, { status: 201 });
}

function rejected(field: string | null, message: string) {
	return HttpResponse.json(
		{ error: { type: "validation_error", field, message, details: [] } },
		{ status: 422 },
	);
}

function account(id: string): AccountOut {
	return {
		id,
		name: NAMES[id],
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
	accountIds = ["a1", "a2"];
	posts = [];
	respond = (body) => saved(body);
	server.use(
		...homeHandlers(BASE_URL),
		http.get(`${BASE_URL}/api/v1/health`, () =>
			HttpResponse.json({ status: "ok" }),
		),
		http.get(`${BASE_URL}/api/v1/merchants`, () =>
			HttpResponse.json({ items: [] }),
		),
		http.get(`${BASE_URL}/api/v1/accounts`, () =>
			HttpResponse.json({ items: accountIds.map(account) }),
		),
		http.get(`${BASE_URL}/api/v1/categories/usage`, ({ request }) => {
			const kind = new URL(request.url).searchParams.get("kind");
			const id = kind === "expense" ? "c1" : "c2";
			return HttpResponse.json({
				items: [{ id, name: NAMES[id], kind, uses_last_90_days: 0 }],
			});
		}),
		http.post(`${BASE_URL}/api/v1/movements`, async ({ request }) => {
			const body = (await request.json()) as MovementCreate;
			posts.push(body);
			return respond(body);
		}),
	);
	localStorage.clear();
	localStorage.setItem("finanzas.v1.password", "demo-password-1234");
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
	vi.useRealTimers();
	server.resetHandlers();
	vi.restoreAllMocks();
});
afterAll(() => server.close());

const settle = () =>
	act(() => new Promise((resolve) => setTimeout(resolve, 40)));
const sheet = () => screen.queryByRole("dialog", { name: "Registrar" });
const save = () =>
	screen.getByRole<HTMLButtonElement>("button", {
		name: /^(Guardar|Transferir|Guardando|conectando)/,
	});
const amount = () => screen.getByLabelText("Monto");
const field = (name: string) => within(screen.getByRole("group", { name }));
const heading = (name: string) =>
	screen.findByRole("heading", { level: 1, name });
const write = (text: string) =>
	fireEvent.change(amount(), { target: { value: text } });
const pick = (group: string, name: string) =>
	fireEvent.click(field(group).getByRole("radio", { name }));

async function openApp(path = "/", appRoutes: RouteObject[] = routes) {
	window.history.pushState(null, "", path);
	render(<App apiUrl={BASE_URL} router={createBrowserRouter(appRoutes)} />);
	await screen.findByRole("navigation");
	await settle();
}

async function openSheet() {
	fireEvent.click(screen.getByRole("button", { name: "Registrar movimiento" }));
	await waitFor(() =>
		expect(window.history.state?.usr?.registerSheet).toBe(true),
	);
	await screen.findByRole("group", { name: "Cuenta" });
	await settle();
}

/** Un gasto listo para guardar. */
async function fillExpense(path = "/", appRoutes?: RouteObject[]) {
	await openApp(path, appRoutes);
	await openSheet();
	write("25000");
	pick("Categoría", "Alimentación");
}

const loads: string[] = [];
function Probe({ name }: { name: string }) {
	useQuery({
		queryKey: [name, "probe"],
		queryFn: () => {
			loads.push(name);
			return name;
		},
	});
	return null;
}

describe("save a movement", () => {
	it("sends the expense, confirms it and returns to the screen I came from", async () => {
		await fillExpense("/cuentas");
		fireEvent.click(save());

		expect(
			await screen.findByText("Gasto guardado: $ 25.000 · Alimentación"),
		).toBeVisible();
		await waitFor(() => expect(sheet()).toBeNull());
		await heading("Cuentas");
		expect(posts).toEqual([
			{
				type: "expense",
				amount_cents: 2_500_000,
				date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
				from_account_id: "a1",
				to_account_id: null,
				category_id: "c1",
				merchant: null,
				note: null,
			},
		]);
	});

	it("sends merchant and note without extra spaces", async () => {
		await fillExpense();
		fireEvent.change(screen.getByLabelText("Comercio"), {
			target: { value: " Tienda Demo " },
		});
		fireEvent.change(screen.getByLabelText("Nota"), {
			target: { value: " Con amigos " },
		});
		fireEvent.click(save());

		await waitFor(() => expect(posts).toHaveLength(1));
		expect(posts[0]).toMatchObject({
			merchant: "Tienda Demo",
			note: "Con amigos",
		});
		await settle();
	});

	it.each([
		[
			"Ingreso",
			{ from_account_id: null, to_account_id: "a1", category_id: "c2" },
			"Ingreso guardado: $ 25.000 · Salario Demo",
		],
		[
			"Transferencia",
			{ from_account_id: "a1", to_account_id: "a2", category_id: null },
			"Transferencia guardada: $ 25.000 · Banco Demo → Billetera Demo",
		],
		[
			"Rendimiento",
			{ from_account_id: null, to_account_id: "a1", category_id: null },
			"Rendimiento guardado: $ 25.000 · Banco Demo",
		],
	])("%s: sends only what the type admits", async (type, body, message) => {
		// Elegir primero una categoría de gasto: no debe colarse en otro tipo.
		await fillExpense();
		pick("Tipo", type);
		if (type === "Ingreso") {
			await field("Categoría").findByRole("radio", { name: "Salario Demo" });
			pick("Categoría", "Salario Demo");
		}
		fireEvent.click(save());

		expect(await screen.findByText(message)).toBeVisible();
		expect(posts).toHaveLength(1);
		expect(posts[0]).toMatchObject(body);
	});

	it("S002 CL-8: two quick taps create a single movement", async () => {
		await fillExpense();
		const button = save();
		act(() => {
			button.click();
			button.click();
		});
		await screen.findByText(/^Gasto guardado/);
		fireEvent.click(button);
		await settle();

		expect(posts).toHaveLength(1);
	});

	it("shows that it is saving and does not let me send it again meanwhile", async () => {
		let finish = () => {};
		respond = async (body) => {
			await new Promise<void>((resolve) => {
				finish = resolve;
			});
			return saved(body);
		};
		await fillExpense();
		fireEvent.click(save());

		await waitFor(() => expect(save()).toHaveTextContent("Guardando…"));
		expect(save()).toBeDisabled();

		await waitFor(() => expect(posts).toHaveLength(1));
		finish();
		await screen.findByText(/^Gasto guardado/);
	});

	it("S002 CL-9: if the network drops after sending, it says so, does not retry and keeps what I wrote", async () => {
		respond = () => HttpResponse.error();
		await fillExpense();
		fireEvent.click(save());

		const alert = await screen.findByText(UNKNOWN);
		expect(alert).toBeVisible();
		expect(
			within(screen.getByRole("dialog")).getByRole("link", {
				name: "Ver movimientos",
			}),
		).toHaveAttribute("href", "/movimientos");
		expect(amount()).toHaveValue("25000");
		expect(
			field("Categoría").getByRole("radio", { name: "Alimentación" }),
		).toBeChecked();
		await settle();
		expect(posts).toHaveLength(1);
		expect(localStorage.getItem(LAST)).toBeNull();

		// Reintentar es decisión mía, y sigue siendo posible.
		respond = (body) => saved(body);
		fireEvent.click(save());
		await screen.findByText(/^Gasto guardado/);
		expect(posts).toHaveLength(2);
	});

	it("S002 CL-9: an unreadable «saved» answer is also an unknown outcome", async () => {
		respond = () => new HttpResponse("<html></html>", { status: 200 });
		await fillExpense();
		fireEvent.click(save());

		expect(await screen.findByText(UNKNOWN)).toBeVisible();
	});

	it("S002 CL-11: while connecting, saving is disabled and writing is not", async () => {
		await fillExpense();
		expect(save()).toBeEnabled();
		server.use(
			http.get(`${BASE_URL}/api/v1/health`, async () => {
				await delay(80);
				return HttpResponse.json({ status: "ok" });
			}),
		);
		act(() => {
			document.dispatchEvent(new Event("visibilitychange"));
		});

		expect(save()).toHaveTextContent(/^conectando…$/);
		expect(save()).toBeDisabled();
		write("30000");
		expect(amount()).toHaveValue("30000");

		await waitFor(() => expect(save()).toBeEnabled());
		expect(posts).toHaveLength(0);
	});

	it("S002 CL-15: shows the warning with the account and its balance", async () => {
		respond = (body) =>
			saved(body, [
				{
					code: "negative_balance",
					account: { id: "a1", name: "Banco Demo" },
					balance_cents: -500_000,
					message: "La cuenta Banco Demo quedó con saldo negativo.",
				},
			]);
		await fillExpense();
		fireEvent.click(save());

		expect(
			await screen.findByText(
				"La cuenta Banco Demo quedó con saldo negativo. Saldo: -$ 5.000",
			),
		).toBeVisible();
		expect(screen.getByText(/^Gasto guardado/)).toBeVisible();
	});

	it("S002 CL-17: a rejected date shows the message next to the date and keeps the rest", async () => {
		const message =
			"La fecha es anterior al inicio de la cuenta Banco Demo (2026-11-01).";
		respond = () => rejected("date", message);
		await fillExpense();
		fireEvent.click(save());

		expect(await field("Fecha").findByText(message)).toBeVisible();
		expect(amount()).toHaveValue("25000");
		expect(save()).toBeEnabled();

		// Al cambiar algo, el mensaje viejo ya no aplica.
		pick("Fecha", "Ayer");
		expect(screen.queryByText(message)).toBeNull();
	});

	it.each([
		["from_account_id", "Cuenta"],
		["category_id", "Categoría"],
	])("puts the error of «%s» next to its field", async (name, group) => {
		respond = () => rejected(name, "Está archivada.");
		await fillExpense();
		fireEvent.click(save());

		expect(await field(group).findByText("Está archivada.")).toBeVisible();
	});

	it.each([null, "otro_campo"])(
		"shows an error without a known field (%s) in the form",
		async (name) => {
			respond = () => rejected(name, "No se pudo procesar la solicitud.");
			await fillExpense();
			fireEvent.click(save());

			expect(
				await screen.findByText("No se pudo procesar la solicitud."),
			).toBeVisible();
			expect(amount()).toHaveValue("25000");
		},
	);

	it("S002 CL-25: if the password stops working, the form waits under the login", async () => {
		respond = () => HttpResponse.json({}, { status: 401 });
		await fillExpense();
		fireEvent.click(save());

		await screen.findByLabelText("Contraseña");
		expect(amount()).toHaveValue("25000");
	});

	it("asks for the amount and the category before sending", async () => {
		await openApp();
		await openSheet();
		expect(screen.queryByRole("alert")).toBeNull();
		fireEvent.click(save());

		expect(screen.getByText("Escribe un monto.")).toBeVisible();
		expect(amount()).toHaveFocus();
		expect(field("Categoría").getByText("Elige una categoría.")).toBeVisible();

		write("25000");
		pick("Categoría", "Alimentación");
		expect(screen.queryByRole("alert")).toBeNull();
		await settle();
		expect(posts).toHaveLength(0);
	});

	it("does not send an amount that it does not understand", async () => {
		await fillExpense();
		write("25.5");
		fireEvent.click(save());
		await settle();

		expect(posts).toHaveLength(0);
		expect(amount()).toHaveFocus();
	});

	it.each([
		["Gasto", "Cuenta"],
		["Transferencia", "Cuenta de origen"],
	])("%s: asks for an account if there is none", async (type, group) => {
		accountIds = [];
		await fillExpense();
		pick("Tipo", type);
		expect(save()).toHaveTextContent(/^Guardar$/);
		fireEvent.click(save());

		expect(field(group).getByText("Elige una cuenta.")).toBeVisible();
		await settle();
		expect(posts).toHaveLength(0);
	});

	it("names the account on the button", async () => {
		await openApp();
		await openSheet();
		expect(save()).toHaveTextContent(/^Guardar en Banco Demo$/);

		pick("Cuenta", "Billetera Demo");
		expect(save()).toHaveTextContent(/^Guardar en Billetera Demo$/);

		pick("Tipo", "Rendimiento");
		expect(save()).toHaveTextContent(/^Guardar en Banco Demo$/);

		pick("Tipo", "Transferencia");
		expect(save()).toHaveTextContent(/^Transferir a Billetera Demo$/);
	});

	it("remembers the account only after saving", async () => {
		await fillExpense();
		pick("Cuenta", "Billetera Demo");
		expect(localStorage.getItem(LAST)).toBeNull();
		fireEvent.click(save());
		await screen.findByText(/^Gasto guardado/);

		expect(JSON.parse(localStorage.getItem(LAST) ?? "")).toEqual({
			expense: "a2",
		});
		await waitFor(() =>
			expect(window.history.state?.usr?.registerSheet).toBeUndefined(),
		);
		await settle();
		await openSheet();
		expect(save()).toHaveTextContent("Guardar en Billetera Demo");
		expect(amount()).toHaveValue("");
	});

	it("S002 CL-37: «atrás» does not return to the saved form", async () => {
		await openApp("/");
		fireEvent.click(screen.getByRole("link", { name: "Cuentas" }));
		await heading("Cuentas");
		await openSheet();
		write("25000");
		pick("Categoría", "Alimentación");
		fireEvent.click(save());
		await screen.findByText(/^Gasto guardado/);
		await waitFor(() =>
			expect(window.history.state?.usr?.registerSheet).toBeUndefined(),
		);

		act(() => window.history.back());
		await heading("Inicio");
		expect(sheet()).toBeNull();
	});

	it("S002 CL-36: sends the day the form was opened, even after midnight", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-11-27T04:59:00Z")); // 23:59 en Bogotá
		await fillExpense();
		vi.setSystemTime(new Date("2026-11-27T05:01:00Z")); // 00:01
		fireEvent.click(save());

		await waitFor(() => expect(posts).toHaveLength(1));
		expect(posts[0].date).toBe("2026-11-26");
		await settle();
	});

	it("Enter in the merchant does not save by accident", async () => {
		await fillExpense();
		const isFree = fireEvent.keyDown(screen.getByLabelText("Comercio"), {
			key: "Enter",
		});

		expect(isFree).toBe(false);
	});

	it("reloads balances, totals, movements, usage and merchants", async () => {
		const KEYS = [
			"balances",
			"monthTotals",
			"latestMovements",
			"movements",
			"accountMovements",
			"categoryUsage",
			"merchants",
		];
		const [shell] = routes;
		await fillExpense("/sonda", [
			{
				...shell,
				children: [
					...(shell.children ?? []),
					{
						path: "/sonda",
						element: KEYS.map((name) => <Probe key={name} name={name} />),
					},
				],
			} as RouteObject,
		]);
		loads.length = 0;
		fireEvent.click(save());
		await screen.findByText(/^Gasto guardado/);

		await waitFor(() => expect([...loads].sort()).toEqual([...KEYS].sort()));
	});

	describe("closing the sheet while it saves", () => {
		let finish: () => void;
		beforeEach(() => {
			finish = () => {};
		});
		const wait = () =>
			new Promise<void>((resolve) => {
				finish = resolve;
			});

		async function saveAndGoBack() {
			await openApp("/");
			fireEvent.click(screen.getByRole("link", { name: "Cuentas" }));
			await heading("Cuentas");
			await openSheet();
			write("25000");
			pick("Categoría", "Alimentación");
			fireEvent.click(save());
			await waitFor(() => expect(posts).toHaveLength(1));
			act(() => window.history.back());
			await waitFor(() => expect(sheet()).toBeNull());
			await settle();
		}

		it("still confirms it, without leaving the screen", async () => {
			respond = async (body) => {
				await wait();
				return saved(body);
			};
			await saveAndGoBack();
			finish();

			expect(await screen.findByText(/^Gasto guardado/)).toBeVisible();
			await settle();
			await heading("Cuentas");
			expect(localStorage.getItem(LAST)).not.toBeNull();
		});

		it("goes back only once if the answer arrives while the sheet is closing", async () => {
			respond = async (body) => {
				await wait();
				return saved(body);
			};
			await fillExpense("/cuentas");
			fireEvent.click(save());
			await waitFor(() => expect(posts).toHaveLength(1));

			// El navegador todavía no ha retrocedido cuando llega la respuesta.
			const go = vi.spyOn(window.history, "go").mockImplementation(() => {});
			fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
			finish();
			await screen.findByText(/^Gasto guardado/);
			await settle();

			expect(go).toHaveBeenCalledOnce();
		});

		it("does not close a new form that I already opened", async () => {
			respond = async (body) => {
				await wait();
				return saved(body);
			};
			await saveAndGoBack();
			await openSheet();
			write("7000");
			finish();
			await settle();

			expect(sheet()).toBeVisible();
			expect(amount()).toHaveValue("7000");
		});

		it.each([
			["the outcome is unknown", () => HttpResponse.error(), UNKNOWN],
			[
				"the core rejects it",
				() => rejected("date", "No se admiten fechas futuras."),
				"No se guardó el movimiento: No se admiten fechas futuras.",
			],
		])("tells me if %s", async (_name, answer, message) => {
			respond = async () => {
				await wait();
				return answer();
			};
			await saveAndGoBack();
			finish();

			expect(await screen.findByText(message)).toBeVisible();
		});
	});
});
