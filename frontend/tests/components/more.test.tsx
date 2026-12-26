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
const server = setupServer(
	http.get(`${BASE_URL}/api/v1/health`, () =>
		HttpResponse.json({ status: "ok" }),
	),
	http.get(`${BASE_URL}/api/v1/balances`, () => {
		balanceRequests += 1;
		return HttpResponse.json({ total_cents: 777 });
	}),
);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	balanceRequests = 0;
	localStorage.clear();
	localStorage.setItem("finanzas.v1.password", "demo-password-1234");
	vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());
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
	it("shows only «Categorías», the version and «Cerrar sesión»", async () => {
		const { router } = await openMore();
		const main = within(screen.getByRole("main"));

		expect(main.getByRole("heading", { level: 1 })).toHaveTextContent("Más");
		expect(main.getAllByRole("link").map((x) => x.textContent)).toEqual([
			"Categorías",
		]);
		expect(main.getAllByRole("button").map((x) => x.textContent)).toEqual([
			"Cerrar sesión",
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
		// La primera carga, la prueba de la contraseña y la recarga.
		expect(balanceRequests).toBe(3);
	});
});
