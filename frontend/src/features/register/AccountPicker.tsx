import type { UseQueryResult } from "@tanstack/react-query";
import type { AccountList, AccountOut } from "@/api/types";
import {
	NoOptions,
	OptionField,
	OptionGrid,
	toOption,
} from "@/features/register/OptionField";

interface AccountPickerProps {
	legend: string;
	/** Todas las cuentas. Aquí solo se ofrecen las activas y `currentId`. */
	query: UseQueryResult<AccountList>;
	/** Id de la cuenta propuesta o elegida. */
	value: string | null;
	onChange: (id: string) => void;
	/** La que el movimiento ya tiene: se ofrece aunque esté archivada. */
	currentId?: string;
	error?: string;
}

export function AccountPicker({
	legend,
	query,
	value,
	onChange,
	currentId,
	error,
}: AccountPickerProps) {
	return (
		<OptionField legend={legend} noun="cuentas" query={query} error={error}>
			{({ items }) => {
				const offered = items.filter(
					({ id, archived }) => !archived || id === currentId,
				);
				return offered.length > 0 ? (
					<OptionGrid
						options={offered.map((account) =>
							toOption(account, describePocket(account, items)),
						)}
						value={value}
						onChange={onChange}
					/>
				) : (
					<NoOptions
						message="Aún no tienes cuentas."
						to="/cuentas/nueva"
						action="Crear una cuenta"
					/>
				);
			}}
		</OptionField>
	);
}

function describePocket(
	account: AccountOut,
	accounts: readonly AccountOut[],
): string | undefined {
	if (account.type !== "pocket") {
		return undefined;
	}
	const bank = accounts.find(({ id }) => id === account.parent_id);
	return bank ? `Bolsillo de ${bank.name}` : "Bolsillo";
}
