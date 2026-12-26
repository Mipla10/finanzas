import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useLocation, useNavigate } from "react-router";

/** Marca de la entrada del historial que pertenece a la hoja abierta. */
const OPEN_STATE = { registerSheet: true };

/**
 * Abre y cierra la hoja de registro. Mientras está abierta ocupa una entrada
 * del historial sobre la misma pantalla: por eso «atrás» la cierra.
 */
export function useRegisterSheet() {
	const location = useLocation();
	const navigate = useNavigate();
	const amountRef = useRef<HTMLInputElement>(null);
	const [isOpen, setIsOpen] = useState(false);
	// Cambia al cerrar: el formulario siguiente empieza vacío, ya preparado.
	const [formKey, setFormKey] = useState(0);

	useEffect(() => {
		const belongsToSheet = location.state?.registerSheet === true;
		setIsOpen(belongsToSheet);
		if (!belongsToSheet) {
			setFormKey((key) => key + 1);
		}
	}, [location]);

	function open() {
		// Safari solo abre el teclado si el foco se pide dentro del mismo toque y
		// sobre un campo ya visible (plan §4.6). El historial puede esperar.
		flushSync(() => setIsOpen(true));
		amountRef.current?.focus();
		navigate(location, { state: OPEN_STATE, preventScrollReset: true });
	}

	function close() {
		if (isOpen) {
			setIsOpen(false);
			navigate(-1);
		}
	}

	return { isOpen, open, close, amountRef, formKey };
}
