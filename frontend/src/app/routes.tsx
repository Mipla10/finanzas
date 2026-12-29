import { Navigate, type RouteObject } from "react-router";
import { AppShell } from "@/components/AppShell";
import { AccountForm } from "@/features/accounts/AccountForm";
import { AccountScreen } from "@/features/accounts/AccountScreen";
import { AccountsScreen } from "@/features/accounts/AccountsScreen";
import { ArchivedAccountsScreen } from "@/features/accounts/ArchivedAccountsScreen";
import { HomeScreen } from "@/features/home/HomeScreen";
import { MoreScreen } from "@/features/more/MoreScreen";
import { EditMovementScreen } from "@/features/movements/EditMovementScreen";
import { MovementDetailScreen } from "@/features/movements/MovementDetailScreen";
import { MovementsScreen } from "@/features/movements/MovementsScreen";

/** Pantalla provisional: cada tarea de la fase 4 reemplaza la suya. */
function ComingSoon({ title }: { title: string }) {
	return (
		<>
			<h1 className="text-2xl font-semibold">{title}</h1>
			<p className="mt-2 text-muted-foreground">
				Esta pantalla está en construcción.
			</p>
		</>
	);
}

export const routes: RouteObject[] = [
	{
		element: <AppShell />,
		children: [
			{ path: "/", element: <HomeScreen /> },
			{ path: "/movimientos", element: <MovementsScreen /> },
			{ path: "/movimientos/:id", element: <MovementDetailScreen /> },
			{
				path: "/movimientos/:id/corregir",
				element: <EditMovementScreen />,
			},
			{ path: "/cuentas", element: <AccountsScreen /> },
			{ path: "/cuentas/nueva", element: <AccountForm /> },
			{
				path: "/cuentas/archivadas",
				element: <ArchivedAccountsScreen />,
			},
			{ path: "/cuentas/:id", element: <AccountScreen /> },
			{ path: "/mas", element: <MoreScreen /> },
			{ path: "/mas/categorias", element: <ComingSoon title="Categorías" /> },
			{ path: "*", element: <Navigate to="/" replace /> },
		],
	},
];
