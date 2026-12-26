import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
} from "vitest";
import { createQueryClient } from "@/api/queries";
import { LoginLayer } from "@/features/login/LoginLayer";
import { SessionProvider, useSession } from "@/session/SessionProvider";

const BASE_URL = "http://api.test";
const PASSWORD_KEY = "finanzas.v1.password";
const GOOD = "demo-password-1234";
const THROTTLED =
	"Demasiados intentos fallidos. Espera unos minutos antes de volver a intentarlo.";

const server = setupServer();
let validPassword: string;
let received: (string | null)[];

function errorResponse(status: number, type: string, message: string) {
	return HttpResponse.json(
		{ error: { type, field: null, message, details: [] } },
		{ status },
	);
}

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
	localStorage.clear();
	validPassword = GOOD;
	received = [];
	server.use(
		http.get(`${BASE_URL}/api/v1/balances`, ({ request }) => {
			const header = request.headers.get("authorization");
			received.push(header);
			return header === `Bearer ${validPassword}`
				? HttpResponse.json({ accounts: [], groups: [], total_cents: 777 })
				: errorResponse(401, "unauthorized", "Mensaje del núcleo.");
		}),
	);
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

/** Pantalla de prueba: un dato del núcleo y un campo a medio escribir. */
function DemoScreen() {
	const { api, isActive } = useSession();
	const query = useQuery({
		queryKey: ["balances"],
		queryFn: () => api.request<{ total_cents: number }>("GET", "/balances"),
		enabled: isActive,
	});
	return (
		<div>
			<p>total: {query.data?.total_cents ?? "sin datos"}</p>
			<label>
				Nota
				<input />
			</label>
			<button type="button" onClick={() => query.refetch()}>
				Recargar
			</button>
		</div>
	);
}

function SlowButton({ onSend }: { onSend: (r: Promise<unknown>) => void }) {
	const { api } = useSession();
	return (
		<button
			type="button"
			onClick={() => onSend(api.request("GET", "/slow").catch(() => "falló"))}
		>
			Lenta
		</button>
	);
}

function renderApp() {
	return render(
		<QueryClientProvider client={createQueryClient()}>
			<SessionProvider apiUrl={BASE_URL}>
				<DemoScreen />
				<LoginLayer />
			</SessionProvider>
		</QueryClientProvider>,
	);
}

function submit(password: string) {
	fireEvent.change(screen.getByLabelText("Contraseña"), {
		target: { value: password },
	});
	fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
}

async function expectLoginHidden() {
	await waitFor(() =>
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
	);
}

