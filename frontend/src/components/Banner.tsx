import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { CONNECTION_MESSAGES } from "@/lib/messages";
import { useConnection } from "@/session/ConnectionProvider";

interface BannerProps {
	children: ReactNode;
	action?: { label: string; onClick: () => void };
}

export function Banner({ children, action }: BannerProps) {
	return (
		<div className="flex min-h-11 items-center justify-center gap-3 border-b border-border bg-secondary px-4 py-1 text-sm text-secondary-foreground">
			<p>{children}</p>
			{action && (
				<Button variant="outline" size="sm" onClick={action.onClick}>
					{action.label}
				</Button>
			)}
		</div>
	);
}

/** Estado de la conexión, fijo arriba para no mover lo que hay en pantalla. */
export function ConnectionBanner() {
	const { status, wakeUp } = useConnection();
	return (
		<div
			role="status"
			className="fixed inset-x-0 top-0 z-40 pt-[env(safe-area-inset-top)]"
		>
			{status !== "ready" && (
				<Banner
					action={
						status === "connecting"
							? undefined
							: { label: "Reintentar", onClick: wakeUp }
					}
				>
					{CONNECTION_MESSAGES[status]}
				</Banner>
			)}
		</div>
	);
}
