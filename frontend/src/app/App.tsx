import { QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { createQueryClient } from "@/api/queries";
import { ConnectionBanner } from "@/components/Banner";
import { LoginLayer } from "@/features/login/LoginLayer";
import { ConnectionProvider } from "@/session/ConnectionProvider";
import { SessionProvider, useSession } from "@/session/SessionProvider";

export function App({ apiUrl }: { apiUrl: string }) {
	const [queryClient] = useState(createQueryClient);
	return (
		<QueryClientProvider client={queryClient}>
			<SessionProvider apiUrl={apiUrl}>
				<ConnectionProvider apiUrl={apiUrl}>
					<ConnectionBanner />
					<Placeholder />
					<LoginLayer />
				</ConnectionProvider>
			</SessionProvider>
		</QueryClientProvider>
	);
}

/** Provisional: la T24 lo reemplaza por las pestañas y las pantallas. */
function Placeholder() {
	const { isActive } = useSession();
	return (
		<main className="flex min-h-dvh items-center justify-center bg-background p-6 text-foreground">
			{isActive && <p>Sesión iniciada. Aquí irán las pantallas.</p>}
		</main>
	);
}
