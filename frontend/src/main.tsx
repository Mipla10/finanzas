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

const router = createBrowserRouter(routes);

createRoot(rootElement).render(
	<StrictMode>
		<App router={router} />
	</StrictMode>,
);
