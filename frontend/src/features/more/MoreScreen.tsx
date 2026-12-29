import { ChevronRight } from "lucide-react";
import { Link } from "react-router";
import { useSendOnce } from "@/api/useSendOnce";
import { ActionDialog } from "@/components/ActionDialog";
import { FieldError } from "@/components/FieldError";
import { Button } from "@/components/ui/button";
import { useSession } from "@/session/SessionProvider";
import { version } from "../../../package.json";

export function MoreScreen() {
	const { logout, logoutEverywhere } = useSession();
	const { submit, error, isSending } = useSendOnce({
		send: logout,
		onSuccess: () => {},
		onUnknown: () => {},
	});
	return (
		<div className="flex flex-col gap-6">
			<h1 className="text-2xl font-semibold">Más</h1>
			<Link
				to="/mas/categorias"
				className="flex min-h-12 items-center justify-between rounded-lg border border-border bg-card px-4 text-card-foreground outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring"
			>
				Categorías
				<ChevronRight
					className="size-5 text-muted-foreground"
					aria-hidden="true"
				/>
			</Link>
			<div className="flex flex-col gap-3">
				<Button
					variant="outline"
					size="lg"
					disabled={isSending}
					onClick={() => submit(undefined)}
				>
					{isSending ? "Cerrando…" : "Cerrar sesión"}
				</Button>
				{error && <FieldError message={error.message} />}
				<ActionDialog
					trigger="Cerrar todas las sesiones"
					triggerClassName="min-h-12"
					title="¿Cerrar todas las sesiones?"
					description="Todos tus dispositivos, incluido este, pedirán la contraseña."
					confirmLabel="Cerrar todas"
					busyLabel="Cerrando…"
					isDestructive
					send={logoutEverywhere}
					onSuccess={() => {}}
					onUnknown={() => {}}
				/>
			</div>
			<p className="text-center text-sm text-muted-foreground">
				{`Versión ${version}`}
			</p>
		</div>
	);
}
