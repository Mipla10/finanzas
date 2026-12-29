import { type ComponentProps, useEffect, useRef } from "react";
import { useUpdate } from "@/session/UpdateProvider";

/**
 * Un `<form>` que avisa cuando hay algo escrito, para que actualizar la app
 * pregunte antes de perderlo (CL-41). Al desmontarse deja de contar.
 */
export function TrackedForm({ onChange, ...props }: ComponentProps<"form">) {
	const { trackChanges } = useUpdate();
	const release = useRef<(() => void) | null>(null);
	useEffect(
		() => () => {
			release.current?.();
			release.current = null;
		},
		[],
	);
	return (
		<form
			{...props}
			onChange={(event) => {
				release.current ??= trackChanges();
				onChange?.(event);
			}}
		/>
	);
}
