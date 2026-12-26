import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { delay, HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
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
import { ConnectionBanner } from "@/components/Banner";
import { LoginLayer } from "@/features/login/LoginLayer";
import {
	ConnectionProvider,
	useConnection,
} from "@/session/ConnectionProvider";
import { SessionProvider, useSession } from "@/session/SessionProvider";

const BASE_URL = "http://api.test";
const FAILED = "No se pudo conectar con el servidor";
const server = setupServer();

/** Peticiones en el orden en que llegaron al núcleo de prueba. */
let calls: string[];
/** Qué responde /health; cada test lo cambia. */
let health: () => Response | Promise<Response>;
let balances: () => Response;

const awake = () => HttpResponse.json({ status: "ok" });
const asleep = async () => {
	await delay("infinite");
	return awake();
};

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	localStorage.clear();
	localStorage.setItem("finanzas.v1.password", "demo-password-1234");
	calls = [];
	health = awake;
	balances = () => HttpResponse.json({ total_cents: 777 });
	server.use(
		http.get(`${BASE_URL}/api/v1/health`, ({ request }) => {
			calls.push("health");
			expect(request.headers.get("authorization")).toBeNull();
			return health();
		}),
		http.get(`${BASE_URL}/api/v1/balances`, () => {
			calls.push("balances");
			return balances();
		}),
	);
});
afterEach(() => {
	server.resetHandlers();
	vi.useRealTimers();
	vi.restoreAllMocks();
});
afterAll(() => server.close());

function DemoForm() {
	const { api } = useSession();
	const { canSave } = useConnection();
	const query = useQuery({
		queryKey: ["balances"],
		queryFn: () => api.request<{ total_cents: number }>("GET", "/balances"),
		enabled: useQueriesEnabled(),
	});
	return (
		<div>
			<p>total: {query.data?.total_cents ?? "sin datos"}</p>
			<label>
				Nota
				<input />
			</label>
			<button type="button" disabled={!canSave}>
				Guardar
			</button>
			<button type="button" onClick={() => query.refetch()}>
				Recargar
			</button>
		</div>
	);
}

function renderApp() {
	render(
		<QueryClientProvider client={createQueryClient()}>
			<SessionProvider apiUrl={BASE_URL}>
				<ConnectionProvider apiUrl={BASE_URL}>
					<ConnectionBanner />
					<DemoForm />
					<LoginLayer />
				</ConnectionProvider>
			</SessionProvider>
		</QueryClientProvider>,
	);
}

const saveButton = () => screen.getByRole("button", { name: "Guardar" });
const count = (path: string) => calls.filter((call) => call === path).length;

function typeNote(value: string) {
	fireEvent.change(screen.getByLabelText("Nota"), { target: { value } });
}

function setOnline(online: boolean) {
	vi.spyOn(navigator, "onLine", "get").mockReturnValue(online);
	act(() => {
		window.dispatchEvent(new Event(online ? "online" : "offline"));
	});
}

function changeVisibility(state: DocumentVisibilityState) {
	vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
	act(() => {
		document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
	});
}

/**
 * Como en el navegador: sin act(), React no dibuja hasta después del evento.
 * Con act() la recarga adelantada de las consultas pasaría inadvertida.
 */
function returnToAppLikeABrowser() {
	const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
	const previous = env.IS_REACT_ACT_ENVIRONMENT;
	env.IS_REACT_ACT_ENVIRONMENT = false;
	vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
	document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
	env.IS_REACT_ACT_ENVIRONMENT = previous;
}

async function settle() {
	await act(() => delay(50));
}

