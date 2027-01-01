import { describe, expect, it } from "vitest";
import { addDecimalComma, parseAmount } from "@/lib/money";

describe("addDecimalComma", () => {
	it.each([
		["25.000", "25.000,"],
		["25000", "25000,"],
		["$ 5.000", "$ 5.000,"],
		["-5.000", "-5.000,"],
		["25.000 ", "25.000,"],
		// Sin dígitos todavía: «,50» no es un monto válido, «0,50» sí.
		["", "0,"],
		["$ ", "$ 0,"],
		["-", "-0,"],
		// Se tocó el punto del teclado buscando la coma.
		["25.", "25,"],
		["1.234.", "1.234,"],
		[".", "0,"],
		// Nunca hay dos comas.
		["25,", "25,"],
		["25,5", "25,5"],
	])("S002 CL-58: turns «%s» into «%s»", (before, after) => {
		expect(addDecimalComma(before)).toBe(after);
	});

	it.each([
		["25.000", 2_500_050],
		["", 50],
		["25.", 2_550],
	])("S002 CL-58: «%s», the comma and «50» give %i cents", (text, cents) => {
		expect(parseAmount(`${addDecimalComma(text)}50`)).toEqual({
			ok: true,
			cents,
		});
	});
});
