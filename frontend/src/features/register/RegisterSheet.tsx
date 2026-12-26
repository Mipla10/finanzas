import { X } from "lucide-react";
import { type RefObject, useId, useState } from "react";
import { useAccounts } from "@/api/queries";
import { ConnectionBanner, useLastingNotice } from "@/components/Banner";
import { Button } from "@/components/ui/button";
import { AccountPicker } from "@/features/register/AccountPicker";
import { AmountInput } from "@/features/register/AmountInput";
import { CategoryGrid } from "@/features/register/CategoryGrid";
import {
	getLastAccounts,
	proposeAccount,
} from "@/features/register/lastAccounts";
import { cn } from "@/lib/utils";

interface RegisterSheetProps {
	isOpen: boolean;
	onClose: () => void;
	amountRef: RefObject<HTMLInputElement | null>;
	/** Al cambiar, el formulario empieza de cero. */
	formKey: number;
}

/**
 * Registro rápido. Siempre está montada y oculta, para poder enfocar el monto
 * en el mismo toque que la abre. Quien la usa bloquea el fondo con `inert`.
 */
export function RegisterSheet({
	isOpen,
	onClose,
	amountRef,
	formKey,
}: RegisterSheetProps) {
	const titleId = useId();
	const hasNotice = useLastingNotice();
	return (
		<div
			role="dialog"
			aria-modal="true"
			aria-labelledby={titleId}
			hidden={!isOpen}
			onKeyDown={(event) => {
				if (event.key === "Escape") {
					onClose();
				}
			}}
			className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-background text-foreground"
		>
			{hasNotice && <ConnectionBanner />}
			<div
				className={cn(
					"mx-auto flex max-w-2xl flex-col gap-6 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))]",
					hasNotice && "pt-[calc(4.25rem+env(safe-area-inset-top))]",
				)}
			>
				<header className="flex items-center justify-between">
					<h2 id={titleId} className="text-xl font-semibold">
						Nuevo gasto
					</h2>
					<Button
						variant="ghost"
						size="icon"
						aria-label="Cerrar"
						onClick={onClose}
					>
						<X className="size-6" aria-hidden="true" />
					</Button>
				</header>
				<RegisterForm key={formKey} isOpen={isOpen} amountRef={amountRef} />
			</div>
		</div>
	);
}

function RegisterForm({
	isOpen,
	amountRef,
}: Pick<RegisterSheetProps, "isOpen" | "amountRef">) {
	const [amount, setAmount] = useState("");
	const [categoryId, setCategoryId] = useState<string | null>(null);
	const [chosenAccountId, setChosenAccountId] = useState<string | null>(null);
	const accounts = useAccounts(isOpen);
	const account = proposeAccount(accounts.data?.items ?? [], [
		chosenAccountId,
		getLastAccounts().expense,
	]);
	return (
		<form
			className="flex flex-col gap-6"
			onSubmit={(event) => event.preventDefault()}
		>
			<AmountInput
				ref={amountRef}
				label="Monto"
				value={amount}
				onChange={setAmount}
			/>
			<CategoryGrid
				kind="expense"
				value={categoryId}
				onChange={setCategoryId}
				isActive={isOpen}
			/>
			<AccountPicker
				legend="Cuenta"
				query={accounts}
				value={account?.id ?? null}
				onChange={setChosenAccountId}
			/>
		</form>
	);
}
