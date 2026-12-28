import { Link } from "react-router";
import { ApiError } from "@/api/errors";

interface SaveErrorProps {
	error: Error;
	/** En una capa con su propia entrada del historial: «atrás» no la reabre. */
	replace?: boolean;
}

/** Por qué no se guardó. Si no se sabe, lleva a donde se puede comprobar. */
export function SaveError({ error, replace }: SaveErrorProps) {
	return (
		<div role="alert" className="text-sm text-destructive">
			<p>{error.message}</p>
			{error instanceof ApiError && error.kind === "unknown_outcome" && (
				<Link
					to="/movimientos"
					replace={replace}
					className="inline-flex min-h-11 items-center underline underline-offset-4"
				>
					Ver movimientos
				</Link>
			)}
		</div>
	);
}
