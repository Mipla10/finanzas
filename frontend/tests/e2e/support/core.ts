import { type APIRequestContext, expect } from "@playwright/test";
import type {
	AccountCreate,
	AccountOut,
	BalancesOut,
	CategoryList,
	MovementCreate,
	MovementListOut,
} from "@/api/types";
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

/** Prepara datos en el núcleo, para no tener que registrarlos en la pantalla. */
export function coreWriter(request: APIRequestContext) {
	const headers = { Authorization: `Bearer ${E2E_PASSWORD}` };
	async function post<T>(path: string, data: object): Promise<T> {
		const response = await request.post(`${API_URL}/api/v1${path}`, {
			headers,
			data,
		});
		expect(response.status(), await response.text()).toBe(201);
		return response.json();
	}
	return {
		createAccount: (account: AccountCreate) =>
			post<AccountOut>("/accounts", account),
		createMovement: (movement: MovementCreate) => post("/movements", movement),
		categoryId: async (name: string): Promise<string> => {
			const response = await request.get(`${API_URL}/api/v1/categories`, {
				headers,
			});
			const { items }: CategoryList = await response.json();
			const category = items.find((candidate) => candidate.name === name);
			if (!category) {
				throw new Error(`No existe la categoría «${name}».`);
			}
			return category.id;
		},
	};
}
