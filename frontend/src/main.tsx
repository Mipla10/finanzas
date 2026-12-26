import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";
import { App } from "@/app/App";
import { routes } from "@/app/routes";
import "./styles/index.css";

const rootElement = document.getElementById("root");
if (!rootElement) {
	throw new Error("No se encontró el elemento raíz (#root).");
}

const apiUrl = import.meta.env.VITE_API_URL;
if (!apiUrl) {
	throw new Error("Falta VITE_API_URL: copia .env.example a .env.local.");
}

const router = createBrowserRouter(routes);

createRoot(rootElement).render(
	<StrictMode>
		<App apiUrl={apiUrl} router={router} />
	</StrictMode>,
);
