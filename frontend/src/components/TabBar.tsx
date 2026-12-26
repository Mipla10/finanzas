import { Plus } from "lucide-react";
import { NavLink } from "react-router";
import type { Tab } from "@/app/nav";
import { cn } from "@/lib/utils";

interface TabBarProps {
	tabs: readonly Tab[];
	onRegister: () => void;
}

export function TabBar({ tabs, onRegister }: TabBarProps) {
	const half = Math.floor(tabs.length / 2);
	return (
		<nav
			aria-label="Principal"
			className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] text-card-foreground"
		>
			<div className="mx-auto flex h-16 max-w-2xl items-center">
				<TabGroup tabs={tabs.slice(0, half)} />
				<button
					type="button"
					aria-label="Registrar movimiento"
					onClick={onRegister}
					className="mx-1 inline-flex size-14 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
				>
					<Plus className="size-7" aria-hidden="true" />
				</button>
				<TabGroup tabs={tabs.slice(half)} />
			</div>
		</nav>
	);
}

/** Un lado de la barra. Los dos miden igual, así que el «+» queda centrado. */
function TabGroup({ tabs }: { tabs: readonly Tab[] }) {
	return (
		<ul className="flex h-full min-w-0 flex-1 basis-0">
			{tabs.map(({ id, label, path, icon: Icon }) => (
				<li key={id} className="flex flex-1 basis-0">
					<NavLink
						to={path}
						end={path === "/"}
						className={({ isActive }) =>
							cn(
								"flex min-h-11 min-w-11 flex-1 flex-col items-center justify-center gap-1 text-[0.6875rem] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
								isActive
									? "font-semibold text-primary"
									: "text-muted-foreground",
							)
						}
					>
						<Icon className="size-6" aria-hidden="true" />
						{label}
					</NavLink>
				</li>
			))}
		</ul>
	);
}
