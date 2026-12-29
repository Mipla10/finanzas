import { ChevronDown } from "lucide-react";
import { useOutletContext } from "react-router";
import { useCategories, useReloadCategoryData } from "@/api/queries";
import type { CategoryOut } from "@/api/types";
import { ActionDialog } from "@/components/ActionDialog";
import type { ShellContext } from "@/components/AppShell";
import { LoadingState } from "@/components/LoadingState";
import { Section } from "@/components/Section";
import {
	CreateCategory,
	RenameCategory,
} from "@/features/categories/CategoryForm";
import { CATEGORY_KINDS } from "@/features/categories/categoryKinds";
import { useSession } from "@/session/SessionProvider";

/** Tus categorías de gasto y de ingreso, con las archivadas aparte. */
export function CategoriesScreen() {
	const query = useCategories();
	const items = query.data?.items;
	const archived = items?.filter((category) => category.archived) ?? [];

	return (
		<div className="flex flex-col gap-4">
			<h1 className="text-2xl font-semibold">Categorías</h1>
			<LoadingState queries={[query]} noun="tus categorías" />
			{items && (
				<>
					<CreateCategory />
					{CATEGORY_KINDS.map(({ value, label }) => {
						const active = items.filter(
							({ kind, archived: isArchived }) => kind === value && !isArchived,
						);
						return (
							<Section key={value} title={label}>
								{active.length > 0 ? (
									<CategoryList categories={active} />
								) : (
									<p className="text-muted-foreground">
										{`No tienes categorías de ${label.toLowerCase()}. Toca «Crear categoría» para agregar una.`}
									</p>
								)}
							</Section>
						);
					})}
					{archived.length > 0 && (
						<Section title="Archivadas">
							<CategoryList categories={archived} />
						</Section>
					)}
				</>
			)}
		</div>
	);
}

function CategoryList({ categories }: { categories: readonly CategoryOut[] }) {
	return (
		<ul className="divide-y divide-border">
			{categories.map((category) => (
				<li key={category.id}>
					<CategoryRow category={category} />
				</li>
			))}
		</ul>
	);
}

/** El nombre; al tocarlo, lo que se puede hacer con ella. */
function CategoryRow({ category }: { category: CategoryOut }) {
	const kind = CATEGORY_KINDS.find(({ value }) => value === category.kind);
	return (
		<details className="group">
			<summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
				<span className="min-w-0 flex-1 truncate font-medium">
					{category.name}
				</span>
				{/* Archivadas mezcla las dos clases. */}
				{category.archived && (
					<>
						{" "}
						<span className="shrink-0 text-sm text-muted-foreground">
							{kind?.label}
						</span>
					</>
				)}
				<ChevronDown
					className="size-5 shrink-0 text-muted-foreground group-open:rotate-180"
					aria-hidden="true"
				/>
			</summary>
			<div className="grid grid-cols-3 gap-2 pt-1 pb-3">
				<RenameCategory category={category} />
				<ArchiveCategory category={category} />
				<DeleteCategory category={category} />
			</div>
		</details>
	);
}

/** Botón «Archivar» o «Desarchivar», según cómo esté la categoría. */
function ArchiveCategory({ category }: { category: CategoryOut }) {
	const { api } = useSession();
	const reloadCategoryData = useReloadCategoryData();
	const { id, name, archived } = category;
	const label = archived ? "Desarchivar" : "Archivar";
	return (
		<ActionDialog
			trigger={label}
			triggerClassName="px-2 text-sm"
			title={`¿${label} «${name}»?`}
			description={
				archived
					? "Volverá a aparecer al registrar."
					: "Ya no aparecerá al registrar. Los movimientos que la usan la conservan, y puedes desarchivarla cuando quieras."
			}
			confirmLabel={label}
			busyLabel={archived ? "Desarchivando…" : "Archivando…"}
			review="categories"
			send={() =>
				api.request<CategoryOut>(
					"POST",
					`/categories/${id}/${archived ? "unarchive" : "archive"}`,
				)
			}
			onSuccess={reloadCategoryData}
			onUnknown={reloadCategoryData}
		/>
	);
}

/** Botón «Borrar». Si ya se usó, el núcleo lo rechaza y sugiere archivarla. */
function DeleteCategory({ category }: { category: CategoryOut }) {
	const { api } = useSession();
	const { onNotice } = useOutletContext<ShellContext>();
	const reloadCategoryData = useReloadCategoryData();
	return (
		<ActionDialog
			trigger="Borrar"
			triggerClassName="px-2 text-sm"
			title={`¿Borrar «${category.name}»?`}
			description="Es definitivo: no se puede deshacer. Solo se puede borrar una categoría que nunca se ha usado; si ya tiene movimientos, archívala."
			confirmLabel="Borrar"
			busyLabel="Borrando…"
			isDestructive
			review="categories"
			send={() => api.request<void>("DELETE", `/categories/${category.id}`)}
			onSuccess={() => {
				reloadCategoryData();
				onNotice({ message: `Categoría borrada: ${category.name}` });
			}}
			onUnknown={reloadCategoryData}
		/>
	);
}
