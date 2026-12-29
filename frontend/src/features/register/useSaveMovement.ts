import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { ApiError } from "@/api/errors";
import { useReloadMovementData } from "@/api/queries";
import type {
	CorrectionOut,
	MovementCreate,
	MovementWithWarnings,
} from "@/api/types";
import type { Notice } from "@/components/Toast";
import {
	describeCorrected,
	describeSaved,
} from "@/features/register/confirmation";
import { rememberAccounts } from "@/features/register/lastAccounts";
import { SAVE_MESSAGES } from "@/lib/messages";
import { useSession } from "@/session/SessionProvider";

interface SaveCallbacks {
	/** Solo si el formulario que guardó sigue en pantalla. */
	onSaved: () => void;
	onError: (error: Error) => void;
}

/**
 * Guarda, una sola vez, un movimiento nuevo o la corrección del que tiene
 * `correctedId`. El resultado se cuenta en `onNotice` aunque el formulario se
 * haya cerrado mientras tanto: el pedido ya iba en camino.
 */
export function useSaveMovement(
	onNotice: (notice: Notice) => void,
	correctedId?: string,
) {
	const { api } = useSession();
	const reloadMovementData = useReloadMovementData();
	// Frena un segundo toque que llegue antes de que React desactive el botón, y
	// también uno entre que se guardó y la hoja se cierra (CL-8).
	const isLocked = useRef(false);
	const isMounted = useRef(true);
	useEffect(() => {
		isMounted.current = true;
		return () => {
			isMounted.current = false;
		};
	}, []);

	const { mutate, isPending } = useMutation({
		mutationFn: async (body: MovementCreate): Promise<Notice> => {
			if (correctedId) {
				// El tipo no se puede cambiar, así que no se envía.
				const { type: _, ...changes } = body;
				return describeCorrected(
					await api.request<CorrectionOut>(
						"PATCH",
						`/movements/${correctedId}`,
						{ body: changes },
					),
				);
			}
			const saved = await api.request<MovementWithWarnings>(
				"POST",
				"/movements",
				{ body },
			);
			rememberAccounts(body);
			return describeSaved(saved);
		},
		onSuccess: (notice) => {
			reloadMovementData(correctedId);
			onNotice(notice);
		},
		onError: (error) => {
			isLocked.current = false;
			const isUnknown =
				error instanceof ApiError && error.kind === "unknown_outcome";
			if (isUnknown) {
				reloadMovementData(correctedId);
			}
			if (!isMounted.current) {
				const failure = correctedId
					? SAVE_MESSAGES.not_corrected
					: SAVE_MESSAGES.not_saved;
				onNotice({
					message: isUnknown ? error.message : `${failure}: ${error.message}`,
					isError: true,
				});
			}
		},
	});

	function save(body: MovementCreate, { onSaved, onError }: SaveCallbacks) {
		if (isLocked.current) {
			return;
		}
		isLocked.current = true;
		mutate(body, { onSuccess: onSaved, onError });
	}

	return { save, isSaving: isPending };
}
