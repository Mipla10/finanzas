import type { AccountBalanceOut, BalancesOut, BankGroupOut } from "@/api/types";

export interface BalanceBlock {
	/** Solo cuando hay bolsillos a la vista: sin ellos, el subtotal sobra. */
	group: BankGroupOut | null;
	/** El banco primero y luego sus bolsillos, o una sola cuenta suelta. */
	accounts: AccountBalanceOut[];
}

/**
 * Junta cada bolsillo con su banco sin cambiar el orden del núcleo ni sumar nada.
 * El banco puede faltar: archivado y en cero, el núcleo solo manda su grupo.
 */
export function groupBalances({
	accounts,
	groups,
}: BalancesOut): BalanceBlock[] {
	const blocks = new Map<string, BalanceBlock>();
	for (const account of accounts) {
		const key = account.parent_id ?? account.id;
		const block = blocks.get(key) ?? { group: null, accounts: [] };
		if (account.parent_id === null) {
			block.accounts.unshift(account);
		} else {
			block.accounts.push(account);
			block.group = groups.find(({ bank_id }) => bank_id === key) ?? null;
		}
		blocks.set(key, block);
	}
	return [...blocks.values()];
}
