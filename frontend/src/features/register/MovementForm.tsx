import { type FormEvent, type RefObject, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Link } from "react-router";
import { ApiError } from "@/api/errors";
import { useAccounts } from "@/api/queries";
import type { AccountOut, CategoryKind } from "@/api/types";
import { FieldError, showFirstError } from "@/components/FieldError";
import type { Notice } from "@/components/Toast";
import { Button } from "@/components/ui/button";
import { AccountPicker } from "@/features/register/AccountPicker";
import { AmountInput } from "@/features/register/AmountInput";
import { CategoryGrid } from "@/features/register/CategoryGrid";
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
import { parseAmount } from "@/lib/money";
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
	/** La hoja está abierta. Oculta, no pide datos. */
	isOpen: boolean;
	amountRef: RefObject<HTMLInputElement | null>;
	onSaved: () => void;
	onNotice: (notice: Notice) => void;
}

export function MovementForm({
	isOpen,
	amountRef,
	onSaved,
	onNotice,
}: MovementFormProps) {
	const { status, canSave } = useConnection();
	const { save, isSaving } = useSaveMovement(onNotice);
	const formRef = useRef<HTMLFormElement>(null);
	const [wasAttempted, setWasAttempted] = useState(false);
	const [error, setError] = useState<Error | null>(null);
	const [type, setType] = useState<RegisterType>("expense");
	const [amount, setAmount] = useState("");
	const today = useOpeningDay(isOpen);
	const [chosenDate, setChosenDate] = useState<string | null>(null);
	const [merchant, setMerchant] = useState("");
	const [note, setNote] = useState("");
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
	const { from, to } = resolveAccounts(type, accounts, choices[type]);
	const categoryKind = CATEGORY_KIND[type];

	let transferProblem: string | null = null;
	if (type === "transfer" && hasAccounts) {
		if (to === null) {
			transferProblem = TRANSFER_MESSAGES.needs_two_accounts;
		} else if (from === to) {
			transferProblem = TRANSFER_MESSAGES.same_account;
		}
	}

	function chooseAccount(choice: AccountChoice) {
		setChoices((current) => ({
			...current,
			[type]: { ...current[type], ...choice },
		}));
	}

	const categoryId = categoryKind && (categoryIds[categoryKind] ?? null);
	const isCategoryMissing = categoryKind !== null && categoryId === null;
	// En una transferencia, el botón nombra a dónde llega la plata.
	const buttonAccount = accounts.find(
		(account) => account.id === (type === "expense" ? from : to),
	);
	const isAccountMissing = buttonAccount === undefined;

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

	let buttonLabel = "Guardar";
	if (isSaving) {
		buttonLabel = "Guardando…";
	} else if (status === "connecting") {
		buttonLabel = "conectando…";
	} else if (buttonAccount) {
		const verb = type === "transfer" ? "Transferir a" : "Guardar en";
		buttonLabel = `${verb} ${buttonAccount.name}`;
	}

	return (
		<form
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
			<TypeSwitch value={type} onChange={setType} />
			<AmountInput
				ref={amountRef}
				label="Monto"
				value={amount}
				onChange={setAmount}
				isRequired={wasAttempted}
				error={errorOf("amount_cents")}
			/>
			{categoryKind && (
				<CategoryGrid
					key={categoryKind}
					kind={categoryKind}
					value={categoryIds[categoryKind] ?? null}
					onChange={(id) =>
						setCategoryIds((current) => ({ ...current, [categoryKind]: id }))
					}
					isActive={isOpen}
					error={
						errorOf("category_id") ??
						(isCategoryMissing && wasAttempted
							? SAVE_MESSAGES.category_required
							: undefined)
					}
				/>
			)}
			{type === "transfer" ? (
				<>
					<AccountPicker
						legend="Cuenta de origen"
						query={accountsQuery}
						value={from}
						onChange={(id) => chooseAccount({ from: id })}
						error={errorOf("from_account_id") ?? accountError}
					/>
					{to !== null && (
						<AccountPicker
							legend="Cuenta de destino"
							query={accountsQuery}
							value={to}
							onChange={(id) => chooseAccount({ to: id })}
							error={errorOf("to_account_id")}
						/>
					)}
				</>
			) : (
				<AccountPicker
					legend="Cuenta"
					query={accountsQuery}
					value={type === "expense" ? from : to}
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
			<div className="sticky bottom-0 -mx-4 flex flex-col gap-2 border-t border-border bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
				{transferProblem && (
					<p role="alert" className="text-sm text-destructive">
						{transferProblem}
					</p>
				)}
				{formError && !isRejection && (
					<div role="alert" className="text-sm text-destructive">
						<p>{formError.message}</p>
						{rejection?.kind === "unknown_outcome" && (
							// replace: ocupa la entrada de la hoja, y «atrás» no la reabre.
							<Link
								to="/movimientos"
								replace
								className="inline-flex min-h-11 items-center underline underline-offset-4"
							>
								Ver movimientos
							</Link>
						)}
					</div>
				)}
				<Button
					type="submit"
					size="lg"
					className="w-full"
					disabled={!canSave || isSaving || transferProblem !== null}
				>
					<span className="truncate">{buttonLabel}</span>
				</Button>
			</div>
		</form>
	);
}
