import { formatCents } from "@/lib/money";
import { cn } from "@/lib/utils";

interface MoneyProps {
	cents: number;
	/** Entra o sale dinero. Sin ella, el signo es el del propio valor. */
	direction?: "in" | "out";
	className?: string;
}

const SIGNS = { in: "+", out: "−" } as const;

/** Un monto en una sola línea. El signo va en el texto, no solo en el color. */
export function Money({ cents, direction, className }: MoneyProps) {
	const sign = direction && cents !== 0 ? SIGNS[direction] : "";
	return (
		<span
			className={cn(
				"whitespace-nowrap tabular-nums",
				sign === SIGNS.in && "text-positive",
				cents < 0 && "text-negative",
				className,
			)}
		>
			{`${sign}${formatCents(cents)}`}
		</span>
	);
}
