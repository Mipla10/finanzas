import { type FormEvent, useRef, useState } from "react";
import { ApiError } from "@/api/errors";
import { TopBanner } from "@/components/Banner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LOGIN_MESSAGES } from "@/lib/messages";
import { useConnection } from "@/session/ConnectionProvider";
import { useSession } from "@/session/SessionProvider";

/** ASCII imprimible sin espacios: lo mismo que exige el núcleo en APP_PASSWORD. */
const ALLOWED_PASSWORD = /^[!-~]+$/;

function describeError(error: unknown): string {
	if (!(error instanceof ApiError)) {
		return LOGIN_MESSAGES.unexpected;
	}
	return error.kind === "unauthorized"
		? LOGIN_MESSAGES.wrong_password
		: error.message;
}

/** Tapa la app sin desmontarla: lo que se estaba escribiendo sigue debajo. */
export function LoginLayer() {
	const { isActive } = useSession();
	return (
		<Dialog open={!isActive}>
			<DialogContent
				showCloseButton={false}
				className="inset-0 z-[60] flex h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col items-center justify-center overflow-y-auto rounded-none border-0 bg-background text-foreground"
			>
				<TopBanner />
				<LoginForm />
			</DialogContent>
		</Dialog>
	);
}

function LoginForm() {
	const { login } = useSession();
	const { status, canSave } = useConnection();
	const [password, setPassword] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [isSending, setIsSending] = useState(false);
	// Frena un segundo toque que llegue antes de que React desactive el botón.
	const sending = useRef(false);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		if (sending.current || !canSave) {
			return;
		}
		if (password === "") {
			setError(LOGIN_MESSAGES.empty);
			return;
		}
		if (!ALLOWED_PASSWORD.test(password)) {
			setError(LOGIN_MESSAGES.invalid_characters);
			return;
		}
		sending.current = true;
		setIsSending(true);
		setError(null);
		try {
			await login(password);
		} catch (cause) {
			setError(describeError(cause));
		} finally {
			sending.current = false;
			setIsSending(false);
		}
	}

	let buttonLabel = "Entrar";
	if (isSending) {
		buttonLabel = "Entrando…";
	} else if (status === "connecting") {
		buttonLabel = "conectando…";
	}

	return (
		<form
			onSubmit={handleSubmit}
			className="relative flex w-full max-w-sm flex-col gap-4"
			noValidate
		>
			<DialogTitle className="text-2xl">Finanzas</DialogTitle>
			<DialogDescription>
				Escribe la contraseña de la app para entrar.
			</DialogDescription>
			{/* Los gestores de contraseñas esperan usuario y contraseña juntos. Este
			    no se envía al núcleo. Con `hidden` o `display: none` lo ignorarían. */}
			<input
				type="text"
				name="username"
				autoComplete="username"
				value="finanzas"
				readOnly
				tabIndex={-1}
				aria-hidden="true"
				className="sr-only"
			/>
			<div className="flex flex-col gap-2">
				<Label htmlFor="login-password">Contraseña</Label>
				<Input
					id="login-password"
					name="password"
					type="password"
					autoComplete="current-password"
					value={password}
					onChange={(event) => {
						setPassword(event.target.value);
						setError(null);
					}}
					aria-invalid={error !== null}
					aria-describedby={error ? "login-error" : undefined}
				/>
				{error && (
					<p id="login-error" role="alert" className="text-sm text-destructive">
						{error}
					</p>
				)}
			</div>
			<Button type="submit" disabled={isSending || !canSave}>
				{buttonLabel}
			</Button>
		</form>
	);
}
