import { type RefObject, useState } from "react";
import { useAccounts } from "@/api/queries";
import type { AccountOut, CategoryKind } from "@/api/types";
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
import { todayBogota } from "@/lib/dates";
import { TRANSFER_MESSAGES } from "@/lib/messages";
import { useConnection } from "@/session/ConnectionProvider";

const CATEGORY_KIND: Record<RegisterType, CategoryKind | null> = {
	expense: "expense",
	income: "income",
	transfer: null,
	yield: null,
};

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
}

export function MovementForm({ isOpen, amountRef }: MovementFormProps) {
	const { canSave } = useConnection();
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

	return (
		<form
			className="flex flex-col gap-6"
			// Guardar llega en la T34.
			onSubmit={(event) => event.preventDefault()}
		>
			<TypeSwitch value={type} onChange={setType} />
			<AmountInput
				ref={amountRef}
				label="Monto"
				value={amount}
				onChange={setAmount}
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
				/>
			)}
			{type === "transfer" ? (
				<>
					<AccountPicker
						legend="Cuenta de origen"
						query={accountsQuery}
						value={from}
						onChange={(id) => chooseAccount({ from: id })}
					/>
					{to !== null && (
						<AccountPicker
							legend="Cuenta de destino"
							query={accountsQuery}
							value={to}
							onChange={(id) => chooseAccount({ to: id })}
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
				/>
			)}
			<DateChips
				today={today}
				value={chosenDate ?? today}
				onChange={setChosenDate}
			/>
			<ExtraFields
				merchant={merchant}
				onMerchantChange={setMerchant}
				note={note}
				onNoteChange={setNote}
			/>
			<div className="sticky bottom-0 -mx-4 flex flex-col gap-2 border-t border-border bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
				{transferProblem && (
					<p role="alert" className="text-sm text-destructive">
						{transferProblem}
					</p>
				)}
				<Button
					type="submit"
					size="lg"
					disabled={!canSave || transferProblem !== null}
				>
					Guardar
				</Button>
			</div>
		</form>
	);
}
