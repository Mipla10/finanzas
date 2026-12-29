import { useId } from "react";
import { FieldError } from "@/components/FieldError";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface NameFieldProps {
	/** El máximo que guarda el núcleo. */
	maxLength: number;
	defaultValue?: string;
	error?: string;
}

/** Campo «Nombre» de un formulario; se lee con `readName`. */
export function NameField({ maxLength, defaultValue, error }: NameFieldProps) {
	const id = useId();
	const errorId = `${id}-error`;
	return (
		<div className="flex flex-col gap-2">
			<Label htmlFor={id}>Nombre</Label>
			<Input
				id={id}
				name="name"
				autoComplete="off"
				maxLength={maxLength}
				defaultValue={defaultValue}
				aria-invalid={error !== undefined}
				aria-describedby={error ? errorId : undefined}
			/>
			{error && <FieldError id={errorId} message={error} />}
		</div>
	);
}

export function readName(fields: FormData): string {
	return String(fields.get("name") ?? "").trim();
}
