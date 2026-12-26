import { QueryClient, useQuery } from "@tanstack/react-query";
import { ApiError } from "@/api/errors";
import type { AccountList, CategoryKind, CategoryUsageList } from "@/api/types";
import { useConnection } from "@/session/ConnectionProvider";
import { useSession } from "@/session/SessionProvider";

const MAX_QUERY_RETRIES = 1;

/** Solo se repite un corte de red: repetir un 401 gastaría intentos de entrada. */
function shouldRetryQuery(failureCount: number, error: Error): boolean {
	return (
		failureCount < MAX_QUERY_RETRIES &&
		error instanceof ApiError &&
		error.kind === "network"
	);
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
