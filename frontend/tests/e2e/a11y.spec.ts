import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";
import type { AccountOut, MovementOut } from "@/api/types";
import { coreWriter } from "./support/core";
import { sidewaysOverflow, smallControls } from "./support/layout";
import { startSession } from "./support/session";

const MAX_CENTS = 9_007_199_254_740_991;
const MAX_TEXT = "$ 90.071.992.547.409,91";
const MERCHANT =
	"Un comercio con el nombre más largo que acepta el núcleo, de ochenta letras Demo";
const START_DATE = "2026-01-01";

let longAccount: AccountOut;
let archivedAccount: AccountOut;
let huge: MovementOut;
let expense: MovementOut;
let voided: MovementOut;

test.beforeAll(async ({ request }) => {
	const core = coreWriter(request);
	// Tras un fallo esto se repite, y el núcleo no admite nombres iguales.
	const suffix = ` ${Date.now()}`;
	const wallet = (name: string) =>
		core.createAccount({
			name,
			type: "digital_wallet",
			initial_balance_cents: 0,
			start_date: START_DATE,
		});
	longAccount = await wallet(
		"Una cuenta con un nombre de sesenta caracteres exactos, Demo".slice(
			0,
			-suffix.length,
		) + suffix,
	);
	archivedAccount = await wallet(`Archivada${suffix}`);
	await core.archiveAccount(archivedAccount.id);

	huge = await core.createMovement({
		type: "income",
		amount_cents: MAX_CENTS,
		to_account_id: longAccount.id,
		category_id: await core.categoryId("Salario"),
		merchant: MERCHANT,
		note: "Una nota que se debe leer completa. ".repeat(5).trim(),
	});
	const food = await core.categoryId("Alimentación");
	const spend = (merchant: string) =>
		core.createMovement({
			type: "expense",
			amount_cents: 2_500_000,
			from_account_id: longAccount.id,
			category_id: food,
			merchant,
		});
	expense = await spend("Mercado Demo");
	voided = await spend("Anulado Demo");
	await core.voidMovement(voided.id);
});

/** El monto gigante desajustaría los totales de las demás pruebas. */
test.afterAll(async ({ request }) => {
	const core = coreWriter(request);
	await core.voidMovement(huge.id);
	await core.voidMovement(expense.id);
	await core.archiveAccount(longAccount.id);
});

interface Screen {
	name: string;
	open: (page: Page) => Promise<unknown>;
	/** Lo que aparece cuando la pantalla ya tiene sus datos. */
	ready: (page: Page) => Locator;
}

const button = (page: Page, name: string) =>
	page.getByRole("button", { name, exact: true });
const dialogTitle = (page: Page) =>
	page.getByRole("dialog").getByRole("heading").first();

/** Abre una dirección y, si hace falta, toca un botón. */
function screen(
	name: string,
	path: () => string,
	ready: Screen["ready"],
	thenTap?: (page: Page) => Locator,
): Screen {
	return {
		name,
		ready,
		open: async (page) => {
			await page.goto(path());
			await thenTap?.(page).tap();
		},
	};
}

const movementPath = (movement: () => MovementOut) => () =>
	`/movimientos/${movement().id}`;
const accountPath = () => `/cuentas/${longAccount.id}`;
const filters = (page: Page) => page.locator("summary", { hasText: "Filtros" });

const SCREENS: Screen[] = [
	screen(
		"Inicio",
		() => "/",
		(page) => page.getByRole("link", { name: "Ver todos" }),
	),
	screen(
		"Movimientos",
		() => "/movimientos",
		(page) => page.getByText(MERCHANT),
	),
	screen(
		"Movimientos, con los filtros abiertos",
		() => "/movimientos",
		(page) => page.getByRole("group", { name: "Cuentas" }),
		filters,
	),
	screen(
		"Movimiento gigante",
		movementPath(() => huge),
		(page) => page.getByRole("region", { name: "Historial" }),
	),
	screen(
		"Movimiento anulado",
		movementPath(() => voided),
		(page) => page.getByRole("region", { name: "Historial" }),
	),
	screen(
		"Anular",
		movementPath(() => expense),
		dialogTitle,
		(page) => button(page, "Anular"),
	),
	screen(
		"Corregir",
		() => `/movimientos/${huge.id}/corregir`,
		(page) => button(page, "Guardar cambios"),
	),
	screen(
		"Cuentas",
		() => "/cuentas",
		(page) => page.getByRole("link", { name: longAccount.name }),
	),
	screen("Cuenta", accountPath, (page) => page.getByText(MERCHANT)),
	screen("Ajustar", accountPath, dialogTitle, (page) =>
		button(page, "Ajustar"),
	),
	screen(
		"Cuenta nueva",
		() => "/cuentas/nueva",
		(page) => button(page, "Crear cuenta"),
	),
	screen(
		"Cuentas archivadas",
		() => "/cuentas/archivadas",
		(page) => page.getByRole("link", { name: archivedAccount.name }),
	),
	screen(
		"Más",
		() => "/mas",
		(page) => button(page, "Cerrar sesión"),
	),
	screen(
		"Cerrar todas las sesiones",
		() => "/mas",
		dialogTitle,
		(page) => button(page, "Cerrar todas las sesiones"),
	),
	screen(
		"Categorías, con las acciones abiertas",
		() => "/mas/categorias",
		(page) => button(page, "Renombrar"),
		(page) => page.locator("summary", { hasText: "Alimentación" }),
	),
	screen(
		"Categoría nueva",
		() => "/mas/categorias",
		dialogTitle,
		(page) => button(page, "Crear categoría"),
	),
	screen(
		"Registro",
		() => "/",
		(page) =>
			page
				.getByRole("group", { name: "Cuenta", exact: true })
				.getByText(longAccount.name),
		(page) => button(page, "Registrar movimiento"),
	),
];

