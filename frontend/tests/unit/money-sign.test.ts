import { describe, expect, it } from "vitest";
import { parseAmount, toggleSign } from "@/lib/money";

describe("toggleSign", () => {
	it.each([
		["", "-"],
		["-", ""],
		["5.000", "-5.000"],
		["-5.000", "5.000"],
		["$ 5.000", "-$ 5.000"],
		["-$ 5.000", "$ 5.000"],
		["$ -5.000", "$ 5.000"],
		[" - 5.000", "5.000"],
		["0", "-0"],
	])("S002 CL-6: turns «%s» into «%s»", (before, after) => {
		expect(toggleSign(before)).toBe(after);
	});

	it.each(["1", "5.000", "-$ 1.234,56", "$ -5.000"])(
		"S002 CL-6: changes only the sign of «%s»",
		(text) => {
			const before = parseAmount(text, { isBalance: true });
			const after = parseAmount(toggleSign(text), { isBalance: true });
			expect(before.ok && after.ok && before.cents === -after.cents).toBe(true);
		},
	);
});
