import { useCallback, useState } from "react";
import { Outlet, ScrollRestoration } from "react-router";
import { TABS } from "@/app/nav";
import { ConnectionBanner, useLastingNotice } from "@/components/Banner";
import { TabBar } from "@/components/TabBar";
import { type Notice, Toast } from "@/components/Toast";
import { FiltersProvider } from "@/features/movements/filtersStore";
import { RegisterSheet } from "@/features/register/RegisterSheet";
import { useRegisterSheet } from "@/features/register/useRegisterSheet";
import { cn } from "@/lib/utils";

/** Lo que una pantalla puede pedirle a lo que la rodea. */
export interface ShellContext {
	onNotice: (notice: Notice) => void;
}

/** Lo que rodea a toda pantalla: avisos, contenido, barra y hoja de registro. */
export function AppShell() {
	const hasNotice = useLastingNotice();
	const { isOpen, open, close, amountRef, formKey } = useRegisterSheet();
	const [notice, setNotice] = useState<Notice | null>(null);
	const closeNotice = useCallback(() => setNotice(null), []);
	return (
		<>
			<div
				data-shell
				inert={isOpen}
				className="min-h-dvh bg-background text-foreground"
			>
				<ConnectionBanner />
				<main
					className={cn(
						"mx-auto max-w-2xl px-4 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(6rem+env(safe-area-inset-bottom))]",
						hasNotice && "pt-[calc(5rem+env(safe-area-inset-top))]",
					)}
				>
					<FiltersProvider>
						<Outlet context={{ onNotice: setNotice } satisfies ShellContext} />
					</FiltersProvider>
				</main>
				<TabBar tabs={TABS} onRegister={open} />
			</div>
			<RegisterSheet
				isOpen={isOpen}
				onClose={close}
				amountRef={amountRef}
				formKey={formKey}
				onNotice={setNotice}
			/>
			<Toast notice={notice} onClose={closeNotice} />
			<ScrollRestoration />
		</>
	);
}
