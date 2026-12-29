import { QueryClientProvider } from "@tanstack/react-query";
import { type ComponentProps, useState } from "react";
import { RouterProvider } from "react-router";
import { createQueryClient } from "@/api/queries";
import { LoginLayer } from "@/features/login/LoginLayer";
import { ConnectionProvider } from "@/session/ConnectionProvider";
import { SessionProvider } from "@/session/SessionProvider";
import { UpdateProvider } from "@/session/UpdateProvider";

interface AppProps {
	/** Otra dirección para el núcleo. Solo la usan las pruebas. */
	apiUrl?: string;
	router: ComponentProps<typeof RouterProvider>["router"];
}

export function App({ apiUrl = "", router }: AppProps) {
	const [queryClient] = useState(createQueryClient);
	return (
		<QueryClientProvider client={queryClient}>
			<SessionProvider apiUrl={apiUrl}>
				<ConnectionProvider apiUrl={apiUrl}>
					<UpdateProvider>
						<RouterProvider router={router} />
						<LoginLayer />
					</UpdateProvider>
				</ConnectionProvider>
			</SessionProvider>
		</QueryClientProvider>
	);
}
