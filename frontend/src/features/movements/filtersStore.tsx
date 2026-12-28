import {
	createContext,
	type ReactNode,
	useContext,
	useMemo,
	useState,
} from "react";
import { type Filters, NO_FILTERS } from "@/features/movements/filters";
import { useSession } from "@/session/SessionProvider";

interface FiltersStore {
	filters: Filters;
	setFilters: (filters: Filters) => void;
}

const FiltersContext = createContext<FiltersStore | null>(null);

/**
 * Los filtros de la pestaña Movimientos, solo en memoria: siguen al cambiar de
 * pestaña y al vencer la contraseña, pero no después de cerrar sesión.
 */
export function FiltersProvider({ children }: { children: ReactNode }) {
	const { signOuts } = useSession();
	const [saved, setSaved] = useState({ filters: NO_FILTERS, signOuts });
	const store = useMemo(
		() => ({
			filters: saved.signOuts === signOuts ? saved.filters : NO_FILTERS,
			setFilters: (filters: Filters) => setSaved({ filters, signOuts }),
		}),
		[saved, signOuts],
	);
	return <FiltersContext value={store}>{children}</FiltersContext>;
}

export function useMovementFilters(): FiltersStore {
	const store = useContext(FiltersContext);
	if (!store) {
		throw new Error(
			"useMovementFilters debe usarse dentro de <FiltersProvider>.",
		);
	}
	return store;
}
