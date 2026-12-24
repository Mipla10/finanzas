import { describe, expect, it } from "vitest";
import { AMOUNT_ERROR_MESSAGES } from "@/lib/messages";
import { type AmountErrorCode, parseAmount } from "@/lib/money";

const ALL_ERROR_CODES: AmountErrorCode[] = [
	"empty",
	"plus_sign",
	"negative_not_allowed",
	"zero_not_allowed",
	"ambiguous_dots",
	"leading_zero",
	"too_many_decimals",
	"invalid",
	"too_large",
];

describe("parseAmount", () => {
	it("S002 CL-1: parses integer amounts with dots, dollar sign, and spaces", () => {
		expect(parseAmount("25000")).toEqual({ ok: true, cents: 2500000 });
		expect(parseAmount("25.000")).toEqual({ ok: true, cents: 2500000 });
		expect(parseAmount("$ 25.000")).toEqual({ ok: true, cents: 2500000 });
		expect(parseAmount("25 000")).toEqual({ ok: true, cents: 2500000 });
		expect(parseAmount("25\u00A0000")).toEqual({ ok: true, cents: 2500000 });
		expect(parseAmount("25\u202F000")).toEqual({ ok: true, cents: 2500000 });
	});

	it("S002 CL-2: parses Colombian thousands and two decimals", () => {
		expect(parseAmount("1.234,56")).toEqual({ ok: true, cents: 123456 });
	});

	it("S002 CL-30: parses a single decimal digit", () => {
		expect(parseAmount("25,5")).toEqual({ ok: true, cents: 2550 });
	});

	it("S002 CL-43: accepts 0,50 and parses large grouped amounts", () => {
		expect(parseAmount("0,50")).toEqual({ ok: true, cents: 50 });
		expect(parseAmount("1.000.000")).toEqual({ ok: true, cents: 100000000 });
	});

	it("S002 CL-3: rejects ambiguous dot grouping", () => {
		expect(parseAmount("25.5")).toEqual({ ok: false, error: "ambiguous_dots" });
		expect(parseAmount("1.2345")).toEqual({
			ok: false,
			error: "ambiguous_dots",
		});
	});

	it("S002 CL-43: rejects ungrouped integer before dot", () => {
		expect(parseAmount("1234.567")).toEqual({
			ok: false,
			error: "ambiguous_dots",
		});
	});

	it("S002 CL-4: rejects more than two decimal digits", () => {
		expect(parseAmount("25,555")).toEqual({
			ok: false,
			error: "too_many_decimals",
		});
	});

	it("S002 CL-5: rejects zero, negative, and non-numeric movement amounts", () => {
		expect(parseAmount("0")).toEqual({ ok: false, error: "zero_not_allowed" });
		expect(parseAmount("-5.000")).toEqual({
			ok: false,
			error: "negative_not_allowed",
		});
		expect(parseAmount("abc")).toEqual({ ok: false, error: "invalid" });
	});

	it("S002 CL-32: rejects signed negative amounts for movements", () => {
		expect(parseAmount("-$ 5.000")).toEqual({
			ok: false,
			error: "negative_not_allowed",
		});
	});

	it("S002 CL-31: rejects plus sign and trailing comma", () => {
		expect(parseAmount("+5.000")).toEqual({ ok: false, error: "plus_sign" });
		expect(parseAmount("+5.000", { isBalance: true })).toEqual({
			ok: false,
			error: "plus_sign",
		});
		expect(parseAmount("25,")).toEqual({ ok: false, error: "invalid" });
		expect(parseAmount("25,", { isBalance: true })).toEqual({
			ok: false,
			error: "invalid",
		});
	});

	it("S002 CL-43: rejects leading zeros", () => {
		expect(parseAmount("05.000")).toEqual({
			ok: false,
			error: "leading_zero",
		});
		expect(parseAmount("007")).toEqual({ ok: false, error: "leading_zero" });
		expect(parseAmount("05.000", { isBalance: true })).toEqual({
			ok: false,
			error: "leading_zero",
		});
		expect(parseAmount("007", { isBalance: true })).toEqual({
			ok: false,
			error: "leading_zero",
		});
	});

	it("rejects malformed and empty strings", () => {
		expect(parseAmount(",50")).toEqual({ ok: false, error: "invalid" });
		expect(parseAmount("$$5")).toEqual({ ok: false, error: "invalid" });
		expect(parseAmount("5$")).toEqual({ ok: false, error: "invalid" });
		expect(parseAmount("5..000")).toEqual({ ok: false, error: "invalid" });
		expect(parseAmount("")).toEqual({ ok: false, error: "empty" });
		expect(parseAmount("   ")).toEqual({ ok: false, error: "empty" });
		expect(parseAmount("-")).toEqual({ ok: false, error: "invalid" });
		expect(parseAmount("$")).toEqual({ ok: false, error: "invalid" });
	});

	it("S002 CL-7: enforces MAX_SAFE_INTEGER limit in cents", () => {
		expect(parseAmount("90.071.992.547.409,91")).toEqual({
			ok: true,
			cents: 9007199254740991,
		});
		expect(parseAmount("90.071.992.547.409,92")).toEqual({
			ok: false,
			error: "too_large",
		});
		expect(parseAmount("-90.071.992.547.409,92", { isBalance: true })).toEqual({
			ok: false,
			error: "too_large",
		});
	});

	it("S002 CL-6: accepts zero and negative values for balances", () => {
		expect(parseAmount("-$ 5.000", { isBalance: true })).toEqual({
			ok: true,
			cents: -500000,
		});
		expect(parseAmount("$ -5.000", { isBalance: true })).toEqual({
			ok: true,
			cents: -500000,
		});
		expect(parseAmount("-5.000", { isBalance: true })).toEqual({
			ok: true,
			cents: -500000,
		});
		expect(parseAmount("0", { isBalance: true })).toEqual({
			ok: true,
			cents: 0,
		});
		expect(parseAmount("-0", { isBalance: true })).toEqual({
			ok: true,
			cents: 0,
		});
	});

	it("has a Spanish message for every amount error code", () => {
		for (const code of ALL_ERROR_CODES) {
			expect(AMOUNT_ERROR_MESSAGES[code].trim().length).toBeGreaterThan(0);
		}
	});
});
