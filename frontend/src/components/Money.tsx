import { formatCents } from "@/lib/money";
import { cn } from "@/lib/utils";

interface MoneyProps {
	cents: number;
	/** Entra o sale dinero. Sin ella, el signo es el del propio valor. */
	direction?: "in" | "out";
	className?: string;
}

const SIGNS = { in: "+", out: "−" } as const;

const signOf = ({ cents, direction }: MoneyProps) =>
	direction && cents !== 0 ? SIGNS[direction] : "";

const textOf = (money: MoneyProps) =>
	`${signOf(money)}${formatCents(money.cents)}`;

/** Un monto en una sola línea. El signo va en el texto, no solo en el color. */
export function Money(props: MoneyProps) {
	const { cents, className } = props;
	return (
		<span
			className={cn(
				"whitespace-nowrap tabular-nums",
				signOf(props) === SIGNS.in && "text-positive",
				cents < 0 && "text-negative",
				className,
			)}
		>
			{textOf(props)}
		</span>
	);
}

/** Lo que cabe en grande en 360 px, aun con la letra ancha de algunos celulares. */
const MAX_BIG_LENGTH = 19;

/** El monto principal de una pantalla. Uno enorme va más pequeño, pero entero. */
export function HeadlineMoney(props: MoneyProps) {
	const isLong = textOf(props).length > MAX_BIG_LENGTH;
	return (
		<p className={cn("font-semibold", isLong ? "text-lg" : "text-2xl")}>
			<Money {...props} />
		</p>
	);
}
