/** Error junto al campo que falló. `showFirstError` lo busca por su marca. */
export function FieldError({ id, message }: { id?: string; message: string }) {
	return (
		<p
			id={id}
			role="alert"
			data-field-error
			className="mt-2 text-sm text-destructive"
		>
			{message}
		</p>
	);
}

/** Quien toca «Guardar» está al final de la hoja: el error puede estar arriba. */
export function showFirstError(form: HTMLElement | null): void {
	form
		?.querySelector("[data-field-error]")
		?.scrollIntoView?.({ block: "center" });
}
