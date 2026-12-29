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
import { DEFAULT_TIMEOUT_MS } from "@/api/client";
import type { AccountOut, MovementOut } from "@/api/types";
import { App } from "@/app/App";
import { routes } from "@/app/routes";
import { CONNECTION_MESSAGES } from "@/lib/messages";

const BASE_URL = "http://api.test";
const API = `${BASE_URL}/api/v1`;
const MAX_CENTS = 9_007_199_254_740_991;
const MAX_TEXT = "$ 90.071.992.547.409,91";
const NAME_60 = "Una cuenta con un nombre de sesenta caracteres exactos, Demo";
const MERCHANT_80 =
	"Un comercio con el nombre más largo que acepta el núcleo, de ochenta letras Demo";
const NOTE = "Una nota que se debe leer completa. ".repeat(10).trim();
const server = setupServer();

let accounts: AccountOut[];
let movements: MovementOut[];

const ACCOUNT: AccountOut = {
	id: "b1",
	name: "Banco Demo",
	type: "bank",
	parent_id: null,
	initial_balance_cents: 0,
	start_date: "2026-01-01",
	archived: false,
	created_at: "2026-01-01T10:00:00-05:00",
};
const MOVEMENT: MovementOut = {
	id: "m1",
	type: "expense",
	amount_cents: MAX_CENTS,
	date: "2026-12-10",
	from_account: { id: "b1", name: NAME_60 },
	to_account: null,
	category: { id: "c1", name: "Alimentación" },
	adjustment_direction: null,
	merchant: MERCHANT_80,
	note: NOTE,
	voided: false,
	voided_at: null,
	void_reason: null,
	version: 1,
	created_at: "2026-12-10T13:05:00-05:00",
};
const failed = (
	status: number,
	type: string,
	field: string | null,
	message: string,
) =>
	HttpResponse.json(
		{ error: { type, field, message, details: [] } },
		{ status },
	);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	localStorage.setItem("finanzas.v1.password", "demo-password-1234");
	accounts = [];
	movements = [];
	server.use(
		http.get(`${API}/health`, () => HttpResponse.json({ status: "ok" })),
		http.get(`${API}/merchants`, () => HttpResponse.json({ items: [] })),
		http.get(`${API}/categories`, () => HttpResponse.json({ items: [] })),
		http.get(`${API}/accounts`, () => HttpResponse.json({ items: accounts })),
		http.get(`${API}/balances`, () =>
			HttpResponse.json({
				accounts: accounts
					.filter(({ archived }) => !archived)
					.map((account) => ({ ...account, balance_cents: MAX_CENTS })),
				groups: [],
				total_cents: accounts.length > 0 ? MAX_CENTS : 0,
			}),
		),
		http.get(`${API}/movements`, () =>
			HttpResponse.json({
				items: movements,
				totals: {
					income_cents: 0,
					yield_cents: 0,
					expense_cents: 0,
					net_cents: 0,
				},
				page: { limit: 50, offset: 0, total_items: movements.length },
			}),
		),
		http.get(`${API}/movements/m1`, () => HttpResponse.json(MOVEMENT)),
		http.get(`${API}/movements/m1/history`, () =>
			HttpResponse.json({ movement_id: "m1", versions: [], voided: null }),
		),
	);
});
afterEach(() => {
	server.resetHandlers();
	localStorage.clear();
});
afterAll(() => server.close());

const settle = () =>
	act(() => new Promise((resolve) => setTimeout(resolve, 60)));
const main = () => within(screen.getByRole("main"));
const dialog = () => screen.getByRole("dialog");

