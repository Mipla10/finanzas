import {
	type APIRequestContext,
	expect,
	type Locator,
	type Page,
	test,
} from "@playwright/test";
import type { AccountCreate, AccountOut } from "@/api/types";
import { coreWriter } from "./support/core";
import { startSession } from "./support/session";

const START_DATE = "2026-01-01";

/**
 * Los tres celulares comparten la base: cada prueba usa sus propias cuentas, con
 * un nombre que no se repite aunque la prueba se vuelva a correr.
 */
function unique(name: string): string {
	const { project, retry, repeatEachIndex } = test.info();
	return `${name} ${project.name}${retry}${repeatEachIndex}`;
}

function createWallet(
	request: APIRequestContext,
	name: string,
	balanceCents: number,
	changes: Partial<AccountCreate> = {},
): Promise<AccountOut> {
	return coreWriter(request).createAccount({
		name: unique(name),
		type: "digital_wallet",
		initial_balance_cents: balanceCents,
		start_date: START_DATE,
		...changes,
	});
}

const dialog = (page: Page) => page.getByRole("dialog");
const region = (page: Page, name: string) => page.getByRole("region", { name });
const option = (scope: Page | Locator, group: string, name: string) =>
	scope
		.getByRole("group", { name: group, exact: true })
		.getByText(name, { exact: true });
const openTab = (page: Page, name: string) =>
	page
		.getByRole("navigation", { name: "Principal" })
		.getByRole("link", { name })
		.tap();
/** La fila de una cuenta en la pestaña Cuentas. */
const accountRow = (page: Page, name: string) =>
	page.getByRole("main").getByRole("link", { name });

interface Registration {
	type: string;
	amount: string;
	/** Grupo del formulario → opción que se toca. */
	choices: Record<string, string>;
}

/** Llena la hoja de registro, sin guardar. */
async function fillRegister(page: Page, registration: Registration) {
	const { type, amount, choices } = registration;
	await page.getByRole("button", { name: "Registrar movimiento" }).tap();
	await option(dialog(page), "Tipo", type).tap();
	await dialog(page).getByRole("textbox", { name: "Monto" }).fill(amount);
	for (const [group, name] of Object.entries(choices)) {
		await option(dialog(page), group, name).tap();
	}
}

async function register(page: Page, registration: Registration) {
	await fillRegister(page, registration);
	await dialog(page)
		.getByRole("button", { name: /^(Guardar|Transferir) / })
		.tap();
	await expect(dialog(page)).toBeHidden();
}

/** Toca una acción de la pantalla y la confirma en su diálogo. */
async function confirmAction(page: Page, label: string) {
	await page
		.getByRole("main")
		.getByRole("button", { name: label, exact: true })
		.tap();
	await confirm(page, label);
}
const confirm = (page: Page, label: string) =>
	dialog(page).getByRole("button", { name: label, exact: true }).tap();

test.beforeEach(async ({ page }) => {
	await startSession(page);
	await page.goto("/");
});

test.describe("register and see it", () => {
	test("a quick register shows up in Movimientos and in the balance of Cuentas", async ({
		page,
		request,
	}) => {
		const wallet = await createWallet(request, "Rápida", 10_000_000);
		await register(page, {
			type: "Gasto",
			amount: "25000",
			choices: { Categoría: "Alimentación", Cuenta: wallet.name },
		});

		await openTab(page, "Movimientos");
		const latest = region(page, "Hoy").getByRole("listitem").first();
		await expect(latest).toContainText("Alimentación");
		await expect(latest).toContainText("−$ 25.000");

		await openTab(page, "Cuentas");
		await expect(accountRow(page, wallet.name)).toContainText("$ 75.000");
	});

	test("income, transfer and yield move the balances exactly", async ({
		page,
		request,
	}) => {
		const from = await createWallet(request, "Origen", 10_000_000);
		const to = await createWallet(request, "Destino", 0);

		await register(page, {
			type: "Ingreso",
			amount: "50.000,50",
			choices: { Categoría: "Salario", Cuenta: from.name },
		});
		await expect(
			page.getByText("Ingreso guardado: $ 50.000,50 · Salario"),
		).toBeVisible();
		await register(page, {
			type: "Transferencia",
			amount: "30000",
			choices: { "Cuenta de origen": from.name, "Cuenta de destino": to.name },
		});
		await expect(
			page.getByText(
				`Transferencia guardada: $ 30.000 · ${from.name} → ${to.name}`,
			),
		).toBeVisible();
		await register(page, {
			type: "Rendimiento",
			amount: "12,34",
			choices: { Cuenta: to.name },
		});
		await expect(page.getByText("Rendimiento guardado: $ 12,34")).toBeVisible();

		await openTab(page, "Cuentas");
		await expect(accountRow(page, from.name)).toContainText("$ 120.000,50");
		await expect(accountRow(page, to.name)).toContainText("$ 30.012,34");
	});

	test("S002 CL-15: an expense above the balance is saved and warns with the resulting balance", async ({
		page,
		request,
	}) => {
		const wallet = await createWallet(request, "Corta", 1_000_000);
		await register(page, {
			type: "Gasto",
			amount: "25000",
			choices: { Categoría: "Transporte", Cuenta: wallet.name },
		});

		await expect(
			page.getByText("Gasto guardado: $ 25.000 · Transporte"),
		).toBeVisible();
		await expect(
			page.getByText(
				`La cuenta ${wallet.name} quedó con saldo negativo. Saldo: -$ 15.000`,
			),
		).toBeVisible();
	});

	test("S002 CL-17: a date before the start of the account is rejected next to the date", async ({
		page,
		request,
	}) => {
		const wallet = await createWallet(request, "Nueva", 1_000_000, {
			start_date: "2026-06-01",
		});
		await fillRegister(page, {
			type: "Gasto",
			amount: "5000",
			choices: { Categoría: "Transporte", Cuenta: wallet.name },
		});
		const date = dialog(page).getByLabel("Otra fecha");
		await date.fill("2026-05-31");
		await confirm(page, `Guardar en ${wallet.name}`);

		await expect(date).toHaveAccessibleDescription(
			new RegExp(`La fecha es anterior al inicio de la cuenta ${wallet.name}`),
		);
		await expect(
			dialog(page).getByRole("textbox", { name: "Monto" }),
		).toHaveValue("5000");
	});
});