async function check(page: Page, name: string) {
	// Un color a medio cambiar daría un contraste que nadie llega a ver.
	await page.waitForFunction(() => document.getAnimations().length === 0);
	const { violations } = await new AxeBuilder({ page })
		.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
		.analyze();
	const problems = violations.flatMap(({ id, nodes }) =>
		nodes.map((node) => `${id}: ${node.html} ${node.failureSummary}`),
	);
	expect.soft(problems, `${name}: axe`).toEqual([]);
	expect.soft(await smallControls(page), `${name}: tamaño`).toEqual([]);
	expect.soft(await sidewaysOverflow(page), `${name}: ancho`).toEqual([]);
}

test.describe("accessible, easy to touch and without sideways scrolling", () => {
	for (const colorScheme of ["light", "dark"] as const) {
		test.describe(colorScheme, () => {
			// `reducedMotion`: sin el giro del ícono de recargar.
			test.use({ colorScheme, contextOptions: { reducedMotion: "reduce" } });

			test(`the login, in ${colorScheme}`, async ({ page }) => {
				await page.goto("/");
				await expect(page.getByLabel("Contraseña")).toBeVisible();
				await expect(button(page, "Entrar")).toBeEnabled();
				await check(page, "Entrar");
			});

			test(`every screen, in ${colorScheme}`, async ({ page }) => {
				test.setTimeout(120_000);
				await startSession(page);
				for (const { name, open, ready } of SCREENS) {
					await test.step(name, async () => {
						await open(page);
						await expect(ready(page).first()).toBeVisible();
						await expect(
							page.getByText(/^Cargando/).filter({ visible: true }),
						).toHaveCount(0);
						await check(page, name);
					});
				}
			});
		});
	}
});

test("RF-23: the theme follows the one of the phone", async ({ page }) => {
	await page.goto("/");
	const background = () =>
		page
			.getByRole("dialog")
			.evaluate((element) => getComputedStyle(element).backgroundColor);
	await page.emulateMedia({ colorScheme: "light" });
	const light = await background();
	await page.emulateMedia({ colorScheme: "dark" });
	expect(await background()).not.toBe(light);
});

test("S002 CL-39: in the lists long texts end in «…» and huge amounts are whole", async ({
	page,
}) => {
	await startSession(page);
	const expectCut = async (text: Locator) => {
		await expect(text).toBeVisible();
		await expect(text).toHaveCSS("text-overflow", "ellipsis");
		expect(
			await text.evaluate(
				(element) => element.scrollWidth > element.clientWidth,
			),
		).toBe(true);
	};
	const main = page.getByRole("main");

	await page.goto("/movimientos");
	await expectCut(main.getByText(`Ingreso · ${MERCHANT}`));
	await expect(main.getByText(`+${MAX_TEXT}`).last()).toBeInViewport({
		ratio: 1,
	});

	await page.goto("/cuentas");
	await expectCut(main.getByText(longAccount.name));

	// En la ficha se lee completo.
	await page.goto(`/movimientos/${huge.id}`);
	for (const text of [MERCHANT, longAccount.name]) {
		const whole = main.getByText(text, { exact: true });
		await expect(whole).toBeVisible();
		expect(
			await whole.evaluate(
				(element) => element.scrollWidth <= element.clientWidth,
			),
		).toBe(true);
	}
	await expect(main.getByText(`+${MAX_TEXT}`)).toBeInViewport({ ratio: 1 });
});

test("RNF-9: an expense says it with a sign, not only with a color", async ({
	page,
}) => {
	await startSession(page);
	await page.goto("/movimientos");
	const row = page.getByRole("link", { name: /Mercado Demo/ }).first();
	await expect(row).toContainText("−$ 25.000");

	await page.goto(`/movimientos/${expense.id}`);
	await expect(page.getByRole("region", { name: "Monto" })).toContainText(
		"−$ 25.000",
	);
});
