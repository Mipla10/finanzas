import type { UseQueryResult } from "@tanstack/react-query";
import type { AccountList, AccountOut } from "@/api/types";
import {
	NoOptions,
	OptionField,
	OptionGrid,
} from "@/features/register/OptionField";

interface AccountPickerProps {
	legend: string;
	/** Todas las cuentas, también las archivadas. Aquí solo se ofrecen las activas. */
	query: UseQueryResult<AccountList>;
	/** Id de la cuenta propuesta o elegida. */
	value: string | null;
	onChange: (id: string) => void;
	error?: string;
}

export function AccountPicker({
	legend,
	query,
	value,
	onChange,
	error,
}: AccountPickerProps) {
	return (
		<OptionField legend={legend} noun="cuentas" query={query} error={error}>
			{({ items }) => {
				const active = items.filter((account) => !account.archived);
				return active.length > 0 ? (
					<OptionGrid
						options={active.map((account) => ({
							id: account.id,
							label: account.name,
							detail: describePocket(account, items),
						}))}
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
