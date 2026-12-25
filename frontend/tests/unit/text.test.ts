import { describe, expect, it } from "vitest";
import { matchesSearch, normalizeSearchText } from "@/lib/text";

describe("text search normalization", () => {
	it("normalizes case, diacritics, and extra whitespace", () => {
		expect(normalizeSearchText("  RAPPÍ ")).toBe("rappi");
		expect(normalizeSearchText("Café   del   Parque")).toBe("cafe del parque");
	});

	it("matches ignoring case, accents, and surrounding spaces", () => {
		expect(matchesSearch("  RAPPÍ ", "rappi")).toBe(true);
		expect(matchesSearch("Supermercado Éxito", "exito")).toBe(true);
		expect(matchesSearch("Rappi", "uber")).toBe(false);
		expect(matchesSearch("Rappi", "   ")).toBe(true);
	});
});
