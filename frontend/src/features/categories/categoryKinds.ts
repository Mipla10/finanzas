import type { CategoryKind } from "@/api/types";

export const CATEGORY_KINDS: readonly { value: CategoryKind; label: string }[] =
	[
		{ value: "expense", label: "Gasto" },
		{ value: "income", label: "Ingreso" },
	];
