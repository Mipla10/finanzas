import { ChevronRight } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { useSession } from "@/session/SessionProvider";
import { version } from "../../../package.json";

export function MoreScreen() {
	const { logout } = useSession();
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
			<Button variant="outline" size="lg" onClick={logout}>
				Cerrar sesión
			</Button>
			<p className="text-center text-sm text-muted-foreground">
				{`Versión ${version}`}
			</p>
		</div>
	);
}
