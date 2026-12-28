import { RefreshCw } from "lucide-react";
import { type ReactNode, useId } from "react";
import { Link } from "react-router";
import { useBalances, useLatestMovements, useMonthTotals } from "@/api/queries";
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import { Money } from "@/components/Money";
import { Button } from "@/components/ui/button";
import { MovementRow } from "@/features/movements/MovementRow";
import { currentMonthRange, todayBogota } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { useConnection } from "@/session/ConnectionProvider";

/** Cuánto hay, cómo va el mes y lo último. Todo tal como lo calcula el núcleo. */
export function HomeScreen() {
	const { canSave } = useConnection();
	const today = todayBogota();
	const balances = useBalances();
	const monthTotals = useMonthTotals(currentMonthRange(today));
	const latest = useLatestMovements();
	const queries = [balances, monthTotals, latest];
	const isFetching = queries.some((query) => query.isFetching);
	const totals = monthTotals.data?.totals;

	return (
		<div className="flex flex-col gap-6">
			<header className="flex items-center justify-between">
				<h1 className="text-2xl font-semibold">Inicio</h1>
				<Button
					variant="ghost"
					size="sm"
					disabled={!canSave || isFetching}
					onClick={() => {
						for (const query of queries) {
							query.refetch();
						}
					}}
				>
					<RefreshCw
						className={cn("size-4", isFetching && "motion-safe:animate-spin")}
						aria-hidden="true"
					/>
					Actualizar
				</Button>
			</header>
			<LoadingState queries={queries} noun="tus datos" />
			{balances.data && (
				<Section title="Saldo total">
					<p className="text-2xl font-semibold">
						<Money cents={balances.data.total_cents} />
					</p>
				</Section>
			)}
			{totals && (
				<Section title="Este mes">
					<dl className="grid grid-cols-[1fr_auto] gap-y-2">
						<dt>Ingresos</dt>
						<dd className="text-right">
							<Money cents={totals.income_cents} direction="in" />
						</dd>
						<dt>Gastos</dt>
						<dd className="text-right">
							<Money cents={totals.expense_cents} direction="out" />
						</dd>
						<dt className="font-medium">Neto</dt>
						<dd className="text-right font-medium">
							<Money cents={totals.net_cents} />
						</dd>
					</dl>
				</Section>
			)}
			{latest.data && balances.data && (
				<Section title="Últimos movimientos">
					{latest.data.items.length > 0 ? (
						<>
							<ul className="divide-y divide-border">
								{latest.data.items.map((movement) => (
									<li key={movement.id}>
										<MovementRow movement={movement} today={today} />
									</li>
								))}
							</ul>
							<Button asChild variant="outline" className="mt-2 w-full">
								<Link to="/movimientos">Ver todos</Link>
							</Button>
						</>
					) : balances.data.accounts.length > 0 ? (
						<EmptyState message="Aún no tienes movimientos. Toca «+» para registrar el primero." />
					) : (
						<EmptyState
							message="Para empezar, crea la cuenta donde está tu dinero."
							action={{ label: "Crear una cuenta", to: "/cuentas/nueva" }}
						/>
					)}
				</Section>
			)}
		</div>
	);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	const id = useId();
	return (
		<section
			aria-labelledby={id}
			className="rounded-lg border border-border bg-card p-4 text-card-foreground"
		>
			<h2 id={id} className="mb-2 text-sm font-medium text-muted-foreground">
				{title}
			</h2>
			{children}
		</section>
	);
}
