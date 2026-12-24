import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/index.css";

const rootElement = document.getElementById("root");
if (!rootElement) {
	throw new Error("No se encontró el elemento raíz (#root).");
}

createRoot(rootElement).render(
	<StrictMode>
		<main className="min-h-dvh bg-background text-foreground" />
	</StrictMode>,
);
