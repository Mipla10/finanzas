import {
	hasFilters,
	isInverted,
	NO_FILTERS,
	toQuery,
} from "@/features/movements/filters";
import { useMovementFilters } from "@/features/movements/filtersStore";
import { MovementFilters } from "@/features/movements/MovementFilters";
import { MovementList } from "@/features/movements/MovementList";
import { todayBogota } from "@/lib/dates";

export function MovementsScreen() {
	const { filters, setFilters } = useMovementFilters();
	const today = todayBogota();

	return (
		<div className="flex flex-col gap-4">
			<h1 className="text-2xl font-semibold">Movimientos</h1>
			<MovementFilters filters={filters} onChange={setFilters} today={today} />
			{!isInverted(filters) && (
				<MovementList
					filters={toQuery(filters, today)}
					onClearFilters={
						hasFilters(filters, today)
							? () => setFilters(NO_FILTERS)
							: undefined
					}
				/>
			)}
		</div>
	);
}
