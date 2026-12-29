import { Link } from "react-router";
import { useBalances } from "@/api/queries";
import type { AccountBalanceOut } from "@/api/types";
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import { Money } from "@/components/Money";
import { Section } from "@/components/Section";
import { Button } from "@/components/ui/button";
import { ACCOUNT_TYPE_LABELS } from "@/features/accounts/accountTypes";
import { groupBalances } from "@/features/accounts/groupBalances";

/** Cuánto hay en cada cuenta. Los subtotales y el total vienen del núcleo. */
export function AccountsScreen() {
	const balances = useBalances();

	return (
		<div className="flex flex-col gap-4">
			<h1 className="text-2xl font-semibold">Cuentas</h1>
			<LoadingState queries={[balances]} noun="tus cuentas" />
			{balances.data &&
				(balances.data.accounts.length > 0 ? (
					<>
						<Section title="Saldo total">
							<p className="text-2xl font-semibold">
								<Money cents={balances.data.total_cents} />
							</p>
						</Section>
						{groupBalances(balances.data).map(({ group, accounts }) =>
							group ? (
								<Section key={group.bank_id} title={group.name}>
									<ul className="divide-y divide-border">
										{accounts.map((account) => (
											<li key={account.id}>
												<AccountRow account={account} />
											</li>
										))}
									</ul>
									<dl className="flex justify-between gap-3 border-t border-border pt-3 font-semibold">
										<dt>Subtotal</dt>
										<dd>
											<Money cents={group.subtotal_cents} />
										</dd>
									</dl>
								</Section>
							) : (
								accounts.map((account) => (
									<div
										key={account.id}
										className="rounded-lg border border-border bg-card px-4 py-1 text-card-foreground"
									>
										<AccountRow account={account} />
									</div>
								))
							),
						)}
					</>
				) : (
					<EmptyState
						message="Para empezar, crea la cuenta donde está tu dinero."
						action={{ label: "Crear una cuenta", to: "/cuentas/nueva" }}
					/>
				))}
			{balances.data && (
				<div className="flex flex-col gap-3">
					{balances.data.accounts.length > 0 && (
						<Button asChild variant="outline">
							<Link to="/cuentas/nueva">Crear una cuenta</Link>
						</Button>
					)}
					<Button asChild variant="ghost">
						<Link to="/cuentas/archivadas">Cuentas archivadas</Link>
					</Button>
				</div>
			)}
		</div>
	);
}

function AccountRow({ account }: { account: AccountBalanceOut }) {
	// La marca va primero: si no cabe todo, se recorta el tipo.
	const detail = [
		account.archived && "Archivada",
		ACCOUNT_TYPE_LABELS[account.type],
	]
		.filter(Boolean)
		.join(" · ");

	return (
		<Link
			to={`/cuentas/${account.id}`}
			className="flex min-h-14 items-center justify-between gap-3 rounded-lg py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
		>
			<span className="min-w-0 flex-1">
				<span className="block truncate font-medium">{account.name}</span>{" "}
				<span className="block truncate text-sm text-muted-foreground">
					{detail}
				</span>
			</span>{" "}
			<Money cents={account.balance_cents} className="shrink-0 font-medium" />
		</Link>
	);
}
