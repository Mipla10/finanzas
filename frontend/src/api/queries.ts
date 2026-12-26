import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "@/api/errors";

const MAX_QUERY_RETRIES = 1;

/** Solo se repite un corte de red: repetir un 401 gastaría intentos de entrada. */
function shouldRetryQuery(failureCount: number, error: Error): boolean {
	return (
		failureCount < MAX_QUERY_RETRIES &&
		error instanceof ApiError &&
		error.kind === "network"
	);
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
