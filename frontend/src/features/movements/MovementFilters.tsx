import { ChevronDown } from "lucide-react";
import { useId } from "react";
import { useAccounts, useCategories } from "@/api/queries";
import type { MovementType } from "@/api/types";
import { FieldError } from "@/components/FieldError";
import { Segmented } from "@/components/Segmented";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ACCOUNT_TYPE_LABELS } from "@/features/accounts/accountTypes";
import {
	type Filters,
	hasFilters,
	isInverted,
	NO_FILTERS,
	type Period,
	rangeOf,
} from "@/features/movements/filters";
import { MOVEMENT_TYPE_LABELS } from "@/features/movements/movementTypes";
import { OptionChecks, OptionField } from "@/features/register/OptionField";
import { DATE_MESSAGES } from "@/lib/messages";

const PERIODS: readonly { value: Period; label: string }[] = [
	{ value: "all", label: "Todo" },
	{ value: "month", label: "Este mes" },
	{ value: "previousMonth", label: "Mes pasado" },
	{ value: "custom", label: "Otro rango" },
];

const TYPE_OPTIONS = Object.entries(MOVEMENT_TYPE_LABELS).map(
	([type, label]) => ({ id: type as MovementType, label }),
);

interface MovementFiltersProps {
	filters: Filters;
	onChange: (filters: Filters) => void;
	today: string;
	/** En la pantalla de una cuenta sobran. */
	withAccounts?: boolean;
}

/** Las fechas siempre a la vista; lo demás, plegado. Cada toque se aplica ya. */
export function MovementFilters({
	filters,
	onChange,
	today,
	withAccounts = true,
}: MovementFiltersProps) {
	const accounts = useAccounts(withAccounts);
	const categories = useCategories();
	const change = (changes: Partial<Filters>) =>
		onChange({ ...filters, ...changes });

	const chosenAccounts = (accounts.data?.items ?? []).filter(({ id }) =>
		filters.accounts.includes(id),
	);
	const chosenCategories = (categories.data?.items ?? []).filter(({ id }) =>
		filters.categories.includes(id),
	);
	const active = [
		...chosenAccounts.map(({ name }) => name),
		...chosenCategories.map(({ name }) => name),
		...filters.types.map((type) => MOVEMENT_TYPE_LABELS[type]),
		...(filters.includeVoided ? ["Anulados"] : []),
	];

	return (
		<div className="flex flex-col gap-2">
			<Segmented
				legend="Fechas"
				options={PERIODS}
				value={filters.period}
				onChange={(period) =>
					// El rango empieza en las fechas que ya se estaban viendo.
					change({ period, ...rangeOf(filters, today) })
				}
			/>
			{filters.period === "custom" && (
				<DateRangeFields filters={filters} onChange={change} />
			)}
			<details className="group">
				<summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-lg text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
					<span className="shrink-0 font-medium">Filtros</span>
					<span className="min-w-0 flex-1 truncate text-right text-muted-foreground group-open:invisible">
						{active.join(" · ") || "Ninguno"}
					</span>
					<ChevronDown
						className="size-5 shrink-0 text-muted-foreground group-open:rotate-180"
						aria-hidden="true"
					/>
				</summary>
				<div className="flex flex-col gap-4 pt-2 pb-2">
					{withAccounts && (
						<OptionField legend="Cuentas" noun="cuentas" query={accounts}>
							{({ items }) => (
								<OptionChecks
									options={items.map(({ id, name, type, archived }) => ({
										id,
										label: name,
										detail: describe(ACCOUNT_TYPE_LABELS[type], archived),
									}))}
									values={filters.accounts}
									onChange={(ids) => change({ accounts: ids })}
								/>
							)}
						</OptionField>
					)}
					<OptionField legend="Categorías" noun="categorías" query={categories}>
						{({ items }) => (
							<OptionChecks
								options={(["expense", "income"] as const).flatMap((wanted) =>
									items
										.filter(({ kind }) => kind === wanted)
										.map(({ id, name, archived }) => ({
											id,
											label: name,
											detail: describe(MOVEMENT_TYPE_LABELS[wanted], archived),
										})),
								)}
								values={filters.categories}
								onChange={(ids) => change({ categories: ids })}
							/>
						)}
					</OptionField>
					<fieldset className="min-w-0">
						<legend className="mb-2 text-sm font-medium">Tipos</legend>
						<OptionChecks
							options={TYPE_OPTIONS}
							values={filters.types}
							onChange={(types) => change({ types })}
						/>
					</fieldset>
					<label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
						<input
							type="checkbox"
							checked={filters.includeVoided}
							onChange={(event) =>
								change({ includeVoided: event.target.checked })
							}
							className="size-5 accent-primary"
						/>
						Mostrar anulados
					</label>
					{hasFilters(filters, today) && (
						<Button variant="outline" onClick={() => onChange(NO_FILTERS)}>
							Quitar filtros
						</Button>
					)}
				</div>
			</details>
			{chosenAccounts.some(({ type }) => type === "bank") && (
				<p className="text-sm text-muted-foreground">
					Filtrar por un banco no incluye sus bolsillos: elígelos también si
					quieres verlos.
				</p>
			)}
		</div>
	);
}

interface DateRangeFieldsProps {
	filters: Filters;
	onChange: (changes: Partial<Filters>) => void;
}

function DateRangeFields({ filters, onChange }: DateRangeFieldsProps) {
	const id = useId();
	const hasError = isInverted(filters);
	const fields = [
		{ key: "from", label: "Desde" },
		{ key: "to", label: "Hasta" },
	] as const;
	return (
		<div>
			<div className="grid grid-cols-2 gap-2">
				{fields.map(({ key, label }) => (
					<div key={key} className="flex min-w-0 flex-col gap-1">
						<Label htmlFor={`${id}-${key}`}>{label}</Label>
						<Input
							id={`${id}-${key}`}
							type="date"
							value={filters[key]}
							aria-invalid={hasError}
							aria-describedby={hasError ? `${id}-error` : undefined}
							onChange={(event) => onChange({ [key]: event.target.value })}
							className="min-w-0"
						/>
					</div>
				))}
			</div>
			{hasError && (
				<FieldError id={`${id}-error`} message={DATE_MESSAGES.inverted} />
			)}
		</div>
	);
}

/** La marca va primero: si no cabe todo, se recorta lo demás. */
function describe(type: string, archived: boolean): string {
	return archived ? `Archivada · ${type}` : type;
}
