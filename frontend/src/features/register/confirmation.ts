import type {
	MovementOut,
	MovementWithWarnings,
	WarningOut,
} from "@/api/types";
import type { Notice } from "@/components/Toast";
import { formatCents } from "@/lib/money";

const SAVED: Record<MovementOut["type"], string> = {
	expense: "Gasto guardado",
	income: "Ingreso guardado",
	transfer: "Transferencia guardada",
	yield: "Rendimiento guardado",
	adjustment: "Ajuste guardado",
};

/** Cada advertencia del núcleo, con el saldo que dejó. */
export function describeWarnings(warnings: readonly WarningOut[]): string[] {
	return warnings.map(
		({ message, balance_cents }) =>
			`${message} Saldo: ${formatCents(balance_cents)}`,
	);
}

/** Lo que el núcleo guardó, no lo que se escribió: monto y categoría o cuentas. */
export function describeSaved({
	movement,
	warnings,
}: MovementWithWarnings): Notice {
	const where =
		movement.category?.name ??
		[movement.from_account?.name, movement.to_account?.name]
			.filter(Boolean)
			.join(" → ");
	return {
		message: `${SAVED[movement.type]}: ${formatCents(movement.amount_cents)} · ${where}`,
		details: describeWarnings(warnings),
	};
}
