import { Link, useParams } from "react-router";
import { ApiError } from "@/api/errors";
import { useMovement, useMovementHistory } from "@/api/queries";
import type { MovementOut } from "@/api/types";
import { DataList, type DataRow } from "@/components/DataList";
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import { Money } from "@/components/Money";
import { Section } from "@/components/Section";
import { Button } from "@/components/ui/button";
import { HistoryList } from "@/features/movements/HistoryList";
import {
	accountLabels,
	directionOf,
	MOVEMENT_TYPE_LABELS,
} from "@/features/movements/movementTypes";
import { formatDay, formatMoment, todayBogota } from "@/lib/dates";
import { cn } from "@/lib/utils";

/** Todo sobre un movimiento: sus datos, qué se puede hacer con él y su historial. */
export function MovementDetailScreen() {
	const { id = "" } = useParams();
	const detail = useMovement(id);
	const history = useMovementHistory(id);
	const movement = detail.data;
	const today = todayBogota();

	return (
		<div className="flex flex-col gap-4">
			<h1 className="text-2xl font-semibold">Movimiento</h1>
			{isMissing(detail.error) ? (
				<EmptyState
					message="No encontramos este movimiento."
					action={{ label: "Ver mis movimientos", to: "/movimientos" }}
				/>
			) : (
				<LoadingState
					queries={[detail, history]}
					noun="los datos del movimiento"
				/>
			)}
			{movement && (
				<>
					<Section title="Monto">
						<p className="text-2xl font-semibold">
							<Money
								cents={movement.amount_cents}
								direction={directionOf(movement)}
								className={cn(
									// Un ajuste no es dinero ganado: sin el verde de los ingresos.
									movement.type === "adjustment" && "text-foreground",
									movement.voided && "text-muted-foreground line-through",
								)}
							/>
						</p>
					</Section>
					<Actions movement={movement} />
					<Section title="Datos">
						<DataList rows={rowsOf(movement, today)} />
					</Section>
				</>
			)}
			{movement && history.data && (
				<Section title="Historial">
					<HistoryList
						history={history.data}
						type={movement.type}
						today={today}
					/>
				</Section>
			)}
		</div>
	);
}

/** No existe, o la dirección no lleva un identificador válido. */
function isMissing(error: Error | null): boolean {
	return (
		error instanceof ApiError && (error.status === 404 || error.status === 422)
	);
}

function Actions({ movement }: { movement: MovementOut }) {
	if (movement.voided) {
		return null;
	}
	return (
		<div className="flex gap-3">
			{/* Un ajuste no se corrige: se anula y se ajusta de nuevo. */}
			{movement.type !== "adjustment" && (
				<Button asChild variant="outline" className="flex-1">
					<Link to={`/movimientos/${movement.id}/corregir`}>Corregir</Link>
				</Button>
			)}
			{/* Empieza a funcionar en la T46. */}
			<Button variant="outline" className="flex-1" disabled>
				Anular
			</Button>
		</div>
	);
}

/** Solo lo que el movimiento tiene: un gasto sin nota no muestra «Nota». */
function rowsOf(movement: MovementOut, today: string): DataRow[] {
	const accounts = accountLabels(movement.type);
	const optional = (label: string, value: string | null | undefined) =>
		value ? [{ label, value }] : [];
	return [
		{ label: "Tipo", value: MOVEMENT_TYPE_LABELS[movement.type] },
		{ label: "Estado", value: movement.voided ? "Anulado" : "Vigente" },
		...(movement.voided_at
			? [
					{
						label: "Anulado el",
						value: formatMoment(movement.voided_at, today),
					},
					{ label: "Motivo", value: movement.void_reason ?? "Sin motivo" },
				]
			: []),
		{ label: "Fecha", value: formatDay(movement.date, today) },
		...optional(accounts.from, movement.from_account?.name),
		...optional(accounts.to, movement.to_account?.name),
		...optional("Categoría", movement.category?.name),
		...optional("Comercio", movement.merchant),
		...optional("Nota", movement.note),
		{ label: "Registrado", value: formatMoment(movement.created_at, today) },
	];
}
