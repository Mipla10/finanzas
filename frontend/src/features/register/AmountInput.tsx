import { type Ref, useEffect, useId, useState } from "react";
import { FieldError } from "@/components/FieldError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AMOUNT_ERROR_MESSAGES } from "@/lib/messages";
import { formatCents, parseAmount, toggleSign } from "@/lib/money";

const ERROR_DELAY_MS = 500;
/** Vacío o solo signos: todavía no hay un monto que corregir. */
const NOT_STARTED = /^[\s$-]*$/;

interface AmountInputProps {
	label: string;
	/** El texto tal como se escribió. Quien lo usa lo convierte con `parseAmount`. */
	value: string;
	onChange: (text: string) => void;
	/** Un saldo admite cero y negativos, y ofrece el botón «±». */
	isBalance?: boolean;
	/** Ya se intentó guardar: un campo vacío también es un error. */
	isRequired?: boolean;
	/** Por qué el núcleo rechazó el monto. */
	error?: string;
	ref?: Ref<HTMLInputElement>;
}

export function AmountInput({
	label,
	value,
	onChange,
	isBalance = false,
	isRequired = false,
	error: rejection,
	ref,
}: AmountInputProps) {
	const id = useId();
	const messageId = `${id}-message`;
	// Último texto que la persona terminó de escribir. El error espera a que lo
	// haga: «25.» no es válido, pero es parte de escribir «25.000».
	const [settledValue, setSettledValue] = useState("");

	useEffect(() => {
		const timer = setTimeout(() => setSettledValue(value), ERROR_DELAY_MS);
		return () => clearTimeout(timer);
	}, [value]);

	const result = parseAmount(value, { isBalance });
	let error = rejection;
	if (NOT_STARTED.test(value)) {
		error = isRequired ? AMOUNT_ERROR_MESSAGES.empty : undefined;
	} else if (!result.ok && settledValue === value) {
		error = AMOUNT_ERROR_MESSAGES[result.error];
	}

	return (
		<div className="flex flex-col gap-2">
			<Label htmlFor={id}>{label}</Label>
			<div className="flex items-center gap-2">
				{isBalance && (
					<Button
						type="button"
						variant="outline"
						size="icon"
						aria-label="Cambiar signo"
						className="text-xl"
						// Sin esto, el toque quita el foco del campo y cierra el teclado.
						onMouseDown={(event) => event.preventDefault()}
						onClick={() => onChange(toggleSign(value))}
					>
						±
					</Button>
				)}
				<Input
					ref={ref}
					id={id}
					type="text"
					inputMode="decimal"
					autoComplete="off"
					className="min-h-14 text-xl font-semibold"
					value={value}
					onChange={(event) => onChange(event.target.value)}
					onBlur={() => setSettledValue(value)}
					aria-invalid={error !== undefined}
					aria-describedby={messageId}
				/>
			</div>
			<div id={messageId} className="min-h-5 text-sm">
				{result.ok && (
					<p className="text-muted-foreground">
						{`= ${formatCents(result.cents)}`}
					</p>
				)}
				{error && <FieldError message={error} />}
			</div>
		</div>
	);
}
