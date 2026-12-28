import { beforeEach, describe, expect, it } from "vitest";
import type { AccountOut } from "@/api/types";
import {
	getLastAccounts,
	proposeAccount,
	proposeTransfer,
	rememberAccounts,
} from "@/features/register/lastAccounts";

const KEY = "finanzas.v1.lastAccounts";

function account(id: string, archived = false): AccountOut {
	return {
		id,
		name: `Cuenta ${id}`,
		type: "bank",
		parent_id: null,
		initial_balance_cents: 0,
		start_date: "2026-11-01",
		archived,
		created_at: "2026-11-01T10:00:00-05:00",
	};
}

beforeEach(() => localStorage.clear());

describe("lastAccounts", () => {
	it("remembers one account per type without mixing them", () => {
		expect(getLastAccounts()).toEqual({});

		rememberAccounts({ type: "expense", from_account_id: "a1" });
		rememberAccounts({ type: "income", to_account_id: "a2" });
		rememberAccounts({ type: "yield", to_account_id: "a3" });
		rememberAccounts({
			type: "transfer",
			from_account_id: "a1",
			to_account_id: "a3",
		});
		rememberAccounts({ type: "expense", from_account_id: "a4" });

		expect(getLastAccounts()).toEqual({
			expense: "a4",
			income: "a2",
			yield: "a3",
			transfer: { from: "a1", to: "a3" },
		});
	});

	it.each(["{roto", "null", '"texto"', "[]", "7"])(
		"ignores damaged data: %s",
		(damaged) => {
			localStorage.setItem(KEY, damaged);
			expect(getLastAccounts()).toEqual({});

			rememberAccounts({ type: "expense", from_account_id: "a1" });
			expect(getLastAccounts()).toEqual({ expense: "a1" });
		},
	);

	it("ignores only the damaged part", () => {
		localStorage.setItem(
			KEY,
			'{"expense":5,"income":"a2","transfer":{"from":"a1"}}',
		);
		expect(getLastAccounts()).toEqual({ income: "a2" });
	});
});

describe("proposeAccount", () => {
	const accounts = [account("a1", true), account("a2"), account("a3")];

	it("takes the first candidate that is still active", () => {
		expect(proposeAccount(accounts, ["a3"])?.id).toBe("a3");
		expect(proposeAccount(accounts, [undefined, "a3"])?.id).toBe("a3");
		expect(proposeAccount(accounts, ["a1", "a3"])?.id).toBe("a3");
	});

	it("S002 CL-12: falls back to the first active account in the server order", () => {
		expect(proposeAccount(accounts, ["a1"])?.id).toBe("a2");
		expect(proposeAccount(accounts, ["borrada"])?.id).toBe("a2");
		expect(proposeAccount(accounts, [])?.id).toBe("a2");
	});

	it("proposes nothing when there is no active account", () => {
		expect(proposeAccount([], ["a1"])).toBeNull();
		expect(proposeAccount([account("a1", true)], ["a1"])).toBeNull();
	});
});

describe("proposeTransfer", () => {
	const accounts = [account("old", true), account("a1"), account("a2")];

	it.each([
		[undefined, { from: "a1", to: "a2" }],
		[
			{ from: "a2", to: "a1" },
			{ from: "a2", to: "a1" },
		],
		[
			{ from: "old", to: "a1" },
			{ from: "a2", to: "a1" },
		],
		[
			{ from: "a1", to: "old" },
			{ from: "a1", to: "a2" },
		],
		[
			{ from: "a2", to: "a2" },
			{ from: "a2", to: "a1" },
		],
	])("with %j proposes two different active accounts", (last, expected) => {
		expect(proposeTransfer(accounts, last)).toEqual(expected);
	});

	it("has no destination without two active accounts", () => {
		const one = [account("old", true), account("a1")];
		expect(proposeTransfer(one, undefined)).toEqual({ from: "a1", to: null });
		expect(proposeTransfer(one, { from: "old", to: "a1" })).toEqual({
			from: "a1",
			to: null,
		});
		expect(proposeTransfer([], undefined)).toEqual({ from: null, to: null });
	});
});