async function open(path: string) {
	const router = createMemoryRouter(routes, { initialEntries: [path] });
	render(<App apiUrl={BASE_URL} router={router} />);
	await screen.findByRole("main");
	await settle();
}
/** `a` aparece antes que `b` en la pantalla. */
const isBefore = (a: Element, b: Element) =>
	Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("each error when loading (plan §4.2)", () => {
	const THROTTLED =
		"Demasiados intentos fallidos. Espera unos minutos antes de volver a intentarlo.";

	it.each([
		[
			"http: the core's message",
			() => failed(500, "internal", null, "Mensaje del núcleo."),
			"Mensaje del núcleo.",
		],
		[
			"rate_limited: the core's message, which asks to wait",
			() => failed(429, "too_many_requests", null, THROTTLED),
			THROTTLED,
		],
		[
			"unexpected: an answer that is not the core's",
			() => new HttpResponse("<html>", { status: 502 }),
			"Algo salió mal en el servidor. Intenta de nuevo en un momento.",
		],
	])("%s", async (_, respond, text) => {
		server.use(http.get(`${API}/balances`, respond));
		await open("/cuentas");

		expect(await main().findByText(text)).toBeVisible();
		expect(main().getByRole("button", { name: "Reintentar" })).toBeVisible();
		expect(main().getAllByRole("alert")).toHaveLength(1);
	});

	it("network: the banner says there is no connection and offers to retry (plan §4.4)", async () => {
		server.use(http.get(`${API}/balances`, () => HttpResponse.error()));
		await open("/cuentas");

		// Un corte de red se reintenta una vez antes de avisar.
		const retry = await screen.findByRole(
			"button",
			{ name: "Reintentar" },
			{ timeout: 3000 },
		);
		expect(retry.parentElement).toHaveTextContent(CONNECTION_MESSAGES.offline);
		expect(
			main().getByText("Verás tus cuentas cuando vuelva la conexión."),
		).toBeVisible();
		expect(main().queryByRole("alert")).toBeNull();
	});

	it("timeout: says it could not load and offers to retry", async () => {
		const realSetTimeout = globalThis.setTimeout;
		const spy = vi
			.spyOn(globalThis, "setTimeout")
			.mockImplementation(((callback: () => void, ms?: number) =>
				realSetTimeout(
					callback,
					ms === DEFAULT_TIMEOUT_MS ? 300 : ms,
				)) as typeof setTimeout);
		server.use(
			http.get(`${API}/balances`, async () => {
				await delay("infinite");
			}),
		);
		try {
			await open("/cuentas");
			expect(
				await main().findByText("No se pudo cargar. Revisa tu conexión."),
			).toBeVisible();
			expect(main().getByRole("button", { name: "Reintentar" })).toBeVisible();
		} finally {
			spy.mockRestore();
		}
	});

	it("unauthorized: asks for the password, without another error behind", async () => {
		server.use(
			http.get(`${API}/balances`, () =>
				failed(401, "unauthorized", null, "Falta la contraseña."),
			),
		);
		await open("/cuentas");

		expect(await screen.findByLabelText("Contraseña")).toBeVisible();
		expect(screen.queryByText("Falta la contraseña.")).toBeNull();
	});
});

describe("each error when saving (plan §4.2)", () => {
	async function rename(respond: () => Response) {
		accounts = [ACCOUNT];
		server.use(http.patch(`${API}/accounts/b1`, respond));
		await open("/cuentas/b1");
		fireEvent.click(await main().findByRole("button", { name: "Renombrar" }));
		await screen.findByRole("dialog");
		fireEvent.click(within(dialog()).getByRole("button", { name: "Guardar" }));
	}
	const name = () => within(dialog()).getByLabelText("Nombre");

	it("http with a field: next to that field", async () => {
		await rename(() => failed(409, "conflict", "name", "Nombre repetido."));

		await within(dialog()).findByText("Nombre repetido.");
		expect(name()).toBeInvalid();
		expect(name()).toHaveAccessibleDescription("Nombre repetido.");
	});

	it.each([null, "campo_desconocido"])(
		"http with the field %s: above the form",
		async (field) => {
			await rename(() => failed(409, "conflict", field, "Mensaje general."));

			const message = await within(dialog()).findByText("Mensaje general.");
			expect(isBefore(message, name())).toBe(true);
			expect(name()).toBeValid();
		},
	);

	it("in «Nueva cuenta» too: above the form", async () => {
		server.use(
			http.post(`${API}/accounts`, () =>
				failed(409, "conflict", null, "Mensaje general."),
			),
		);
		await open("/cuentas/nueva");
		fireEvent.change(main().getByLabelText("Nombre"), {
			target: { value: "Banco Demo" },
		});
		fireEvent.change(main().getByLabelText("Saldo inicial"), {
			target: { value: "0" },
		});
		fireEvent.click(main().getByRole("button", { name: "Crear cuenta" }));

		const message = await main().findByText("Mensaje general.");
		expect(isBefore(message, main().getByLabelText("Nombre"))).toBe(true);
	});

	it("in «Ajustar» too: above the form", async () => {
		accounts = [ACCOUNT];
		server.use(
			http.post(`${API}/accounts/b1/adjustments`, () =>
				failed(409, "conflict", null, "Mensaje general."),
			),
		);
		await open("/cuentas/b1");
		fireEvent.click(await main().findByRole("button", { name: "Ajustar" }));
		await screen.findByRole("dialog");
		const amount = within(dialog()).getByLabelText("Saldo real");
		fireEvent.change(amount, { target: { value: "0" } });
		fireEvent.click(within(dialog()).getByRole("button", { name: "Ajustar" }));

		const message = await within(dialog()).findByText("Mensaje general.");
		expect(isBefore(message, amount)).toBe(true);
	});

	it("unexpected: says what I can do", async () => {
		await rename(() => new HttpResponse("<html>", { status: 500 }));

		expect(
			await within(dialog()).findByText(
				"Algo salió mal en el servidor. Intenta de nuevo en un momento.",
			),
		).toBeVisible();
	});

	it.each([502, 503, 504])(
		"unknown_outcome (%i from the proxy): where to check, without retrying",
		async (status) => {
			let calls = 0;
			await rename(() => {
				calls += 1;
				return new HttpResponse("<html>", { status });
			});

			expect(
				await within(dialog()).findByText(
					"No sabemos si se guardó. Revisa tus cuentas antes de volver a intentarlo.",
				),
			).toBeVisible();
			expect(
				within(dialog()).getByRole("link", { name: "Ver cuentas" }),
			).toHaveAttribute("href", "/cuentas");
			await settle();
			expect(calls).toBe(1);
		},
	);
});

