import { useState } from "react";
import {
	useLocation,
	useNavigate,
	useOutletContext,
	useParams,
} from "react-router";
import { isNotFound } from "@/api/errors";
import { useMovement } from "@/api/queries";
import type { MovementOut } from "@/api/types";
import type { ShellContext } from "@/components/AppShell";
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import { isCorrectable } from "@/features/movements/movementTypes";
import { MovementForm } from "@/features/register/MovementForm";

/** El formulario de registro, con los datos de un movimiento que ya existe. */
export function EditMovementScreen() {
	const { id = "" } = useParams();
	const { onNotice } = useOutletContext<ShellContext>();
	const navigate = useNavigate();
	const location = useLocation();
	const detail = useMovement(id);
	// Se congela lo que respondió el núcleo al abrir: ni la copia que hubiera en
	// memoria, que puede ser vieja, ni una recarga posterior tocan el formulario.
	const [movement, setMovement] = useState<MovementOut | null>(null);
	if (
		movement?.id !== id &&
		detail.data &&
		detail.isSuccess &&
		detail.isFetchedAfterMount
	) {
		setMovement(detail.data);
	}

	function returnToDetail() {
		if (location.key === "default") {
			// Se abrió por su dirección: no hay un detalle al que volver.
			navigate(`/movimientos/${id}`, { replace: true });
		} else {
			navigate(-1);
		}
	}

	let content = (
		<LoadingState
			queries={[{ ...detail, data: undefined }]}
			noun="los datos del movimiento"
		/>
	);
	if (movement && !isCorrectable(movement)) {
		content = (
			<EmptyState
				message="Este movimiento no se puede corregir."
				action={{ label: "Ver el movimiento", to: `/movimientos/${id}` }}
			/>
		);
	} else if (movement) {
		content = (
			<MovementForm
				key={movement.id}
				movement={movement}
				onSaved={returnToDetail}
				onNotice={onNotice}
			/>
		);
	} else if (isNotFound(detail.error)) {
		content = (
			<EmptyState
				message="No encontramos este movimiento."
				action={{ label: "Ver mis movimientos", to: "/movimientos" }}
			/>
		);
	}

	return (
		<div className="flex flex-col gap-4">
			<h1 className="text-2xl font-semibold">Corregir movimiento</h1>
			{content}
		</div>
	);
}
