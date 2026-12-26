import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "@/components/ui/button";
import css from "@/styles/index.css?raw";

describe("theme and base Button", () => {
	it("renders a Button using theme color CSS variables", () => {
		render(<Button type="button">Probar</Button>);
		const button = screen.getByRole("button", { name: "Probar" });
		expect(button).toBeInTheDocument();
		expect(button.className).toContain("bg-primary");
		expect(button.className).toContain("text-primary-foreground");
	});

	it("defines light and dark color variables using prefers-color-scheme", () => {
		expect(css).toContain(":root");
		expect(css).toContain("@media (prefers-color-scheme: dark)");
		expect(css).toContain("--background:");
		expect(css).toContain("--foreground:");
		expect(css).toContain("--primary:");
		expect(css).toContain("--primary-foreground:");
		expect(css).toContain("--color-background: var(--background);");
		expect(css).toContain("--color-primary: var(--primary);");
	});
});
