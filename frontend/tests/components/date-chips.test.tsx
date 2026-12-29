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
const FUTURE = "No se admiten fechas futuras.";
const server = setupServer(
	...homeHandlers(BASE_URL),
	http.get(`${BASE_URL}/api/v1/health`, () =>
		HttpResponse.json({ status: "ok" }),
	),
	http.get(`${BASE_URL}/api/v1/merchants`, () =>
		HttpResponse.json({ items: [] }),
	),
	http.get(`${BASE_URL}/api/v1/categories/usage`, () =>
		HttpResponse.json({ items: [] }),
	),
	http.get(`${BASE_URL}/api/v1/accounts`, () =>
		HttpResponse.json({ items: [] }),
	),
);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	// Solo el reloj: los temporizadores siguen siendo reales.
	vi.useFakeTimers({ toFake: ["Date"] });
	localStorage.setItem("finanzas.v1.password", "demo-password-1234");
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
	vi.useRealTimers();
	localStorage.clear();
	vi.restoreAllMocks();
});
afterAll(() => server.close());

const group = () => within(screen.getByRole("group", { name: "Fecha" }));
const today = () => group().getByRole("radio", { name: "Hoy" });
const yesterday = () => group().getByRole("radio", { name: "Ayer" });
const picker = () => group().getByLabelText<HTMLInputElement>("Otra fecha");

function openSheet() {
	fireEvent.click(screen.getByRole("button", { name: "Registrar movimiento" }));
}

async function openAppAt(instant: string) {
	vi.setSystemTime(new Date(instant));
	const router = createMemoryRouter(routes);
	render(<App apiUrl={BASE_URL} router={router} />);
	await screen.findByRole("navigation");
	return router;
}

function pickDate(day: string) {
	fireEvent.change(picker(), { target: { value: day } });
}

describe("date chips", () => {
	it("S002 CL-35: proposes today in Bogotá even if it is already tomorrow elsewhere", async () => {
		// 22:30 del 26 en Bogotá; en UTC ya es 27.
		await openAppAt("2026-11-27T03:30:00Z");
		openSheet();

		expect(today()).toBeChecked();
		expect(picker()).toHaveValue("2026-11-26");
	});

	it("chooses yesterday with one tap, and today again with another", async () => {
		await openAppAt("2026-11-01T15:00:00Z");
		openSheet();
		fireEvent.click(yesterday());

		expect(yesterday()).toBeChecked();
		expect(today()).not.toBeChecked();
		expect(picker()).toHaveValue("2026-10-31");

		fireEvent.click(today());
		expect(today()).toBeChecked();
		expect(picker()).toHaveValue("2026-11-01");
	});

	it("chooses another day with the calendar and shows it in Spanish", async () => {
		await openAppAt("2026-11-26T15:00:00Z");
		openSheet();
		expect(group().getByText("Otra fecha")).toBeInTheDocument();
		pickDate("2026-11-23");

		expect(picker()).toHaveValue("2026-11-23");
		expect(group().getByText("lun. 23 nov.")).toBeInTheDocument();
		expect(today()).not.toBeChecked();
		expect(yesterday()).not.toBeChecked();

		pickDate("2025-12-24");
		expect(group().getByText("mié. 24 dic. 2025")).toBeInTheDocument();
	});

	it("marks the shortcut if the calendar gives today or yesterday", async () => {
		await openAppAt("2026-11-26T15:00:00Z");
		openSheet();
		pickDate("2026-11-25");

		expect(yesterday()).toBeChecked();
		expect(group().getByText("Otra fecha")).toBeInTheDocument();
	});

	it("goes back to today if the calendar is cleared", async () => {
		await openAppAt("2026-11-26T15:00:00Z");
		openSheet();
		pickDate("2026-11-23");
		pickDate("");

		expect(today()).toBeChecked();
		expect(picker()).toHaveValue("2026-11-26");
	});

	it("the calendar does not offer future days", async () => {
		await openAppAt("2026-11-26T15:00:00Z");
		openSheet();

		expect(picker()).toHaveAttribute("type", "date");
		expect(picker()).toHaveAttribute("max", "2026-11-26");
	});

	it("S002 CL-16: rejects a future date at once and keeps the previous one", async () => {
		await openAppAt("2026-11-26T15:00:00Z");
		openSheet();
		fireEvent.click(yesterday());
		pickDate("2026-11-27");

		expect(group().getByRole("alert")).toHaveTextContent(FUTURE);
		expect(yesterday()).toBeChecked();
		expect(picker()).toHaveValue("2026-11-25");

		fireEvent.click(today());
		expect(group().queryByRole("alert")).toBeNull();
	});

	it("S002 CL-16: rejects a year with more than four digits", async () => {
		await openAppAt("2026-11-26T15:00:00Z");
		openSheet();
		pickDate("12026-11-26");

		expect(group().getByRole("alert")).toHaveTextContent(FUTURE);
		expect(today()).toBeChecked();
	});

	it("S002 CL-36: keeps the day it was opened after midnight, and the next opening proposes the new day", async () => {
		// La app llevaba horas abierta: importa cuándo se abrió la hoja.
		const router = await openAppAt("2026-11-26T15:00:00Z");
		vi.setSystemTime(new Date("2026-11-27T04:59:00Z")); // 23:59 del 26
		openSheet();
		expect(picker()).toHaveValue("2026-11-26");

		vi.setSystemTime(new Date("2026-11-27T05:01:00Z")); // 00:01 del 27
		fireEvent.change(screen.getByLabelText("Monto"), {
			target: { value: "25000" },
		});
		expect(picker()).toHaveValue("2026-11-26");
		expect(picker()).toHaveAttribute("max", "2026-11-26");

		await act(() => router.navigate(-1));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		// La hoja oculta quedó lista el 27; se abre el 28.
		vi.setSystemTime(new Date("2026-11-28T15:00:00Z"));
		openSheet();
		expect(picker()).toHaveValue("2026-11-28");
		expect(today()).toBeChecked();
	});

	it("keeps the chosen date when the type changes", async () => {
		await openAppAt("2026-11-26T15:00:00Z");
		openSheet();
		fireEvent.click(yesterday());
		fireEvent.click(screen.getByRole("radio", { name: "Rendimiento" }));

		expect(yesterday()).toBeChecked();
	});
});
