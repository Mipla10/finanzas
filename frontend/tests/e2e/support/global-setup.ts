import type { AccountCreate, AccountOut } from "@/api/types";
import { API_URL, E2E_PASSWORD } from "./env";

const START_DATE = "2026-01-01";

async function createAccount(account: AccountCreate): Promise<AccountOut> {
	const response = await fetch(`${API_URL}/api/v1/accounts`, {
		method: "POST",
		headers: {
			Authorization: `Bearer ${E2E_PASSWORD}`,
			"Content-Type": "application/json",
		},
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
	const bank = await createAccount({
		name: "Banco Demo",
		type: "bank",
		initial_balance_cents: 100_000_000,
		start_date: START_DATE,
	});
	await createAccount({
		name: "Bolsillo Demo",
		type: "pocket",
		parent_id: bank.id,
		initial_balance_cents: 50_000_000,
		start_date: START_DATE,
	});
	await createAccount({
		name: "Billetera Demo",
		type: "digital_wallet",
		initial_balance_cents: 20_000_000,
		start_date: START_DATE,
	});
}
