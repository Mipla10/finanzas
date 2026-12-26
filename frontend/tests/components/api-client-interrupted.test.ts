/// <reference types="node" />
// Respuestas que llegan a medias. Se usa un servidor HTTP local y no MSW,
// porque MSW no reproduce fielmente una conexión que se cae a mitad del cuerpo.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApiClient } from "@/api/client";

let server: Server;
let baseUrl: string;
let status: number;
let ending: "cut" | "hang";
let requests: number;

beforeEach(async () => {
	requests = 0;
	server = createServer((_request, response) => {
		requests += 1;
		response.writeHead(status, { "Content-Type": "application/json" });
		response.write('{"movement":');
		if (ending === "cut") {
			setTimeout(() => response.destroy(), 30);
		}
	});
	await new Promise<void>((resolve) => {
		server.listen(0, "127.0.0.1", resolve);
	});
	baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
	server.closeAllConnections();
	await new Promise((resolve) => server.close(resolve));
});

function client(onUnauthorized = vi.fn()) {
	return createApiClient({
		baseUrl,
		getPassword: () => "demo-password-1234",
		onUnauthorized,
		timeoutMs: 300,
	});
}

describe("api client with interrupted responses", () => {
	it.each([
		{ method: "POST", end: "cut", kind: "unknown_outcome" },
		{ method: "POST", end: "hang", kind: "unknown_outcome" },
		{ method: "GET", end: "cut", kind: "network" },
		{ method: "GET", end: "hang", kind: "timeout" },
	] as const)(
		"S002 CL-9: $method whose response is left halfway ($end) gives $kind",
		async ({ method, end, kind }) => {
			status = method === "POST" ? 201 : 200;
			ending = end;

			await expect(
				client().request(method, "/movements"),
			).rejects.toMatchObject({
				name: "ApiError",
				kind,
			});
			expect(requests).toBe(1);
		},
	);

	it("keeps the meaning of a 401 even if its body is cut", async () => {
		status = 401;
		ending = "cut";
		const onUnauthorized = vi.fn();

		await expect(
			client(onUnauthorized).request("POST", "/movements"),
		).rejects.toMatchObject({
			kind: "unauthorized",
			message: "Contraseña incorrecta.",
		});
		expect(onUnauthorized).toHaveBeenCalledTimes(1);
	});
});