describe("while loading", () => {
	it.each([
		["/", "Cargando tus datos…"],
		["/movimientos", "Cargando tus movimientos…"],
		["/movimientos/m1", "Cargando los datos del movimiento…"],
		["/movimientos/m1/corregir", "Cargando los datos del movimiento…"],
		["/cuentas", "Cargando tus cuentas…"],
		["/cuentas/archivadas", "Cargando tus cuentas archivadas…"],
		["/cuentas/b1", "Cargando los datos de la cuenta…"],
		["/mas/categorias", "Cargando tus categorías…"],
	])("%s says so", async (path, text) => {
		const wait = async () => {
			await delay("infinite");
			return new HttpResponse(null);
		};
		server.use(
			http.get(`${API}/balances`, wait),
			http.get(`${API}/accounts`, wait),
			http.get(`${API}/categories`, wait),
			http.get(`${API}/movements`, wait),
			http.get(`${API}/movements/m1`, wait),
			http.get(`${API}/movements/m1/history`, wait),
		);
		await open(path);

		expect(await main().findByText(text)).toBeVisible();
	});
});

describe("with nothing to show, suggests the next step", () => {
	it.each([
		["/", "Crear una cuenta", "/cuentas/nueva"],
		["/cuentas", "Crear una cuenta", "/cuentas/nueva"],
		["/cuentas/archivadas", "Ver mis cuentas", "/cuentas"],
		["/cuentas/b1", "Ver mis cuentas", "/cuentas"],
	])("%s without accounts: «%s»", async (path, label, to) => {
		await open(path);

		expect(await main().findByRole("link", { name: label })).toHaveAttribute(
			"href",
			to,
		);
	});

	it.each([
		["/", /Toca «\+» para registrar el primero/],
		["/movimientos", /Toca «\+» para registrar el primero/],
		["/cuentas/b1", /Esta cuenta aún no tiene movimientos. Toca «\+»/],
	])("%s without movements: the «+» button", async (path, text) => {
		accounts = [ACCOUNT];
		await open(path);

		expect(await main().findByText(text)).toBeVisible();
	});

	it("an archived account does not invite to register: it is not possible", async () => {
		accounts = [{ ...ACCOUNT, archived: true }];
		await open("/cuentas/b1");

		expect(
			await main().findByText("Esta cuenta no tiene movimientos."),
		).toBeVisible();
	});

	it("categories: the button to create one", async () => {
		await open("/mas/categorias");

		expect(
			await main().findByText(
				"No tienes categorías de gasto. Toca «Crear categoría» para agregar una.",
			),
		).toBeVisible();
	});
});

describe("S002 CL-39: long texts and huge amounts", () => {
	/** Los estilos que cortan con «…». Que quepan de verdad se mide en la T55. */
	const isCut = (element: HTMLElement) =>
		element.classList.contains("truncate") ||
		element.className.includes("line-clamp");
	const amounts = () =>
		main()
			.getAllByText((_, element) =>
				Boolean(
					element?.classList.contains("whitespace-nowrap") &&
						element.textContent?.replaceAll("\u00a0", " ").includes(MAX_TEXT),
				),
			)
			.map((element) => element.closest(".truncate, [class*=line-clamp]"));

	it("in the lists the text is cut and the amount is whole", async () => {
		accounts = [{ ...ACCOUNT, name: NAME_60 }];
		movements = [MOVEMENT];
		await open("/cuentas");
		expect(isCut(await main().findByText(NAME_60))).toBe(true);
		expect(amounts()).toEqual([null, null]); // el total y la cuenta
	});

	it("a movement in the list, too", async () => {
		movements = [MOVEMENT];
		await open("/movimientos");
		expect(isCut(await main().findByText(`Gasto · ${MERCHANT_80}`))).toBe(true);
		expect(amounts()).toEqual([null]);
	});

	it("the options of a form are cut", async () => {
		accounts = [{ ...ACCOUNT, name: NAME_60 }];
		await open("/cuentas/nueva");
		fireEvent.click(main().getByRole("radio", { name: "Bolsillo" }));

		expect(isCut(await main().findByText(NAME_60))).toBe(true);
	});

	it("the detail of a movement shows everything whole", async () => {
		await open("/movimientos/m1");
		await waitFor(() => expect(main().getByText(NOTE)).toBeVisible());

		for (const text of [NAME_60, MERCHANT_80, NOTE]) {
			expect(main().getByText(text).closest(".truncate")).toBeNull();
		}
		expect(amounts()).toEqual([null]);
	});

	it("the screen of an account shows its name and its bank whole", async () => {
		accounts = [
			{ ...ACCOUNT, name: NAME_60 },
			{ ...ACCOUNT, id: "p1", name: "Viajes", type: "pocket", parent_id: "b1" },
		];
		await open("/cuentas/p1");

		expect((await main().findByText(NAME_60)).closest(".truncate")).toBeNull();
	});
});
