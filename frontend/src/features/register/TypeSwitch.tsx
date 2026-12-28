import { useId } from "react";
import type { MovementCreate } from "@/api/types";

/** Los tipos que se registran aquí. El ajuste se hace desde la cuenta (RF-16). */
export type RegisterType = MovementCreate["type"];

const TYPES: readonly { type: RegisterType; label: string }[] = [
	{ type: "expense", label: "Gasto" },
	{ type: "income", label: "Ingreso" },
	{ type: "transfer", label: "Transferencia" },
	{ type: "yield", label: "Rendimiento" },
];

interface TypeSwitchProps {
	value: RegisterType;
	onChange: (type: RegisterType) => void;
}

export function TypeSwitch({ value, onChange }: TypeSwitchProps) {
	const name = useId();
	return (
		<fieldset className="min-w-0">
			<legend className="sr-only">Tipo</legend>
			<div className="flex rounded-lg bg-muted p-1">
				{TYPES.map(({ type, label }) => (
					<label
						key={type}
						className="relative flex min-h-11 flex-auto cursor-pointer items-center justify-center rounded-md px-1.5 text-[0.8125rem] font-medium text-muted-foreground has-checked:bg-background has-checked:text-foreground has-checked:shadow-sm has-focus-visible:ring-2 has-focus-visible:ring-ring"
					>
						<input
							type="radio"
							name={name}
							value={type}
							checked={value === type}
							onChange={() => onChange(type)}
							className="sr-only"
						/>
						{label}
					</label>
				))}
			</div>
		</fieldset>
	);
}
