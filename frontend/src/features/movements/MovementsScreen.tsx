import type { MovementFilters } from "@/api/queries";
import { MovementList } from "@/features/movements/MovementList";

const NO_FILTERS: MovementFilters = {};

export function MovementsScreen() {
	return (
		<div className="flex flex-col gap-4">
			<h1 className="text-2xl font-semibold">Movimientos</h1>
			<MovementList filters={NO_FILTERS} />
		</div>
	);
}
