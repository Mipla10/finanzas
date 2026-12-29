import { type FormEvent, type RefObject, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ApiError } from "@/api/errors";
import { useAccounts } from "@/api/queries";
import type { AccountOut, CategoryKind, MovementOut } from "@/api/types";
import { FieldError, showFirstError } from "@/components/FieldError";
import { SaveError } from "@/components/SaveError";
import type { Notice } from "@/components/Toast";
import { TrackedForm } from "@/components/TrackedForm";
import { Button } from "@/components/ui/button";
import { MOVEMENT_TYPE_LABELS } from "@/features/movements/movementTypes";
import { AccountPicker } from "@/features/register/AccountPicker";
import { AmountInput } from "@/features/register/AmountInput";
import {
	CategoryGrid,
	EditCategoryGrid,
} from "@/features/register/CategoryGrid";
import { DateChips } from "@/features/register/DateChips";
import { ExtraFields } from "@/features/register/ExtraFields";
import {
	getLastAccounts,
	proposeAccount,
	proposeTransfer,
} from "@/features/register/lastAccounts";
import { type RegisterType, TypeSwitch } from "@/features/register/TypeSwitch";
import { useSaveMovement } from "@/features/register/useSaveMovement";
import { todayBogota } from "@/lib/dates";
import { SAVE_MESSAGES, TRANSFER_MESSAGES } from "@/lib/messages";
import { formatForInput, parseAmount } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useConnection } from "@/session/ConnectionProvider";

const CATEGORY_KIND: Record<RegisterType, CategoryKind | null> = {
	expense: "expense",
	income: "income",
	transfer: null,
	yield: null,
};

/** Campos del núcleo que tienen un lugar propio en el formulario (plan §4.2). */
const FORM_FIELDS = [
	"amount_cents",
	"category_id",
	"from_account_id",
	"to_account_id",
	"date",
	"merchant",
	"note",
] as const;
type FormField = (typeof FORM_FIELDS)[number];

interface AccountChoice {
	from?: string;
	to?: string;
}

/**
 * Cuentas del movimiento: la elegida o, si no hay, la propuesta para ese tipo.
 * Nunca cambia una elección en silencio, aunque origen y destino coincidan.
 */
function resolveAccounts(
	type: RegisterType,
	accounts: readonly AccountOut[],
	choice: AccountChoice = {},
): { from: string | null; to: string | null } {
	const last = getLastAccounts();
	if (type === "transfer") {
		const proposed = proposeTransfer(accounts, last.transfer);
		const from = proposeAccount(accounts, [choice.from, proposed.from]);
		const to =
			proposed.to && proposeAccount(accounts, [choice.to, proposed.to])?.id;
		return { from: from?.id ?? null, to: to ?? null };
	}
	if (type === "expense") {
		const from = proposeAccount(accounts, [choice.from, last.expense]);
		return { from: from?.id ?? null, to: null };
	}
	const to = proposeAccount(accounts, [choice.to, last[type]]);
	return { from: null, to: to?.id ?? null };
}

/**
 * El «hoy» de Bogotá en el momento de abrir. No cambia mientras la hoja sigue
 * abierta, aunque pase la medianoche, y se recalcula en la próxima apertura.
 */
function useOpeningDay(isOpen: boolean): string {
	const [day, setDay] = useState(() => todayBogota());
	const [wasOpen, setWasOpen] = useState(isOpen);
	if (isOpen !== wasOpen) {
		setWasOpen(isOpen);
		if (isOpen) {
			setDay(todayBogota());
		}
	}
	return day;
}

interface MovementFormProps {
	/** El que se corrige. Sin él, se registra uno nuevo. */
	movement?: MovementOut;
	/** La hoja está abierta. Oculta, no pide datos. */
	isOpen?: boolean;
	amountRef?: RefObject<HTMLInputElement | null>;
	onSaved: () => void;
	onNotice: (notice: Notice) => void;
}

