import { ApiError, isStandardErrorBody } from "@/api/errors";

export const DEFAULT_TIMEOUT_MS = 30_000;
const GATEWAY_ERRORS = [502, 503, 504];

export type HttpMethod = "GET" | "POST" | "PATCH" | "DELETE";

type QueryScalar = string | number | boolean;
export type QueryParams = Record<
	string,
	QueryScalar | null | undefined | readonly QueryScalar[]
>;

export interface RequestOptions {
	body?: unknown;
	query?: QueryParams;
	isMutation?: boolean;
	timeoutMs?: number;
}

export interface ApiClientConfig {
	baseUrl: string;
	getPassword: () => string | null;
	onUnauthorized: () => void;
	timeoutMs?: number;
}

export interface ApiClient {
	request<T>(
		method: HttpMethod,
		path: string,
		options?: RequestOptions,
	): Promise<T>;
}

function buildQueryString(params?: QueryParams): string {
	if (!params) {
		return "";
	}
	const search = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) {
		if (value === undefined || value === null) {
			continue;
		}
		if (Array.isArray(value)) {
			for (const item of value) {
				search.append(key, String(item));
			}
		} else {
			search.append(key, String(value));
		}
	}
	const query = search.toString();
	return query ? `?${query}` : "";
}

function parseRetryAfter(value: string | null): number | null {
	if (!value) {
		return null;
	}
	const parsed = Number.parseInt(value, 10);
	return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function parseJsonSafely(
	text: string,
): { ok: true; data: unknown } | { ok: false } {
	try {
		return { ok: true, data: JSON.parse(text) };
	} catch {
		return { ok: false };
	}
}

export function createApiClient(config: ApiClientConfig): ApiClient {
	const normalizedBase = config.baseUrl.replace(/\/+$/, "");
	const defaultTimeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;

	async function request<T>(
		method: HttpMethod,
		path: string,
		options: RequestOptions = {},
	): Promise<T> {
		const normalizedPath = path.startsWith("/") ? path : `/${path}`;
		const url = `${normalizedBase}/api/v1${normalizedPath}${buildQueryString(options.query)}`;
		const isMutation = options.isMutation ?? method !== "GET";
		const timeoutMs = options.timeoutMs ?? defaultTimeoutMs;

		const headers: Record<string, string> = {
			"Content-Type": "application/json",
		};
		const password = config.getPassword();
		if (password) {
			headers.Authorization = `Bearer ${password}`;
		}

		const controller = new AbortController();
		let timedOut = false;
		const timer = setTimeout(() => {
			timedOut = true;
			controller.abort();
		}, timeoutMs);

		let response: Response;
		let text = "";
		try {
			response = await fetch(url, {
				method,
				headers,
				body:
					options.body === undefined ? undefined : JSON.stringify(options.body),
				// Son datos financieros: que el navegador no los guarde en su caché.
				cache: "no-store",
				signal: controller.signal,
			});
			// El cuerpo se lee antes de apagar el cronómetro: la conexión también
			// puede caerse o quedarse colgada a mitad de la respuesta (CL-9).
			try {
				text = await response.text();
			} catch (error) {
				// Con un 4xx o 5xx, el estado ya dice qué pasó aunque falte el cuerpo.
				if (response.ok) {
					throw error;
				}
			}
		} catch {
			if (isMutation) {
				throw new ApiError("unknown_outcome");
			}
			throw new ApiError(timedOut ? "timeout" : "network");
		} finally {
			clearTimeout(timer);
		}

		if (response.status === 401) {
			config.onUnauthorized();
			const parsed = parseJsonSafely(text);
			const message =
				parsed.ok && isStandardErrorBody(parsed.data)
					? parsed.data.error.message
					: undefined;
			throw new ApiError("unauthorized", {
				status: 401,
				errorType: "unauthorized",
				message,
			});
		}

		if (response.status === 429) {
			const parsed = parseJsonSafely(text);
			const message =
				parsed.ok && isStandardErrorBody(parsed.data)
					? parsed.data.error.message
					: undefined;
			throw new ApiError("rate_limited", {
				status: 429,
				errorType: "too_many_requests",
				message,
				retryAfterSeconds: parseRetryAfter(response.headers.get("retry-after")),
			});
		}

		if (!response.ok) {
			const parsed = parseJsonSafely(text);
			if (parsed.ok && isStandardErrorBody(parsed.data)) {
				const { type, field, message, details } = parsed.data.error;
				throw new ApiError("http", {
					status: response.status,
					errorType: type,
					field,
					message,
					details,
				});
			}
			// Respondió el proxy de Render, no el núcleo: el guardado pudo llegar.
			const isUnknown = isMutation && GATEWAY_ERRORS.includes(response.status);
			throw new ApiError(isUnknown ? "unknown_outcome" : "unexpected", {
				status: response.status,
			});
		}

		if (response.status === 204) {
			return undefined as T;
		}

		const parsed = parseJsonSafely(text);
		if (!parsed.ok) {
			// Una respuesta de éxito ilegible no prueba que no se haya guardado: decir
			// «intenta de nuevo» podría duplicar el movimiento (CL-9).
			throw new ApiError(isMutation ? "unknown_outcome" : "unexpected", {
				status: response.status,
			});
		}
		return parsed.data as T;
	}

	return { request };
}
