import type { Page } from "@playwright/test";
import { E2E_PASSWORD } from "./env";

/** Deja la sesión iniciada, como en un celular que ya entró antes. */
export async function startSession(page: Page): Promise<void> {
	await page.addInitScript((password) => {
		localStorage.setItem("finanzas.v1.password", password);
	}, E2E_PASSWORD);
}
