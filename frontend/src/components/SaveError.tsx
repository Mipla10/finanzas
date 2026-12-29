import { Link } from "react-router";
import { ApiError } from "@/api/errors";

const REVIEW_PLACES = {
	movements: { noun: "movimientos", to: "/movimientos" },
	accounts: { noun: "cuentas", to: "/cuentas" },
	categories: { noun: "categorías", to: "/mas/categorias" },
} as const;
export type ReviewPlace = keyof typeof REVIEW_PLACES;

interface SaveErrorProps {
	error: Error;
	/** Dónde se puede comprobar si se guardó. */
	review?: ReviewPlace;
	/** En una capa con su propia entrada del historial: «atrás» no la reabre. */
	replace?: boolean;
}

/** Por qué no se guardó. Si no se sabe, lleva a donde se puede comprobar. */
export function SaveError({
	error,
	review = "movements",
	replace,
}: SaveErrorProps) {
	const isUnknown =
		error instanceof ApiError && error.kind === "unknown_outcome";
	const { noun, to } = REVIEW_PLACES[review];
	return (
		<div role="alert" className="text-sm text-destructive">
			<p>
				{isUnknown
					? `No sabemos si se guardó. Revisa tus ${noun} antes de volver a intentarlo.`
					: error.message}
			</p>
			{isUnknown && (
				<Link
					to={to}
					replace={replace}
					className="inline-flex min-h-11 items-center underline underline-offset-4"
				>
					{`Ver ${noun}`}
				</Link>
			)}
		</div>
	);
}
