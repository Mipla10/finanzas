import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { useCategoryUsage } from "@/api/queries";
import type { CategoryKind, CategoryUsageOut } from "@/api/types";
import { useLastingNotice } from "@/components/Banner";
import { Button } from "@/components/ui/button";

const KIND_NAMES: Record<CategoryKind, string> = {
	expense: "gasto",
	income: "ingreso",
};

interface CategoryGridProps {
	kind: CategoryKind;
	/** Id de la categoría elegida. */
	value: string | null;
	onChange: (id: string) => void;
	/** Se piden al abrir la hoja, no mientras espera oculta. */
	isActive: boolean;
}

/** Categorías como opciones grandes, en el orden de uso que calcula el núcleo. */
export function CategoryGrid({
	kind,
	value,
	onChange,
	isActive,
}: CategoryGridProps) {
	const query = useCategoryUsage(kind, isActive);
	const isDisconnected = useLastingNotice();

	let content: ReactNode;
	if (query.data) {
		content =
			query.data.items.length > 0 ? (
				<Options items={query.data.items} value={value} onChange={onChange} />
			) : (
				<Empty kind={kind} />
			);
	} else if (isDisconnected) {
		content = <Note>Las categorías aparecerán cuando vuelva la conexión.</Note>;
	} else if (query.isError) {
		content = (
			<div className="flex items-center justify-between gap-3">
				<p role="alert" className="text-sm text-destructive">
					{query.error.message}
				</p>
				<Button variant="outline" size="sm" onClick={() => query.refetch()}>
					Reintentar
				</Button>
			</div>
		);
	} else {
		content = <Note>Cargando categorías…</Note>;
	}

	return (
		<fieldset className="min-w-0">
			<legend className="mb-2 text-sm font-medium">Categoría</legend>
			{content}
		</fieldset>
	);
}

function Note({ children }: { children: ReactNode }) {
	return <p className="text-sm text-muted-foreground">{children}</p>;
}

function Empty({ kind }: { kind: CategoryKind }) {
	return (
		<div className="flex flex-col items-start gap-2">
			<Note>{`No tienes categorías de ${KIND_NAMES[kind]}.`}</Note>
			<Button asChild variant="outline">
				{/* replace: ocupa la entrada de la hoja, y «atrás» no la reabre. */}
				<Link to="/mas/categorias" replace>
					Crear categorías
				</Link>
			</Button>
		</div>
	);
}

interface OptionsProps {
	items: CategoryUsageOut[];
	value: string | null;
	onChange: (id: string) => void;
}

function Options({ items, value, onChange }: OptionsProps) {
	return (
		<div className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2">
			{items.map(({ id, name }) => (
				<label
					key={id}
					className="relative flex min-h-12 min-w-0 cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-card-foreground has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-background"
				>
					<input
						type="radio"
						name="category"
						value={id}
						checked={value === id}
						onChange={() => onChange(id)}
						className="sr-only"
					/>
					<span className="min-w-0 flex-1 text-sm font-medium wrap-break-word">
						{name}
					</span>
					{value === id && (
						// Fuera del flujo: elegir no debe mover lo que hay debajo.
						<span className="absolute -top-1.5 -right-1.5 rounded-full border-2 border-background bg-foreground p-0.5 text-background">
							<Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
						</span>
					)}
				</label>
			))}
		</div>
	);
}
