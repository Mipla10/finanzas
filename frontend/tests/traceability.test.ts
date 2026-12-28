/// <reference types="node" />
import { readFileSync } from "node:fs";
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
