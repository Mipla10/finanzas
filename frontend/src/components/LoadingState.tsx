import type { UseQueryResult } from "@tanstack/react-query";
import { ApiError } from "@/api/errors";
import { useLastingNotice } from "@/components/Banner";
import { Button } from "@/components/ui/button";

type QueryState = Pick<
	UseQueryResult<unknown>,
	"data" | "isError" | "error"
> & { refetch: () => unknown };

interface LoadingStateProps {
	/** Todo lo que la pantalla necesita del núcleo. */
	queries: readonly QueryState[];
	/** Qué se está cargando, en plural: «tus datos». */
	noun: string;
}

/** Un solo aviso por pantalla, aunque fallen varias consultas a la vez. */
export function LoadingState({ queries, noun }: LoadingStateProps) {
	const isDisconnected = useLastingNotice();
	const isMissing = queries.some((query) => query.data === undefined);
	const failed = queries.filter((query) => query.isError);
	// Con la contraseña vencida ya aparece el login encima.
	const error = failed.find(
		({ error: cause }) =>
			!(cause instanceof ApiError && cause.kind === "unauthorized"),
	)?.error;

	if (isDisconnected) {
		// El aviso de arriba ya dice qué pasa y ofrece reintentar.
		return isMissing ? (
			<Hint>{`Verás ${noun} cuando vuelva la conexión.`}</Hint>
		) : null;
	}
	if (error) {
		return (
			<div className="flex items-center justify-between gap-3">
				<p role="alert" className="text-sm text-destructive">
					{isMissing
						? error.message
						: "No se pudo actualizar: estos datos pueden ser viejos."}
				</p>
				<Button
					variant="outline"
					size="sm"
					onClick={() => {
						for (const query of failed) {
							query.refetch();
						}
					}}
				>
					Reintentar
				</Button>
			</div>
		);
	}
	return isMissing ? <Hint>{`Cargando ${noun}…`}</Hint> : null;
}

function Hint({ children }: { children: string }) {
	return <p className="text-sm text-muted-foreground">{children}</p>;
}
