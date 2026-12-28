import { expect, test } from "@playwright/test";
import { E2E_PASSWORD } from "./support/env";

test("opens the app, signs in and sees the Inicio tab", async ({ page }) => {
	await page.goto("/");
	await page.getByLabel("Contraseña").fill(E2E_PASSWORD);
	await page.getByRole("button", { name: "Entrar" }).tap();

	await expect(
		page.getByRole("heading", { level: 1, name: "Inicio" }),
	).toBeVisible();
	await expect(
		page
			.getByRole("navigation", { name: "Principal" })
			.getByRole("link", { name: "Inicio" }),
	).toHaveAttribute("aria-current", "page");
});

test("the form offers what the core has: the demo accounts", async ({
	page,
}) => {
	await page.goto("/");
	await page.getByLabel("Contraseña").fill(E2E_PASSWORD);
	await page.getByRole("button", { name: "Entrar" }).tap();
	await page.getByRole("button", { name: "Registrar movimiento" }).tap();

	const accounts = page.getByRole("group", { name: "Cuenta" });
	for (const name of ["Banco Demo", "Bolsillo Demo", "Billetera Demo"]) {
		await expect(accounts.getByText(name, { exact: true })).toBeVisible();
	}
});
