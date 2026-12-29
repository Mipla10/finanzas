import type { UseQueryResult } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { type ReactNode, useId } from "react";
import { Link } from "react-router";
import { useLastingNotice } from "@/components/Banner";
import { FieldError } from "@/components/FieldError";
import { Button } from "@/components/ui/button";

interface OptionFieldProps<T> {
	legend: string;
	/** Qué se está cargando, en plural y femenino: «categorías», «cuentas». */
	noun: string;
	query: UseQueryResult<T>;
	error?: string;
	children: (data: T) => ReactNode;
}

/** Un grupo de opciones que vienen del núcleo, con sus estados de espera y error. */
export function OptionField<T>({
	legend,
	noun,
	query,
	error,
	children,
}: OptionFieldProps<T>) {
	const errorId = useId();
	const isDisconnected = useLastingNotice();

	let content: ReactNode;
	if (query.data !== undefined) {
		content = children(query.data);
	} else if (isDisconnected) {
		content = (
			<Note>{`Las ${noun} aparecerán cuando vuelva la conexión.`}</Note>
		);
	} else if (query.isError) {
		content = (
			<div className="flex items-center justify-between gap-3">
				<p role="alert" className="text-sm text-destructive">
					{query.error.message}
				</p>
				<Button variant="outline" size="sm" onClick={() => query.refetch()}>
					Reintentar
				</Button>
			</div>
		);
	} else {
		content = <Note>{`Cargando ${noun}…`}</Note>;
	}

	return (
		<fieldset
			className="min-w-0"
			aria-describedby={error ? errorId : undefined}
		>
			<legend className="mb-2 text-sm font-medium">{legend}</legend>
			{content}
			{error && <FieldError id={errorId} message={error} />}
		</fieldset>
	);
}

function Note({ children }: { children: ReactNode }) {
	return <p className="text-sm text-muted-foreground">{children}</p>;
}

interface NoOptionsProps {
	message: string;
	to: string;
	action: string;
}

/** No hay nada que elegir todavía: invita a crearlo. */
export function NoOptions({ message, to, action }: NoOptionsProps) {
	return (
		<div className="flex flex-col items-start gap-2">
			<Note>{message}</Note>
			<Button asChild variant="outline">
				{/* replace: ocupa la entrada de la hoja, y «atrás» no la reabre. */}
				<Link to={to} replace>
					{action}
				</Link>
			</Button>
		</div>
	);
}

/** Aspecto de una opción grande; se marca sola si su campo está elegido. */
export const OPTION_CLASS =
	"relative flex min-h-12 min-w-0 cursor-pointer items-center rounded-lg border border-border bg-card px-3 py-2 text-sm text-card-foreground has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-background";

/** Va fuera del flujo: elegir no debe mover lo que hay debajo. */
export function SelectedBadge() {
	return (
		<span className="absolute -top-1.5 -right-1.5 rounded-full border-2 border-background bg-foreground p-0.5 text-background">
			<Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
		</span>
	);
}

export interface Option {
	id: string;
	label: string;
	detail?: string;
}

/** Una cuenta o categoría como opción. Si está archivada, lo dice. */
export function toOption(
	{ id, name, archived }: { id: string; name: string; archived: boolean },
	detail?: string,
): Option {
	return {
		id,
		label: name,
		detail:
			[detail, archived && "Archivada"].filter(Boolean).join(" · ") ||
			undefined,
	};
}

interface OptionGridProps {
	options: readonly Option[];
	value: string | null;
	onChange: (id: string) => void;
}

/** Opciones grandes: se elige una con un solo toque. */
export function OptionGrid({ options, value, onChange }: OptionGridProps) {
	const name = useId();
	return (
		<div className={GRID_CLASS}>
			{options.map((option) => (
				<OptionCard
					key={option.id}
					option={option}
					type="radio"
					name={name}
					isChecked={value === option.id}
					onChange={() => onChange(option.id)}
				/>
			))}
		</div>
	);
}

interface OptionChecksProps<T extends string> {
	options: readonly (Option & { id: T })[];
	values: readonly T[];
	onChange: (ids: T[]) => void;
}

/** Opciones grandes: se eligen varias, o ninguna. */
export function OptionChecks<T extends string>({
	options,
	values,
	onChange,
}: OptionChecksProps<T>) {
	return (
		<div className={GRID_CLASS}>
			{options.map((option) => (
				<OptionCard
					key={option.id}
					option={option}
					type="checkbox"
					isChecked={values.includes(option.id)}
					onChange={() =>
						onChange(
							values.includes(option.id)
								? values.filter((id) => id !== option.id)
								: [...values, option.id],
						)
					}
				/>
			))}
		</div>
	);
}

const GRID_CLASS = "grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2";

interface OptionCardProps {
	option: Option;
	type: "radio" | "checkbox";
	name?: string;
	isChecked: boolean;
	onChange: () => void;
}

function OptionCard({
	option: { id, label, detail },
	type,
	name,
	isChecked,
	onChange,
}: OptionCardProps) {
	return (
		<label className={OPTION_CLASS}>
			<input
				type={type}
				name={name}
				value={id}
				checked={isChecked}
				onChange={onChange}
				className="sr-only"
			/>
			<span className="min-w-0 flex-1 wrap-break-word">
				<span className="line-clamp-2 font-medium">{label}</span>
				{detail && (
					<>
						{/* Para que un lector de pantalla no los lea pegados. */}{" "}
						<span className="line-clamp-2 text-xs">{detail}</span>
					</>
				)}
			</span>
			{isChecked && <SelectedBadge />}
		</label>
	);
}
