import { useRegisterSW } from "virtual:pwa-register/react";
import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogFooter,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { reloadPage } from "@/session/reloadPage";

/** Activar una versión toma un instante. Si tarda más, no se espera por ella. */
const ACTIVATION_LIMIT_MS = 3000;

interface Update {
	/** Hay una versión nueva descargada, lista para usarse. */
	isAvailable: boolean;
	/** Actualiza y recarga. Si hay algo escrito, antes pregunta. */
	requestUpdate: () => void;
	/** Avisa que hay algo escrito sin guardar. Devuelve cómo retirar el aviso. */
	trackChanges: () => () => void;
}

const UpdateContext = createContext<Update>({
	isAvailable: false,
	requestUpdate: () => {},
	trackChanges: () => () => {},
});

/**
 * Versiones nuevas de la app instalada (RF-25). Solo recarga cuando se toca el
 * aviso, o al abrir desde cero, cuando todavía no hay nada en pantalla.
 */
export function UpdateProvider({ children }: { children: ReactNode }) {
	const [isStarting, setIsStarting] = useState(
		() => "serviceWorker" in navigator,
	);
	const [isAsking, setIsAsking] = useState(false);
	const unsavedForms = useRef(0);
	const isRequested = useRef(false);
	// La activó otra ventana: esta sigue con lo suyo hasta que se toque el aviso.
	const isActivated = useRef(false);
	const registration = useRef<ServiceWorkerRegistration>(undefined);

	const {
		needRefresh: [isAvailable],
		updateServiceWorker,
	} = useRegisterSW({
		immediate: true,
		onRegisteredSW: (_, registered) => {
			registration.current = registered;
		},
		onNeedReload: () => {
			isActivated.current = true;
			if (isRequested.current) {
				reloadPage();
			}
		},
	});

	// Al abrir: si ya había una versión esperando, se usa esa (CL-28).
	useEffect(() => {
		if (!isStarting) {
			return;
		}
		function start() {
			isRequested.current = false;
			setIsStarting(false);
		}
		const timer = setTimeout(start, ACTIVATION_LIMIT_MS);
		navigator.serviceWorker.getRegistration().then((current) => {
			if (!current?.waiting) {
				start();
			}
		}, start);
		return () => clearTimeout(timer);
	}, [isStarting]);
	useEffect(() => {
		if (isStarting && isAvailable) {
			isRequested.current = true;
			updateServiceWorker();
		}
	}, [isStarting, isAvailable, updateServiceWorker]);

	// Instalada, la app puede pasar días abierta: al volver a ella se pregunta.
	useEffect(() => {
		function handleVisibility() {
			if (document.visibilityState === "visible") {
				registration.current?.update().catch(() => {
					// Sin red no hay nada que buscar: será en la próxima vuelta.
				});
			}
		}
		document.addEventListener("visibilitychange", handleVisibility);
		return () =>
			document.removeEventListener("visibilitychange", handleVisibility);
	}, []);

	const update = useCallback(() => {
		if (isActivated.current) {
			reloadPage();
			return;
		}
		isRequested.current = true;
		updateServiceWorker();
		// Por si el navegador no avisa que la versión nueva ya está al mando.
		setTimeout(reloadPage, ACTIVATION_LIMIT_MS);
	}, [updateServiceWorker]);

	const value = useMemo(
		() => ({
			isAvailable,
			requestUpdate: () => {
				if (unsavedForms.current > 0) {
					setIsAsking(true);
				} else {
					update();
				}
			},
			trackChanges: () => {
				unsavedForms.current += 1;
				return () => {
					unsavedForms.current -= 1;
				};
			},
		}),
		[isAvailable, update],
	);

	return (
		<UpdateContext value={value}>
			{!isStarting && children}
			<AlertDialog open={isAsking} onOpenChange={setIsAsking}>
				<AlertDialogContent aria-describedby={undefined}>
					<AlertDialogTitle>
						Perderás lo que escribiste. ¿Actualizar igual?
					</AlertDialogTitle>
					<AlertDialogFooter>
						<AlertDialogCancel>Seguir escribiendo</AlertDialogCancel>
						<AlertDialogAction onClick={update}>Actualizar</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</UpdateContext>
	);
}

export function useUpdate(): Update {
	return useContext(UpdateContext);
}
