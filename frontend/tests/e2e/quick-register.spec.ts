import { expect, test } from "@playwright/test";
import { coreReader } from "./support/core";
import { startSession } from "./support/session";
import { tapCounter } from "./support/taps";

const MAX_TAPS = 3;
const AMOUNT_CENTS = 2_500_000;

test("RNF-1: registers an expense in three taps plus writing the amount", async ({
	page,
	request,
}) => {
	const core = coreReader(request);
	const before = {
		balance: await core.balanceOf("Banco Demo"),
		movements: (await core.movements()).page.total_items,
	};
	await startSession(page);
	await page.goto("/");
	const plus = page.getByRole("button", { name: "Registrar movimiento" });
	await expect(plus).toBeVisible();

	const { tap, type, count } = tapCounter(page);
	await tap(plus);
	await type("25000");
	await tap(
		page
			.getByRole("group", { name: "Categoría" })
			.getByText("Alimentación", { exact: true }),
	);
	await tap(page.getByRole("button", { name: "Guardar en Banco Demo" }));

	await expect(
		page.getByText("Gasto guardado: $ 25.000 · Alimentación"),
	).toBeVisible();
	expect(count()).toBeLessThanOrEqual(MAX_TAPS);
	await expect(page.getByRole("dialog")).toBeHidden();
	await expect(page).toHaveURL("/");
	await expect(
		page.getByRole("heading", { level: 1, name: "Inicio" }),
	).toBeVisible();

	// Las pantallas que lo muestran llegan en la fase 4 (T50): aquí se le pregunta
	// al núcleo qué guardó.
	const after = await core.movements();
	expect(after.page.total_items).toBe(before.movements + 1);
	expect(after.items[0]).toMatchObject({
		type: "expense",
		amount_cents: AMOUNT_CENTS,
		date: new Date().toLocaleDateString("en-CA", {
			timeZone: "America/Bogota",
		}),
		from_account: { name: "Banco Demo" },
		category: { name: "Alimentación" },
		voided: false,
	});
	expect(await core.balanceOf("Banco Demo")).toBe(
		before.balance - AMOUNT_CENTS,
	);
});
