import { useMutation } from "@tanstack/react-query";
import { type FormEvent, type RefObject, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ApiError } from "@/api/errors";
import { useReloadMovementData } from "@/api/queries";
import type { AccountOut, AdjustmentOut, AdjustmentRequest } from "@/api/types";
import { Banner } from "@/components/Banner";
import { SaveError } from "@/components/SaveError";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "@/components/ui/dialog";
import { AmountInput } from "@/features/register/AmountInput";
import { describeWarnings } from "@/features/register/confirmation";
import { CONNECTION_MESSAGES } from "@/lib/messages";
import { formatCents, parseAmount } from "@/lib/money";
import { useConnection } from "@/session/ConnectionProvider";
import { useSession } from "@/session/SessionProvider";

interface AdjustDialogProps {
	account: AccountOut;
	/** Saldo propio según el núcleo, solo como referencia. */
	balance: number | undefined;
	hasPockets?: boolean;
}

/** Botón «Ajustar» y su diálogo: se escribe el saldo real y el núcleo compara. */
export function AdjustDialog({
	account,
	balance,
	hasPockets,
}: AdjustDialogProps) {
	const { api } = useSession();
	const reloadMovementData = useReloadMovementData();
	const [isOpen, setIsOpen] = useState(false);
	const inputRef = useRef<HTMLInputElement>(null);
	// Frena un segundo toque que llegue antes de que React desactive el botón.
	const isLocked = useRef(false);
	const { mutate, reset, data, error, isPending } = useMutation({
		mutationFn: (body: AdjustmentRequest) =>
			api.request<AdjustmentOut>(
				"POST",
				`/accounts/${account.id}/adjustments`,
				{ body },
			),
		onSuccess: () => reloadMovementData(),
		onError: (cause) => {
			isLocked.current = false;
			if (cause instanceof ApiError && cause.kind === "unknown_outcome") {
				reloadMovementData();
			}
		},
	});

	function toggle(next: boolean) {
		// Cerrarlo a medio guardar escondería el resultado.
		if (isPending) {
			return;
		}
		isLocked.current = false;
		reset();
		setIsOpen(next);
	}

	function confirm(cents: number) {
		if (isLocked.current) {
			return;
		}
		isLocked.current = true;
		mutate({ real_balance_cents: cents });
	}

	return (
		<>
			<Button variant="outline" onClick={() => toggle(true)}>
				Ajustar
			</Button>
			<Dialog open={isOpen} onOpenChange={toggle}>
				<DialogContent
					// Arriba y no en el centro: abajo lo taparía el teclado.
					className="top-[calc(1rem+env(safe-area-inset-top))] max-h-[calc(100dvh-2rem)] translate-y-0 overflow-y-auto p-4"
					onOpenAutoFocus={(event) => {
						event.preventDefault();
						inputRef.current?.focus();
					}}
				>
					<DialogTitle className="pr-10">Ajustar al saldo real</DialogTitle>
					{data ? (
						<AdjustResult result={data} onClose={() => toggle(false)} />
					) : (
						<>
							<DialogDescription className="wrap-break-word">
								{`Escribe el saldo que ves hoy en ${account.name}.`}
								{hasPockets &&
									" Se compara solo el saldo propio del banco, sin sus bolsillos."}
							</DialogDescription>
							{balance !== undefined && (
								<p>
									Saldo en la app:{" "}
									<span className="font-semibold whitespace-nowrap">
										{formatCents(balance)}
									</span>
								</p>
							)}
							<AdjustForm
								inputRef={inputRef}
								error={error}
								isSaving={isPending}
								onEdit={() => {
									// «No sabemos si se guardó» sigue siendo cierto al escribir.
									if (
										error instanceof ApiError &&
										error.kind !== "unknown_outcome"
									) {
										reset();
									}
								}}
								onConfirm={confirm}
							/>
						</>
					)}
				</DialogContent>
			</Dialog>
		</>
	);
}

interface AdjustFormProps {
	inputRef: RefObject<HTMLInputElement | null>;
	error: Error | null;
	isSaving: boolean;
	onEdit: () => void;
	onConfirm: (cents: number) => void;
}

function AdjustForm({
	inputRef,
	error,
	isSaving,
	onEdit,
	onConfirm,
}: AdjustFormProps) {
	const { status, canSave, wakeUp } = useConnection();
	const [amount, setAmount] = useState("");
	const [wasAttempted, setWasAttempted] = useState(false);

	function handleSubmit(event: FormEvent) {
		event.preventDefault();
		if (!canSave || isSaving) {
			return;
		}
		const parsed = parseAmount(amount, { isBalance: true });
		if (!parsed.ok) {
			flushSync(() => setWasAttempted(true));
			inputRef.current?.focus();
			return;
		}
		onConfirm(parsed.cents);
	}

	const rejection =
		error instanceof ApiError && error.field === "real_balance_cents"
			? error.message
			: undefined;
	// Con la contraseña vencida ya aparece el login encima.
	const isUnauthorized =
		error instanceof ApiError && error.kind === "unauthorized";

	let buttonLabel = "Ajustar";
	if (isSaving) {
		buttonLabel = "Ajustando…";
	} else if (status === "connecting") {
		buttonLabel = "conectando…";
	}

	return (
		<form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
			<AmountInput
				ref={inputRef}
				label="Saldo real"
				value={amount}
				onChange={(text) => {
					setAmount(text);
					onEdit();
				}}
				isBalance
				isRequired={wasAttempted}
				error={rejection}
			/>
			{error && !rejection && !isUnauthorized && <SaveError error={error} />}
			{(status === "failed" || status === "offline") && (
				<Banner action={{ label: "Reintentar", onClick: wakeUp }}>
					{CONNECTION_MESSAGES[status]}
				</Banner>
			)}
			<Button type="submit" size="lg" disabled={!canSave || isSaving}>
				{buttonLabel}
			</Button>
		</form>
	);
}

interface AdjustResultProps {
	result: AdjustmentOut;
	onClose: () => void;
}

/** Lo que respondió el núcleo, sin calcular nada. */
function AdjustResult({ result, onClose }: AdjustResultProps) {
	return (
		<>
			<DialogDescription role="status" className="text-base text-foreground">
				{describeResult(result)}
			</DialogDescription>
			{describeWarnings(result.warnings).map((warning) => (
				<p key={warning} className="text-sm">
					{warning}
				</p>
			))}
			<Button size="lg" onClick={onClose}>
				Listo
			</Button>
		</>
	);
}

function describeResult(result: AdjustmentOut): string {
	if (result.status === "already_balanced") {
		return `La cuenta ya cuadra: su saldo es ${formatCents(result.balance_cents)}. No se creó ningún ajuste.`;
	}
	const { adjustment_direction, amount_cents } = result.movement;
	const direction = adjustment_direction === "in" ? "entrada" : "salida";
	return `Ajuste creado: ${direction} de ${formatCents(amount_cents)}.`;
}
