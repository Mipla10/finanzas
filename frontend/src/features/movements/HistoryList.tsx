import type { ReactNode } from "react";
import type { HistoryOut, MovementType, VersionOut } from "@/api/types";
import { Money } from "@/components/Money";
import { accountLabels } from "@/features/movements/movementTypes";
import { formatDay, formatMoment } from "@/lib/dates";

interface Field {
	label: string;
	show: (version: VersionOut) => ReactNode;
}

/** Los campos que el núcleo nombra en `changed_fields`. */
function fieldsOf(type: MovementType, today: string): Record<string, Field> {
	const accounts = accountLabels(type);
	return {
		amount_cents: {
			label: "Monto",
			show: (version) => <Money cents={version.amount_cents} />,
		},
		date: {
			label: "Fecha",
			show: (version) => formatDay(version.date, today),
		},
		from_account_id: {
			label: accounts.from,
			show: (version) => version.from_account?.name,
		},
		to_account_id: {
			label: accounts.to,
			show: (version) => version.to_account?.name,
		},
		category_id: {
			label: "Categoría",
			show: (version) => version.category?.name,
		},
		merchant: { label: "Comercio", show: (version) => version.merchant },
		note: { label: "Nota", show: (version) => version.note },
	};
}

interface HistoryListProps {
	history: HistoryOut;
	type: MovementType;
	today: string;
}

/** Lo que le pasó a un movimiento, de lo más antiguo a lo más reciente. */
export function HistoryList({ history, type, today }: HistoryListProps) {
	const { versions, voided } = history;
	const fields = fieldsOf(type, today);
	return (
		<ol className="flex flex-col gap-4">
			{versions.map((version, index) => {
				const previous = versions[index - 1];
				return (
					<Step
						key={version.version}
						title={previous ? "Corrección" : "Registro"}
						at={version.created_at}
						today={today}
					>
						{previous &&
							version.changed_fields.map((name) => {
								const field = fields[name];
								return (
									field && (
										<p key={name}>
											{field.label}: antes{" "}
											<span className="text-muted-foreground">
												{field.show(previous) ?? "vacío"}
											</span>
											, ahora{" "}
											<strong className="font-semibold">
												{field.show(version) ?? "vacío"}
											</strong>
										</p>
									)
								);
							})}
					</Step>
				);
			})}
			{voided && (
				<Step title="Anulación" at={voided.at} today={today}>
					<p>Motivo: {voided.reason ?? "Sin motivo"}</p>
				</Step>
			)}
		</ol>
	);
}

interface StepProps {
	title: string;
	at: string;
	today: string;
	children?: ReactNode;
}

function Step({ title, at, today, children }: StepProps) {
	return (
		<li className="flex flex-col gap-1 border-l-2 border-border pl-3 wrap-anywhere">
			<div className="flex flex-wrap items-baseline justify-between gap-x-3">
				<h3 className="font-medium">{title}</h3>
				<time dateTime={at} className="text-sm text-muted-foreground">
					{formatMoment(at, today)}
				</time>
			</div>
			{children}
		</li>
	);
}
