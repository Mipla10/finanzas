/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { securityPolicy } from "../../vite.config";

interface VercelConfig {
	rewrites: { source: string; destination: string }[];
	headers: { source: string; headers: { key: string; value: string }[] }[];
}

const config: VercelConfig = JSON.parse(readFileSync("vercel.json", "utf8"));

/** `:path*` es «lo que siga»; el resto ya es una expresión regular. */
const matches = (source: string, path: string) =>
	new RegExp(`^${source.replace(":path*", ".*")}$`).test(path);

/** Vercel usa la primera regla que coincide. */
const rewriteOf = (path: string) =>
	config.rewrites.find(({ source }) => matches(source, path))?.destination;

const valuesOf = (path: string, key: string) =>
	config.headers
		.filter(({ source }) => matches(source, path))
		.flatMap(({ headers }) => headers)
		.filter((header) => header.key.toLowerCase() === key)
		.map(({ value }) => value);

const SCREENS = ["/", "/movimientos", "/cuentas/a1", "/mas/categorias"];

describe("vercel.json: where each address goes (RF-26)", () => {
	it("forwards the api to the core, before the rule of the app", () => {
		const destination = rewriteOf("/api/v1/balances") ?? "";
		expect(destination).toBe(config.rewrites[0].destination);
		// La de ejemplo termina en `.invalid`, un dominio que nunca puede existir:
		// si se publicara sin cambiarla, la contraseña no llegaría a nadie.
		expect(destination).toMatch(
			/^https:\/\/([a-z0-9-]+\.onrender\.com|cambiar-por-la-url-de-render\.invalid)\/api\/:path\*$/,
		);
	});

	it.each([...SCREENS, "/apis", "/no-existe"])("%s opens the app", (path) => {
		expect(rewriteOf(path)).toBe("/index.html");
	});
});

describe("vercel.json: cache (RF-25)", () => {
	it.each([...SCREENS, "/index.html", "/sw.js", "/manifest.webmanifest"])(
		"%s is checked every time",
		(path) => {
			expect(valuesOf(path, "cache-control")).toEqual(["no-cache"]);
		},
	);

	it("keeps for a year the files with a fingerprint in their name", () => {
		expect(valuesOf("/assets/index-CorvTmdZ.js", "cache-control")).toEqual([
			"public, max-age=31536000, immutable",
		]);
	});

	it("leaves the answers of the core alone: they already say no-store", () => {
		expect(valuesOf("/api/v1/balances", "cache-control")).toEqual([]);
	});
});

describe("vercel.json: content security policy (RNF-5)", () => {
	it.each([...SCREENS, "/index.html", "/sw.js", "/assets/index-CorvTmdZ.js"])(
		"%s has one policy",
		(path) => {
			expect(valuesOf(path, "content-security-policy")).toEqual([
				securityPolicy,
			]);
		},
	);

	it("only runs code and sends data to its own address", () => {
		const policy = Object.fromEntries(
			securityPolicy.split("; ").map((rule) => {
				const [name, ...values] = rule.split(" ");
				return [name, values.join(" ")];
			}),
		);
		expect(policy).toEqual({
			"default-src": "'self'",
			"script-src": "'self'",
			"connect-src": "'self'",
			// Los diálogos fijan la pantalla de atrás con un <style> propio.
			"style-src": "'self' 'unsafe-inline'",
			"object-src": "'none'",
			"base-uri": "'none'",
			"form-action": "'self'",
			"frame-ancestors": "'none'",
		});
	});
});
