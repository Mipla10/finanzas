import { useId } from "react";
import { useReloadMovementData } from "@/api/queries";
import type {
	MovementOut,
	MovementWithWarnings,
	VoidRequest,
} from "@/api/types";
import { ActionDialog } from "@/components/ActionDialog";
import { FieldError } from "@/components/FieldError";
import type { Notice } from "@/components/Toast";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { describeWarnings } from "@/features/register/confirmation";
import { useSession } from "@/session/SessionProvider";

/** El máximo que guarda el núcleo. */
const REASON_MAX_LENGTH = 200;

interface VoidDialogProps {
	movement: MovementOut;
	onNotice: (notice: Notice) => void;
}

/** Botón «Anular» y su confirmación. Deja rastro: no hay forma de borrar. */
export function VoidDialog({ movement, onNotice }: VoidDialogProps) {
	const { api } = useSession();
	const reloadMovementData = useReloadMovementData();
	const reasonId = useId();
	return (
		<ActionDialog
			trigger="Anular"
			triggerClassName="flex-1"
			title="¿Anular este movimiento?"
			description="Es definitivo: no se puede deshacer. Dejará de contar en tus saldos y totales, pero lo seguirás viendo como anulado."
			confirmLabel="Anular"
			busyLabel="Anulando…"
			isDestructive
			field="reason"
			send={(fields) => {
				const reason = String(fields.get("reason")).trim();
				const body: VoidRequest = { reason: reason || null };
				return api.request<MovementWithWarnings>(
					"POST",
					`/movements/${movement.id}/void`,
					{ body },
				);
			}}
			onSuccess={({ warnings }) => {
				reloadMovementData(movement.id);
				onNotice({
					message: "Movimiento anulado",
					details: describeWarnings(warnings),
				});
			}}
			onUnknown={() => reloadMovementData(movement.id)}
		>
			{(reasonError) => (
				<div className="flex flex-col gap-2">
					<Label htmlFor={reasonId}>Motivo (opcional)</Label>
					<Textarea
						id={reasonId}
						name="reason"
						rows={2}
						maxLength={REASON_MAX_LENGTH}
					/>
					{reasonError && <FieldError message={reasonError} />}
				</div>
			)}
		</ActionDialog>
	);
}
