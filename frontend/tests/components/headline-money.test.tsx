import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HeadlineMoney } from "@/components/Money";

const MAX_CENTS = 9_007_199_254_740_991;

describe("S002 CL-39: the main amount of a screen", () => {
	it.each([
		["$ 0", 0, undefined],
		["+$ 25.000", 2_500_000, "in"],
		["$ 1.234.567.890,12", 123_456_789_012, undefined],
	] as const)("%s is big", (_, cents, direction) => {
		const { container } = render(
			<HeadlineMoney cents={cents} direction={direction} />,
		);
		expect(container.firstChild).toHaveClass("text-2xl");
	});

	it.each([
		["$ 90.071.992.547.409,91", MAX_CENTS, undefined],
		["-$ 90.071.992.547.409,91", -MAX_CENTS, undefined],
		["−$ 90.071.992.547.409,91", MAX_CENTS, "out"],
	] as const)(
		"%s is smaller, so that it fits whole",
		(text, cents, direction) => {
			const { container } = render(
				<HeadlineMoney cents={cents} direction={direction} />,
			);
			expect(container.firstChild).toHaveClass("text-lg");
			expect(screen.getByText(text)).toBeVisible();
		},
	);
});
