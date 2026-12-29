import type { Page } from "@playwright/test";

/** Lado mínimo de una zona táctil, en px (RNF-2). */
const MIN_TOUCH = 44;

/** Botones, enlaces y campos a la vista que miden menos de 44 × 44 px. */
export function smallControls(page: Page): Promise<string[]> {
	return page.evaluate((minimum) => {
		const small: string[] = [];
		for (const control of document.querySelectorAll(
			"a[href], button, input, select, textarea, summary, [role=button]",
		)) {
			// Con un diálogo abierto, lo de atrás queda marcado así: no se puede tocar.
			if (
				control.closest("[aria-hidden=true], [inert]") ||
				!control.checkVisibility({ visibilityProperty: true })
			) {
				continue;
			}
			// En una opción se toca toda la etiqueta: su círculo está escondido.
			const isOption = control.matches("[type=radio], [type=checkbox]");
			const target = (isOption && control.closest("label")) || control;
			const { width, height } = target.getBoundingClientRect();
			// La centésima perdona el redondeo del navegador.
			if (Math.min(width, height) < minimum - 0.01) {
				const name =
					control.getAttribute("aria-label") || target.textContent?.trim();
				small.push(
					`${control.tagName} «${name || control.id}» ${width} × ${height}`,
				);
			}
		}
		return small;
	}, MIN_TOUCH);
}

/** Lo que obliga a desplazarse de lado, o deja un monto cortado. */
export function sidewaysOverflow(page: Page): Promise<string[]> {
	return page.evaluate(() => {
		const problems: string[] = [];
		const root = document.documentElement;
		const describe = (element: Element) =>
			`${element.tagName}.${element.className}: ${element.scrollWidth} > ${element.clientWidth}`;
		for (const element of document.querySelectorAll("body *")) {
			const { overflowX, whiteSpace } = getComputedStyle(element);
			if (
				/auto|scroll/.test(overflowX) &&
				element.scrollWidth > element.clientWidth
			) {
				problems.push(describe(element));
			}
			if (
				whiteSpace === "nowrap" &&
				element.childElementCount === 0 &&
				/^[-−+]?\$/.test(element.textContent ?? "")
			) {
				const { left, right } = element.getBoundingClientRect();
				if (left < 0 || right > root.clientWidth) {
					problems.push(`monto fuera de la pantalla: ${element.textContent}`);
				}
			}
		}
		if (root.scrollWidth > root.clientWidth) {
			problems.push(describe(root));
		}
		return problems;
	});
}
