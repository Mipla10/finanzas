import { CalendarDays } from "lucide-react";
import { type MouseEvent, useId, useState } from "react";
import { FieldError } from "@/components/FieldError";
import { OPTION_CLASS, SelectedBadge } from "@/features/register/OptionField";
import { formatDay, isFuture, yesterday } from "@/lib/dates";
import { DATE_MESSAGES } from "@/lib/messages";
import { cn } from "@/lib/utils";

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

interface DateChipsProps {
	legend?: string;
	/** El «hoy» del momento en que se abrió el formulario (CL-36). */
	today: string;
	/** Fecha elegida, «AAAA-MM-DD». */
	value: string;
	onChange: (day: string) => void;
	/** Por qué el núcleo rechazó la fecha. */
	error?: string;
}

export function DateChips({
	legend = "Fecha",
	today,
	value,
	onChange,
	error: rejection,
}: DateChipsProps) {
	const name = useId();
	const errorId = useId();
	const [invalidDay, setInvalidDay] = useState<string | null>(null);
	const error = invalidDay ?? rejection;
	const shortcuts = [
		{ label: "Hoy", day: today },
		{ label: "Ayer", day: yesterday(today) },
	];
	const isOther = shortcuts.every(({ day }) => day !== value);

	function choose(day: string) {
		// `max` no garantiza que el calendario del iPhone impida elegirla (R-4).
		if (day !== "" && (!ISO_DAY.test(day) || isFuture(day, today))) {
			setInvalidDay(DATE_MESSAGES.future);
			return;
		}
		setInvalidDay(null);
		onChange(day || today); // «Borrar» en el calendario vuelve a hoy.
	}

	return (
		<fieldset className="min-w-0">
			<legend className="mb-2 text-sm font-medium">{legend}</legend>
			<div className="grid grid-cols-[1fr_1fr_1.6fr] gap-2">
				{shortcuts.map(({ label, day }) => (
					<label key={label} className={cn(OPTION_CLASS, "justify-center")}>
						<input
							type="radio"
							name={name}
							value={day}
							checked={value === day}
							onChange={() => choose(day)}
							className="sr-only"
						/>
						<span className="font-medium">{label}</span>
						{value === day && <SelectedBadge />}
					</label>
				))}
				<div
					className={cn(
						OPTION_CLASS,
						"justify-center gap-2",
						isOther && "border-primary bg-primary text-primary-foreground",
					)}
				>
					<CalendarDays className="size-5 shrink-0" aria-hidden="true" />
					<span className="font-medium" aria-hidden="true">
						{isOther ? formatDay(value, today) : "Otra fecha"}
					</span>
					{/* Invisible y encima de todo: el toque abre el calendario del
					    sistema, y el texto en español lo pone la app. */}
					<input
						type="date"
						aria-label="Otra fecha"
						aria-invalid={error !== undefined}
						aria-describedby={error ? errorId : undefined}
						max={today}
						value={value}
						onChange={(event) => choose(event.target.value)}
						onClick={openCalendar}
						className="absolute inset-0 size-full cursor-pointer text-base opacity-0"
					/>
					{isOther && <SelectedBadge />}
				</div>
			</div>
			{error && <FieldError id={errorId} message={error} />}
		</fieldset>
	);
}

/** En el computador, solo el ícono propio del campo abriría el calendario. */
function openCalendar(event: MouseEvent<HTMLInputElement>) {
	try {
		event.currentTarget.showPicker();
	} catch {
		// Navegador sin showPicker: el toque normal ya lo abre.
	}
}
