/// <reference types="node" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { VitePWA, type VitePWAOptions } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";
import vercel from "./vercel.json";

/**
 * La web instalable (RF-25). El service worker guarda solo los archivos de la
 * app: sin `runtimeCaching`, las respuestas del núcleo nunca pasan por su caché.
 */
export const pwaOptions: Partial<VitePWAOptions> = {
	// Una versión nueva espera: no reemplaza a la que está abierta.
	registerType: "prompt",
	// Lo registra `UpdateProvider`, que muestra el aviso.
	injectRegister: false,
	// Los íconos ya entran por `globPatterns`.
	includeManifestIcons: false,
	manifest: {
		id: "/",
		name: "Finanzas",
		short_name: "Finanzas",
		description: "Registro de gastos, cuentas y saldos personales.",
		lang: "es",
		start_url: "/",
		scope: "/",
		display: "standalone",
		theme_color: "#0f766e",
		background_color: "#0f766e",
		icons: [
			{
				src: "/icons/icon-192.png",
				sizes: "192x192",
				type: "image/png",
				purpose: "any",
			},
			{
				src: "/icons/icon-512.png",
				sizes: "512x512",
				type: "image/png",
				purpose: "any",
			},
			{
				src: "/icons/maskable-512.png",
				sizes: "512x512",
				type: "image/png",
				purpose: "maskable",
			},
		],
	},
	workbox: {
		globPatterns: ["**/*.{html,js,css,svg,png}"],
		navigateFallback: "/index.html",
		navigateFallbackDenylist: [/^\/api\//],
		cleanupOutdatedCaches: true,
	},
};

/**
 * En este computador, Vite reenvía `/api` al núcleo, como hará Vercel: la web y
 * la API comparten dirección, y así funciona la cookie de la sesión.
 */
const proxy = {
	"/api": {
		// Las E2E usan otro puerto.
		target: process.env.API_PROXY_TARGET ?? "http://localhost:8000",
		changeOrigin: true,
	},
};

const CSP = "Content-Security-Policy";

/**
 * La política de seguridad de `vercel.json`. `vite preview` también la usa, para
 * que las E2E prueben la app con la misma que tendrá publicada.
 */
export const securityPolicy = vercel.headers
	.flatMap(({ headers }) => headers)
	.filter(({ key }) => key === CSP)
	.map(({ value }) => value)
	.join();

export default defineConfig({
	server: { proxy },
	preview: { proxy, headers: { [CSP]: securityPolicy } },
	plugins: [react(), tailwindcss(), VitePWA(pwaOptions)],
	resolve: {
		alias: {
			"@": `${import.meta.dirname}/src`,
		},
	},
	test: {
		environment: "jsdom",
		setupFiles: ["./tests/setup.ts"],
		include: ["tests/**/*.test.{ts,tsx}"],
		css: true,
		coverage: {
			provider: "v8",
			include: ["src/**/*.{ts,tsx}"],
			// Sin alcanzarlos, la CI falla (plan 002 §7.5).
			thresholds: {
				lines: 80,
				branches: 80,
				functions: 80,
				statements: 80,
				// El dinero y las fechas no admiten rincones sin probar.
				"src/lib/**": { lines: 95, branches: 95 },
			},
		},
	},
});