test("corrects a movement, sees its history and voids it", async ({
	page,
	request,
}) => {
	const wallet = await createWallet(request, "Corregida", 10_000_000);
	const core = coreWriter(request);
	await core.createMovement({
		type: "expense",
		amount_cents: 2_500_000,
		from_account_id: wallet.id,
		category_id: await core.categoryId("Alimentación"),
	});
	await page.goto(`/cuentas/${wallet.id}`);
	await region(page, "Hoy").getByRole("link").tap();

	await page.getByRole("link", { name: "Corregir" }).tap();
	await page.getByRole("textbox", { name: "Monto" }).fill("30000");
	await page.getByRole("button", { name: "Guardar cambios" }).tap();
	await expect(
		page.getByText("Cambios guardados: $ 30.000 · Alimentación"),
	).toBeVisible();
	const history = region(page, "Historial").getByRole("listitem");
	await expect(history).toHaveCount(2);
	await expect(history.nth(1)).toContainText(
		"Monto: antes $ 25.000, ahora $ 30.000",
	);

	await page.getByRole("button", { name: "Anular" }).tap();
	await dialog(page).getByLabel("Motivo (opcional)").fill("Prueba del robot");
	await confirm(page, "Anular");
	await expect(page.getByText("Movimiento anulado")).toBeVisible();
	await expect(history).toHaveCount(3);
	await expect(history.nth(2)).toContainText("Motivo: Prueba del robot");
	await expect(page.getByRole("link", { name: "Corregir" })).toHaveCount(0);

	// El saldo se recupera completo.
	await openTab(page, "Cuentas");
	await expect(accountRow(page, wallet.name)).toContainText("$ 100.000");
});

test("adjusts to the real balance: with a difference, and when it already matches", async ({
	page,
	request,
}) => {
	const wallet = await createWallet(request, "Ajustada", 10_000_000);
	await page.goto(`/cuentas/${wallet.id}`);
	const adjustTo = async (balance: string) => {
		await page.getByRole("button", { name: "Ajustar" }).tap();
		await dialog(page)
			.getByRole("textbox", { name: "Saldo real" })
			.fill(balance);
		await confirm(page, "Ajustar");
	};

	await adjustTo("85.000,50");
	await expect(
		dialog(page).getByText("Ajuste creado: salida de $ 14.999,50."),
	).toBeVisible();
	await confirm(page, "Listo");
	await expect(region(page, "Saldo propio")).toContainText("$ 85.000,50");

	await adjustTo("85.000,50");
	await expect(
		dialog(page).getByText(
			"La cuenta ya cuadra: su saldo es $ 85.000,50. No se creó ningún ajuste.",
		),
	).toBeVisible();
	await confirm(page, "Listo");
	await expect(region(page, "Hoy").getByRole("listitem")).toHaveCount(1);
});

