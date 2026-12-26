import { useCategoryUsage } from "@/api/queries";
import type { CategoryKind } from "@/api/types";
import {
	NoOptions,
	OptionField,
	OptionGrid,
} from "@/features/register/OptionField";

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
	error?: string;
}

/** Categorías como opciones grandes, en el orden de uso que calcula el núcleo. */
export function CategoryGrid({
	kind,
	value,
	onChange,
	isActive,
	error,
}: CategoryGridProps) {
	const query = useCategoryUsage(kind, isActive);
	return (
		<OptionField
			legend="Categoría"
			noun="categorías"
			query={query}
			error={error}
		>
			{({ items }) =>
				items.length > 0 ? (
					<OptionGrid
						options={items.map(({ id, name }) => ({ id, label: name }))}
						value={value}
						onChange={onChange}
					/>
				) : (
					<NoOptions
						message={`No tienes categorías de ${KIND_NAMES[kind]}.`}
						to="/mas/categorias"
						action="Crear categorías"
					/>
				)
			}
		</OptionField>
	);
}
