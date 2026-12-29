import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { coreReader } from "./support/core";
import { E2E_PASSWORD, WEB_URL } from "./support/env";

const COOKIE = "finanzas_session";
const OLD_PASSWORD_KEY = "finanzas.v1.password";
const BALANCES = `${WEB_URL}/api/v1/balances`;

const passwordInput = (page: Page) => page.getByLabel("Contraseña");

/** Entra como una persona: escribe la contraseña y toca «Entrar». */
async function signIn(page: Page) {
	await passwordInput(page).fill(E2E_PASSWORD);
	await page.getByRole("button", { name: "Entrar" }).tap();
	await expect(passwordInput(page)).toBeHidden();
}

async function openAndSignIn(page: Page) {
	await page.goto("/");
	await signIn(page);
}

const openTab = (page: Page, name: string) =>
	page
		.getByRole("navigation", { name: "Principal" })
		.getByRole("link", { name })
		.tap();

/** Hay datos del núcleo en pantalla: la sesión funciona de verdad. */
async function expectData(page: Page) {
	await expect(
		page.getByRole("main").getByRole("link", { name: "Banco Demo" }),
	).toBeVisible();
	await expect(passwordInput(page)).toBeHidden();
}

async function sessionCookie(context: BrowserContext) {
	const cookies = await context.cookies(WEB_URL);
	const cookie = cookies.find(({ name }) => name === COOKIE);
	if (!cookie) {
		throw new Error("El navegador no tiene la cookie de sesión.");
	}
	return cookie;
}

/** Todo lo que un código malicioso podría leer desde la página. */
function readEverything(page: Page): Promise<string> {
	return page.evaluate(async () => {
		const found = [
			JSON.stringify({ ...localStorage }),
			JSON.stringify({ ...sessionStorage }),
			document.cookie,
			document.documentElement.outerHTML,
			...[...document.querySelectorAll("input")].map(({ value }) => value),
			JSON.stringify(await indexedDB.databases()),
		];
		for (const name of await caches.keys()) {
			const cache = await caches.open(name);
			for (const request of await cache.keys()) {
				const saved = await cache.match(request);
				found.push(request.url, (await saved?.text()) ?? "");
			}
		}
		return found.join("\n");
	});
}

test("RNF-5: after signing in, the page cannot read the password nor the token", async ({
	page,
	context,
}) => {
	await openAndSignIn(page);
	await openTab(page, "Cuentas");
	await expectData(page);

	const cookie = await sessionCookie(context);
	expect(cookie).toMatchObject({
		httpOnly: true,
		sameSite: "Strict",
		path: "/",
	});
	const readable = await readEverything(page);
	expect(readable).toContain("finanzas.v1.hasSession"); // la búsqueda sí ve
	expect(readable).not.toContain(E2E_PASSWORD);
	expect(readable).not.toContain(cookie.value);
	expect(readable).not.toContain(COOKIE);
});

test("RF-1: reloading does not ask for the password again", async ({
	page,
}) => {
	await openAndSignIn(page);
	await openTab(page, "Cuentas");
	await expectData(page);

	await page.reload();
	await expectData(page);
});

test("S002 CL-52: a cookie copied before signing out is worthless afterwards", async ({
	page,
	context,
	browser,
}) => {
	await openAndSignIn(page);
	const { name, value } = await sessionCookie(context);
	const thief = await browser.newContext();
	await thief.addCookies([{ name, value, url: WEB_URL }]);
	expect((await thief.request.get(BALANCES)).status()).toBe(200);

	await openTab(page, "Más");
	await page.getByRole("button", { name: "Cerrar sesión" }).tap();
	await expect(passwordInput(page)).toBeVisible();

	expect((await thief.request.get(BALANCES)).status()).toBe(401);
	await thief.close();
});

test("S002 CL-51: «Cerrar todas» signs out both devices", async ({
	page,
	browser,
}) => {
	const otherDevice = await browser.newContext();
	const otherPage = await otherDevice.newPage();
	await openAndSignIn(page);
	await openAndSignIn(otherPage);

	await openTab(page, "Más");
	await page.getByRole("button", { name: "Cerrar todas las sesiones" }).tap();
	await page.getByRole("button", { name: "Cerrar todas", exact: true }).tap();
	await expect(passwordInput(page)).toBeVisible();

	// El otro se entera en su siguiente petición.
	await openTab(otherPage, "Cuentas");
	await expect(passwordInput(otherPage)).toBeVisible();
	await otherDevice.close();
});

test("S002 CL-25: if the session disappears with a form open, what I wrote is kept", async ({
	page,
	request,
}) => {
	const core = coreReader(request);
	const before = (await core.movements()).page.total_items;
	await openAndSignIn(page);
	await page.getByRole("button", { name: "Registrar movimiento" }).tap();
	const amount = page.getByRole("textbox", { name: "Monto" });
	await amount.fill("4321");
	await page
		.getByRole("group", { name: "Categoría" })
		.getByText("Alimentación", { exact: true })
		.tap();
	const save = page.getByRole("button", { name: /^Guardar en / });
	await expect(save).toBeEnabled();

	// La sesión se cierra en el núcleo sin que la pantalla lo sepa.
	const closed = await page.request.delete(`${WEB_URL}/api/v1/session`);
	expect(closed.status()).toBe(204);
	await save.tap();
	await expect(passwordInput(page)).toBeVisible();
	expect((await core.movements()).page.total_items).toBe(before);

	await signIn(page);
	await expect(amount).toHaveValue("4321");
	await save.tap();
	await expect(
		page.getByText("Gasto guardado: $ 4.321 · Alimentación"),
	).toBeVisible();
	expect((await core.movements()).page.total_items).toBe(before + 1);
});

test("S002 CL-53: the password left by an older version is erased on opening", async ({
	page,
}) => {
	await page.goto("/");
	await page.evaluate(
		([key, password]) => localStorage.setItem(key, password),
		[OLD_PASSWORD_KEY, E2E_PASSWORD],
	);

	await page.reload();
	await expect(passwordInput(page)).toBeVisible();
	expect(
		await page.evaluate((key) => localStorage.getItem(key), OLD_PASSWORD_KEY),
	).toBeNull();
	expect(await readEverything(page)).not.toContain(E2E_PASSWORD);
});
