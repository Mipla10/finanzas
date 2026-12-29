import { useOutletContext } from "react-router";
import { useReloadAccountData } from "@/api/queries";
import type { AccountOut } from "@/api/types";
import { ActionDialog } from "@/components/ActionDialog";
import type { ShellContext } from "@/components/AppShell";
import { useSession } from "@/session/SessionProvider";

/** Botón «Archivar» o «Desarchivar», según cómo esté la cuenta. */
export function ArchiveAccount({ account }: { account: AccountOut }) {
	const { api } = useSession();
	const reloadAccountData = useReloadAccountData();
	const { id, name, archived } = account;
	const label = archived ? "Desarchivar" : "Archivar";
	return (
		<ActionDialog
			// Al cambiar de estado es otro botón: no hereda el diálogo anterior.
			key={label}
			trigger={label}
			title={`¿${label} «${name}»?`}
			description={
				archived
					? "Volverá a aparecer entre tus cuentas y al registrar."
					: "Ya no se podrá usar al registrar. Sus movimientos se conservan, y puedes desarchivarla cuando quieras."
			}
			confirmLabel={label}
			busyLabel={archived ? "Desarchivando…" : "Archivando…"}
			review="accounts"
			send={() =>
				api.request<AccountOut>(
					"POST",
					`/accounts/${id}/${archived ? "unarchive" : "archive"}`,
				)
			}
			onSuccess={reloadAccountData}
			onUnknown={reloadAccountData}
		/>
	);
}

interface DeleteAccountProps {
	account: AccountOut;
	/** Solo si la pantalla sigue abierta. */
	onDone?: () => void;
}

/** Botón «Borrar». Si la cuenta ya se usó, el núcleo lo rechaza y dice por qué. */
export function DeleteAccount({ account, onDone }: DeleteAccountProps) {
	const { api } = useSession();
	const { onNotice } = useOutletContext<ShellContext>();
	const reloadAccountData = useReloadAccountData();
	return (
		<ActionDialog
			trigger="Borrar"
			title={`¿Borrar «${account.name}»?`}
			description="Es definitivo: no se puede deshacer. Solo se puede borrar una cuenta que nunca se ha usado; si ya tiene movimientos, archívala."
			confirmLabel="Borrar"
			busyLabel="Borrando…"
			isDestructive
			review="accounts"
			send={() => api.request<void>("DELETE", `/accounts/${account.id}`)}
			onSuccess={() => {
				reloadAccountData();
				onNotice({ message: `Cuenta borrada: ${account.name}` });
			}}
			onDone={onDone}
			onUnknown={reloadAccountData}
		/>
	);
}
