import {
	QueryClient,
	useInfiniteQuery,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useCallback } from "react";
import { ApiError } from "@/api/errors";
import type {
	AccountList,
	BalancesOut,
	CategoryKind,
	CategoryList,
	CategoryUsageList,
	HistoryOut,
	MerchantList,
	MovementListOut,
	MovementOut,
	MovementType,
} from "@/api/types";
import type { DateRange } from "@/lib/dates";
import { useConnection } from "@/session/ConnectionProvider";
import { useSession } from "@/session/SessionProvider";

const MAX_QUERY_RETRIES = 1;
/** El máximo que permite el núcleo. */
const MERCHANTS_LIMIT = 200;
const LATEST_LIMIT = 10;
const PAGE_LIMIT = 50;

/** Con los nombres del núcleo: se envían tal cual. */
export type MovementQuery = {
	date_from?: string;
	date_to?: string;
	account_id?: readonly string[];
	category_id?: readonly string[];
	type?: readonly MovementType[];
	include_voided?: boolean;
};

/** Solo se repite un corte de red: repetir un 401 gastaría intentos de entrada. */
function shouldRetryQuery(failureCount: number, error: Error): boolean {
	return (
		failureCount < MAX_QUERY_RETRIES &&
		error instanceof ApiError &&
		error.kind === "network"
	);
}

/** Lo que cambia al guardar un movimiento: se vuelve a pedir (plan §4.3). */
const MOVEMENT_QUERY_KEYS = [
	"balances",
	"monthTotals",
	"latestMovements",
	"movements",
	"accountMovements",
	"categoryUsage",
	"merchants",
] as const;

/**
 * Vuelve a pedir todo lo que cambia con un movimiento nuevo. Con el `id` de uno
 * que se corrigió o anuló, también su detalle y su historial.
 */
export function useReloadMovementData(): (id?: string) => void {
	const queryClient = useQueryClient();
	return useCallback(
		(id) => {
			const keys: string[][] = MOVEMENT_QUERY_KEYS.map((key) => [key]);
			if (id) {
				keys.push(["movement", id], ["history", id]);
			}
			for (const queryKey of keys) {
				queryClient.invalidateQueries({ queryKey });
			}
		},
		[queryClient],
	);
}

/** Donde aparecen los nombres de las cuentas y de las categorías. */
const NAME_QUERY_KEYS = [
	"latestMovements",
	"movements",
	"accountMovements",
	"movement",
	"history",
] as const;

function useReload(keys: readonly string[]): () => void {
	const queryClient = useQueryClient();
	return useCallback(() => {
		for (const key of keys) {
			queryClient.invalidateQueries({ queryKey: [key] });
		}
	}, [queryClient, keys]);
}

const ACCOUNT_QUERY_KEYS = ["accounts", "balances", ...NAME_QUERY_KEYS];

/** Vuelve a pedir lo que cambia al administrar una cuenta. */
export function useReloadAccountData(): () => void {
	return useReload(ACCOUNT_QUERY_KEYS);
}

const CATEGORY_QUERY_KEYS = ["categories", "categoryUsage", ...NAME_QUERY_KEYS];

/** Vuelve a pedir lo que cambia al administrar una categoría. */
export function useReloadCategoryData(): () => void {
	return useReload(CATEGORY_QUERY_KEYS);
}

/**
 * Valor de `enabled` para toda consulta: sin contraseña contaría como intento
 * fallido, y con el núcleo dormido solo habría varias peticiones esperando.
 */
export function useQueriesEnabled(): boolean {
	const { isActive } = useSession();
	const { canSave } = useConnection();
	return isActive && canSave;
}

/** Todas las cuentas, también las archivadas, en el orden del núcleo. */
export function useAccounts(isActive: boolean) {
	const { api } = useSession();
	const isEnabled = useQueriesEnabled();
	return useQuery({
		queryKey: ["accounts"],
		queryFn: () =>
			api.request<AccountList>("GET", "/accounts", {
				query: { include_archived: true },
			}),
		enabled: isEnabled && isActive,
	});
}

/** Todas las categorías, también las archivadas. */
export function useCategories() {
	const { api } = useSession();
	const isEnabled = useQueriesEnabled();
	return useQuery({
		queryKey: ["categories"],
		queryFn: () =>
			api.request<CategoryList>("GET", "/categories", {
				query: { include_archived: true },
			}),
		enabled: isEnabled,
	});
}