describe("connection", () => {
	it("S002 CL-11: while the server wakes up it says «conectando…», blocks saving and lets me type", async () => {
		health = asleep;
		renderApp();
		await settle();

		expect(screen.getByRole("status")).toHaveTextContent(/conectando…/i);
		expect(saveButton()).toBeDisabled();
		typeNote("almuerzo");
		expect(screen.getByLabelText("Nota")).toHaveValue("almuerzo");
	});

	it("allows saving and removes the notice once the server answers", async () => {
		renderApp();

		await waitFor(() => expect(saveButton()).toBeEnabled());
		expect(screen.getByRole("status")).toBeEmptyDOMElement();
		// Espera su última petición para que no se cuele en el test siguiente.
		await screen.findByText("total: 777");
	});

	it("queries wait until the server has answered", async () => {
		let answer = () => {};
		health = () =>
			new Promise((resolve) => {
				answer = () => resolve(awake());
			});
		renderApp();
		await settle();
		expect(calls).toEqual(["health"]);

		answer();
		await screen.findByText("total: 777");
		expect(calls).toEqual(["health", "balances"]);
	});

	it("S002 CL-42: gives up at 90 s, and «Reintentar» asks again keeping what I typed", async () => {
		vi.useFakeTimers();
		health = asleep;
		renderApp();
		typeNote("almuerzo");

		await act(() => vi.advanceTimersByTimeAsync(89_000));
		expect(screen.queryByText(FAILED)).toBeNull();
		await act(() => vi.advanceTimersByTimeAsync(1_000));
		expect(screen.getByText(FAILED)).toBeInTheDocument();
		expect(saveButton()).toBeDisabled();
		expect(count("health")).toBe(1);

		vi.useRealTimers();
		health = awake;
		fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
		await waitFor(() => expect(saveButton()).toBeEnabled());
		expect(count("health")).toBe(2);
		expect(screen.queryByText(FAILED)).toBeNull();
		expect(screen.getByLabelText("Nota")).toHaveValue("almuerzo");
	});

	it("shows the failure if the server answers with an error", async () => {
		health = () => new HttpResponse("Bad Gateway", { status: 502 });
		renderApp();

		await screen.findByText(FAILED);
		expect(saveButton()).toBeDisabled();
	});

	it("S002 CL-10: losing the network shows a notice and blocks saving until it returns", async () => {
		renderApp();
		await waitFor(() => expect(saveButton()).toBeEnabled());
		typeNote("almuerzo");

		setOnline(false);
		expect(screen.getByRole("status")).toHaveTextContent("Sin conexión");
		expect(saveButton()).toBeDisabled();
		expect(screen.getByLabelText("Nota")).toHaveValue("almuerzo");

		setOnline(true);
		await waitFor(() => expect(saveButton()).toBeEnabled());
		expect(count("health")).toBe(2);
	});

	it("S002 CL-10: opening the app without internet shows the offline notice", async () => {
		vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
		health = () => HttpResponse.error();
		renderApp();

		await screen.findByText(/Sin conexión/);
		expect(saveButton()).toBeDisabled();
	});

	it("wakes the server again if the network returns while an old attempt hangs", async () => {
		health = asleep;
		renderApp();
		await settle();
		setOnline(false);
		health = awake;
		setOnline(true);

		await waitFor(() => expect(saveButton()).toBeEnabled());
		expect(count("health")).toBe(2);
	});

	it("S002 CL-44: returning to the app wakes the server first and then reloads the data once", async () => {
		renderApp();
		await screen.findByText("total: 777");
		calls = [];
		balances = () => HttpResponse.json({ total_cents: 888 });
		let answer = () => {};
		health = () =>
			new Promise((resolve) => {
				answer = () => resolve(awake());
			});

		changeVisibility("hidden");
		await settle();
		expect(calls).toEqual([]);

		returnToAppLikeABrowser();
		await waitFor(() => expect(saveButton()).toBeDisabled());
		await settle();
		expect(calls).toEqual(["health"]);

		answer();
		await screen.findByText("total: 888");
		await settle();
		expect(calls).toEqual(["health", "balances"]);
		expect(saveButton()).toBeEnabled();
	});

	it("never wakes the server twice at the same time", async () => {
		health = asleep;
		renderApp();
		await settle();
		changeVisibility("visible");
		changeVisibility("visible");
		await settle();

		expect(count("health")).toBe(1);
	});

	it("treats a query that fails by network as offline, with a way to retry", async () => {
		renderApp();
		await screen.findByText("total: 777");
		balances = () => HttpResponse.error();
		fireEvent.click(screen.getByRole("button", { name: "Recargar" }));

		await screen.findByText(/Sin conexión/, undefined, { timeout: 3_000 });
		expect(saveButton()).toBeDisabled();

		balances = () => HttpResponse.json({ total_cents: 999 });
		fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
		await screen.findByText("total: 999");
		expect(saveButton()).toBeEnabled();
	});

	it("S002 CL-11: «Entrar» says «conectando…» and stays disabled, but the password can be typed", async () => {
		localStorage.clear();
		let answer = () => {};
		health = () =>
			new Promise((resolve) => {
				answer = () => resolve(awake());
			});
		renderApp();
		await settle();

		expect(screen.getByRole("button", { name: "conectando…" })).toBeDisabled();
		const field = screen.getByLabelText("Contraseña");
		fireEvent.change(field, { target: { value: "demo-password-1234" } });
		const form = field.closest("form");
		if (!form) {
			throw new Error("El campo debe estar dentro de un formulario.");
		}
		fireEvent.submit(form);
		await settle();
		expect(calls).toEqual(["health"]);

		answer();
		expect(await screen.findByRole("button", { name: "Entrar" })).toBeEnabled();
		expect(field).toHaveValue("demo-password-1234");
	});

	it("offers «Reintentar» inside the login when the server does not answer", async () => {
		localStorage.clear();
		health = () => HttpResponse.error();
		renderApp();

		await screen.findByText(FAILED, { selector: "[role=dialog] *" });
		expect(screen.getByRole("button", { name: "Entrar" })).toBeDisabled();
		health = awake;
		fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
		await waitFor(() =>
			expect(screen.getByRole("button", { name: "Entrar" })).toBeEnabled(),
		);
	});
});
