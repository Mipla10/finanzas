import { type ReactNode, useId } from "react";

interface SectionProps {
	title: string;
	children: ReactNode;
}

/** Recuadro con título, para separar los bloques de una pantalla. */
export function Section({ title, children }: SectionProps) {
	const id = useId();
	return (
		<section
			aria-labelledby={id}
			className="rounded-lg border border-border bg-card p-4 text-card-foreground"
		>
			<h2
				id={id}
				className="mb-2 truncate text-sm font-medium text-muted-foreground"
			>
				{title}
			</h2>
			{children}
		</section>
	);
}
