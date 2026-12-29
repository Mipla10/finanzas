import type { AmountErrorCode } from "@/lib/money";

export const AMOUNT_ERROR_MESSAGES: Record<AmountErrorCode, string> = {
	empty: "Escribe un monto.",
	plus_sign: "No uses el signo «+» en el monto.",
	negative_not_allowed: "El monto de un movimiento debe ser positivo.",
	zero_not_allowed: "El monto debe ser mayor que cero.",
	ambiguous_dots:
		"No entendí el monto. Usa punto solo para los miles (25.000) y coma para los centavos (25.000,50).",
	leading_zero: "El monto no puede empezar por cero, salvo «0» o «0,50».",
	too_many_decimals: "Escribe máximo dos decimales después de la coma.",
	invalid: "No entendí el monto. Escríbelo como 25.000 o 1.234,56.",
	too_large: "El monto supera el límite permitido.",
};

export const LOGIN_MESSAGES = {
	empty: "Escribe la contraseña.",
	invalid_characters:
		"La contraseña de la app solo usa letras sin tildes, números y símbolos, sin espacios.",
	wrong_password: "Contraseña incorrecta.",
	unexpected: "Algo salió mal. Intenta de nuevo en un momento.",
} as const;

export const SIGN_OUT_MESSAGES = {
	one_not_confirmed:
		"No pudimos confirmar que la sesión se cerró. Revisa tu conexión e inténtalo de nuevo.",
	all_not_confirmed:
		"No pudimos confirmar que las sesiones se cerraron. Revisa tu conexión e inténtalo de nuevo.",
} as const;

export const CONNECTION_MESSAGES = {
	connecting: "Conectando…",
	failed: "No se pudo conectar con el servidor",
	offline: "Sin conexión. No se puede guardar hasta que vuelva.",
} as const;

export const TRANSFER_MESSAGES = {
	/** El mismo texto que da el núcleo (`same_account`). */
	same_account: "La cuenta de destino debe ser distinta de la de origen.",
	needs_two_accounts: "Para transferir necesitas dos cuentas activas.",
} as const;

export const SAVE_MESSAGES = {
	category_required: "Elige una categoría.",
	account_required: "Elige una cuenta.",
	not_saved: "No se guardó el movimiento",
	not_corrected: "No se guardó la corrección",
} as const;

export const ADMIN_MESSAGES = {
	name_required: "Escribe un nombre.",
	bank_required: "Elige un banco.",
} as const;

export const DATE_MESSAGES = {
	/** El mismo texto que da el núcleo (`date_in_future`). */
	future: "No se admiten fechas futuras.",
	/** El mismo texto que da el núcleo (`date_range_inverted`). */
	inverted: "La fecha inicial no puede ser posterior a la final.",
} as const;
