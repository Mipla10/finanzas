import type { AccountCreate, AccountOut } from "@/api/types";
import { API_URL, E2E_PASSWORD } from "./env";

const START_DATE = "2026-01-01";

/** Entra al núcleo y devuelve la cookie de sesión. */
async function signIn(): Promise<string> {
	const response = await fetch(`${API_URL}/api/v1/session`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ password: E2E_PASSWORD }),
	});
	const [cookie] = response.headers.getSetCookie();
	if (!response.ok || !cookie) {
		throw new Error(`No se pudo entrar al núcleo: ${response.status}`);
	}
	return cookie.split(";")[0];
}

async function createAccount(
	cookie: string,
	account: AccountCreate,
): Promise<AccountOut> {
	const response = await fetch(`${API_URL}/api/v1/accounts`, {
		method: "POST",
		headers: { Cookie: cookie, "Content-Type": "application/json" },
		body: JSON.stringify(account),
	});
	if (!response.ok) {
		throw new Error(
			`No se pudo crear «${account.name}»: ${response.status} ${await response.text()}`,
		);
	}
	return response.json();
}

/** Cuentas sintéticas. La base llega vacía: se reinicia al arrancar el núcleo. */
export default async function globalSetup() {
	const cookie = await signIn();
	const bank = await createAccount(cookie, {
		name: "Banco Demo",
		type: "bank",
		initial_balance_cents: 100_000_000,
		start_date: START_DATE,
	});
	await createAccount(cookie, {
		name: "Bolsillo Demo",
		type: "pocket",
		parent_id: bank.id,
		initial_balance_cents: 50_000_000,
		start_date: START_DATE,
	});
	await createAccount(cookie, {
		name: "Billetera Demo",
		type: "digital_wallet",
		initial_balance_cents: 20_000_000,
		start_date: START_DATE,
	});
}
