import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useMemo,
	useState,
} from "react";
import { type ApiClient, createApiClient } from "@/api/client";
import type { BalancesOut } from "@/api/types";
import * as storage from "@/lib/storage";

const PASSWORD_KEY = "v1.password";

export interface Session {
	/** Hay contraseña. Sin ella no se debe pedir nada: contaría como intento fallido. */
	isActive: boolean;
	api: ApiClient;
	/** Prueba la contraseña y, si sirve, la recuerda. Si no, lanza un `ApiError`. */
	login: (password: string) => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

interface SessionProviderProps {
	apiUrl: string;
	children: ReactNode;
}

export function SessionProvider({ apiUrl, children }: SessionProviderProps) {
	const [password, setPassword] = useState(() => storage.get(PASSWORD_KEY));

	// Cada contraseña tiene su propio cliente: así, un 401 que llega tarde solo
	// olvida la contraseña con la que se envió, no una más nueva.
	const api = useMemo(
		() =>
			createApiClient({
				baseUrl: apiUrl,
				getPassword: () => password,
				onUnauthorized: () => {
					if (storage.get(PASSWORD_KEY) === password) {
						storage.remove(PASSWORD_KEY);
					}
					setPassword((current) => (current === password ? null : current));
				},
			}),
		[apiUrl, password],
	);

	const login = useCallback(
		async (candidate: string) => {
			const probe = createApiClient({
				baseUrl: apiUrl,
				getPassword: () => candidate,
				onUnauthorized: () => {},
			});
			await probe.request<BalancesOut>("GET", "/balances");
			storage.set(PASSWORD_KEY, candidate);
			setPassword(candidate);
		},
		[apiUrl],
	);

	const session = useMemo(
		() => ({ isActive: password !== null, api, login }),
		[password, api, login],
	);

	return <SessionContext value={session}>{children}</SessionContext>;
}

export function useSession(): Session {
	const session = useContext(SessionContext);
	if (!session) {
		throw new Error("useSession debe usarse dentro de <SessionProvider>.");
	}
	return session;
}
