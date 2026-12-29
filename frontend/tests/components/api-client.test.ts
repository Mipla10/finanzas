import { delay, HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { createApiClient } from "@/api/client";
import { ApiError } from "@/api/errors";

const BASE_URL = "http://api.test";
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
	server.resetHandlers();
	vi.useRealTimers();
});
afterAll(() => server.close());

describe("api client", () => {
	it("adds Authorization Bearer header and builds query parameters including arrays", async () => {
		let receivedAuth: string | null = null;
		let receivedTypes: string[] = [];
		let receivedLimit: string | null = null;

		server.use(
			http.get(`${BASE_URL}/api/v1/movements`, ({ request }) => {
				receivedAuth = request.headers.get("authorization");
				const url = new URL(request.url);
				receivedTypes = url.searchParams.getAll("type");
				receivedLimit = url.searchParams.get("limit");
				return HttpResponse.json({
					items: [],
					totals: {
						income_cents: 0,
						yield_cents: 0,
						expense_cents: 0,
						net_cents: 0,
					},
					page: { limit: 50, offset: 0, total_items: 0 },
				});
			}),
		);

		const client = createApiClient({
			baseUrl: `${BASE_URL}/`,
			getPassword: () => "demo-password-1234",
			onUnauthorized: vi.fn(),
		});

		const data = await client.request<{ items: unknown[] }>(
			"GET",
			"/movements",
			{
				query: {
					type: ["expense", "income"],
					limit: 50,
					category_id: undefined,
					merchant: null,
				},
			},
		);

		expect(data.items).toEqual([]);
		expect(receivedAuth).toBe("Bearer demo-password-1234");
		expect(receivedTypes).toEqual(["expense", "income"]);
		expect(receivedLimit).toBe("50");
	});

	it("asks the browser not to keep the answers: they are financial data", async () => {
		const fetchSpy = vi.spyOn(globalThis, "fetch");
		server.use(http.all(`${BASE_URL}/api/v1/*`, () => HttpResponse.json({})));
		const client = createApiClient({
			baseUrl: BASE_URL,
			getPassword: () => null,
			onUnauthorized: vi.fn(),
		});

		await client.request("GET", "/balances");
		await client.request("POST", "/movements", { body: {} });

		const modes = fetchSpy.mock.calls.map(([, init]) => init?.cache);
		fetchSpy.mockRestore();
		expect(modes).toEqual(["no-store", "no-store"]);
	});

	it("omits Authorization header when there is no password and returns undefined on 204", async () => {
		let receivedAuth: string | null = "unexpected";

		server.use(
			http.delete(`${BASE_URL}/api/v1/accounts/a1`, ({ request }) => {
				receivedAuth = request.headers.get("authorization");
				return new HttpResponse(null, { status: 204 });
			}),
		);

		const client = createApiClient({
			baseUrl: BASE_URL,
			getPassword: () => null,
			onUnauthorized: vi.fn(),
		});

		const result = await client.request<void>("DELETE", "/accounts/a1");
		expect(result).toBeUndefined();
		expect(receivedAuth).toBeNull();
	});

	it("converts a standard backend error into ApiError('http') with field, message, and details", async () => {
		server.use(
			http.post(`${BASE_URL}/api/v1/movements`, () =>
				HttpResponse.json(
					{
						error: {
							type: "invalid_data",
							field: "date",
							message: "No se admiten fechas futuras.",
							details: [
								{ field: "amount_cents", message: "Debe ser positivo." },
							],
						},
					},
					{ status: 422 },
				),
			),
		);

		const client = createApiClient({
			baseUrl: BASE_URL,
			getPassword: () => "demo-password-1234",
			onUnauthorized: vi.fn(),
		});

		await expect(
			client.request("POST", "/movements", { body: {} }),
		).rejects.toSatisfy((error: unknown) => {
			expect(error).toBeInstanceOf(ApiError);
			const apiError = error as ApiError;
			expect(apiError.kind).toBe("http");
			expect(apiError.status).toBe(422);
			expect(apiError.errorType).toBe("invalid_data");
			expect(apiError.field).toBe("date");
			expect(apiError.message).toBe("No se admiten fechas futuras.");
			expect(apiError.details).toEqual([
				{ field: "amount_cents", message: "Debe ser positivo." },
			]);
			return true;
		});
	});

	it("calls onUnauthorized and throws ApiError('unauthorized') on 401", async () => {
		const onUnauthorized = vi.fn();
		server.use(
			http.get(`${BASE_URL}/api/v1/balances`, () =>
				HttpResponse.json(
					{
						error: {
							type: "unauthorized",
							field: null,
							message: "Contraseña incorrecta.",
							details: [],
						},
					},
					{ status: 401 },
				),
			),
		);

		const client = createApiClient({
			baseUrl: BASE_URL,
			getPassword: () => "wrong-password",
			onUnauthorized,
		});

		await expect(client.request("GET", "/balances")).rejects.toSatisfy(
			(error: unknown) => {
				expect(error).toBeInstanceOf(ApiError);
				const apiError = error as ApiError;
				expect(apiError.kind).toBe("unauthorized");
				expect(apiError.status).toBe(401);
				expect(apiError.message).toBe("Contraseña incorrecta.");
				return true;
			},
		);
		expect(onUnauthorized).toHaveBeenCalledTimes(1);
	});

	it("throws ApiError('rate_limited') with backend message and retryAfterSeconds on 429", async () => {
		server.use(
			http.get(`${BASE_URL}/api/v1/balances`, () =>
				HttpResponse.json(
					{
						error: {
							type: "too_many_requests",
							field: null,
							message:
								"Demasiados intentos fallidos. Espera unos minutos antes de volver a intentarlo.",
							details: [],
						},
					},
					{ status: 429, headers: { "Retry-After": "900" } },
				),
			),
		);

		const client = createApiClient({
			baseUrl: BASE_URL,
			getPassword: () => "demo-password-1234",
			onUnauthorized: vi.fn(),
		});

		await expect(client.request("GET", "/balances")).rejects.toSatisfy(
			(error: unknown) => {
				expect(error).toBeInstanceOf(ApiError);
				const apiError = error as ApiError;
				expect(apiError.kind).toBe("rate_limited");
				expect(apiError.status).toBe(429);
				expect(apiError.errorType).toBe("too_many_requests");
				expect(apiError.retryAfterSeconds).toBe(900);
				expect(apiError.message).toBe(
					"Demasiados intentos fallidos. Espera unos minutos antes de volver a intentarlo.",
				);
				return true;
			},
		);
	});

	it("throws ApiError('network') when a GET fails at network level", async () => {
		server.use(
			http.get(`${BASE_URL}/api/v1/balances`, () => HttpResponse.error()),
		);

		const client = createApiClient({
			baseUrl: BASE_URL,
			getPassword: () => "demo-password-1234",
			onUnauthorized: vi.fn(),
		});

		await expect(client.request("GET", "/balances")).rejects.toSatisfy(
			(error: unknown) => {
				expect(error).toBeInstanceOf(ApiError);
				expect((error as ApiError).kind).toBe("network");
				return true;
			},
		);
	});

	it("S002 CL-9: network failure on POST throws ApiError('unknown_outcome') and sends only once", async () => {
		let attempts = 0;
		server.use(
			http.post(`${BASE_URL}/api/v1/movements`, () => {
				attempts += 1;
				return HttpResponse.error();
			}),
		);

		const client = createApiClient({
			baseUrl: BASE_URL,
			getPassword: () => "demo-password-1234",
			onUnauthorized: vi.fn(),
		});

		await expect(
			client.request("POST", "/movements", {
				body: { type: "expense", amount_cents: 2500000 },
			}),
		).rejects.toSatisfy((error: unknown) => {
			expect(error).toBeInstanceOf(ApiError);
			expect((error as ApiError).kind).toBe("unknown_outcome");
			return true;
		});
		expect(attempts).toBe(1);
	});

	it("throws ApiError('timeout') after 30 s on GET", async () => {
		vi.useFakeTimers();

		server.use(
			http.get(`${BASE_URL}/api/v1/balances`, async () => {
				await delay("infinite");
				return HttpResponse.json({});
			}),
		);

		const client = createApiClient({
			baseUrl: BASE_URL,
			getPassword: () => "demo-password-1234",
			onUnauthorized: vi.fn(),
		});

		const promise = client.request("GET", "/balances");
		const expectation = expect(promise).rejects.toSatisfy((error: unknown) => {
			expect(error).toBeInstanceOf(ApiError);
			expect((error as ApiError).kind).toBe("timeout");
			return true;
		});

		await vi.advanceTimersByTimeAsync(30_000);
		await expectation;
	});

	it("throws ApiError('unknown_outcome') after 30 s on POST", async () => {
		vi.useFakeTimers();

		server.use(
			http.post(`${BASE_URL}/api/v1/movements`, async () => {
				await delay("infinite");
				return HttpResponse.json({});
			}),
		);

		const client = createApiClient({
			baseUrl: BASE_URL,
			getPassword: () => "demo-password-1234",
			onUnauthorized: vi.fn(),
		});

		const promise = client.request("POST", "/movements", {
			body: { type: "expense", amount_cents: 100 },
		});
		const expectation = expect(promise).rejects.toSatisfy((error: unknown) => {
			expect(error).toBeInstanceOf(ApiError);
			expect((error as ApiError).kind).toBe("unknown_outcome");
			return true;
		});

		await vi.advanceTimersByTimeAsync(30_000);
		await expectation;
	});

	it("throws ApiError('unexpected') on non-standard JSON error body", async () => {
		server.use(
			http.get(`${BASE_URL}/api/v1/balances`, () =>
				HttpResponse.json({ detail: "Not found" }, { status: 404 }),
			),
		);

		const client = createApiClient({
			baseUrl: BASE_URL,
			getPassword: () => "demo-password-1234",
			onUnauthorized: vi.fn(),
		});

		await expect(client.request("GET", "/balances")).rejects.toSatisfy(
			(error: unknown) => {
				expect(error).toBeInstanceOf(ApiError);
				const apiError = error as ApiError;
				expect(apiError.kind).toBe("unexpected");
				expect(apiError.status).toBe(404);
				return true;
			},
		);
	});

	it("throws ApiError('unexpected') on non-JSON error or non-JSON success response", async () => {
		server.use(
			http.get(
				`${BASE_URL}/api/v1/balances`,
				() =>
					new HttpResponse("<html>502 Bad Gateway</html>", {
						status: 502,
						headers: { "Content-Type": "text/html" },
					}),
			),
			http.get(
				`${BASE_URL}/api/v1/health`,
				() =>
					new HttpResponse("ok", {
						status: 200,
						headers: { "Content-Type": "text/plain" },
					}),
			),
		);

		const client = createApiClient({
			baseUrl: BASE_URL,
			getPassword: () => "demo-password-1234",
			onUnauthorized: vi.fn(),
		});

		await expect(client.request("GET", "/balances")).rejects.toSatisfy(
			(error: unknown) => {
				expect(error).toBeInstanceOf(ApiError);
				const apiError = error as ApiError;
				expect(apiError.kind).toBe("unexpected");
				expect(apiError.status).toBe(502);
				return true;
			},
		);

		await expect(client.request("GET", "/health")).rejects.toSatisfy(
			(error: unknown) => {
				expect(error).toBeInstanceOf(ApiError);
				const apiError = error as ApiError;
				expect(apiError.kind).toBe("unexpected");
				expect(apiError.status).toBe(200);
				return true;
			},
		);
	});

	it.each([502, 503, 504])(
		"S002 CL-9: a %i from the proxy does not prove that nothing was saved",
		async (status) => {
			const answer = () => new HttpResponse("<html></html>", { status });
			server.use(
				http.post(`${BASE_URL}/api/v1/movements`, answer),
				http.get(`${BASE_URL}/api/v1/movements`, answer),
			);
			const client = createApiClient({
				baseUrl: BASE_URL,
				getPassword: () => "demo-password-1234",
				onUnauthorized: vi.fn(),
			});

			await expect(client.request("POST", "/movements")).rejects.toMatchObject({
				kind: "unknown_outcome",
				status,
			});
			await expect(client.request("GET", "/movements")).rejects.toMatchObject({
				kind: "unexpected",
			});
		},
	);

	it("an error explained by the core is never an unknown outcome", async () => {
		server.use(
			http.post(`${BASE_URL}/api/v1/movements`, () =>
				HttpResponse.json(
					{
						error: {
							type: "internal_error",
							field: null,
							message: "Ocurrió un error inesperado. Intenta de nuevo.",
							details: [],
						},
					},
					{ status: 500 },
				),
			),
		);
		const client = createApiClient({
			baseUrl: BASE_URL,
			getPassword: () => "demo-password-1234",
			onUnauthorized: vi.fn(),
		});

		await expect(client.request("POST", "/movements")).rejects.toMatchObject({
			kind: "http",
		});
	});
});
