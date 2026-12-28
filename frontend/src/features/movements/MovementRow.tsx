import { Link } from "react-router";
import type { MovementOut } from "@/api/types";
import { Money } from "@/components/Money";
import { formatDay } from "@/lib/dates";
import { cn } from "@/lib/utils";

const TYPE_LABELS: Record<MovementOut["type"], string> = {
	expense: "Gasto",
	income: "Ingreso",
	transfer: "Transferencia",
	yield: "Rendimiento",
	adjustment: "Ajuste",
};

/** Una transferencia mueve dinero propio: ni entra ni sale. */
function directionOf(movement: MovementOut): "in" | "out" | undefined {
	switch (movement.type) {
		case "expense":
			return "out";
		case "income":
		case "yield":
			return "in";
		case "adjustment":
			return movement.adjustment_direction ?? undefined;
		case "transfer":
			return undefined;
	}
}

interface MovementRowProps {
	movement: MovementOut;
	/** Sin él no muestra el día: ya lo dice el título del grupo. */
	today?: string;
}

/** Un movimiento en una lista: categoría o cuentas, tipo, comercio, monto y día. */
export function MovementRow({ movement, today }: MovementRowProps) {
	const title =
		movement.category?.name ??
		[movement.from_account?.name, movement.to_account?.name]
			.filter(Boolean)
			.join(" → ");
	const detail = [
		movement.voided && "Anulado",
		TYPE_LABELS[movement.type],
		movement.merchant,
	]
		.filter(Boolean)
		.join(" · ");

	return (
		<Link
			to={`/movimientos/${movement.id}`}
			className="flex min-h-14 items-center justify-between gap-3 rounded-lg py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
		>
			<span className="min-w-0 flex-1">
				<span className="block truncate font-medium">{title}</span>{" "}
				<span className="block truncate text-sm text-muted-foreground">
					{detail}
				</span>
			</span>{" "}
			{/* El día va aparte: un comercio largo se recorta sin taparlo. */}
			<span className="shrink-0 text-right">
				<Money
					cents={movement.amount_cents}
					direction={directionOf(movement)}
					className={cn(
						"block font-medium",
						// Un ajuste no es dinero ganado: sin el verde de los ingresos.
						movement.type === "adjustment" && "text-foreground",
						movement.voided && "text-muted-foreground line-through",
					)}
				/>
				{today && (
					<>
						{" "}
						<span className="block text-sm text-muted-foreground">
							{formatDay(movement.date, today)}
						</span>
					</>
				)}
			</span>
		</Link>
	);
}