/** Categorías activas de una clase, de más a menos usadas. */
export function useCategoryUsage(kind: CategoryKind, isActive: boolean) {
	const { api } = useSession();
	const isEnabled = useQueriesEnabled();
	return useQuery({
		queryKey: ["categoryUsage", kind],
		queryFn: () =>
			api.request<CategoryUsageList>("GET", "/categories/usage", {
				query: { kind },
			}),
		enabled: isEnabled && isActive,
	});
}

/**
 * Comercios más usados. Se piden al abrir la app y al volver a ella, no cada vez
 * que el formulario se vacía y se monta de nuevo.
 */
export function useMerchants() {
	const { api } = useSession();
	const isEnabled = useQueriesEnabled();
	return useQuery({
		queryKey: ["merchants"],
		queryFn: () =>
			api.request<MerchantList>("GET", "/merchants", {
				query: { limit: MERCHANTS_LIMIT },
			}),
		enabled: isEnabled,
		refetchOnMount: false,
	});
}

/** Saldo de cada cuenta, subtotales por banco y total. */
export function useBalances() {
	const { api } = useSession();
	const isEnabled = useQueriesEnabled();
	return useQuery({
		queryKey: ["balances"],
		queryFn: () => api.request<BalancesOut>("GET", "/balances"),
		enabled: isEnabled,
	});
}

/** Solo interesan los totales: el núcleo exige pedir al menos un movimiento. */
export function useMonthTotals({ from, to }: DateRange) {
	const { api } = useSession();
	const isEnabled = useQueriesEnabled();
	return useQuery({
		queryKey: ["monthTotals", from, to],
		queryFn: () =>
			api.request<MovementListOut>("GET", "/movements", {
				query: { date_from: from, date_to: to, limit: 1 },
			}),
		enabled: isEnabled,
	});
}

/** Los últimos de cualquier mes: el día 1 la lista no amanece vacía. */
export function useLatestMovements() {
	const { api } = useSession();
	const isEnabled = useQueriesEnabled();
	return useQuery({
		queryKey: ["latestMovements"],
		queryFn: () =>
			api.request<MovementListOut>("GET", "/movements", {
				query: { limit: LATEST_LIMIT },
			}),
		enabled: isEnabled,
	});
}

/**
 * La lista filtrada, de a 50. Pedir más no vuelve a pedir lo que ya se ve. Con
 * `accountId`, solo los movimientos de esa cuenta.
 */
export function useMovements(filters: MovementQuery, accountId?: string) {
	const { api } = useSession();
	const isEnabled = useQueriesEnabled();
	return useInfiniteQuery({
		queryKey: accountId
			? ["accountMovements", accountId, filters]
			: ["movements", filters],
		queryFn: ({ pageParam }) =>
			api.request<MovementListOut>("GET", "/movements", {
				query: {
					...filters,
					...(accountId && { account_id: accountId }),
					limit: PAGE_LIMIT,
					offset: pageParam,
				},
			}),
		initialPageParam: 0,
		getNextPageParam: ({ items, page }) => {
			const next = page.offset + items.length;
			return items.length > 0 && next < page.total_items ? next : undefined;
		},
		enabled: isEnabled,
		// Al salir se olvida: al volver empieza desde la primera página (CL-48).
		gcTime: 0,
	});
}

/** Un movimiento con todos sus datos, también si está anulado. */
export function useMovement(id: string) {
	const { api } = useSession();
	const isEnabled = useQueriesEnabled();
	return useQuery({
		queryKey: ["movement", id],
		queryFn: () => api.request<MovementOut>("GET", `/movements/${id}`),
		enabled: isEnabled,
	});
}

/** Todas sus versiones, en orden, y la anulación si la hay. */
export function useMovementHistory(id: string) {
	const { api } = useSession();
	const isEnabled = useQueriesEnabled();
	return useQuery({
		queryKey: ["history", id],
		queryFn: () => api.request<HistoryOut>("GET", `/movements/${id}/history`),
		enabled: isEnabled,
	});
}

export function createQueryClient(): QueryClient {
	return new QueryClient({
		defaultOptions: {
			queries: {
				staleTime: 0,
				refetchOnMount: "always",
				refetchOnWindowFocus: true,
				retry: shouldRetryQuery,
				networkMode: "always",
			},
			mutations: {
				retry: false,
				// Con el modo por defecto, un guardado sin conexión quedaría en espera
				// y se enviaría solo al volver la red (RF-12: nunca se reintenta).
				networkMode: "always",
			},
		},
	});
}
