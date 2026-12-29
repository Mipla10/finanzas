import type { BackendErrorType, ErrorDetail, ErrorOut } from "@/api/types";

export type ApiErrorKind =
	| "http"
	| "unauthorized"
	| "rate_limited"
	| "network"
	| "timeout"
	| "unknown_outcome"
	| "unexpected";

export interface ApiErrorOptions {
	status?: number | null;
	errorType?: BackendErrorType | null;
	field?: string | null;
	message?: string;
	details?: ErrorDetail[];
	retryAfterSeconds?: number | null;
}

const DEFAULT_MESSAGES: Record<ApiErrorKind, string> = {
	http: "No se pudo completar la operación.",
	unauthorized: "Contraseña incorrecta.",
	rate_limited:
		"Demasiados intentos fallidos. Espera unos minutos antes de volver a intentarlo.",
	network: "No se pudo cargar. Revisa tu conexión.",
	timeout: "No se pudo cargar. Revisa tu conexión.",
	unknown_outcome:
		"No sabemos si se guardó. Revisa tus movimientos antes de volver a intentarlo.",
	unexpected: "Algo salió mal en el servidor. Intenta de nuevo en un momento.",
};

export class ApiError extends Error {
	readonly kind: ApiErrorKind;
	readonly status: number | null;
	readonly errorType: BackendErrorType | null;
	readonly field: string | null;
	readonly details: ErrorDetail[];
	readonly retryAfterSeconds: number | null;

	constructor(kind: ApiErrorKind, options: ApiErrorOptions = {}) {
		super(options.message ?? DEFAULT_MESSAGES[kind]);
		this.name = "ApiError";
		this.kind = kind;
		this.status = options.status ?? null;
		this.errorType = options.errorType ?? null;
		this.field = options.field ?? null;
		this.details = options.details ?? [];
		this.retryAfterSeconds = options.retryAfterSeconds ?? null;
	}
}

/** No existe, o la dirección no lleva un identificador válido. */
export function isNotFound(error: Error | null): boolean {
	return (
		error instanceof ApiError && (error.status === 404 || error.status === 422)
	);
}

function isErrorDetail(value: unknown): value is ErrorDetail {
	if (typeof value !== "object" || value === null) {
		return false;
	}
	const record = value as Record<string, unknown>;
	return (
		(record.field === null || typeof record.field === "string") &&
		typeof record.message === "string"
	);
}

export function isStandardErrorBody(value: unknown): value is ErrorOut {
	if (typeof value !== "object" || value === null) {
		return false;
	}
	const error = (value as Record<string, unknown>).error;
	if (typeof error !== "object" || error === null) {
		return false;
	}
	const body = error as Record<string, unknown>;
	return (
		typeof body.type === "string" &&
		(body.field === null || typeof body.field === "string") &&
		typeof body.message === "string" &&
		Array.isArray(body.details) &&
		body.details.every(isErrorDetail)
	);
}
