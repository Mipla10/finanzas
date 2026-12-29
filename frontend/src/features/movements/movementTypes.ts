import type { MovementOut, MovementType } from "@/api/types";

export const MOVEMENT_TYPE_LABELS: Record<MovementType, string> = {
	expense: "Gasto",
	income: "Ingreso",
	transfer: "Transferencia",
	yield: "Rendimiento",
	adjustment: "Ajuste",
};

/** Una transferencia mueve dinero propio: ni entra ni sale. */
export function directionOf(movement: MovementOut): "in" | "out" | undefined {
	switch (movement.type) {
		case "expense":
			return "out";
		case "income":
		case "yield":
			return "in";
		case "adjustment":
			return movement.adjustment_direction ?? undefined;
		case "transfer":
			return undefined;
	}
}

/** Solo una transferencia necesita distinguir sus dos cuentas. */
export function accountLabels(type: MovementType) {
	return type === "transfer"
		? { from: "Origen", to: "Destino" }
		: { from: "Cuenta", to: "Cuenta" };
}

/** Un ajuste se anula y se hace de nuevo; un anulado ya no cambia (CL-19). */
export function isCorrectable({ type, voided }: MovementOut): boolean {
	return type !== "adjustment" && !voided;
}