/** Registra un movimiento, o corrige `movement` con los mismos campos. */
export function MovementForm({
	movement,
	isOpen = true,
	amountRef: outerAmountRef,
	onSaved,
	onNotice,
}: MovementFormProps) {
	const { status, canSave } = useConnection();
	const { save, isSaving } = useSaveMovement(onNotice, movement?.id);
	const innerAmountRef = useRef<HTMLInputElement>(null);
	const amountRef = outerAmountRef ?? innerAmountRef;
	const formRef = useRef<HTMLFormElement>(null);
	const [wasAttempted, setWasAttempted] = useState(false);
	const [error, setError] = useState<Error | null>(null);
	const [type, setType] = useState<RegisterType>(
		movement && movement.type !== "adjustment" ? movement.type : "expense",
	);
	const [amount, setAmount] = useState(
		movement ? formatForInput(movement.amount_cents) : "",
	);
	const today = useOpeningDay(isOpen);
	const [chosenDate, setChosenDate] = useState<string | null>(
		movement?.date ?? null,
	);
	const [merchant, setMerchant] = useState(movement?.merchant ?? "");
	const [note, setNote] = useState(movement?.note ?? "");
	// Por clase y por tipo: volver a un tipo encuentra lo que se eligió en él.
	const [categoryIds, setCategoryIds] = useState<
		Partial<Record<CategoryKind, string>>
	>({});
	const [choices, setChoices] = useState<
		Partial<Record<RegisterType, AccountChoice>>
	>({});

	const accountsQuery = useAccounts(isOpen);
	const accounts = accountsQuery.data?.items ?? [];
	const hasAccounts = accounts.some((account) => !account.archived);
	// Al corregir no se propone nada: valen las cuentas que ya tiene.
	const { from, to } = movement
		? {
				from: choices[type]?.from ?? movement.from_account?.id ?? null,
				to: choices[type]?.to ?? movement.to_account?.id ?? null,
			}
		: resolveAccounts(type, accounts, choices[type]);
	const categoryKind = CATEGORY_KIND[type];

	let transferProblem: string | null = null;
	if (type === "transfer") {
		if (to !== null && from === to) {
			transferProblem = TRANSFER_MESSAGES.same_account;
		} else if (to === null && hasAccounts) {
			transferProblem = TRANSFER_MESSAGES.needs_two_accounts;
		}
	}

	function chooseAccount(choice: AccountChoice) {
		setChoices((current) => ({
			...current,
			[type]: { ...current[type], ...choice },
		}));
	}

	const categoryId =
		categoryKind &&
		(categoryIds[categoryKind] ?? movement?.category?.id ?? null);
	const isCategoryMissing = categoryKind !== null && categoryId === null;
	// En una transferencia, el botón nombra a dónde llega la plata.
	const buttonAccountId = type === "expense" ? from : to;
	const buttonAccount = accounts.find(({ id }) => id === buttonAccountId);
	const isAccountMissing = buttonAccountId === null;

	function handleSubmit(event: FormEvent) {
		event.preventDefault();
		if (!canSave || isSaving || transferProblem) {
			return;
		}
		const parsed = parseAmount(amount);
		if (!parsed.ok || isCategoryMissing || isAccountMissing) {
			flushSync(() => setWasAttempted(true));
			if (parsed.ok) {
				showFirstError(formRef.current);
			} else {
				amountRef.current?.focus();
			}
			return;
		}
		setError(null);
		save(
			{
				type,
				amount_cents: parsed.cents,
				date: chosenDate ?? today,
				from_account_id: from,
				to_account_id: to,
				category_id: categoryId,
				merchant: merchant.trim() || null,
				note: note.trim() || null,
			},
			{
				onSaved,
				onError: (cause) => {
					flushSync(() => setError(cause));
					showFirstError(formRef.current);
				},
			},
		);
	}

	const rejection = error instanceof ApiError ? error : null;
	const rejectedField = FORM_FIELDS.find(
		(field) => rejection?.kind === "http" && field === rejection.field,
	);
	const errorOf = (...fields: FormField[]) =>
		rejectedField && fields.includes(rejectedField)
			? rejection?.message
			: undefined;
	const accountError =
		isAccountMissing && wasAttempted
			? SAVE_MESSAGES.account_required
			: undefined;
	// Con la contraseña vencida ya aparece el login encima (CL-25).
	const formError =
		error && !rejectedField && rejection?.kind !== "unauthorized"
			? error
			: null;
	const isRejection = rejection?.kind === "http";

	const categoryField = (kind: CategoryKind) => ({
		kind,
		value: categoryId,
		onChange: (id: string) =>
			setCategoryIds((current) => ({ ...current, [kind]: id })),
		error:
			errorOf("category_id") ??
			(isCategoryMissing && wasAttempted
				? SAVE_MESSAGES.category_required
				: undefined),
	});

	let buttonLabel = "Guardar";
	if (isSaving) {
		buttonLabel = "Guardando…";
	} else if (status === "connecting") {
		buttonLabel = "conectando…";
	} else if (movement) {
		buttonLabel = "Guardar cambios";
	} else if (buttonAccount) {
		const verb = type === "transfer" ? "Transferir a" : "Guardar en";
		buttonLabel = `${verb} ${buttonAccount.name}`;
	}

	return (
		<TrackedForm
			ref={formRef}
			className="flex flex-col gap-6"
			onSubmit={handleSubmit}
			// Lo que rechazó el núcleo deja de aplicar al cambiar algo. «No sabemos si
			// se guardó» sigue siendo cierto.
			onChange={() => {
				if (rejection?.kind !== "unknown_outcome") {
					setError(null);
				}
			}}
			noValidate
		>
			{formError && isRejection && <FieldError message={formError.message} />}
			{movement ? (
				<div>
					<p className="font-medium">{MOVEMENT_TYPE_LABELS[type]}</p>
					<p className="text-sm text-muted-foreground">
						El tipo no se puede cambiar. Si te equivocaste, anula este
						movimiento y registra otro.
					</p>
				</div>
			) : (
				<TypeSwitch value={type} onChange={setType} />
			)}
			<AmountInput
				ref={amountRef}
				label="Monto"
				value={amount}
				onChange={setAmount}
				isRequired={wasAttempted}
				error={errorOf("amount_cents")}
			/>
			{categoryKind &&
				(movement ? (
					<EditCategoryGrid
						{...categoryField(categoryKind)}
						currentId={movement.category?.id}
					/>
				) : (
					<CategoryGrid
						key={categoryKind}
						{...categoryField(categoryKind)}
						isActive={isOpen}
					/>
				))}
			{type === "transfer" ? (
				<>
					<AccountPicker
						legend="Cuenta de origen"
						query={accountsQuery}
						value={from}
						currentId={movement?.from_account?.id}
						onChange={(id) => chooseAccount({ from: id })}
						error={errorOf("from_account_id") ?? accountError}
					/>
					{to !== null && (
						<AccountPicker
							legend="Cuenta de destino"
							query={accountsQuery}
							value={to}
							currentId={movement?.to_account?.id}
							onChange={(id) => chooseAccount({ to: id })}
							error={errorOf("to_account_id")}
						/>
					)}
				</>
			) : (
				<AccountPicker
					legend="Cuenta"
					query={accountsQuery}
					value={buttonAccountId}
					currentId={(movement?.from_account ?? movement?.to_account)?.id}
					onChange={(id) =>
						chooseAccount(type === "expense" ? { from: id } : { to: id })
					}
					error={errorOf("from_account_id", "to_account_id") ?? accountError}
				/>
			)}
			<DateChips
				today={today}
				value={chosenDate ?? today}
				onChange={setChosenDate}
				error={errorOf("date")}
			/>
			<ExtraFields
				merchant={merchant}
				onMerchantChange={setMerchant}
				note={note}
				onNoteChange={setNote}
				error={errorOf("merchant", "note")}
			/>
			<div
				className={cn(
					"sticky bottom-0 -mx-4 flex flex-col gap-2 border-t border-border bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]",
					// Es una pantalla, no una hoja: debajo está la barra de pestañas.
					movement && "bottom-[calc(4rem+env(safe-area-inset-bottom))] pb-3",
				)}
			>
				{transferProblem && (
					<p role="alert" className="text-sm text-destructive">
						{transferProblem}
					</p>
				)}
				{formError && !isRejection && <SaveError error={formError} replace />}
				<Button
					type="submit"
					size="lg"
					className="w-full"
					disabled={!canSave || isSaving || transferProblem !== null}
				>
					<span className="truncate">{buttonLabel}</span>
				</Button>
			</div>
		</TrackedForm>
	);
}
