import {
	type Filters,
	hasFilters,
	isInverted,
	NO_FILTERS,
	toQuery,
} from "@/features/movements/filters";
import { MovementFilters } from "@/features/movements/MovementFilters";
import { MovementList } from "@/features/movements/MovementList";
import { todayBogota } from "@/lib/dates";

interface FilteredMovementsProps {
	filters: Filters;
	onChange: (filters: Filters) => void;
	/** Solo los de esta cuenta, que entonces no se ofrece como filtro. */
	accountId?: string;
}

/** Los filtros y su lista. Quien la usa decide dónde se guardan los filtros. */
export function FilteredMovements({
	filters,
	onChange,
	accountId,
}: FilteredMovementsProps) {
	const today = todayBogota();
	return (
		<>
			<MovementFilters
				filters={filters}
				onChange={onChange}
				today={today}
				withAccounts={accountId === undefined}
			/>
			{!isInverted(filters) && (
				<MovementList
					filters={toQuery(filters, today)}
					accountId={accountId}
					onClearFilters={
						hasFilters(filters, today) ? () => onChange(NO_FILTERS) : undefined
					}
				/>
			)}
		</>
	);
}
