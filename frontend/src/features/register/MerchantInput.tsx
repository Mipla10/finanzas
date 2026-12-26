import { useId, useState } from "react";
import type { MerchantOut } from "@/api/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { matchesSearch } from "@/lib/text";

/** El máximo que guarda el núcleo. */
const MERCHANT_MAX_LENGTH = 80;
const MAX_SUGGESTIONS = 5;

/** Los que contienen lo escrito, en el orden del núcleo: los más usados primero. */
function suggest(merchants: readonly MerchantOut[], text: string): string[] {
	if (text.trim() === "") {
		return [];
	}
	return merchants
		.map(({ merchant }) => merchant)
		.filter((merchant) => merchant !== text && matchesSearch(merchant, text))
		.slice(0, MAX_SUGGESTIONS);
}

interface MerchantInputProps {
	merchants: readonly MerchantOut[];
	value: string;
	onChange: (value: string) => void;
}

/** Comercio opcional. Las sugerencias ayudan, pero se puede escribir cualquiera. */
export function MerchantInput({
	merchants,
	value,
	onChange,
}: MerchantInputProps) {
	const id = useId();
	// Tras elegir una sugerencia no se ofrecen más hasta que cambie el texto.
	const [isTyping, setIsTyping] = useState(false);
	const suggestions = isTyping ? suggest(merchants, value) : [];

	return (
		<div className="flex flex-col gap-2">
			<Label htmlFor={id}>Comercio</Label>
			<Input
				id={id}
				type="text"
				autoComplete="off"
				maxLength={MERCHANT_MAX_LENGTH}
				enterKeyHint="done"
				onKeyDown={(event) => {
					// Sin esto, «Intro» en el teclado del celular guardaría el movimiento.
					if (event.key === "Enter") {
						event.preventDefault();
						event.currentTarget.blur();
					}
				}}
				value={value}
				onChange={(event) => {
					setIsTyping(true);
					onChange(event.target.value);
				}}
			/>
			{suggestions.length > 0 && (
				<ul aria-label="Comercios sugeridos" className="flex flex-wrap gap-2">
					{suggestions.map((merchant) => (
						<li key={merchant} className="max-w-full">
							<Button
								type="button"
								variant="outline"
								className="max-w-full"
								onClick={() => {
									setIsTyping(false);
									onChange(merchant);
								}}
							>
								<span className="truncate">{merchant}</span>
							</Button>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
