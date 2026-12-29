import { Navigate, type RouteObject } from "react-router";
import { AppShell } from "@/components/AppShell";
import { AccountForm } from "@/features/accounts/AccountForm";
import { AccountScreen } from "@/features/accounts/AccountScreen";
import { AccountsScreen } from "@/features/accounts/AccountsScreen";
import { ArchivedAccountsScreen } from "@/features/accounts/ArchivedAccountsScreen";
import { CategoriesScreen } from "@/features/categories/CategoriesScreen";
import { HomeScreen } from "@/features/home/HomeScreen";
import { MoreScreen } from "@/features/more/MoreScreen";
import { EditMovementScreen } from "@/features/movements/EditMovementScreen";
import { MovementDetailScreen } from "@/features/movements/MovementDetailScreen";
import { MovementsScreen } from "@/features/movements/MovementsScreen";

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
			{ path: "/mas/categorias", element: <CategoriesScreen /> },
			{ path: "*", element: <Navigate to="/" replace /> },
		],
	},
];
