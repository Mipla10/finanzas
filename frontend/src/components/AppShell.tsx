import { Outlet, ScrollRestoration } from "react-router";
import { TABS } from "@/app/nav";
import { ConnectionBanner } from "@/components/Banner";
import { TabBar } from "@/components/TabBar";
import { cn } from "@/lib/utils";
import { useConnection } from "@/session/ConnectionProvider";

/** Lo que rodea a toda pantalla: aviso de conexión, contenido y barra inferior. */
export function AppShell() {
	const { status } = useConnection();
	// «Conectando…» suele durar un instante: tapa sin empujar. Los avisos que se
	// quedan sí hacen espacio para no ocultar el título.
	const noticeStays = status === "failed" || status === "offline";
	return (
		<div className="min-h-dvh bg-background text-foreground">
			<ConnectionBanner />
			<main
				className={cn(
					"mx-auto max-w-2xl px-4 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(6rem+env(safe-area-inset-bottom))]",
					noticeStays && "pt-[calc(5rem+env(safe-area-inset-top))]",
				)}
			>
				<Outlet />
			</main>
			{/* La hoja de registro que abre el «+» llega en la T28. */}
			<TabBar tabs={TABS} onRegister={() => {}} />
			<ScrollRestoration />
		</div>
	);
}
