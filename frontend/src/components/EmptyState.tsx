import { Link } from "react-router";
import { Button } from "@/components/ui/button";

interface EmptyStateProps {
	message: string;
	action?: { label: string } & ({ to: string } | { onClick: () => void });
}

/** No hay datos: lo explica y sugiere el siguiente paso (RF-24). */
export function EmptyState({ message, action }: EmptyStateProps) {
	return (
		<div className="flex flex-col items-start gap-3">
			<p className="text-muted-foreground">{message}</p>
			{action &&
				("to" in action ? (
					<Button asChild variant="outline">
						<Link to={action.to}>{action.label}</Link>
					</Button>
				) : (
					<Button variant="outline" onClick={action.onClick}>
						{action.label}
					</Button>
				))}
		</div>
	);
}
