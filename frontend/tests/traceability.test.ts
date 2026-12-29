/// <reference types="node" />
import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Toda forma de tocar la pantalla o el teclado sin pasar por el contador. */
const UNCOUNTED =
	/\.(click|dblclick|tap|fill|check|uncheck|setChecked|press|pressSequentially|selectOption|dispatchEvent|evaluate)\s*\(/g;

describe("three-tap proof (RNF-1)", () => {
	it("touches the screen only through the tap counter", () => {
		const source = readFileSync("tests/e2e/quick-register.spec.ts", "utf8");

		expect(source).toContain("tapCounter(page)");
		expect(source.match(UNCOUNTED) ?? []).toEqual([]);
	});
});

const LAST_EDGE_CASE = 54;

/** Los números que captura `pattern` en esos archivos. */
function casesIn(files: string[], pattern: RegExp): Set<number> {
	return new Set(
		files.flatMap((file) =>
			[...readFileSync(file, "utf8").matchAll(pattern)].map(([, number]) =>
				Number(number),
			),
		),
	);
}

describe("every edge case of spec 002 is checked somewhere (plan §7.6)", () => {
	const backend = casesIn(
		globSync("../backend/tests/**/test_*.py"),
		/^\s*def test_s002_cl_(\d+)_/gm,
	);
	// Solo cuenta el título de una prueba: va entre comillas.
	const web = casesIn(
		globSync("tests/**/*.{test,spec}.{ts,tsx}"),
		/["'`]S002 CL-(\d+):/g,
	);
	const review = casesIn(["../docs/review-002.md"], /S002 CL-(\d+)/g);

	it("from CL-1 to CL-54", () => {
		const missing = Array.from(
			{ length: LAST_EDGE_CASE },
			(_, index) => index + 1,
		).filter((n) => !backend.has(n) && !web.has(n) && !review.has(n));
		expect(missing).toEqual([]);
	});

	it("the list ends where the one of the spec ends", () => {
		const spec = casesIn(["../specs/002-web/spec.md"], /^\| CL-(\d+) \|/gm);
		expect(Math.max(...spec)).toBe(LAST_EDGE_CASE);
		expect(spec.size).toBe(LAST_EDGE_CASE);
	});

	it("what only a real phone or the real server can show is in the review", () => {
		expect(review).toContain(28);
		expect(review).toContain(46);
	});
});
