import { useState } from "react";
import { useOutletContext } from "react-router";
import { useReloadCategoryData } from "@/api/queries";
import type {
	CategoryCreate,
	CategoryKind,
	CategoryOut,
	CategoryRename,
} from "@/api/types";
import { ActionDialog } from "@/components/ActionDialog";
import type { ShellContext } from "@/components/AppShell";
import { NameField, readName } from "@/components/NameField";
import { Segmented } from "@/components/Segmented";
import { CATEGORY_KINDS } from "@/features/categories/categoryKinds";
import { ADMIN_MESSAGES } from "@/lib/messages";
import { useSession } from "@/session/SessionProvider";

const NAME_MAX_LENGTH = 40;

const requireName = (fields: FormData) =>
	readName(fields) ? null : ADMIN_MESSAGES.name_required;

/** Botón «Crear categoría» y su formulario. */
export function CreateCategory() {
	const { api } = useSession();
	const { onNotice } = useOutletContext<ShellContext>();
	const reloadCategoryData = useReloadCategoryData();
	return (
		<ActionDialog
			trigger="Crear categoría"
			title="Nueva categoría"
			confirmLabel="Crear"
			busyLabel="Creando…"
			review="categories"
			field="name"
			validate={requireName}
			send={(fields) => {
				const body: CategoryCreate = {
					name: readName(fields),
					kind: fields.get("kind") as CategoryKind,
				};
				return api.request<CategoryOut>("POST", "/categories", { body });
			}}
			onSuccess={({ name }) => {
				reloadCategoryData();
				onNotice({ message: `Categoría creada: ${name}` });
			}}
			onUnknown={reloadCategoryData}
		>
			{(nameError) => (
				<>
					<NameField maxLength={NAME_MAX_LENGTH} error={nameError} />
					<KindField />
				</>
			)}
		</ActionDialog>
	);
}

/** La clase no se puede cambiar después: el núcleo no lo permite. */
function KindField() {
	const [kind, setKind] = useState<CategoryKind>("expense");
	return (
		<div>
			<Segmented
				legend="Clase"
				options={CATEGORY_KINDS}
				value={kind}
				onChange={setKind}
			/>
			<input type="hidden" name="kind" value={kind} />
		</div>
	);
}

/** Botón «Renombrar». El nombre nuevo se ve en todos sus movimientos. */
export function RenameCategory({ category }: { category: CategoryOut }) {
	const { api } = useSession();
	const reloadCategoryData = useReloadCategoryData();
	return (
		<ActionDialog
			trigger="Renombrar"
			triggerClassName="px-2 text-sm"
			title={`Renombrar «${category.name}»`}
			description="El nombre nuevo se verá también en los movimientos que ya la usan."
			confirmLabel="Guardar"
			busyLabel="Guardando…"
			review="categories"
			field="name"
			validate={requireName}
			send={(fields) => {
				const body: CategoryRename = { name: readName(fields) };
				return api.request<CategoryOut>("PATCH", `/categories/${category.id}`, {
					body,
				});
			}}
			onSuccess={reloadCategoryData}
			onUnknown={reloadCategoryData}
		>
			{(nameError) => (
				<NameField
					maxLength={NAME_MAX_LENGTH}
					defaultValue={category.name}
					error={nameError}
				/>
			)}
		</ActionDialog>
	);
}
