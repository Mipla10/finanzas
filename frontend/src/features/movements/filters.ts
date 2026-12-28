import type { MovementQuery } from "@/api/queries";
import type { MovementType } from "@/api/types";
import { currentMonthRange, previousMonthRange } from "@/lib/dates";

export type Period = "all" | "month" | "previousMonth" | "custom";

/** Lo elegido en pantalla. «Este mes» se guarda así, no como fechas: si cambia
 * el mes con la app abierta, sigue siendo este mes. */
export interface Filters {
	period: Period;
	/** Solo cuentan con el rango personalizado. Vacía: sin límite por ese lado. */
	from: string;
	to: string;
	accounts: readonly string[];
	categories: readonly string[];
	types: readonly MovementType[];
	includeVoided: boolean;
}

export const NO_FILTERS: Filters = {
	period: "all",
	from: "",
	to: "",
	accounts: [],
	categories: [],
	types: [],
	includeVoided: false,
};

export function rangeOf(
	{ period, from, to }: Filters,
	today: string,
): { from: string; to: string } {
	switch (period) {
		case "all":
			return { from: "", to: "" };
		case "month":
			return currentMonthRange(today);
		case "previousMonth":
			return previousMonthRange(today);
		case "custom":
			return { from, to };
	}
}

export function isInverted({ period, from, to }: Filters): boolean {
	return period === "custom" && from !== "" && to !== "" && from > to;
}

/** Lo que se envía al núcleo: solo los filtros puestos. */
export function toQuery(filters: Filters, today: string): MovementQuery {
	const { from, to } = rangeOf(filters, today);
	return {
		...(from && { date_from: from }),
		...(to && { date_to: to }),
		...(filters.accounts.length > 0 && { account_id: filters.accounts }),
		...(filters.categories.length > 0 && { category_id: filters.categories }),
		...(filters.types.length > 0 && { type: filters.types }),
		...(filters.includeVoided && { include_voided: true }),
	};
}

export function hasFilters(filters: Filters, today: string): boolean {
	return Object.keys(toQuery(filters, today)).length > 0;
}
