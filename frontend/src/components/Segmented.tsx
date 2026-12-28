import { useId } from "react";

interface SegmentedProps<T extends string> {
	/** Para los lectores de pantalla: a la vista basta con las opciones. */
	legend: string;
	options: readonly { value: T; label: string }[];
	value: T;
	onChange: (value: T) => void;
}

/** Pocas opciones en una sola fila: siempre hay una elegida. */
export function Segmented<T extends string>({
	legend,
	options,
	value: selected,
	onChange,
}: SegmentedProps<T>) {
	const name = useId();
	return (
		<fieldset className="min-w-0">
			<legend className="sr-only">{legend}</legend>
			<div className="flex rounded-lg bg-muted p-1">
				{options.map(({ value, label }) => (
					<label
						key={value}
						className="relative flex min-h-11 flex-auto cursor-pointer items-center justify-center rounded-md px-1.5 text-[0.8125rem] font-medium text-muted-foreground has-checked:bg-background has-checked:text-foreground has-checked:shadow-sm has-focus-visible:ring-2 has-focus-visible:ring-ring"
					>
						<input
							type="radio"
							name={name}
							value={value}
							checked={selected === value}
							onChange={() => onChange(value)}
							className="sr-only"
						/>
						{label}
					</label>
				))}
			</div>
		</fieldset>
	);
}
