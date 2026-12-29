import { useQueryClient } from "@tanstack/react-query";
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
	/** Borra del dispositivo todo lo de la persona y vuelve a pedir la contraseña. */
	logout: () => void;
	/** Cuántas veces se cerró sesión: lo guardado en memoria antes ya no vale. */
	signOuts: number;
}

const SessionContext = createContext<Session | null>(null);

interface SessionProviderProps {
	apiUrl: string;
	children: ReactNode;
}

export function SessionProvider({ apiUrl, children }: SessionProviderProps) {
	const queryClient = useQueryClient();
	const [password, setPassword] = useState(() => storage.get(PASSWORD_KEY));
	const [signOuts, setSignOuts] = useState(0);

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

	const logout = useCallback(() => {
		storage.clearAll();
		queryClient.clear();
		setPassword(null);
		setSignOuts((count) => count + 1);
	}, [queryClient]);

	const session = useMemo(
		() => ({ isActive: password !== null, api, login, logout, signOuts }),
		[password, api, login, logout, signOuts],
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
