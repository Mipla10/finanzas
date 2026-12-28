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
import { App } from "@/app/App";
import { routes } from "@/app/routes";
import { homeHandlers } from "../support/home-handlers";

const BASE_URL = "http://api.test";
const server = setupServer();

let names: string[];
let requests: string[];
let respond: () => Response;

const list = () =>
	HttpResponse.json({
		items: names.map((merchant, index) => ({
			merchant,
			uses: names.length - index,
		})),
	});

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	// Ni alfabético ni por longitud: solo puede salir del orden del núcleo.
	names = ["Rappi", "Café Demo", "Grapas Demo", "Trapos", "Drapería"];
	requests = [];
	respond = list;
	server.use(
		...homeHandlers(BASE_URL),
		http.get(`${BASE_URL}/api/v1/health`, () =>
			HttpResponse.json({ status: "ok" }),
		),
		http.get(`${BASE_URL}/api/v1/accounts`, () =>
			HttpResponse.json({ items: [] }),
		),
		http.get(`${BASE_URL}/api/v1/categories/usage`, () =>
			HttpResponse.json({ items: [] }),
		),
		http.get(`${BASE_URL}/api/v1/merchants`, ({ request }) => {
			requests.push(new URL(request.url).search);
			return respond();
		}),
	);
	localStorage.setItem("finanzas.v1.password", "demo-password-1234");
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
	server.resetHandlers();
	localStorage.clear();
	vi.restoreAllMocks();
});
afterAll(() => server.close());

const settle = () =>
	act(() => new Promise((resolve) => setTimeout(resolve, 40)));
const summary = () => screen.getByText("Comercio y nota");
const merchant = () => screen.getByLabelText<HTMLInputElement>("Comercio");
const note = () => screen.getByLabelText<HTMLTextAreaElement>("Nota");
const suggestions = () => {
	const found = screen.queryByRole("list", { name: "Comercios sugeridos" });
	return found
		? within(found)
				.getAllByRole("button")
				.map((button) => button.textContent)
		: [];
};
const type = (text: string) =>
	fireEvent.change(merchant(), { target: { value: text } });

function openSheet() {
	fireEvent.click(screen.getByRole("button", { name: "Registrar movimiento" }));
}

async function openApp() {
	const router = createMemoryRouter(routes);
	render(<App apiUrl={BASE_URL} router={router} />);
	await screen.findByRole("navigation");
	await waitFor(() => expect(requests).toHaveLength(1));
	await settle();
}

async function openDetails() {
	await openApp();
	openSheet();
	fireEvent.click(summary());
}

describe("merchant and note", () => {
	it("loads the most used merchants when the app opens, with the core's maximum", async () => {
		await openApp();

		expect(requests).toEqual(["?limit=200"]);
	});

	it("does not load them again every time the sheet closes and opens", async () => {
		await openApp();
		for (let i = 0; i < 2; i++) {
			openSheet();
			fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
			await waitFor(() =>
				expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
			);
		}
		await settle();

		expect(requests).toHaveLength(1);
	});

	it("starts folded, so it adds nothing to the three-tap flow", async () => {
		await openApp();
		openSheet();

		expect(summary()).toBeVisible();
		expect(merchant()).not.toBeVisible();
		expect(note()).not.toBeVisible();

		fireEvent.click(summary());

		expect(merchant()).toBeVisible();
		expect(note()).toBeVisible();
	});

	it("suggests nothing until something is written", async () => {
		await openDetails();
		expect(suggestions()).toEqual([]);

		type("   ");
		expect(suggestions()).toEqual([]);
	});

	it("suggests what contains the text, in the core's order", async () => {
		await openDetails();
		type("rap");

		expect(suggestions()).toEqual([
			"Rappi",
			"Grapas Demo",
			"Trapos",
			"Drapería",
		]);
	});

	it.each(["cafe", "CAFÉ", "  café   demo "])(
		"ignores accents, case and extra spaces: «%s»",
		async (text) => {
			await openDetails();
			type(text);

			expect(suggestions()).toEqual(["Café Demo"]);
		},
	);

	it("shows five suggestions at most", async () => {
		names = Array.from({ length: 8 }, (_, index) => `Tienda ${index}`);
		await openDetails();
		type("tienda");

		expect(suggestions()).toEqual(names.slice(0, 5));
	});

	it("does not suggest a merchant that is not on the list, but keeps it", async () => {
		await openDetails();
		type("Panadería Nueva");

		expect(suggestions()).toEqual([]);
		expect(merchant()).toHaveValue("Panadería Nueva");
	});

	it("fills the field with one tap and stops suggesting until the text changes", async () => {
		await openDetails();
		type("rap");
		fireEvent.click(screen.getByRole("button", { name: "Rappi" }));

		expect(merchant()).toHaveValue("Rappi");
		expect(suggestions()).toEqual([]);

		type("Rapp");
		expect(suggestions()).toEqual(["Rappi"]);
	});

	it("S002 CL-44: coming back to the app reloads the list and keeps the text", async () => {
		await openDetails();
		type("nuevo");
		expect(suggestions()).toEqual([]);

		names = ["Nuevo Demo", ...names];
		act(() => {
			document.dispatchEvent(new Event("visibilitychange"));
		});

		await waitFor(() => expect(suggestions()).toEqual(["Nuevo Demo"]));
		expect(merchant()).toHaveValue("nuevo");
		expect(requests).toHaveLength(2);
	});

	it("can still be written by hand if the list fails to load", async () => {
		respond = () => HttpResponse.json({}, { status: 500 });
		await openDetails();
		type("Rappi");

		expect(merchant()).toHaveValue("Rappi");
		expect(within(screen.getByRole("dialog")).queryByRole("alert")).toBeNull();
	});

	it("keeps both when the type changes, and shows them while folded", async () => {
		await openDetails();
		type("Café Demo");
		fireEvent.change(note(), { target: { value: "Con amigos" } });
		fireEvent.click(screen.getByRole("radio", { name: "Ingreso" }));

		expect(merchant()).toHaveValue("Café Demo");
		expect(note()).toHaveValue("Con amigos");

		fireEvent.click(summary());
		expect(screen.getByText("Café Demo · Con amigos")).toBeVisible();
	});

	it("does not accept more text than the core stores", async () => {
		await openDetails();

		expect(merchant()).toHaveAttribute("maxlength", "80");
		expect(note()).toHaveAttribute("maxlength", "500");
	});
});
