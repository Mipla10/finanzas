import type { MovementType } from "@/api/types";

export const MOVEMENT_TYPE_LABELS: Record<MovementType, string> = {
	expense: "Gasto",
	income: "Ingreso",
	transfer: "Transferencia",
	yield: "Rendimiento",
	adjustment: "Ajuste",
};
