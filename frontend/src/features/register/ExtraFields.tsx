import { ChevronDown } from "lucide-react";
import { useId } from "react";
import { useMerchants } from "@/api/queries";
import { FieldError } from "@/components/FieldError";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MerchantInput } from "@/features/register/MerchantInput";

/** El máximo que guarda el núcleo. */
const NOTE_MAX_LENGTH = 500;

interface ExtraFieldsProps {
	merchant: string;
	onMerchantChange: (merchant: string) => void;
	note: string;
	onNoteChange: (note: string) => void;
	/** Fuera de lo plegado: un error no puede quedar escondido. */
	error?: string;
}

/** Lo opcional, plegado para que no estorbe al registro de tres toques. */
export function ExtraFields({
	merchant,
	onMerchantChange,
	note,
	onNoteChange,
	error,
}: ExtraFieldsProps) {
	const noteId = useId();
	// Si la lista no carga no se avisa: solo faltan las sugerencias.
	const merchants = useMerchants().data?.items ?? [];
	const written = [merchant.trim(), note.trim()].filter(Boolean).join(" · ");

	return (
		<div>
			<details
				className="group scroll-mb-28"
				onToggle={(event) => {
					if (event.currentTarget.open) {
						// Se abre al final de la hoja, detrás del botón de guardar.
						event.currentTarget.scrollIntoView?.({ block: "nearest" });
					}
				}}
			>
				<summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-lg text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
					<span className="shrink-0 font-medium">Comercio y nota</span>
					<span className="min-w-0 flex-1 truncate text-right text-muted-foreground group-open:invisible">
						{written || "Opcional"}
					</span>
					<ChevronDown
						className="size-5 shrink-0 text-muted-foreground group-open:rotate-180"
						aria-hidden="true"
					/>
				</summary>
				<div className="flex flex-col gap-4 pt-2">
					<MerchantInput
						merchants={merchants}
						value={merchant}
						onChange={onMerchantChange}
					/>
					<div className="flex flex-col gap-2">
						<Label htmlFor={noteId}>Nota</Label>
						<Textarea
							id={noteId}
							rows={2}
							maxLength={NOTE_MAX_LENGTH}
							value={note}
							onChange={(event) => onNoteChange(event.target.value)}
						/>
					</div>
				</div>
			</details>
			{error && <FieldError message={error} />}
		</div>
	);
}
