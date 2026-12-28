import type { MovementCreate } from "@/api/types";
import { Segmented } from "@/components/Segmented";
import { MOVEMENT_TYPE_LABELS } from "@/features/movements/movementTypes";

/** Los tipos que se registran aquí. El ajuste se hace desde la cuenta (RF-16). */
export type RegisterType = MovementCreate["type"];

const TYPES: readonly RegisterType[] = [
	"expense",
	"income",
	"transfer",
	"yield",
];
const OPTIONS = TYPES.map((type) => ({
	value: type,
	label: MOVEMENT_TYPE_LABELS[type],
}));

interface TypeSwitchProps {
	value: RegisterType;
	onChange: (type: RegisterType) => void;
}

export function TypeSwitch({ value, onChange }: TypeSwitchProps) {
	return (
		<Segmented
			legend="Tipo"
			options={OPTIONS}
			value={value}
			onChange={onChange}
		/>
	);
}
