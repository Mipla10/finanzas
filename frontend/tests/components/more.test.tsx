import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { createMemoryRouter, RouterProvider } from "react-router";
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
import { createQueryClient, useQueriesEnabled } from "@/api/queries";
import { routes } from "@/app/routes";
import { LoginLayer } from "@/features/login/LoginLayer";
import { ConnectionProvider } from "@/session/ConnectionProvider";
import { SessionProvider, useSession } from "@/session/SessionProvider";
import { version } from "../../package.json";

const BASE_URL = "http://api.test";
let balanceRequests: number;
/** Lo que se le pidió cerrar al núcleo. */
let closed: string[];
const noContent = () => new HttpResponse(null, { status: 204 });
const server = setupServer(
	http.get(`${BASE_URL}/api/v1/health`, () =>
		HttpResponse.json({ status: "ok" }),
	),
	http.get(`${BASE_URL}/api/v1/balances`, () => {
		balanceRequests += 1;
		return HttpResponse.json({ total_cents: 777 });
	}),
	http.post(`${BASE_URL}/api/v1/session`, noContent),
	http.delete(`${BASE_URL}/api/v1/session`, () => {
		closed.push("session");
		return noContent();
	}),
	http.delete(`${BASE_URL}/api/v1/sessions`, () => {
		closed.push("sessions");
		return noContent();
	}),
);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	balanceRequests = 0;
	closed = [];
	localStorage.clear();
	localStorage.setItem("finanzas.v1.hasSession", "1");
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
	server.resetHandlers();
	vi.restoreAllMocks();
});
afterAll(() => server.close());

/** Un dato que sigue montado debajo del login al cerrar sesión. */
function MountedBalance() {
	const { api } = useSession();
	const query = useQuery({
		queryKey: ["balances"],
		queryFn: () => api.request<{ total_cents: number }>("GET", "/balances"),
		enabled: useQueriesEnabled(),
	});
	return <p>total: {query.data?.total_cents ?? "sin datos"}</p>;
}

async function openMore() {
	const queryClient = createQueryClient();
	const router = createMemoryRouter(routes, { initialEntries: ["/mas"] });
	render(
		<QueryClientProvider client={queryClient}>
			<SessionProvider apiUrl={BASE_URL}>
				<ConnectionProvider apiUrl={BASE_URL}>
					<RouterProvider router={router} />
					<MountedBalance />
					<LoginLayer />
				</ConnectionProvider>
			</SessionProvider>
		</QueryClientProvider>,
	);
	await screen.findByText("total: 777");
	return { queryClient, router };
}

