import { expect, type Page } from "@playwright/test";
import { E2E_PASSWORD, WEB_URL } from "./env";

/** Deja la sesión iniciada, como en un celular que ya entró antes. */
export async function startSession(page: Page): Promise<void> {
	// `page.request` comparte las cookies con la página.
	const response = await page.request.post(`${WEB_URL}/api/v1/session`, {
		data: { password: E2E_PASSWORD },
	});
	expect(response.status()).toBe(204);
	await page.addInitScript(() => {
		localStorage.setItem("finanzas.v1.hasSession", "1");
	});
}
