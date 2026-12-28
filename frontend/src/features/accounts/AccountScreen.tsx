import { useState } from "react";
import { useParams } from "react-router";
import { useAccounts, useBalances } from "@/api/queries";
import type { AccountOut } from "@/api/types";
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import { Money } from "@/components/Money";
import { Section } from "@/components/Section";
import { AdjustDialog } from "@/features/accounts/AdjustDialog";
import { ACCOUNT_TYPE_LABELS } from "@/features/accounts/accountTypes";
import { FilteredMovements } from "@/features/movements/FilteredMovements";
import { NO_FILTERS } from "@/features/movements/filters";
import { formatDay, todayBogota } from "@/lib/dates";

/** Todo sobre una cuenta: su saldo, sus datos y sus movimientos. */
export function AccountScreen() {
	const { id } = useParams();
	const accounts = useAccounts(true);
	const balances = useBalances();
	const items = accounts.data?.items;
	const account = items?.find((candidate) => candidate.id === id);
	const bank = items?.find((candidate) => candidate.id === account?.parent_id);
	const balance =
		balances.data?.accounts.find((candidate) => candidate.id === id)
			?.balance_cents ??
		// El núcleo solo omite las archivadas que están en cero.
		(balances.data && account?.archived ? 0 : undefined);

	return (
		<div className="flex flex-col gap-4">
			<h1 className="text-2xl font-semibold wrap-break-word">
				{account?.name ?? "Cuenta"}
			</h1>
			<LoadingState
				queries={[accounts, balances]}
				noun="los datos de la cuenta"
			/>
			{items && !account && (
				<EmptyState
					message="No encontramos esta cuenta."
					action={{ label: "Ver mis cuentas", to: "/cuentas" }}
				/>
			)}
			{account && (
				<>
					{balance !== undefined && (
						<Section title="Saldo propio">
							<p className="text-2xl font-semibold">
								<Money cents={balance} />
							</p>
						</Section>
					)}
					{!account.archived && (
						<AdjustDialog
							key={account.id}
							account={account}
							balance={balance}
							hasPockets={items?.some(
								({ parent_id }) => parent_id === account.id,
							)}
						/>
					)}
					<Section title="Datos">
						<AccountData account={account} bankName={bank?.name} />
					</Section>
					{/* `key`: al pasar a otra cuenta, sus filtros empiezan limpios. */}
					<AccountMovements key={account.id} account={account} />
				</>
			)}
		</div>
	);
}

interface AccountDataProps {
	account: AccountOut;
	bankName?: string;
}

function AccountData({ account, bankName }: AccountDataProps) {
	const rows = [
		{ label: "Tipo", value: ACCOUNT_TYPE_LABELS[account.type] },
		...(bankName ? [{ label: "Banco", value: bankName }] : []),
		{
			label: "Saldo inicial",
			value: <Money cents={account.initial_balance_cents} />,
		},
		{
			label: "Fecha de inicio",
			value: formatDay(account.start_date, todayBogota()),
		},
		{ label: "Estado", value: account.archived ? "Archivada" : "Activa" },
	];
	return (
		<dl className="flex flex-col gap-2">
			{rows.map(({ label, value }) => (
				<div key={label} className="flex justify-between gap-2">
					<dt className="shrink-0 text-muted-foreground">{label}</dt>
					<dd className="min-w-0 truncate text-right">{value}</dd>
				</div>
			))}
		</dl>
	);
}

/** Sus filtros viven aquí: no tocan los de la pestaña Movimientos (CL-49). */
function AccountMovements({ account }: { account: AccountOut }) {
	const [filters, setFilters] = useState(NO_FILTERS);
	return (
		<>
			<h2 className="mt-2 text-lg font-semibold">Movimientos</h2>
			{account.type === "bank" && (
				<p className="text-sm text-muted-foreground">
					Los movimientos de un banco no incluyen los de sus bolsillos.
				</p>
			)}
			<FilteredMovements
				filters={filters}
				onChange={setFilters}
				accountId={account.id}
			/>
		</>
	);
}
