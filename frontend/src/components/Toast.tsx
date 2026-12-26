import { X } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

const SHORT_MS = 4_000;
/** Una advertencia o un error necesita más tiempo para leerse. */
const LONG_MS = 10_000;

export interface Notice {
	message: string;
	/** Lo que además conviene saber, como una advertencia de saldo. */
	details?: string[];
	isError?: boolean;
}

interface ToastProps {
	notice: Notice | null;
	onClose: () => void;
}

/** Aviso breve sobre la barra de pestañas. No quita el foco ni bloquea nada. */
export function Toast({ notice, onClose }: ToastProps) {
	useEffect(() => {
		if (!notice) {
			return;
		}
		const isLong = notice.isError || (notice.details?.length ?? 0) > 0;
		const timer = setTimeout(onClose, isLong ? LONG_MS : SHORT_MS);
		return () => clearTimeout(timer);
	}, [notice, onClose]);

	return (
		<div
			// Existe siempre: un lector de pantalla solo anuncia lo que cambia dentro.
			aria-live="polite"
			className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 px-4"
		>
			{notice && (
				<div className="pointer-events-auto mx-auto flex max-w-md items-center gap-2 rounded-lg bg-foreground py-1 pr-1 pl-4 text-sm text-background shadow-lg">
					<div className="flex min-w-0 flex-1 flex-col gap-1 py-2 wrap-break-word">
						<p className="font-medium">{notice.message}</p>
						{notice.details?.map((detail) => (
							<p key={detail}>{detail}</p>
						))}
					</div>
					<Button
						variant="ghost"
						size="icon"
						aria-label="Cerrar aviso"
						className="text-background"
						onClick={onClose}
					>
						<X className="size-5" aria-hidden="true" />
					</Button>
				</div>
			)}
		</div>
	);
}
