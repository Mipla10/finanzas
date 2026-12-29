import { useMutation } from "@tanstack/react-query";
import { useRef } from "react";
import { ApiError } from "@/api/errors";

interface SendOnceOptions<TInput, TResult> {
	send: (input: TInput) => Promise<TResult>;
	onSuccess: (result: TResult) => void;
	/** No se sabe si se guardó: hay que volver a pedir lo que pudo cambiar. */
	onUnknown: () => void;
}

/**
 * Un cambio que se envía una sola vez. Frena un segundo toque que llegue antes de
 * que React desactive el botón, y sigue cerrado tras guardar hasta `reset`.
 */
export function useSendOnce<TInput, TResult>({
	send,
	onSuccess,
	onUnknown,
}: SendOnceOptions<TInput, TResult>) {
	const isLocked = useRef(false);
	const mutation = useMutation({
		mutationFn: send,
		onSuccess,
		onError: (cause) => {
			isLocked.current = false;
			if (cause instanceof ApiError && cause.kind === "unknown_outcome") {
				onUnknown();
			}
		},
	});

	return {
		data: mutation.data,
		error: mutation.error,
		isSending: mutation.isPending,
		/** `onDone` solo se llama si la pantalla que lo envió sigue abierta. */
		submit(input: TInput, onDone?: () => void) {
			if (!isLocked.current) {
				isLocked.current = true;
				mutation.mutate(input, { onSuccess: onDone });
			}
		},
		reset() {
			isLocked.current = false;
			mutation.reset();
		},
	};
}
