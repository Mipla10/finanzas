import { type APIRequestContext, expect } from "@playwright/test";
import type {
	AccountCreate,
	AccountOut,
	BalancesOut,
	CategoryList,
	MovementCreate,
	MovementListOut,
	MovementOut,
	MovementWithWarnings,
} from "@/api/types";
import { API_URL, E2E_PASSWORD } from "./env";

/** Entra al núcleo una sola vez, antes de la primera petición. */
function coreSession(request: APIRequestContext) {
	let opening: Promise<void> | undefined;
	async function open() {
		// La cookie queda guardada en `request`.
		const response = await request.post(`${API_URL}/api/v1/session`, {
			data: { password: E2E_PASSWORD },
		});
		expect(response.status()).toBe(204);
	}
	return () => {
		opening ??= open();
		return opening;
	};
}

/** Pregunta directamente al núcleo, sin pasar por la web. */
export function coreReader(request: APIRequestContext) {
	const signIn = coreSession(request);
	async function get<T>(path: string): Promise<T> {
		await signIn();
		const response = await request.get(`${API_URL}/api/v1${path}`);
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
	const signIn = coreSession(request);
	async function post<T>(path: string, data?: object): Promise<T> {
		await signIn();
		const response = await request.post(`${API_URL}/api/v1${path}`, { data });
		expect(response.ok(), await response.text()).toBe(true);
		return response.json();
	}
	return {
		createAccount: (account: AccountCreate) =>
			post<AccountOut>("/accounts", account),
		archiveAccount: (id: string) => post(`/accounts/${id}/archive`),
		createMovement: async (movement: MovementCreate): Promise<MovementOut> => {
			const saved = await post<MovementWithWarnings>("/movements", movement);
			return saved.movement;
		},
		voidMovement: (id: string) => post(`/movements/${id}/void`, {}),
		categoryId: async (name: string): Promise<string> => {
			await signIn();
			const response = await request.get(`${API_URL}/api/v1/categories`);
			const { items }: CategoryList = await response.json();
			const category = items.find((candidate) => candidate.name === name);
			if (!category) {
				throw new Error(`No existe la categoría «${name}».`);
			}
			return category.id;
		},
	};
}
