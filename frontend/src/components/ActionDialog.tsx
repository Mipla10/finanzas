import { type FormEvent, type ReactNode, useState } from "react";
import { ApiError } from "@/api/errors";
import { useSendOnce } from "@/api/useSendOnce";
import { InlineConnectionBanner } from "@/components/Banner";
import { FieldError } from "@/components/FieldError";
import { type ReviewPlace, SaveError } from "@/components/SaveError";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "@/components/ui/dialog";
import { useConnection } from "@/session/ConnectionProvider";

interface ActionDialogProps<T> {
	/** Texto del botón que lo abre. */
	trigger: string;
	triggerClassName?: string;
	title: string;
	description?: ReactNode;
	confirmLabel: string;
	/** Mientras se envía: «Anulando…». */
	busyLabel: string;
	isDestructive?: boolean;
	/** El campo de `children` que el núcleo puede rechazar. */
	field?: string;
	/** Recibe los campos de `children` por su `name`. */
	send: (fields: FormData) => Promise<T>;
	/** Qué falta para poder enviar. `null`: nada. */
	validate?: (fields: FormData) => string | null;
	onSuccess: (result: T) => void;
	/** Después de `onSuccess`, solo si la pantalla sigue abierta. */
	onDone?: () => void;
	onUnknown: () => void;
	/** Dónde comprobar si se guardó, cuando no se sabe. */
	review?: ReviewPlace;
	/** Los campos. Reciben lo que falla en `field`, para mostrarlo a su lado. */
	children?: (fieldError: string | undefined) => ReactNode;
}

/** Botón que pide confirmar, o unos pocos datos, antes de cambiar algo. */
export function ActionDialog<T>({
	trigger,
	triggerClassName,
	title,
	description,
	confirmLabel,
	busyLabel,
	isDestructive = false,
	field,
	send,
	validate,
	onSuccess,
	onDone,
	onUnknown,
	review,
	children,
}: ActionDialogProps<T>) {
	const { status, canSave } = useConnection();
	const [isOpen, setIsOpen] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);
	const { submit, reset, error, isSending } = useSendOnce({
		send,
		onSuccess: (result: T) => {
			setIsOpen(false);
			onSuccess(result);
		},
		onUnknown,
	});

	function toggle(next: boolean) {
		// Cerrarlo a medio enviar escondería el resultado.
		if (isSending) {
			return;
		}
		reset();
		setProblem(null);
		setIsOpen(next);
	}

	function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!canSave || isSending) {
			return;
		}
		const fields = new FormData(event.currentTarget);
		const missing = validate?.(fields) ?? null;
		setProblem(missing);
		if (missing === null) {
			submit(fields, onDone);
		}
	}

	const cause = error instanceof ApiError ? error.kind : null;
	const isFieldRejected =
		error instanceof ApiError &&
		cause === "http" &&
		field !== undefined &&
		error.field === field;
	const fieldError = problem ?? (isFieldRejected ? error.message : undefined);
	// Con la contraseña vencida ya aparece el login encima.
	const formError = isFieldRejected || cause === "unauthorized" ? null : error;
	let buttonLabel = confirmLabel;
	if (isSending) {
		buttonLabel = busyLabel;
	} else if (status === "connecting") {
		buttonLabel = "conectando…";
	}

	return (
		<>
			<Button
				variant="outline"
				className={triggerClassName}
				onClick={() => toggle(true)}
			>
				{trigger}
			</Button>
			<Dialog open={isOpen} onOpenChange={toggle}>
				<DialogContent
					// Arriba y no en el centro: abajo lo taparía el teclado.
					className="top-[calc(1rem+env(safe-area-inset-top))] max-h-[calc(100dvh-2rem)] translate-y-0 overflow-y-auto p-4"
					{...(!description && { "aria-describedby": undefined })}
				>
					<DialogTitle className="pr-10 wrap-anywhere">{title}</DialogTitle>
					{description && <DialogDescription>{description}</DialogDescription>}
					<form
						className="flex flex-col gap-4"
						onSubmit={handleSubmit}
						// Lo que se rechazó deja de aplicar al cambiar algo. «No sabemos si
						// se guardó» sigue siendo cierto.
						onChange={() => {
							setProblem(null);
							if (error && cause !== "unknown_outcome") {
								reset();
							}
						}}
						noValidate
					>
						{formError && cause === "http" && (
							<FieldError message={formError.message} />
						)}
						{children?.(fieldError)}
						{formError && cause !== "http" && (
							<SaveError error={formError} review={review} />
						)}
						<InlineConnectionBanner />
						<div className="flex gap-3">
							<Button
								variant="outline"
								className="flex-1"
								type="button"
								disabled={isSending}
								onClick={() => toggle(false)}
							>
								Cancelar
							</Button>
							<Button
								type="submit"
								variant={isDestructive ? "destructive" : "default"}
								className="flex-1"
								disabled={!canSave || isSending}
							>
								{buttonLabel}
							</Button>
						</div>
					</form>
				</DialogContent>
			</Dialog>
		</>
	);
}
