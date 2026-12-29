/// <reference types="node" />
import { defineConfig, devices } from "@playwright/test";
import {
	API_PORT,
	API_URL,
	E2E_PASSWORD,
	WEB_URL,
} from "./tests/e2e/support/env";

const isCI = Boolean(process.env.CI);
// Credenciales solo locales, las mismas de docker-compose.yml: no son secretas.
const databaseUrl =
	process.env.E2E_DATABASE_URL ??
	"postgresql+psycopg://finanzas:finanzas@localhost:5432/finanzas_e2e";

export default defineConfig({
	testDir: "tests/e2e",
	// Todas las pruebas comparten una base: en paralelo se cambiarían los saldos.
	workers: 1,
	fullyParallel: false,
	forbidOnly: isCI,
	retries: isCI ? 1 : 0,
	reporter: isCI ? [["github"], ["html", { open: "never" }]] : "list",
	globalSetup: "./tests/e2e/support/global-setup.ts",
	use: {
		baseURL: WEB_URL,
		locale: "es-CO",
		timezoneId: "America/Bogota",
		trace: "retain-on-failure",
	},
	projects: [
		{
			name: "iphone",
			use: {
				...devices["iPhone 16"],
				// Instalada como app ocupa toda la pantalla, sin barras de Safari.
				viewport: { width: 393, height: 852 },
			},
		},
		{ name: "android", use: devices["Pixel 9"] },
		{
			name: "narrow",
			use: { ...devices["Pixel 9"], viewport: { width: 360, height: 740 } },
		},
	],
	// Siempre servidores propios: reutilizar el de desarrollo usaría la base real.
	webServer: [
		{
			name: "núcleo",
			cwd: "../backend",
			command: `uv run python ../frontend/tests/e2e/support/reset_database.py && uv run uvicorn finanzas.main:app --host 127.0.0.1 --port ${API_PORT}`,
			url: `${API_URL}/api/v1/health`,
			reuseExistingServer: false,
			env: {
				DATABASE_URL: databaseUrl,
				// Vacía a propósito: gana sobre la de `.env`, que podría ser la de Neon.
				MIGRATION_DATABASE_URL: "",
				APP_ENV: "local",
				APP_PASSWORD: E2E_PASSWORD,
				CORS_ORIGINS: WEB_URL,
			},
		},
		{
			name: "web",
			command: "npm run build && npm run preview -- --port 4173 --strictPort",
			url: WEB_URL,
			reuseExistingServer: false,
			env: { API_PROXY_TARGET: API_URL },
		},
	],
});
