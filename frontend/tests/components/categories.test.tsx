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
} from "vitest";
import type { CategoryCreate, CategoryOut } from "@/api/types";
import { App } from "@/app/App";
import { routes } from "@/app/routes";
import { homeHandlers } from "../support/home-handlers";

const BASE_URL = "http://api.test";
const server = setupServer();

let categories: CategoryOut[];
/** Lo que se le pidió cambiar al núcleo: «archive c1», cuerpo. */
let sent: [string, unknown][];
let respond: (() => Response) | null;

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
const rejected = (field: string | null, message: string) => () =>
	HttpResponse.json(
		{ error: { type: "conflict", field, message, details: [] } },
		{ status: 409 },
	);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	localStorage.setItem("finanzas.v1.password", "demo-password-1234");
	categories = [
		category("c1", "Alimentación"),
		category("c2", "Transporte"),
		category("c3", "Salario", { kind: "income" }),
		category("c4", "Categoría Vieja", { archived: true }),
		category("c5", "Ingreso Viejo", { kind: "income", archived: true }),
	];
	sent = [];
	respond = null;
	const change = (id: string, changes: Partial<CategoryOut>) => {
		categories = categories.map((item) =>
			item.id === id ? { ...item, ...changes } : item,
		);
		return HttpResponse.json(categories.find((item) => item.id === id));
	};
	server.use(
		http.get(`${BASE_URL}/api/v1/health`, () =>
			HttpResponse.json({ status: "ok" }),
		),
		http.get(`${BASE_URL}/api/v1/merchants`, () =>
			HttpResponse.json({ items: [] }),
		),
		http.get(`${BASE_URL}/api/v1/categories`, () =>
			HttpResponse.json({ items: categories }),
		),
		http.post(`${BASE_URL}/api/v1/categories`, async ({ request }) => {
			const body = (await request.json()) as CategoryCreate;
			sent.push(["create", body]);
			if (respond) {
				return respond();
			}
			const created = category("n1", body.name, { kind: body.kind });
			categories = [...categories, created];
			return HttpResponse.json(created, { status: 201 });
		}),
		http.patch(
			`${BASE_URL}/api/v1/categories/:id`,
			async ({ request, params }) => {
				const body = (await request.json()) as { name: string };
				sent.push([`rename ${params.id}`, body]);
				return respond?.() ?? change(String(params.id), body);
			},
		),
		http.post(`${BASE_URL}/api/v1/categories/:id/:action`, ({ params }) => {
			sent.push([`${params.action} ${params.id}`, null]);
			return (
				respond?.() ??
				change(String(params.id), { archived: params.action === "archive" })
			);
		}),
		http.delete(`${BASE_URL}/api/v1/categories/:id`, ({ params }) => {
			sent.push([`delete ${params.id}`, null]);
			if (respond) {
				return respond();
			}
			categories = categories.filter(({ id }) => id !== params.id);
			return new HttpResponse(null, { status: 204 });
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
const main = () => within(screen.getByRole("main"));
const dialog = () => within(screen.getByRole("dialog"));
const names = (section: string) =>
	[
		...main()
			.getByRole("region", { name: section })
			.querySelectorAll("summary"),
	].map((summary) => summary.textContent);
const row = (name: string) =>
	within(main().getByText(name).closest("li") as HTMLElement);

async function open() {
	const router = createMemoryRouter(routes, {
		initialEntries: ["/mas/categorias"],
	});
	render(<App apiUrl={BASE_URL} router={router} />);
	await screen.findByRole("main");
	await settle();
	await waitFor(() => expect(main().queryByText(/^Cargando/)).toBeNull());
}
/** Despliega la categoría y abre el diálogo de una de sus acciones. */
async function start(name: string, action: string) {
	fireEvent.click(main().getByText(name));
	fireEvent.click(row(name).getByRole("button", { name: action }));
	await screen.findByRole("dialog");
}
const press = (name: string) =>
	fireEvent.click(dialog().getByRole("button", { name }));
const write = (value: string) =>
	fireEvent.change(dialog().getByLabelText("Nombre"), { target: { value } });
const dialogClosed = () =>
	waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

describe("list of categories", () => {
	it("separates expense and income, with the archived ones apart", async () => {
		await open();

		expect(names("Gasto")).toEqual(["Alimentación", "Transporte"]);
		expect(names("Ingreso")).toEqual(["Salario"]);
		expect(names("Archivadas")).toEqual([
			"Categoría Vieja Gasto",
			"Ingreso Viejo Ingreso",
		]);
	});

	it("without archived ones it does not show an empty box", async () => {
		categories = [category("c1", "Alimentación")];
		await open();

		expect(main().queryByRole("region", { name: "Archivadas" })).toBeNull();
		expect(
			within(main().getByRole("region", { name: "Ingreso" })).getByText(
				"No tienes categorías de ingreso. Toca «Crear categoría» para agregar una.",
			),
		).toBeVisible();
	});
});

describe("create a category", () => {
	it("with its name and class", async () => {
		await open();
		fireEvent.click(main().getByRole("button", { name: "Crear categoría" }));
		await screen.findByRole("dialog");
		expect(dialog().getByRole("radio", { name: "Gasto" })).toBeChecked();
		write(" Ventas ");
		fireEvent.click(dialog().getByRole("radio", { name: "Ingreso" }));
		press("Crear");

		expect(await screen.findByText("Categoría creada: Ventas")).toBeVisible();
		expect(sent).toEqual([["create", { name: "Ventas", kind: "income" }]]);
		await waitFor(() =>
			expect(names("Ingreso")).toEqual(["Salario", "Ventas"]),
		);
	});

	it("asks for the name, and shows why the core rejects it", async () => {
		await open();
		fireEvent.click(main().getByRole("button", { name: "Crear categoría" }));
		await screen.findByRole("dialog");
		press("Crear");
		expect(dialog().getByText("Escribe un nombre.")).toBeVisible();
		expect(sent).toEqual([]);

		const message = "Ya tienes una categoría con ese nombre en esa clase.";
		respond = rejected("name", message);
		write("Transporte");
		press("Crear");
		expect(await dialog().findByText(message)).toBeVisible();
		expect(dialog().getByLabelText("Nombre")).toHaveValue("Transporte");
	});

	it("without an answer it sends me to check my categories", async () => {
		respond = () => HttpResponse.error() as Response;
		await open();
		fireEvent.click(main().getByRole("button", { name: "Crear categoría" }));
		await screen.findByRole("dialog");
		write("Ventas");
		press("Crear");

		expect(
			await dialog().findByText(/Revisa tus categorías antes de volver/),
		).toBeVisible();
	});
});

describe("change a category", () => {
	it("renames it", async () => {
		await open();
		await start("Transporte", "Renombrar");
		expect(dialog().getByLabelText("Nombre")).toHaveValue("Transporte");
		write("Movilidad");
		press("Guardar");

		await dialogClosed();
		expect(sent).toEqual([["rename c2", { name: "Movilidad" }]]);
		await waitFor(() =>
			expect(names("Gasto")).toEqual(["Alimentación", "Movilidad"]),
		);
	});

	it("archives it and unarchives it", async () => {
		await open();
		await start("Transporte", "Archivar");
		press("Archivar");
		await dialogClosed();
		await waitFor(() => expect(names("Gasto")).toEqual(["Alimentación"]));
		expect(names("Archivadas")).toContain("Transporte Gasto");

		await start("Transporte", "Desarchivar");
		press("Desarchivar");
		await dialogClosed();
		await waitFor(() =>
			expect(names("Gasto")).toEqual(["Alimentación", "Transporte"]),
		);
		expect(sent.map(([what]) => what)).toEqual(["archive c2", "unarchive c2"]);
	});

	it("deletes it after confirming", async () => {
		await open();
		await start("Transporte", "Borrar");
		expect(dialog().getByText(/Es definitivo/)).toBeVisible();
		expect(sent).toEqual([]);
		press("Borrar");

		expect(
			await screen.findByText("Categoría borrada: Transporte"),
		).toBeVisible();
		await dialogClosed();
		await waitFor(() => expect(names("Gasto")).toEqual(["Alimentación"]));
	});

	it("S002 CL-24: a used one is not deleted: says why and suggests archiving it", async () => {
		const message = "La categoría ya se usó: archívala en vez de borrarla.";
		respond = rejected(null, message);
		await open();
		await start("Alimentación", "Borrar");
		press("Borrar");

		expect(await dialog().findByText(message)).toBeVisible();
		press("Cancelar");
		await dialogClosed();
		// Archivar queda ahí mismo.
		expect(
			row("Alimentación").getByRole("button", { name: "Archivar" }),
		).toBeVisible();
	});
});
