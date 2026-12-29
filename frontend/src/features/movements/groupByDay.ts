import type { MovementListOut, MovementOut } from "@/api/types";

/**
 * Junta las páginas en un grupo por día, en el orden del núcleo. Si algo se
 * registró entre una página y otra, un movimiento puede venir en las dos.
 */
export function groupByDay(
	pages: readonly MovementListOut[],
): [day: string, movements: MovementOut[]][] {
	const seen = new Set<string>();
	const days = new Map<string, MovementOut[]>();
	for (const movement of pages.flatMap(({ items }) => items)) {
		if (seen.has(movement.id)) {
			continue;
		}
		seen.add(movement.id);
		const group = days.get(movement.date);
		if (group) {
			group.push(movement);
		} else {
			days.set(movement.date, [movement]);
		}
	}
	return [...days];
}
