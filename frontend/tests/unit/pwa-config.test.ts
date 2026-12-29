/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pwaOptions } from "../../vite.config";

const manifest = pwaOptions.manifest || {};
const workbox = pwaOptions.workbox ?? {};
const html = new DOMParser().parseFromString(
	readFileSync("index.html", "utf8"),
	"text/html",
);
const meta = (name: string) =>
	html.querySelector(`meta[name="${name}"]`)?.getAttribute("content");

/** Tamaño y transparencia, leídos de la cabecera del PNG. */
function readPng(path: string) {
	const bytes = readFileSync(`public/${path}`);
	expect(bytes.toString("latin1", 1, 4)).toBe("PNG");
	return {
		size: `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`,
		// Tipo 2: rojo, verde y azul, sin canal de transparencia.
		isOpaque: bytes[25] === 2 && !bytes.includes("tRNS"),
	};
}

describe("manifest (RF-25)", () => {
	it("has a name, opens full screen and has its colors", () => {
		expect(manifest).toMatchObject({
			name: "Finanzas",
			short_name: "Finanzas",
			lang: "es",
			display: "standalone",
			start_url: "/",
			scope: "/",
			theme_color: expect.stringMatching(/^#[0-9a-f]{6}$/),
			background_color: expect.stringMatching(/^#[0-9a-f]{6}$/),
		});
	});

	it("has the 192, 512 and maskable icons, and each file has its size", () => {
		const icons = manifest.icons ?? [];
		expect(icons.map(({ sizes, purpose }) => [sizes, purpose])).toEqual([
			["192x192", "any"],
			["512x512", "any"],
			["512x512", "maskable"],
		]);
		for (const { src, sizes, type } of icons) {
			expect(type).toBe("image/png");
			expect(readPng(src).size).toBe(sizes);
		}
	});

	it("the maskable icon fills the whole square, so Android can cut it", () => {
		const maskable = manifest.icons?.find(
			({ purpose }) => purpose === "maskable",
		);
		expect(readPng(maskable?.src ?? "").isOpaque).toBe(true);
	});
});

describe("index.html on the iPhone (RF-25)", () => {
	it("has an apple-touch-icon of 180 px without transparency", () => {
		const href = html
			.querySelector('link[rel="apple-touch-icon"]')
			?.getAttribute("href");
		expect(readPng(href ?? "")).toEqual({ size: "180x180", isOpaque: true });
	});

	it("opens full screen, with its name and up to the edges", () => {
		expect(meta("apple-mobile-web-app-capable")).toBe("yes");
		expect(meta("mobile-web-app-capable")).toBe("yes");
		expect(meta("apple-mobile-web-app-title")).toBe("Finanzas");
		expect(meta("apple-mobile-web-app-status-bar-style")).toBe("default");
		expect(meta("viewport")).toContain("viewport-fit=cover");
	});
});

describe("service worker (RF-4, plan §4.8)", () => {
	it("saves only files of the app, never answers of the core", () => {
		expect(workbox).not.toHaveProperty("runtimeCaching");
		expect(workbox.globPatterns).toEqual(["**/*.{html,js,css,svg,png}"]);
	});

	it("does not answer /api/ addresses with the app", () => {
		const denied = workbox.navigateFallbackDenylist ?? [];
		const isDenied = (path: string) => denied.some((rule) => rule.test(path));

		expect(isDenied("/api/v1/balances")).toBe(true);
		expect(isDenied("/movimientos")).toBe(false);
	});

	it("a new version waits: it never takes over by itself", () => {
		expect(pwaOptions.registerType).toBe("prompt");
		expect(workbox.skipWaiting ?? false).toBe(false);
		expect(workbox.clientsClaim ?? false).toBe(false);
	});
});
