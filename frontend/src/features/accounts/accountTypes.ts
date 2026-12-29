import type { AccountType } from "@/api/types";

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
	bank: "Banco",
	pocket: "Bolsillo",
	digital_wallet: "Billetera digital",
	cash: "Efectivo",
};
