import type { Locator, Page } from "@playwright/test";

/**
 * Toca y escribe como una persona, y cuenta los toques. Escribir no cuenta, pero
 * llega a donde esté el foco: si la app no lo puso en el monto, la prueba falla.
 */
export function tapCounter(page: Page) {
	let taps = 0;
	return {
		tap: async (target: Locator) => {
			taps += 1;
			await target.tap();
		},
		type: (text: string) => page.keyboard.type(text),
		count: () => taps,
	};
}
