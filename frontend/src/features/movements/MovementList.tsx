import { useEffect, useRef } from "react";
import {
	type MovementQuery,
	useMovements,
	useQueriesEnabled,
} from "@/api/queries";
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import { Section } from "@/components/Section";
import { Button } from "@/components/ui/button";
import { groupByDay } from "@/features/movements/groupByDay";
import { MovementRow } from "@/features/movements/MovementRow";
import { TotalsList } from "@/features/movements/TotalsList";
import { formatDay, todayBogota } from "@/lib/dates";

/** Pide la página siguiente antes de llegar al final, para no hacer esperar. */
const LOAD_AHEAD = "400px";

interface MovementListProps {
	filters: MovementQuery;
	/** Solo los movimientos de esta cuenta. */
	accountId?: string;
	/** Qué decir si no hay ninguno y tampoco filtros. */
	emptyMessage?: string;
	/** Solo cuando hay filtros puestos. */
	onClearFilters?: () => void;
}

/** Totales y movimientos por día; al bajar va cargando más. */
export function MovementList({
	filters,
	accountId,
	emptyMessage = "Aún no tienes movimientos. Toca «+» para registrar el primero.",
	onClearFilters,
}: MovementListProps) {
	const query = useMovements(filters, accountId);
	const today = todayBogota();
	const pages = query.data?.pages;
	const days = pages && groupByDay(pages);
	const totals = pages?.at(-1)?.totals;

	return (
		<div className="flex flex-col gap-4">
			{/* Si falla una página siguiente, el aviso va al final de la lista. */}
			{!query.isFetchNextPageError && (
				<LoadingState queries={[query]} noun="tus movimientos" />
			)}
			{days?.length === 0 &&
				(onClearFilters ? (
					<EmptyState
						message="Ningún movimiento coincide con los filtros."
						action={{ label: "Quitar filtros", onClick: onClearFilters }}
					/>
				) : (
					<EmptyState message={emptyMessage} />
				))}
			{days && days.length > 0 && totals && (
				<>
					<Section title="Totales">
						<TotalsList totals={totals} withYields />
						<p className="mt-3 text-sm text-muted-foreground">
							Las transferencias, los ajustes y los anulados no suman aquí.
						</p>
					</Section>
					{days.map(([day, movements]) => (
						<Section key={day} title={capitalize(formatDay(day, today))}>
							<ul className="divide-y divide-border">
								{movements.map((movement) => (
									<li key={movement.id}>
										<MovementRow movement={movement} />
									</li>
								))}
							</ul>
						</Section>
					))}
					<ListEnd query={query} />
				</>
			)}
		</div>
	);
}

/** El final de la lista: al acercarse pide más. El botón sirve si eso no ocurre. */
function ListEnd({ query }: { query: ReturnType<typeof useMovements> }) {
	const { hasNextPage, isFetching, isError, fetchNextPage } = query;
	const isEnabled = useQueriesEnabled();
	const ref = useRef<HTMLDivElement>(null);
	// Tras un error no insiste solo: espera a que se toque «Reintentar».
	const canLoadMore = hasNextPage && isEnabled && !isFetching && !isError;

	// Con cada página se vuelve a mirar: el final puede seguir a la vista.
	const pageCount = query.data?.pages.length ?? 0;

	useEffect(() => {
		if (!canLoadMore || pageCount === 0 || !ref.current) {
			return;
		}
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some(({ isIntersecting }) => isIntersecting)) {
					fetchNextPage();
				}
			},
			{ rootMargin: LOAD_AHEAD },
		);
		observer.observe(ref.current);
		return () => observer.disconnect();
	}, [canLoadMore, pageCount, fetchNextPage]);

	if (!hasNextPage) {
		return null;
	}
	const hasFailed = query.isFetchNextPageError && !query.isFetchingNextPage;
	return (
		<div ref={ref} className="flex flex-col items-center gap-2">
			{hasFailed && (
				<p role="alert" className="text-sm text-destructive">
					{query.error?.message}
				</p>
			)}
			<Button
				variant="outline"
				disabled={!isEnabled || isFetching}
				onClick={() => fetchNextPage()}
			>
				{query.isFetchingNextPage
					? "Cargando más…"
					: hasFailed
						? "Reintentar"
						: "Cargar más"}
			</Button>
		</div>
	);
}

function capitalize(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}
