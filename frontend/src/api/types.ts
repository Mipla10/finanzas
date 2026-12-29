export type AccountType = "bank" | "pocket" | "digital_wallet" | "cash";

export type CategoryKind = "expense" | "income";

export type MovementType =
	"expense" | "income" | "transfer" | "yield" | "adjustment";

export type AdjustmentDirection = "in" | "out";

export type BackendErrorType =
	| "unauthorized"
	| "forbidden"
	| "too_many_requests"
	| "not_found"
	| "conflict"
	| "invalid_data"
	| "internal";

export interface ErrorDetail {
	field: string | null;
	message: string;
}

export interface ErrorBody {
	type: BackendErrorType;
	field: string | null;
	message: string;
	details: ErrorDetail[];
}

export interface ErrorOut {
	error: ErrorBody;
}

export interface HealthOut {
	status: string;
}

export interface NamedRef {
	id: string;
	name: string;
}

export interface AccountCreate {
	name: string;
	type: AccountType;
	parent_id?: string | null;
	initial_balance_cents: number;
	start_date?: string | null;
}

export interface AccountUpdate {
	name?: string | null;
	initial_balance_cents?: number | null;
	start_date?: string | null;
}

export interface AccountOut {
	id: string;
	name: string;
	type: AccountType;
	parent_id: string | null;
	initial_balance_cents: number;
	start_date: string;
	archived: boolean;
	created_at: string;
}

export interface AccountList {
	items: AccountOut[];
}

export interface CategoryCreate {
	name: string;
	kind: CategoryKind;
}

export interface CategoryRename {
	name: string;
}

export interface CategoryOut {
	id: string;
	name: string;
	kind: CategoryKind;
	archived: boolean;
	created_at: string;
}

export interface CategoryList {
	items: CategoryOut[];
}

export interface CategoryUsageOut {
	id: string;
	name: string;
	kind: CategoryKind;
	uses_last_90_days: number;
}

export interface CategoryUsageList {
	items: CategoryUsageOut[];
}

export interface MovementCreate {
	type: Exclude<MovementType, "adjustment">;
	amount_cents: number;
	date?: string | null;
	from_account_id?: string | null;
	to_account_id?: string | null;
	category_id?: string | null;
	merchant?: string | null;
	note?: string | null;
}

export interface MovementCorrection {
	type?: MovementType | null;
	amount_cents?: number | null;
	date?: string | null;
	from_account_id?: string | null;
	to_account_id?: string | null;
	category_id?: string | null;
	merchant?: string | null;
	note?: string | null;
}

export interface MovementOut {
	id: string;
	type: MovementType;
	amount_cents: number;
	date: string;
	from_account: NamedRef | null;
	to_account: NamedRef | null;
	category: NamedRef | null;
	adjustment_direction: AdjustmentDirection | null;
	merchant: string | null;
	note: string | null;
	voided: boolean;
	voided_at: string | null;
	void_reason: string | null;
	version: number;
	created_at: string;
}

export interface WarningOut {
	code: string;
	account: NamedRef;
	balance_cents: number;
	message: string;
}

export interface MovementWithWarnings {
	movement: MovementOut;
	warnings: WarningOut[];
}

export interface CorrectionOut {
	movement: MovementOut;
	changed: boolean;
	warnings: WarningOut[];
}

export interface TotalsOut {
	income_cents: number;
	yield_cents: number;
	expense_cents: number;
	net_cents: number;
}

export interface PageOut {
	limit: number;
	offset: number;
	total_items: number;
}

export interface MovementListOut {
	items: MovementOut[];
	totals: TotalsOut;
	page: PageOut;
}

export interface VoidRequest {
	reason?: string | null;
}

export interface VersionOut {
	version: number;
	created_at: string;
	changed_fields: string[];
	amount_cents: number;
	date: string;
	from_account: NamedRef | null;
	to_account: NamedRef | null;
	category: NamedRef | null;
	merchant: string | null;
	note: string | null;
}

export interface VoidedOut {
	at: string;
	reason: string | null;
}

export interface HistoryOut {
	movement_id: string;
	versions: VersionOut[];
	voided: VoidedOut | null;
}

export interface AdjustmentRequest {
	real_balance_cents: number;
}

export interface AdjustedOut {
	status: "adjusted";
	movement: MovementOut;
	warnings: WarningOut[];
}

export interface AlreadyBalancedOut {
	status: "already_balanced";
	movement: null;
	balance_cents: number;
	warnings: WarningOut[];
}

export type AdjustmentOut = AdjustedOut | AlreadyBalancedOut;

export interface AccountBalanceOut {
	id: string;
	name: string;
	type: AccountType;
	parent_id: string | null;
	archived: boolean;
	balance_cents: number;
}

export interface BankGroupOut {
	bank_id: string;
	name: string;
	subtotal_cents: number;
}

export interface BalancesOut {
	accounts: AccountBalanceOut[];
	groups: BankGroupOut[];
	total_cents: number;
}

export interface MerchantOut {
	merchant: string;
	uses: number;
}

export interface MerchantList {
	items: MerchantOut[];
}
