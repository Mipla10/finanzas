import { useQueryClient } from "@tanstack/react-query";
import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { flushSync } from "react-dom";
import { createApiClient } from "@/api/client";
import { ApiError } from "@/api/errors";
import type { HealthOut } from "@/api/types";

/** El núcleo dormido puede tardar cerca de un minuto en contestar (RF-3). */
const WAKE_TIMEOUT_MS = 90_000;

export type ConnectionStatus = "connecting" | "ready" | "failed" | "offline";

export interface Connection {
	status: ConnectionStatus;
	/** Solo se guarda, se entra o se piden datos cuando el núcleo ya contestó. */
	canSave: boolean;
	/** Avisa al núcleo para que despierte. Si ya hay un aviso en curso, no hace nada. */
	wakeUp: () => void;
}

const ConnectionContext = createContext<Connection | null>(null);

interface ConnectionProviderProps {
	apiUrl: string;
	children: ReactNode;
}

export function ConnectionProvider({
	apiUrl,
	children,
}: ConnectionProviderProps) {
	const queryClient = useQueryClient();
	const [status, setStatus] = useState<ConnectionStatus>("connecting");
	// Aviso en curso. Si se pierde la red se descarta, y su respuesta se ignora.
	const currentWake = useRef<symbol | null>(null);

	const wakeUp = useCallback(async () => {
		if (currentWake.current) {
			return;
		}
		const wake = Symbol("wake");
		currentWake.current = wake;
		setStatus("connecting");

		// Sin contraseña: /health es público y debe funcionar antes de entrar.
		const client = createApiClient({
			baseUrl: apiUrl,
			getPassword: () => null,
			onUnauthorized: () => {},
		});
		let result: ConnectionStatus = "ready";
		try {
			await client.request<HealthOut>("GET", "/health", {
				timeoutMs: WAKE_TIMEOUT_MS,
			});
		} catch {
			result = navigator.onLine ? "failed" : "offline";
		}
		if (currentWake.current === wake) {
			currentWake.current = null;
			setStatus(result);
		}
	}, [apiUrl]);

	useEffect(() => {
		wakeUp();

		function handleOffline() {
			currentWake.current = null;
			setStatus("offline");
		}
		function handleVisibility() {
			if (document.visibilityState === "visible") {
				// TanStack Query escucha este mismo evento justo después. Con
				// flushSync, las consultas ya están en pausa cuando intenta recargarlas,
				// así que esperan a que el núcleo despierte.
				flushSync(() => {
					wakeUp();
				});
			}
		}
		window.addEventListener("online", wakeUp);
		window.addEventListener("offline", handleOffline);
		document.addEventListener("visibilitychange", handleVisibility);
		return () => {
			window.removeEventListener("online", wakeUp);
			window.removeEventListener("offline", handleOffline);
			document.removeEventListener("visibilitychange", handleVisibility);
		};
	}, [wakeUp]);

	// navigator.onLine no es fiable en todos los celulares: una consulta que
	// falla por red también cuenta como estar sin conexión (plan §4.4).
	useEffect(
		() =>
			queryClient.getQueryCache().subscribe((event) => {
				if (
					event.type === "updated" &&
					event.action.type === "error" &&
					event.action.error instanceof ApiError &&
					event.action.error.kind === "network" &&
					!currentWake.current
				) {
					setStatus("offline");
				}
			}),
		[queryClient],
	);

	const connection = useMemo(
		() => ({ status, canSave: status === "ready", wakeUp }),
		[status, wakeUp],
	);

	return <ConnectionContext value={connection}>{children}</ConnectionContext>;
}

export function useConnection(): Connection {
	const connection = useContext(ConnectionContext);
	if (!connection) {
		throw new Error(
			"useConnection debe usarse dentro de <ConnectionProvider>.",
		);
	}
	return connection;
}
