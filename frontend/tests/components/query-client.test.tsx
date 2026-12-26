import {
	onlineManager,
	QueryClientProvider,
	useMutation,
	useQuery,
} from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import type { ReactNode } from "react";
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { createApiClient } from "@/api/client";
import { createQueryClient } from "@/api/queries";

const BASE_URL = "http://api.test";
const server = setupServer();
const api = createApiClient({
	baseUrl: BASE_URL,
	getPassword: () => "demo-password-1234",
	onUnauthorized: () => {},
});

let requests: number;

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	requests = 0;
});
afterEach(() => {
	server.resetHandlers();
	onlineManager.setOnline(true);
	vi.restoreAllMocks();
});
afterAll(() => server.close());

/** El núcleo de prueba responde a la petición número n con `respond(n)`. */
function serve(respond: (n: number) => Response) {
	server.use(
		http.all(`${BASE_URL}/api/v1/demo`, () => {
			requests += 1;
			return respond(requests);
		}),
	);
}

function DemoQuery({ enabled = true }: { enabled?: boolean }) {
	const query = useQuery({
		queryKey: ["demo"],
		queryFn: () => api.request<{ n: number }>("GET", "/demo"),
		enabled,
	});
	if (query.isError) {
		return <p>error</p>;
	}
	return <p>{query.data ? `respuesta ${query.data.n}` : "sin datos"}</p>;
}

function DemoMutation() {
	const mutation = useMutation({
		mutationFn: () => api.request("POST", "/demo", { body: {} }),
	});
	return (
		<button type="button" onClick={() => mutation.mutate()}>
			{mutation.status}
		</button>
	);
}

function renderWithClient(children: ReactNode) {
	const queryClient = createQueryClient();
	const wrap = (node: ReactNode) => (
		<QueryClientProvider client={queryClient}>{node}</QueryClientProvider>
	);
	const view = render(wrap(children));
	return { show: (node: ReactNode) => view.rerender(wrap(node)) };
}

function changeVisibility(state: DocumentVisibilityState) {
	vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
	act(() => {
		document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
	});
}

/** Da tiempo a que salga una petición que NO debería salir. */
async function settle() {
	await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
}

describe("query client", () => {
	it("asks again when a component with a query is mounted again", async () => {
		serve((n) => HttpResponse.json({ n }));
		const { show } = renderWithClient(<DemoQuery />);
		await screen.findByText("respuesta 1");

		show(null);
		show(<DemoQuery />);

		await screen.findByText("respuesta 2");
		expect(requests).toBe(2);
	});

	it("reloads the current screen when the app becomes visible", async () => {
		serve((n) => HttpResponse.json({ n }));
		renderWithClient(<DemoQuery />);
		await screen.findByText("respuesta 1");

		changeVisibility("hidden");
		await settle();
		expect(requests).toBe(1);

		changeVisibility("visible");
		await screen.findByText("respuesta 2");
		expect(requests).toBe(2);
	});

	it("retries a query once when the network fails", async () => {
		serve(() => HttpResponse.error());
		renderWithClient(<DemoQuery />);

		await screen.findByText("error", undefined, { timeout: 3_000 });
		expect(requests).toBe(2);
	});

	it.each([401, 422, 429, 500])(
		"does not retry a query when the server answers %i",
		async (status) => {
			serve(() =>
				HttpResponse.json(
					{
						error: {
							type: "internal",
							field: null,
							message: "Error de prueba.",
							details: [],
						},
					},
					{ status },
				),
			);
			renderWithClient(<DemoQuery />);

			await screen.findByText("error");
			expect(requests).toBe(1);
		},
	);

	it("never retries a mutation", async () => {
		serve(() => HttpResponse.error());
		renderWithClient(<DemoMutation />);
		fireEvent.click(screen.getByRole("button"));

		await screen.findByText("error");
		expect(requests).toBe(1);
	});

	it("does not keep an offline mutation waiting to send it later", async () => {
		serve(() => HttpResponse.error());
		renderWithClient(<DemoMutation />);
		onlineManager.setOnline(false);
		fireEvent.click(screen.getByRole("button"));
		await screen.findByText("error");
		const sentWhileOffline = requests;

		act(() => onlineManager.setOnline(true));
		await settle();
		expect(requests).toBe(sentWhileOffline);
	});

	it("asks nothing while enabled is false, not even on returning to the app", async () => {
		serve((n) => HttpResponse.json({ n }));
		const { show } = renderWithClient(<DemoQuery enabled={false} />);
		changeVisibility("hidden");
		changeVisibility("visible");
		await settle();
		expect(requests).toBe(0);

		show(<DemoQuery enabled />);
		await screen.findByText("respuesta 1");
	});
});