describe("login layer", () => {
	it("covers the app and asks the server nothing while there is no password", async () => {
		renderApp();

		expect(screen.getByRole("dialog")).toBeInTheDocument();
		expect(screen.getByLabelText("Contraseña")).toHaveFocus();
		expect(screen.getByText("total: sin datos")).toBeInTheDocument();
		// Lo de abajo queda fuera del alcance de lectores de pantalla y teclado.
		expect(screen.queryByRole("button", { name: "Recargar" })).toBeNull();

		fireEvent.keyDown(document.activeElement ?? document.body, {
			key: "Escape",
		});
		expect(screen.getByRole("dialog")).toBeInTheDocument();
		await delay(50);
		expect(received).toEqual([]);
	});

	it("remembers a correct password, hides the layer and loads the data", async () => {
		renderApp();
		submit(GOOD);

		await expectLoginHidden();
		await screen.findByText("total: 777");
		expect(localStorage.getItem(PASSWORD_KEY)).toBe(GOOD);
	});

	it("does not ask again when there is a remembered password", async () => {
		localStorage.setItem(PASSWORD_KEY, GOOD);
		renderApp();

		expect(screen.queryByRole("dialog")).toBeNull();
		await screen.findByText("total: 777");
	});

	it("says only «Contraseña incorrecta.» on 401 and allows another try", async () => {
		renderApp();
		submit("wrong-password-1");

		expect((await screen.findByRole("alert")).textContent).toBe(
			"Contraseña incorrecta.",
		);
		expect(localStorage.getItem(PASSWORD_KEY)).toBeNull();
		expect(received).toHaveLength(1);

		submit(GOOD);
		await expectLoginHidden();
	});

	it.each(["contraseña-larga", "clave-canción-1", "con espacios 123", " "])(
		"S002 CL-33: rejects «%s» without sending anything",
		async (password) => {
			renderApp();
			submit(password);

			expect(await screen.findByRole("alert")).toHaveTextContent(
				"La contraseña de la app solo usa letras sin tildes, números y símbolos, sin espacios.",
			);
			await delay(50);
			expect(received).toEqual([]);
		},
	);

	it("asks for a password when the field is empty, without sending anything", async () => {
		renderApp();
		submit("");

		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Escribe la contraseña.",
		);
		expect(received).toEqual([]);
	});

	it("S002 CL-34: shows the server message on 429 and asks to wait", async () => {
		server.use(
			http.get(`${BASE_URL}/api/v1/balances`, () =>
				errorResponse(429, "too_many_requests", THROTTLED),
			),
		);
		renderApp();
		submit(GOOD);

		expect((await screen.findByRole("alert")).textContent).toBe(THROTTLED);
		expect(localStorage.getItem(PASSWORD_KEY)).toBeNull();
	});

	it("explains a connection failure and keeps the typed password", async () => {
		server.use(
			http.get(`${BASE_URL}/api/v1/balances`, () => HttpResponse.error()),
		);
		renderApp();
		submit(GOOD);

		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Revisa tu conexión",
		);
		expect(screen.getByLabelText("Contraseña")).toHaveValue(GOOD);
	});

	it("sends a double tap only once", async () => {
		renderApp();
		fireEvent.change(screen.getByLabelText("Contraseña"), {
			target: { value: "wrong-password-1" },
		});
		const form = screen.getByLabelText("Contraseña").closest("form");
		if (!form) {
			throw new Error("El campo debe estar dentro de un formulario.");
		}
		fireEvent.submit(form);
		fireEvent.submit(form);

		await screen.findByRole("alert");
		expect(received).toHaveLength(1);
	});

	it("S002 CL-25: a 401 forgets the password but keeps what was being typed", async () => {
		localStorage.setItem(PASSWORD_KEY, GOOD);
		renderApp();
		await screen.findByText("total: 777");
		fireEvent.change(screen.getByLabelText("Nota"), {
			target: { value: "almuerzo a medias" },
		});

		validPassword = "new-password-5678";
		fireEvent.click(screen.getByRole("button", { name: "Recargar" }));
		await screen.findByRole("dialog");
		expect(localStorage.getItem(PASSWORD_KEY)).toBeNull();

		submit(validPassword);
		await expectLoginHidden();
		expect(screen.getByLabelText("Nota")).toHaveValue("almuerzo a medias");
		await waitFor(() =>
			expect(received.at(-1)).toBe("Bearer new-password-5678"),
		);
	});

	it("ignores a late 401 that belongs to an old password", async () => {
		localStorage.setItem(PASSWORD_KEY, "old-password-0000");
		let answerOld = () => {};
		const oldAnswer = new Promise<void>((resolve) => {
			answerOld = resolve;
		});
		server.use(
			http.get(`${BASE_URL}/api/v1/slow`, async () => {
				await oldAnswer;
				return errorResponse(401, "unauthorized", "Mensaje del núcleo.");
			}),
		);
		let slowRequest: Promise<unknown> = Promise.resolve();
		render(
			<QueryClientProvider client={createQueryClient()}>
				<SessionProvider apiUrl={BASE_URL}>
					<SlowButton
						onSend={(request) => {
							slowRequest = request;
						}}
					/>
					<DemoScreen />
					<LoginLayer />
				</SessionProvider>
			</QueryClientProvider>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Lenta" }));
		await screen.findByRole("dialog");
		submit(GOOD);
		await expectLoginHidden();

		answerOld();
		expect(await slowRequest).toBe("falló");
		await delay(20);
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(localStorage.getItem(PASSWORD_KEY)).toBe(GOOD);
	});
});
