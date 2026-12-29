import type { UseQueryResult } from "@tanstack/react-query";
import { useCategories, useCategoryUsage } from "@/api/queries";
import type { CategoryKind } from "@/api/types";
import {
	NoOptions,
	type Option,
	OptionField,
	OptionGrid,
	toOption,
} from "@/features/register/OptionField";

const KIND_NAMES: Record<CategoryKind, string> = {
	expense: "gasto",
	income: "ingreso",
};

interface CategoryFieldProps {
	kind: CategoryKind;
	/** Id de la categoría elegida. */
	value: string | null;
	onChange: (id: string) => void;
	error?: string;
}

interface CategoryGridProps extends CategoryFieldProps {
	/** Se piden al abrir la hoja, no mientras espera oculta. */
	isActive: boolean;
}

/** Categorías como opciones grandes, en el orden de uso que calcula el núcleo. */
export function CategoryGrid({ isActive, ...field }: CategoryGridProps) {
	const query = useCategoryUsage(field.kind, isActive);
	return (
		<Categories
			{...field}
			query={query}
			optionsOf={({ items }) =>
				items.map(({ id, name }) => ({ id, label: name }))
			}
		/>
	);
}

interface EditCategoryGridProps extends CategoryFieldProps {
	/** La que el movimiento ya tiene: se ofrece aunque esté archivada (CL-20). */
	currentId?: string;
}

/** Para corregir: las activas y la que el movimiento ya tiene. */
export function EditCategoryGrid({
	currentId,
	...field
}: EditCategoryGridProps) {
	const query = useCategories();
	return (
		<Categories
			{...field}
			query={query}
			optionsOf={({ items }) =>
				items
					.filter(
						({ id, kind, archived }) =>
							kind === field.kind && (!archived || id === currentId),
					)
					.map((category) => toOption(category))
			}
		/>
	);
}

interface CategoriesProps<T> extends CategoryFieldProps {
	query: UseQueryResult<T>;
	optionsOf: (data: T) => Option[];
}

function Categories<T>({
	kind,
	value,
	onChange,
	error,
	query,
	optionsOf,
}: CategoriesProps<T>) {
	return (
		<OptionField
			legend="Categoría"
			noun="categorías"
			query={query}
			error={error}
		>
			{(data) => {
				const options = optionsOf(data);
				return options.length > 0 ? (
					<OptionGrid options={options} value={value} onChange={onChange} />
				) : (
					<NoOptions
						message={`No tienes categorías de ${KIND_NAMES[kind]}.`}
						to="/mas/categorias"
						action="Crear categorías"
					/>
				);
			}}
		</OptionField>
	);
}
