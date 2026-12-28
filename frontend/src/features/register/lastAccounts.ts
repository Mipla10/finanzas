import type { AccountOut, MovementCreate } from "@/api/types";
import * as storage from "@/lib/storage";

const KEY = "v1.lastAccounts";

/** Última cuenta usada por tipo de movimiento, solo en este dispositivo (RF-9). */
export interface LastAccounts {
	expense?: string;
	income?: string;
	yield?: string;
	transfer?: { from: string; to: string };
}

function parseObject(text: string | null): Record<string, unknown> {
	try {
		const value: unknown = JSON.parse(text ?? "");
		return typeof value === "object" && value !== null
			? (value as Record<string, unknown>)
			: {};
	} catch {
		return {};
	}
}

/** Lo dañado se ignora: en el peor caso se propone la primera cuenta activa. */
export function getLastAccounts(): LastAccounts {
	const saved = parseObject(storage.get(KEY));
	const last: LastAccounts = {};
	for (const type of ["expense", "income", "yield"] as const) {
		const id = saved[type];
		if (typeof id === "string") {
			last[type] = id;
		}
	}
	const { from, to } = (saved.transfer ?? {}) as Record<string, unknown>;
	if (typeof from === "string" && typeof to === "string") {
		last.transfer = { from, to };
	}
	return last;
}

/**
 * Se llama solo cuando un registro NUEVO se guardó bien. Ni elegir una cuenta
 * ni corregir un movimiento cambian lo que se recuerda.
 */
export function rememberAccounts(
	saved: Pick<MovementCreate, "type" | "from_account_id" | "to_account_id">,
): void {
	const { type, from_account_id: from, to_account_id: to } = saved;
	const last = getLastAccounts();
	if (type === "transfer") {
		if (from && to) {
			last.transfer = { from, to };
		}
	} else {
		const id = type === "expense" ? from : to;
		if (id) {
			last[type] = id;
		}
	}
	storage.set(KEY, JSON.stringify(last));
}

/** El primer candidato que siga activo o, si no hay, la primera cuenta activa. */
export function proposeAccount(
	accounts: readonly AccountOut[],
	candidates: readonly (string | null | undefined)[],
): AccountOut | null {
	const active = accounts.filter((account) => !account.archived);
	for (const id of candidates) {
		const match = active.find((account) => account.id === id);
		if (match) {
			return match;
		}
	}
	return active[0] ?? null;
}

/**
 * Origen y destino para una transferencia nueva, siempre distintos entre sí.
 * `to` es null si no hay dos cuentas activas.
 */
export function proposeTransfer(
	accounts: readonly AccountOut[],
	last: LastAccounts["transfer"],
): { from: string | null; to: string | null } {
	const active = accounts.filter((account) => !account.archived);
	const ifActive = (id: string | undefined) =>
		active.find((account) => account.id === id)?.id;
	const firstExcept = (id: string | undefined) =>
		active.find((account) => account.id !== id)?.id;

	const lastTo = ifActive(last?.to);
	const from = ifActive(last?.from) ?? firstExcept(lastTo) ?? lastTo;
	const to =
		lastTo !== undefined && lastTo !== from ? lastTo : firstExcept(from);
	return { from: from ?? null, to: to ?? null };
}
