import { FilteredMovements } from "@/features/movements/FilteredMovements";
import { useMovementFilters } from "@/features/movements/filtersStore";

export function MovementsScreen() {
	const { filters, setFilters } = useMovementFilters();

	return (
		<div className="flex flex-col gap-4">
			<h1 className="text-2xl font-semibold">Movimientos</h1>
			<FilteredMovements filters={filters} onChange={setFilters} />
		</div>
	);
}
