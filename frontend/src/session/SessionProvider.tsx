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
import { type ApiClient, createApiClient } from "@/api/client";
import { ApiError } from "@/api/errors";
import { SIGN_OUT_MESSAGES } from "@/lib/messages";
import * as storage from "@/lib/storage";

/** Marca sin secreto: solo decide si mostrar el login al abrir (plan §4.5). */
const HAS_SESSION_KEY = "v1.hasSession";
/** Aquí guardaban la contraseña las versiones anteriores (CL-53). */
const OLD_PASSWORD_KEY = "v1.password";

export interface Session {
	/** Hay una sesión, hasta que el núcleo diga lo contrario. */
	isActive: boolean;
	api: ApiClient;
	/** Abre una sesión con la contraseña. Si no se puede, lanza un `ApiError`. */
	login: (password: string) => Promise<void>;
	/**
	 * Cierra esta sesión y borra del dispositivo todo lo de la persona. Si el
	 * núcleo no lo confirma, lanza un `ApiError` y no cambia nada.
	 */
	logout: () => Promise<void>;
	/** Igual, con las de todos los dispositivos. */
	logoutEverywhere: () => Promise<void>;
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
	// Un número por cada vez que se entra. `null`: no hay sesión.
	const [sessionId, setSessionId] = useState(() =>
		storage.get(HAS_SESSION_KEY) ? 0 : null,
	);
	const latestId = useRef(sessionId);
	const loginCount = useRef(0);
	const [signOuts, setSignOuts] = useState(0);

	useEffect(() => storage.remove(OLD_PASSWORD_KEY), []);

	const changeSession = useCallback((id: number | null) => {
		latestId.current = id;
		setSessionId(id);
	}, []);

	// Cada sesión tiene su propio cliente: así, un 401 que llega tarde solo
	// termina la sesión con la que se envió, no una más nueva.
	const api = useMemo(
		() =>
			createApiClient({
				baseUrl: apiUrl,
				onUnauthorized: () => {
					if (latestId.current === sessionId) {
						storage.remove(HAS_SESSION_KEY);
						changeSession(null);
					}
				},
			}),
		[apiUrl, sessionId, changeSession],
	);

	const login = useCallback(
		async (password: string) => {
			const door = createApiClient({
				baseUrl: apiUrl,
				onUnauthorized: () => {},
			});
			await door.request<void>("POST", "/session", {
				body: { password },
				// Repetirlo no daña nada: basta con decir que falló la conexión.
				isMutation: false,
			});
			storage.set(HAS_SESSION_KEY, "1");
			loginCount.current += 1;
			changeSession(loginCount.current);
		},
		[apiUrl, changeSession],
	);

	const forgetEverything = useCallback(() => {
		storage.clearAll();
		queryClient.clear();
		changeSession(null);
		setSignOuts((count) => count + 1);
	}, [queryClient, changeSession]);

	const logout = useCallback(async () => {
		try {
			await api.request<void>("DELETE", "/session");
		} catch (error) {
			// Con un 401 ya estaba cerrada: es lo que se quería.
			if (!isUnauthorized(error)) {
				throw new ApiError("unexpected", {
					message: SIGN_OUT_MESSAGES.one_not_confirmed,
				});
			}
		}
		forgetEverything();
	}, [api, forgetEverything]);

	const logoutEverywhere = useCallback(async () => {
		try {
			await api.request<void>("DELETE", "/sessions");
		} catch (error) {
			// Un 401 dice que esta sesión terminó, no que las demás se cerraron.
			throw isUnauthorized(error)
				? error
				: new ApiError("unexpected", {
						message: SIGN_OUT_MESSAGES.all_not_confirmed,
					});
		}
		forgetEverything();
	}, [api, forgetEverything]);

	const session = useMemo(
		() => ({
			isActive: sessionId !== null,
			api,
			login,
			logout,
			logoutEverywhere,
			signOuts,
		}),
		[sessionId, api, login, logout, logoutEverywhere, signOuts],
	);

	return <SessionContext value={session}>{children}</SessionContext>;
}

function isUnauthorized(error: unknown): boolean {
	return error instanceof ApiError && error.kind === "unauthorized";
}

export function useSession(): Session {
	const session = useContext(SessionContext);
	if (!session) {
		throw new Error("useSession debe usarse dentro de <SessionProvider>.");
	}
	return session;
}
