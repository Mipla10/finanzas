import { now } from "@/lib/clock";

export type DateRange = {
	from: string;
	to: string;
};

const BOGOTA_FORMATTER = new Intl.DateTimeFormat("en-CA", {
	timeZone: "America/Bogota",
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
});

const BOGOTA_TIME_FORMATTER = new Intl.DateTimeFormat("en-GB", {
	timeZone: "America/Bogota",
	hour: "2-digit",
	minute: "2-digit",
	hourCycle: "h23",
});

const WEEKDAYS_ES = [
	"dom.",
	"lun.",
	"mar.",
	"mié.",
	"jue.",
	"vie.",
	"sáb.",
] as const;

const MONTHS_ES = [
	"ene.",
	"feb.",
	"mar.",
	"abr.",
	"may.",
	"jun.",
	"jul.",
	"ago.",
	"sep.",
	"oct.",
	"nov.",
	"dic.",
] as const;

const SAKAMOTO_OFFSETS = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4] as const;

function parseIsoDay(day: string): [number, number, number] {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
	if (!match) {
		throw new Error(`Fecha inválida: "${day}". Se esperaba AAAA-MM-DD.`);
	}
	return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function pad2(value: number): string {
	return String(value).padStart(2, "0");
}

function formatIsoDay(year: number, month: number, day: number): string {
	return `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(day)}`;
}

function isLeapYear(year: number): boolean {
	return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

function daysInMonth(year: number, month: number): number {
	if (month === 2 && isLeapYear(year)) {
		return 29;
	}
	return DAYS_IN_MONTH[month - 1];
}

function dayOfWeek(year: number, month: number, day: number): number {
	const y = month < 3 ? year - 1 : year;
	const offset = SAKAMOTO_OFFSETS[month - 1];
	return (
		(y +
			Math.floor(y / 4) -
			Math.floor(y / 100) +
			Math.floor(y / 400) +
			offset +
			day) %
		7
	);
}

export function todayBogota(instant: Date = now()): string {
	const parts = Object.fromEntries(
		BOGOTA_FORMATTER.formatToParts(instant).map((part) => [
			part.type,
			part.value,
		]),
	);
	return `${parts.year}-${parts.month}-${parts.day}`;
}

export function yesterday(day: string): string {
	const [year, month, d] = parseIsoDay(day);
	if (d > 1) {
		return formatIsoDay(year, month, d - 1);
	}
	if (month > 1) {
		return formatIsoDay(year, month - 1, daysInMonth(year, month - 1));
	}
	return formatIsoDay(year - 1, 12, 31);
}

export function currentMonthRange(today: string): DateRange {
	const [year, month] = parseIsoDay(today);
	return {
		from: formatIsoDay(year, month, 1),
		to: formatIsoDay(year, month, daysInMonth(year, month)),
	};
}

export function previousMonthRange(today: string): DateRange {
	const [year, month] = parseIsoDay(today);
	const prevYear = month === 1 ? year - 1 : year;
	const prevMonth = month === 1 ? 12 : month - 1;
	return {
		from: formatIsoDay(prevYear, prevMonth, 1),
		to: formatIsoDay(prevYear, prevMonth, daysInMonth(prevYear, prevMonth)),
	};
}

export function formatDay(day: string, today: string): string {
	if (day === today) {
		return "hoy";
	}
	if (day === yesterday(today)) {
		return "ayer";
	}
	const [year, month, d] = parseIsoDay(day);
	const [todayYear] = parseIsoDay(today);
	const weekday = WEEKDAYS_ES[dayOfWeek(year, month, d)];
	const monthName = MONTHS_ES[month - 1];
	return year === todayYear
		? `${weekday} ${d} ${monthName}`
		: `${weekday} ${d} ${monthName} ${year}`;
}

/** Día y hora de Bogotá de una marca de tiempo: «hoy, 10:05 a. m.». La hora no se parte. */
export function formatMoment(timestamp: string, today: string): string {
	const instant = new Date(timestamp);
	const [hours, minutes] = BOGOTA_TIME_FORMATTER.format(instant).split(":");
	const hour = Number(hours);
	const period = hour < 12 ? "a.\u00a0m." : "p.\u00a0m.";
	return `${formatDay(todayBogota(instant), today)}, ${hour % 12 || 12}:${minutes}\u00a0${period}`;
}

export function isFuture(day: string, today: string): boolean {
	return day > today;
}
