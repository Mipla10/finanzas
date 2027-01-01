import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AmountInput } from "@/features/register/AmountInput";
import { parseAmount } from "@/lib/money";

const NBSP = "\u00A0";
const AMBIGUOUS = /^No entendí el monto\. Usa punto solo para los miles/;

beforeEach(() => {
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

/** Formulario mínimo: guarda el texto y lee los centavos como lo hará la app. */
function DemoForm({ isBalance = false }: { isBalance?: boolean }) {
	const [text, setText] = useState("");
	const result = parseAmount(text, { isBalance });
	return (
		<>
			<AmountInput
				label="Monto"
				value={text}
				onChange={setText}
				isBalance={isBalance}
			/>
			<output>{result.ok ? result.cents : result.error}</output>
		</>
	);
}

const field = () => screen.getByLabelText<HTMLInputElement>("Monto");
const signButton = () => screen.getByRole("button", { name: "Cambiar signo" });
const commaButton = () =>
	screen.getByRole("button", { name: "Agregar coma para los centavos" });
const cents = () => screen.getByRole("status").textContent;

/** Busca el texto exacto: por defecto, U+00A0 se compararía como un espacio. */
const preview = (text: string) =>
	screen.getByText(text, { normalizer: (found) => found });

function type(text: string) {
	fireEvent.change(field(), { target: { value: text } });
}

function wait(ms: number) {
	act(() => {
		vi.advanceTimersByTime(ms);
	});
}

describe("AmountInput", () => {
	it("opens the numeric keyboard and uses a font that iOS does not zoom", () => {
		render(<DemoForm />);

		expect(field()).toHaveAttribute("type", "text");
		expect(field()).toHaveAttribute("inputmode", "decimal");
		expect(field()).toHaveAttribute("autocomplete", "off");
		expect(field()).toHaveClass("text-xl");
	});

	it("shows the preview at once and leaves the typed text as it is", () => {
		render(<DemoForm />);
		type("25000");

		expect(preview(`= $${NBSP}25.000`)).toBeInTheDocument();
		expect(field()).toHaveValue("25000");
		expect(field()).toHaveAccessibleDescription(`= $${NBSP}25.000`);
	});

	it("shows the error half a second after the last key", () => {
		render(<DemoForm />);
		type("25.5");
		wait(499);
		expect(screen.queryByRole("alert")).toBeNull();
		expect(field()).not.toBeInvalid();

		wait(1);
		expect(screen.getByRole("alert")).toHaveTextContent(AMBIGUOUS);
		expect(field()).toBeInvalid();
		expect(field()).toHaveAccessibleDescription(AMBIGUOUS);
	});

	it("shows the error at once when leaving the field", () => {
		render(<DemoForm />);
		type("25.5");
		fireEvent.blur(field());

		expect(screen.getByRole("alert")).toHaveTextContent(AMBIGUOUS);
	});

	it("never flashes an error while a correct amount is being typed", () => {
		render(<DemoForm />);
		for (const text of ["2", "25", "25.", "25.0", "25.00", "25.000"]) {
			type(text);
			expect(screen.queryByRole("alert")).toBeNull();
			wait(300);
			expect(screen.queryByRole("alert")).toBeNull();
		}

		wait(1_000);
		expect(screen.queryByRole("alert")).toBeNull();
		expect(preview(`= $${NBSP}25.000`)).toBeInTheDocument();
	});

	it("removes the error as soon as the text changes", () => {
		render(<DemoForm />);
		type("25.5");
		wait(500);
		type("25.50");
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it.each(["", "  ", "$"])(
		"does not complain about «%s», there is no amount yet",
		(text) => {
			render(<DemoForm />);
			type(`${text}1`);
			type(text);
			fireEvent.blur(field());
			wait(1_000);

			expect(screen.queryByRole("alert")).toBeNull();
		},
	);

	it("offers the «±» button only in balance fields", () => {
		const { unmount } = render(<DemoForm />);
		expect(screen.queryByRole("button", { name: "Cambiar signo" })).toBeNull();
		unmount();

		render(<DemoForm isBalance />);
		expect(signButton()).toHaveTextContent("±");
		expect(signButton()).toHaveClass("size-11");
	});

	it("explains that a movement cannot be negative", () => {
		render(<DemoForm />);
		type("-5.000");
		wait(500);

		expect(screen.getByRole("alert")).toHaveTextContent(
			"El monto de un movimiento debe ser positivo.",
		);
	});

	it("S002 CL-6: «5.000» and «±» give -500000, and «±» again gives 500000", () => {
		render(<DemoForm isBalance />);
		type("5.000");
		fireEvent.click(signButton());

		expect(field()).toHaveValue("-5.000");
		expect(cents()).toBe("-500000");
		expect(preview(`= -$${NBSP}5.000`)).toBeInTheDocument();

		fireEvent.click(signButton());
		expect(field()).toHaveValue("5.000");
		expect(cents()).toBe("500000");
	});

	it("lets me choose the sign before typing, without an error", () => {
		render(<DemoForm isBalance />);
		fireEvent.click(signButton());
		wait(1_000);

		expect(field()).toHaveValue("-");
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("keeps the keyboard open when touching «±»", () => {
		render(<DemoForm isBalance />);
		// fireEvent devuelve false si el botón evitó robar el foco del campo.
		expect(fireEvent.mouseDown(signButton())).toBe(false);
	});

	it.each([false, true])(
		"offers the «,» button in every field (balance: %s)",
		(isBalance) => {
			render(<DemoForm isBalance={isBalance} />);
			expect(commaButton()).toHaveTextContent(",");
			expect(commaButton()).toHaveClass("size-11");
		},
	);

	it("S002 CL-58: «25.000», the «,» button and «50» give 2500050", () => {
		render(<DemoForm />);
		type("25.000");
		fireEvent.click(commaButton());
		expect(field()).toHaveValue("25.000,");

		fireEvent.click(commaButton());
		expect(field()).toHaveValue("25.000,");

		type(`${field().value}50`);
		expect(cents()).toBe("2500050");
		expect(preview(`= $${NBSP}25.000,50`)).toBeInTheDocument();
	});

	it("keeps the keyboard open when touching «,»", () => {
		render(<DemoForm />);
		expect(fireEvent.mouseDown(commaButton())).toBe(false);
	});
});
