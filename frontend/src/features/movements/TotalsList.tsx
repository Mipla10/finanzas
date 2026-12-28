import type { TotalsOut } from "@/api/types";
import { Money } from "@/components/Money";

interface TotalsListProps {
	totals: TotalsOut;
	/** Los rendimientos ya van dentro de los ingresos; esto los muestra aparte. */
	withYields?: boolean;
}

/** Los totales tal como los da el núcleo: aquí no se suma ni se resta nada. */
export function TotalsList({ totals, withYields }: TotalsListProps) {
	return (
		<dl className="grid grid-cols-[1fr_auto] gap-y-2">
			<dt>Ingresos</dt>
			<dd className="text-right">
				<Money cents={totals.income_cents} direction="in" />
			</dd>
			{withYields && (
				<>
					<dt className="pl-4 text-sm text-muted-foreground">
						Incluye rendimientos
					</dt>
					<dd className="text-right text-sm">
						<Money cents={totals.yield_cents} direction="in" />
					</dd>
				</>
			)}
			<dt>Gastos</dt>
			<dd className="text-right">
				<Money cents={totals.expense_cents} direction="out" />
			</dd>
			<dt className="font-medium">Neto</dt>
			<dd className="text-right font-medium">
				<Money cents={totals.net_cents} />
			</dd>
		</dl>
	);
}
