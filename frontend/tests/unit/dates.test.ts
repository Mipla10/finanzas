import { afterEach, describe, expect, it, vi } from "vitest";
import { now } from "@/lib/clock";
import {
	currentMonthRange,
	formatDay,
	formatMoment,
	isFuture,
	previousMonthRange,
	todayBogota,
	yesterday,
} from "@/lib/dates";

afterEach(() => {
	vi.useRealTimers();
});

describe("dates in America/Bogota", () => {
	it("S002 CL-35: computes today in Bogota regardless of local timezone", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-11-27T03:30:00Z"));

		expect(todayBogota(now())).toBe("2026-11-26");
	});

	it("computes yesterday including month and year rollovers", () => {
		expect(yesterday("2026-11-26")).toBe("2026-11-25");
		expect(yesterday("2026-11-01")).toBe("2026-10-31");
		expect(yesterday("2026-10-01")).toBe("2026-09-30");
		expect(yesterday("2026-03-01")).toBe("2026-02-28");
		expect(yesterday("2024-03-01")).toBe("2024-02-29");
		expect(yesterday("2000-03-01")).toBe("2000-02-29");
		expect(yesterday("1900-03-01")).toBe("1900-02-28");
		expect(yesterday("2026-01-01")).toBe("2025-12-31");
	});

	it("rejects invalid ISO day strings", () => {
		expect(() => yesterday("26/11/2026")).toThrow("Fecha inválida");
	});

	it("computes current and previous month ranges including January and leap years", () => {
		expect(currentMonthRange("2026-11-26")).toEqual({
			from: "2026-11-01",
			to: "2026-11-30",
		});
		expect(currentMonthRange("2024-02-10")).toEqual({
			from: "2024-02-01",
			to: "2024-02-29",
		});

		expect(previousMonthRange("2026-11-26")).toEqual({
			from: "2026-10-01",
			to: "2026-10-31",
		});
		expect(previousMonthRange("2026-01-15")).toEqual({
			from: "2025-12-01",
			to: "2025-12-31",
		});
		expect(previousMonthRange("2024-03-05")).toEqual({
			from: "2024-02-01",
			to: "2024-02-29",
		});
	});

	it("formats days in Spanish and includes year only when different from today", () => {
		const today = "2026-11-26";

		expect(formatDay("2026-11-26", today)).toBe("hoy");
		expect(formatDay("2026-11-25", today)).toBe("ayer");
		expect(formatDay("2026-11-23", today)).toBe("lun. 23 nov.");
		expect(formatDay("2026-01-01", today)).toBe("jue. 1 ene.");
		expect(formatDay("2025-12-24", today)).toBe("mié. 24 dic. 2025");
	});

	it("S002 CL-16: detects future dates against today", () => {
		const today = "2026-11-26";

		expect(isFuture("2026-11-27", today)).toBe(true);
		expect(isFuture("2026-11-26", today)).toBe(false);
		expect(isFuture("2026-11-25", today)).toBe(false);
	});

	it("S002 CL-36: keeps a captured today unchanged even if the clock advances", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-11-27T04:59:00Z")); // 23:59 in Bogota (26th)
		const capturedToday = todayBogota(now());

		vi.setSystemTime(new Date("2026-11-27T05:01:00Z")); // 00:01 in Bogota (27th)

		expect(capturedToday).toBe("2026-11-26");
		expect(todayBogota(now())).toBe("2026-11-27");
	});
});

describe("formatMoment", () => {
	const today = "2026-12-11";

	it.each([
		["2026-12-11T10:05:09-05:00", "hoy, 10:05\u00a0a.\u00a0m."],
		["2026-12-10T00:00:00-05:00", "ayer, 12:00\u00a0a.\u00a0m."],
		["2026-12-07T12:30:00-05:00", "lun. 7 dic., 12:30\u00a0p.\u00a0m."],
		[
			"2025-12-24T23:59:59.123456-05:00",
			"mié. 24 dic. 2025, 11:59\u00a0p.\u00a0m.",
		],
	])("%s is «%s»", (instant, text) => {
		expect(formatMoment(instant, today)).toBe(text);
	});

	it("uses the day and time of Bogota, whatever the offset", () => {
		// 03:15 UTC del 11 todavía es la noche del 10 en Colombia.
		expect(formatMoment("2026-12-11T03:15:00Z", today)).toBe(
			"ayer, 10:15\u00a0p.\u00a0m.",
		);
	});
});
