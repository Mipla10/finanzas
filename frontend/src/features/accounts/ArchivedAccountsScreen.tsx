import { Link } from "react-router";
import { useAccounts } from "@/api/queries";
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import {
	ArchiveAccount,
	DeleteAccount,
} from "@/features/accounts/AccountActions";
import { ACCOUNT_TYPE_LABELS } from "@/features/accounts/accountTypes";

/** Las cuentas archivadas, aparte de las activas. */
export function ArchivedAccountsScreen() {
	const accounts = useAccounts(true);
	const archived = accounts.data?.items.filter((account) => account.archived);

	return (
		<div className="flex flex-col gap-4">
			<h1 className="text-2xl font-semibold">Cuentas archivadas</h1>
			<LoadingState queries={[accounts]} noun="tus cuentas archivadas" />
			{archived?.length === 0 && (
				<EmptyState
					message="No tienes cuentas archivadas."
					action={{ label: "Ver mis cuentas", to: "/cuentas" }}
				/>
			)}
			{archived && archived.length > 0 && (
				<ul className="flex flex-col gap-3">
					{archived.map((account) => (
						<li
							key={account.id}
							className="flex flex-col gap-2 rounded-lg border border-border bg-card px-4 pt-1 pb-4 text-card-foreground"
						>
							<Link
								to={`/cuentas/${account.id}`}
								className="flex min-h-14 flex-col justify-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
							>
								<span className="truncate font-medium">{account.name}</span>{" "}
								<span className="text-sm text-muted-foreground">
									{ACCOUNT_TYPE_LABELS[account.type]}
								</span>
							</Link>
							<div className="grid grid-cols-2 gap-3">
								<ArchiveAccount account={account} />
								<DeleteAccount account={account} />
							</div>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
