import { House, List, type LucideIcon, Menu, Wallet } from "lucide-react";

export interface Tab {
	id: string;
	label: string;
	path: string;
	icon: LucideIcon;
}

/** Pestañas de la barra inferior. Añadir una es una línea aquí y su ruta. */
export const TABS: readonly Tab[] = [
	{ id: "home", label: "Inicio", path: "/", icon: House },
	{ id: "movements", label: "Movimientos", path: "/movimientos", icon: List },
	{ id: "accounts", label: "Cuentas", path: "/cuentas", icon: Wallet },
	{ id: "more", label: "Más", path: "/mas", icon: Menu },
];
