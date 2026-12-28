import { type APIRequestContext, expect } from "@playwright/test";
import type { BalancesOut, MovementListOut } from "@/api/types";
import { API_URL, E2E_PASSWORD } from "./env";

/** Pregunta directamente al núcleo, sin pasar por la web. */
export function coreReader(request: APIRequestContext) {
	async function get<T>(path: string): Promise<T> {
		const response = await request.get(`${API_URL}/api/v1${path}`, {
			headers: { Authorization: `Bearer ${E2E_PASSWORD}` },
		});
		expect(response.ok()).toBe(true);
		return response.json();
	}
	return {
		movements: () => get<MovementListOut>("/movements?limit=1"),
		balanceOf: async (name: string): Promise<number> => {
			const { accounts } = await get<BalancesOut>("/balances");
			const account = accounts.find((candidate) => candidate.name === name);
			if (!account) {
				throw new Error(`No existe la cuenta «${name}».`);
			}
			return account.balance_cents;
		},
	};
}
