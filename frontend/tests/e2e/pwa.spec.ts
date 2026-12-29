import { expect, test } from "@playwright/test";
import { API_URL } from "./support/env";
import { startSession } from "./support/session";

test("RF-25: what stays in the cache are files of the app, never data of the core", async ({
	page,
}) => {
	await startSession(page);
	await page.goto("/");
	await page.evaluate(() => navigator.serviceWorker.ready);

	// Con el service worker ya al mando, se recorren las pantallas con datos.
	const balances = page.waitForResponse(`${API_URL}/api/v1/balances`);
	await page.goto("/cuentas");
	expect((await balances).ok()).toBe(true);
	await expect(
		page.getByText("Banco Demo", { exact: true }).last(),
	).toBeVisible();
	expect(
		await page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
	).toBe(true);
	await page.goto("/movimientos");
	await expect(
		page.getByRole("heading", { level: 1, name: "Movimientos" }),
	).toBeVisible();

	const saved = await page.evaluate(async () => {
		const urls: string[] = [];
		for (const name of await caches.keys()) {
			const cache = await caches.open(name);
			urls.push(...(await cache.keys()).map(({ url }) => url));
		}
		return urls;
	});
	const paths = saved.map((url) => {
		expect(new URL(url).origin).toBe(new URL(page.url()).origin);
		return new URL(url).pathname;
	});
	expect(paths).toContain("/index.html");
	for (const path of paths) {
		expect(path).toMatch(
			/^\/(index\.html|manifest\.webmanifest|favicon\.svg|registerSW\.js|icons\/[\w-]+\.png|assets\/[\w.-]+\.(js|css))$/,
		);
	}
});