describe("more screen", () => {
	it("shows only «Categorías», the version and the two ways to sign out", async () => {
		const { router } = await openMore();
		const main = within(screen.getByRole("main"));

		expect(main.getByRole("heading", { level: 1 })).toHaveTextContent("Más");
		expect(main.getAllByRole("link").map((x) => x.textContent)).toEqual([
			"Categorías",
		]);
		expect(main.getAllByRole("button").map((x) => x.textContent)).toEqual([
			"Cerrar sesión",
			"Cerrar todas las sesiones",
		]);
		expect(main.getByText(`Versión ${version}`)).toBeInTheDocument();

		fireEvent.click(main.getByRole("link", { name: "Categorías" }));
		await screen.findByRole("heading", { level: 1, name: "Categorías" });
		expect(router.state.location.pathname).toBe("/mas/categorias");
	});

	it("S002 CL-26: signing out erases my data from the device and asks for the password", async () => {
		localStorage.setItem("finanzas.v1.lastAccounts", '{"expense":"a1"}');
		localStorage.setItem("otra.app", "no es mía");
		const { queryClient } = await openMore();
		queryClient.setQueryData(["merchants"], { items: [{ merchant: "demo" }] });

		fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));

		await screen.findByRole("dialog");
		expect(closed).toEqual(["session"]);
		expect(screen.getByLabelText("Contraseña")).toHaveValue("");
		expect(Object.keys(localStorage)).toEqual(["otra.app"]);
		const cached = queryClient.getQueryCache().getAll();
		expect(cached.filter((q) => q.state.data !== undefined)).toEqual([]);
		// Tampoco queda a la vista lo que ya estaba en pantalla.
		expect(screen.getByText("total: sin datos")).toBeInTheDocument();
		expect(balanceRequests).toBe(1);
	});

	it("loads fresh data when entering again", async () => {
		await openMore();
		fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));

		fireEvent.change(await screen.findByLabelText("Contraseña"), {
			target: { value: "demo-password-1234" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Entrar" }));

		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		await screen.findByText("total: 777");
		// La primera carga y la recarga.
		expect(balanceRequests).toBe(2);
	});

	it.each([
		["the network fails", () => HttpResponse.error()],
		["the server fails", () => HttpResponse.json({}, { status: 500 })],
	])("RF-2: if %s, says so and does not sign out", async (_, answer) => {
		server.use(http.delete(`${BASE_URL}/api/v1/session`, answer));
		localStorage.setItem("finanzas.v1.lastAccounts", '{"expense":"a1"}');
		await openMore();

		fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));

		expect(await screen.findByRole("alert")).toHaveTextContent(
			"No pudimos confirmar que la sesión se cerró. Revisa tu conexión e inténtalo de nuevo.",
		);
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(screen.getByText("total: 777")).toBeInTheDocument();
		expect(Object.keys(localStorage).sort()).toEqual([
			"finanzas.v1.hasSession",
			"finanzas.v1.lastAccounts",
		]);

		// Al reintentar, el aviso se va y la sesión se cierra.
		server.resetHandlers();
		fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
		await screen.findByRole("dialog");
		expect(localStorage).toHaveLength(0);
	});

	it("signs out if the server had already closed this session", async () => {
		server.use(
			http.delete(`${BASE_URL}/api/v1/session`, () =>
				HttpResponse.json({}, { status: 401 }),
			),
		);
		localStorage.setItem("finanzas.v1.lastAccounts", '{"expense":"a1"}');
		await openMore();

		fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));

		await screen.findByRole("dialog", { name: "Finanzas" });
		await waitFor(() => expect(localStorage).toHaveLength(0));
	});

	it("sends a double tap on «Cerrar sesión» only once", async () => {
		await openMore();
		const button = screen.getByRole("button", { name: "Cerrar sesión" });
		fireEvent.click(button);
		fireEvent.click(button);

		await screen.findByRole("dialog", { name: "Finanzas" });
		expect(closed).toEqual(["session"]);
	});
});

describe("closing every session (RF-2)", () => {
	async function ask() {
		await openMore();
		fireEvent.click(
			screen.getByRole("button", { name: "Cerrar todas las sesiones" }),
		);
		return within(
			await screen.findByRole("dialog", {
				name: "¿Cerrar todas las sesiones?",
			}),
		);
	}

	it("asks first, and cancelling closes nothing", async () => {
		const dialog = await ask();
		expect(dialog.getByText(/incluido este/)).toBeInTheDocument();

		fireEvent.click(dialog.getByRole("button", { name: "Cancelar" }));

		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(closed).toEqual([]);
	});

	it("S002 CL-51: closes all of them and asks for the password here too", async () => {
		const dialog = await ask();
		fireEvent.click(dialog.getByRole("button", { name: "Cerrar todas" }));

		await screen.findByRole("dialog", { name: "Finanzas" });
		expect(closed).toEqual(["sessions"]);
		expect(localStorage).toHaveLength(0);
	});

	it("if the server does not confirm, says so and signs nobody out", async () => {
		server.use(
			http.delete(`${BASE_URL}/api/v1/sessions`, () => HttpResponse.error()),
		);
		const dialog = await ask();
		fireEvent.click(dialog.getByRole("button", { name: "Cerrar todas" }));

		expect(await dialog.findByRole("alert")).toHaveTextContent(
			"No pudimos confirmar que las sesiones se cerraron.",
		);
		expect(localStorage.getItem("finanzas.v1.hasSession")).toBe("1");
	});

	it("a 401 does not pass for closed: the other devices are still in", async () => {
		server.use(
			http.delete(`${BASE_URL}/api/v1/sessions`, () =>
				HttpResponse.json({}, { status: 401 }),
			),
		);
		localStorage.setItem("finanzas.v1.lastAccounts", '{"expense":"a1"}');
		const dialog = await ask();
		fireEvent.click(dialog.getByRole("button", { name: "Cerrar todas" }));

		// Pide la contraseña y, debajo, la pregunta sigue abierta para repetirla.
		await screen.findByRole("dialog", { name: "Finanzas" });
		expect(screen.getByText("¿Cerrar todas las sesiones?")).toBeInTheDocument();
		expect(localStorage.getItem("finanzas.v1.lastAccounts")).not.toBeNull();
	});
});