test("S002 CL-23: creates, archives and deletes accounts; a bank waits for its pockets", async ({
	page,
}) => {
	const bank = unique("Banco Robot");
	const pocket = unique("Bolsillo Robot");
	const create = async (
		name: string,
		type: string,
		choose?: () => Promise<void>,
	) => {
		await page.goto("/cuentas/nueva");
		await page.getByLabel("Nombre").fill(name);
		await option(page, "Tipo", type).tap();
		await choose?.();
		await page.getByRole("textbox", { name: "Saldo inicial" }).fill("0");
		await page.getByRole("button", { name: "Crear cuenta" }).tap();
		await expect(page.getByText(`Cuenta creada: ${name}`)).toBeVisible();
	};
	await create(bank, "Banco");
	await create(pocket, "Bolsillo", () =>
		option(page, "Banco del bolsillo", bank).tap(),
	);

	await accountRow(page, bank).tap();
	await confirmAction(page, "Archivar");
	await expect(
		dialog(page).getByText(`Primero archiva sus bolsillos activos: ${pocket}.`),
	).toBeVisible();
	await confirm(page, "Cancelar");

	await openTab(page, "Cuentas");
	await accountRow(page, pocket).tap();
	await confirmAction(page, "Archivar");
	await expect(page.getByRole("button", { name: "Desarchivar" })).toBeVisible();
	await confirmAction(page, "Borrar");
	await expect(page.getByText(`Cuenta borrada: ${pocket}`)).toBeVisible();

	await page.goto("/cuentas");
	await accountRow(page, bank).tap();
	await confirmAction(page, "Borrar");
	await expect(page).toHaveURL("/cuentas");
	await expect(accountRow(page, "Banco Demo")).toBeVisible();
	await expect(accountRow(page, bank)).toHaveCount(0);
});

test("S002 CL-24: creates, archives and deletes a category; a used one cannot be deleted", async ({
	page,
	request,
}) => {
	const name = unique("Ventas Robot");
	const wallet = await createWallet(request, "Usada", 10_000_000);
	const core = coreWriter(request);
	await core.createMovement({
		type: "expense",
		amount_cents: 100_000,
		from_account_id: wallet.id,
		category_id: await core.categoryId("Alimentación"),
	});
	const row = (category: string) =>
		page.getByRole("main").getByRole("listitem").filter({ hasText: category });
	/** Las acciones están plegadas, y siguen a la vista si ya se abrieron. */
	const act = async (category: string, action: string) => {
		const button = row(category).getByRole("button", {
			name: action,
			exact: true,
		});
		if (!(await button.isVisible())) {
			await row(category).locator("summary").tap();
		}
		await button.tap();
		await confirm(page, action);
	};
	await page.goto("/mas/categorias");

	await page.getByRole("button", { name: "Crear categoría" }).tap();
	await dialog(page).getByLabel("Nombre").fill(name);
	await option(dialog(page), "Clase", "Ingreso").tap();
	await confirm(page, "Crear");
	await expect(region(page, "Ingreso")).toContainText(name);
	await act(name, "Archivar");
	await expect(region(page, "Archivadas")).toContainText(name);
	await act(name, "Borrar");
	await expect(page.getByText(`Categoría borrada: ${name}`)).toBeVisible();
	await expect(row(name)).toHaveCount(0);

	await act("Alimentación", "Borrar");
	await expect(
		dialog(page).getByText(
			"La categoría ya se usó: archívala en vez de borrarla.",
		),
	).toBeVisible();
});

test("120 movements load in parts, and the filters count them all", async ({
	page,
	request,
}) => {
	const TOTAL = 120;
	const wallet = await createWallet(request, "Llena", 100_000_000);
	const core = coreWriter(request);
	const categoryId = await core.categoryId("Transporte");
	// Un gasto diario de $ 1.000 desde el 1 de enero; el comercio lo identifica.
	for (let index = 0; index < TOTAL; index++) {
		const date = new Date(Date.UTC(2026, 0, 1 + index));
		await core.createMovement({
			type: "expense",
			amount_cents: 100_000,
			date: date.toISOString().slice(0, 10),
			from_account_id: wallet.id,
			category_id: categoryId,
			merchant: `Comercio ${index + 1}.`,
		});
	}
	const offsets: (string | null)[] = [];
	page.on("request", (sent) => {
		const { pathname, searchParams } = new URL(sent.url());
		if (
			sent.method() === "GET" &&
			pathname.endsWith("/movements") &&
			searchParams.has("account_id")
		) {
			offsets.push(searchParams.get("offset"));
		}
	});

	await openTab(page, "Movimientos");
	await page.locator("summary", { hasText: "Filtros" }).tap();
	await option(page, "Cuentas", wallet.name).tap();
	await page.locator("summary", { hasText: "Filtros" }).tap();
	const rows = page.getByRole("main").getByRole("listitem");
	await expect(rows).toHaveCount(50);
	await expect(region(page, "Totales")).toContainText("$ 120.000");

	await rows.last().scrollIntoViewIfNeeded();
	await expect(rows).toHaveCount(100);
	await rows.last().scrollIntoViewIfNeeded();
	await expect(rows).toHaveCount(TOTAL);
	const merchants = (await rows.allTextContents()).map(
		(text) => text.match(/Comercio \d+\./)?.[0],
	);
	expect(new Set(merchants).size).toBe(TOTAL);
	expect(offsets.map((offset) => offset ?? "0")).toEqual(["0", "50", "100"]);

	await option(page, "Fechas", "Otro rango").tap();
	await page.getByLabel("Desde").fill("2026-01-01");
	await page.getByLabel("Hasta").fill("2026-01-31");
	await expect(rows).toHaveCount(31);
	await expect(region(page, "Totales")).toContainText("$ 31.000");
});
