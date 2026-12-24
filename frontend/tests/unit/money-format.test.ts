import { describe, expect, it } from "vitest";
import { formatCents, formatForInput, parseAmount } from "@/lib/money";

const NBSP = "\u00A0";

function mulberry32(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

describe("formatCents and formatForInput", () => {
	it("formats every value from plan §3.5 using U+00A0 after $", () => {
		expect(formatCents(2500000)).toBe(`$${NBSP}25.000`);
		expect(formatCents(123456)).toBe(`$${NBSP}1.234,56`);
		expect(formatCents(123450)).toBe(`$${NBSP}1.234,50`);
		expect(formatCents(50)).toBe(`$${NBSP}0,50`);
		expect(formatCents(0)).toBe(`$${NBSP}0`);
		expect(formatCents(-0)).toBe(`$${NBSP}0`);
		expect(formatCents(-500000)).toBe(`-$${NBSP}5.000`);
		expect(formatCents(9007199254740991)).toBe(`$${NBSP}90.071.992.547.409,91`);
		expect(formatCents(9007199254740899)).toBe(`$${NBSP}90.071.992.547.408,99`);
		expect(formatCents(-9007199254740991)).toBe(
			`-$${NBSP}90.071.992.547.409,91`,
		);
	});

	it("formats values for input without $, space, or sign", () => {
		expect(formatForInput(2500000)).toBe("25.000");
		expect(formatForInput(123456)).toBe("1.234,56");
		expect(formatForInput(123450)).toBe("1.234,50");
		expect(formatForInput(50)).toBe("0,50");
		expect(formatForInput(0)).toBe("0");
		expect(formatForInput(-500000)).toBe("5.000");
		expect(formatForInput(-9007199254740991)).toBe("90.071.992.547.409,91");
	});

	it("S002 CL-7: round-trips parseAmount(formatCents(c)) across 10,000 seeded values and boundaries", () => {
		const boundaries = [
			0,
			1,
			-1,
			50,
			-50,
			99,
			-99,
			100,
			-100,
			101,
			-101,
			99999,
			100000,
			9007199254740899,
			-9007199254740899,
			Number.MAX_SAFE_INTEGER,
			-Number.MAX_SAFE_INTEGER,
		];

		for (const cents of boundaries) {
			const result = parseAmount(formatCents(cents), { isBalance: true });
			expect(result).toEqual({ ok: true, cents });
		}

		const random = mulberry32(20261126);
		for (let i = 0; i < 10_000; i++) {
			const scale = i % 3;
			const max =
				scale === 0
					? 10_000
					: scale === 1
						? 10_000_000
						: Number.MAX_SAFE_INTEGER;
			const magnitude = Math.floor(random() * max);
			const sign = random() < 0.5 ? -1 : 1;
			const cents = magnitude === 0 ? 0 : sign * magnitude;
			const result = parseAmount(formatCents(cents), { isBalance: true });
			expect(result).toEqual({ ok: true, cents });
		}
	});
});
