import type { ReactNode } from "react";

export interface DataRow {
	label: string;
	value: ReactNode;
}

/** Datos de una ficha: el nombre a la izquierda y su valor a la derecha. */
export function DataList({ rows }: { rows: readonly DataRow[] }) {
	return (
		<dl className="flex flex-col gap-2">
			{rows.map(({ label, value }) => (
				<div key={label} className="flex justify-between gap-3">
					<dt className="shrink-0 text-muted-foreground">{label}</dt>
					<dd className="min-w-0 whitespace-pre-line text-right wrap-anywhere">
						{value}
					</dd>
				</div>
			))}
		</dl>
	);
}
