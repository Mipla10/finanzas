export type AmountErrorCode =
	| "empty"
	| "plus_sign"
	| "negative_not_allowed"
	| "zero_not_allowed"
	| "ambiguous_dots"
	| "leading_zero"
	| "too_many_decimals"
	| "invalid"
	| "too_large";

export type ParseAmountResult =
	{ ok: true; cents: number } | { ok: false; error: AmountErrorCode };

export type ParseAmountOptions = {
	isBalance?: boolean;
};

const MAX_CENTS = 9007199254740991n;
const VALID_AMOUNT =
	/^(0|[1-9][0-9]{0,2}(?:\.[0-9]{3})+|[1-9][0-9]*)(?:,([0-9]{1,2}))?$/;
const TOO_MANY_DECIMALS = /,[0-9]{3,}$/;
const LEADING_ZERO = /^0[0-9]/;
const DOTTED_NUMBER = /^[0-9]+(?:\.[0-9]+)+(?:,[0-9]{1,2})?$/;

function classifyError(raw: string): AmountErrorCode {
	if (TOO_MANY_DECIMALS.test(raw)) {
		return "too_many_decimals";
	}
	if (LEADING_ZERO.test(raw)) {
		return "leading_zero";
	}
	if (raw.includes(".") && DOTTED_NUMBER.test(raw)) {
		return "ambiguous_dots";
	}
	return "invalid";
}

export function parseAmount(
	text: string,
	options: ParseAmountOptions = {},
): ParseAmountResult {
	const isBalance = options.isBalance ?? false;
	let value = text.replace(/\s+/g, "");

	if (value === "") {
		return { ok: false, error: "empty" };
	}
	if (value.includes("+")) {
		return { ok: false, error: "plus_sign" };
	}

	let negative = false;
	if (value.startsWith("-$") || value.startsWith("$-")) {
		negative = true;
		value = value.slice(2);
	} else {
		if (value.startsWith("$")) {
			value = value.slice(1);
		}
		if (value.startsWith("-")) {
			negative = true;
			value = value.slice(1);
		}
	}

	if (value === "") {
		return { ok: false, error: "invalid" };
	}
	if (negative && !isBalance) {
		return { ok: false, error: "negative_not_allowed" };
	}

	const match = VALID_AMOUNT.exec(value);
	if (!match) {
		return { ok: false, error: classifyError(value) };
	}

	const integerPart = match[1].replaceAll(".", "");
	const fracPart = (match[2] ?? "").padEnd(2, "0");
	const centsDigits = `${integerPart}${fracPart}`.replace(/^0+/, "") || "0";
	const centsBigInt = BigInt(centsDigits);

	if (centsBigInt > MAX_CENTS) {
		return { ok: false, error: "too_large" };
	}

	const cents = Number(centsBigInt);
	if (cents === 0 && !isBalance) {
		return { ok: false, error: "zero_not_allowed" };
	}

	return { ok: true, cents: negative && cents !== 0 ? -cents : cents };
}

const NBSP = "\u00A0";

function groupThousands(digits: string): string {
	return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function formatMagnitude(cents: number): string {
	const abs = Math.abs(cents);
	const remainder = abs % 100;
	const pesos = (abs - remainder) / 100;
	const grouped = groupThousands(String(pesos));
	if (remainder === 0) {
		return grouped;
	}
	return `${grouped},${String(remainder).padStart(2, "0")}`;
}

export function formatForInput(cents: number): string {
	return formatMagnitude(cents);
}

export function formatCents(cents: number): string {
	const sign = cents < 0 ? "-" : "";
	return `${sign}$${NBSP}${formatMagnitude(cents)}`;
}

const NEGATIVE_TEXT = /^(\$?\s*)-\s*(.*)$/s;

/** Pone o quita el «-» del texto de un saldo, sin tocar el resto (botón ±). */
export function toggleSign(text: string): string {
	const trimmed = text.trim();
	const negative = NEGATIVE_TEXT.exec(trimmed);
	return negative ? `${negative[1]}${negative[2]}` : `-${trimmed}`;
}

/** Agrega la coma de los centavos al final del texto (botón «,»). */
export function addDecimalComma(text: string): string {
	if (text.includes(",")) {
		return text;
	}
	// «25.» es quien buscó la coma y solo encontró el punto en su teclado.
	const whole = text.trimEnd().replace(/\.$/, "");
	if (/[0-9]$/.test(whole)) {
		return `${whole},`;
	}
	// «$ » conserva su espacio; sin dígitos hace falta el cero: «0,50».
	return `${text.replace(/\.$/, "")}0,`;
}
