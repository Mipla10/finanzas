import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { ApiError } from "@/api/errors";
import { MOVEMENT_QUERY_KEYS } from "@/api/queries";
import type { MovementCreate, MovementWithWarnings } from "@/api/types";
import type { Notice } from "@/components/Toast";
import { describeSaved } from "@/features/register/confirmation";
import { rememberAccounts } from "@/features/register/lastAccounts";
import { SAVE_MESSAGES } from "@/lib/messages";
import { useSession } from "@/session/SessionProvider";

interface SaveCallbacks {
	/** Solo si el formulario que guardó sigue en pantalla. */
	onSaved: () => void;
	onError: (error: Error) => void;
}

/**
 * Guarda un movimiento nuevo, una sola vez. El resultado se cuenta en `onNotice`
 * aunque la hoja se haya cerrado mientras tanto: el pedido ya iba en camino.
 */
export function useSaveMovement(onNotice: (notice: Notice) => void) {
	const { api } = useSession();
	const queryClient = useQueryClient();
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

	function reloadMovementData() {
		for (const key of MOVEMENT_QUERY_KEYS) {
			queryClient.invalidateQueries({ queryKey: [key] });
		}
	}

	const { mutate, isPending } = useMutation({
		mutationFn: (body: MovementCreate) =>
			api.request<MovementWithWarnings>("POST", "/movements", { body }),
		onSuccess: (result, body) => {
			rememberAccounts(body);
			reloadMovementData();
			onNotice(describeSaved(result));
		},
		onError: (error) => {
			isLocked.current = false;
			const isUnknown =
				error instanceof ApiError && error.kind === "unknown_outcome";
			if (isUnknown) {
				reloadMovementData();
			}
			if (!isMounted.current) {
				onNotice({
					message: isUnknown
						? error.message
						: `${SAVE_MESSAGES.not_saved}: ${error.message}`,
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
