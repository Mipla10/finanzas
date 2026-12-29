import { type FormEvent, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useNavigate, useOutletContext } from "react-router";
import { ApiError } from "@/api/errors";
import { useAccounts, useReloadAccountData } from "@/api/queries";
import type {
	AccountCreate,
	AccountOut,
	AccountType,
	AccountUpdate,
} from "@/api/types";
import { useSendOnce } from "@/api/useSendOnce";
import { ActionDialog } from "@/components/ActionDialog";
import type { ShellContext } from "@/components/AppShell";
import { FieldError, showFirstError } from "@/components/FieldError";
import { NameField, readName } from "@/components/NameField";
import { SaveError } from "@/components/SaveError";
import { TrackedForm } from "@/components/TrackedForm";
import { Button } from "@/components/ui/button";
import { ACCOUNT_TYPE_LABELS } from "@/features/accounts/accountTypes";
import { AmountInput } from "@/features/register/AmountInput";
import { DateChips } from "@/features/register/DateChips";
import { OptionField, OptionGrid } from "@/features/register/OptionField";
import { todayBogota } from "@/lib/dates";
import { ADMIN_MESSAGES } from "@/lib/messages";
import { parseAmount } from "@/lib/money";
import { useConnection } from "@/session/ConnectionProvider";
import { useSession } from "@/session/SessionProvider";

const NAME_MAX_LENGTH = 60;
const TYPES: readonly AccountType[] = [
	"bank",
	"pocket",
	"digital_wallet",
	"cash",
];

/** Campos del núcleo que tienen un lugar propio en el formulario (plan §4.2). */
const FORM_FIELDS = [
	"name",
	"parent_id",
	"initial_balance_cents",
	"start_date",
] as const;

/** Pantalla para crear una cuenta. */
export function AccountForm() {
	const { api } = useSession();
	const { status, canSave } = useConnection();
	const { onNotice } = useOutletContext<ShellContext>();
	const navigate = useNavigate();
	const reloadAccountData = useReloadAccountData();
	const accounts = useAccounts(true);
	const formRef = useRef<HTMLFormElement>(null);
	const [today] = useState(() => todayBogota());
	const [type, setType] = useState<AccountType>("bank");
	const [bankId, setBankId] = useState<string | null>(null);
	const [balance, setBalance] = useState("");
	const [startDate, setStartDate] = useState(today);
	const [wasAttempted, setWasAttempted] = useState(false);
	const [hasName, setHasName] = useState(false);
	const { submit, reset, error, isSending } = useSendOnce({
		send: (body: AccountCreate) =>
			api.request<AccountOut>("POST", "/accounts", { body }),
		onSuccess: ({ name }) => {
			reloadAccountData();
			onNotice({ message: `Cuenta creada: ${name}` });
		},
		onUnknown: reloadAccountData,
	});
	// El rechazo sale arriba, y el botón está abajo.
	useEffect(() => {
		if (error) {
			showFirstError(formRef.current);
		}
	}, [error]);
	const isBankMissing = type === "pocket" && bankId === null;

	function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!canSave || isSending) {
			return;
		}
		const name = readName(new FormData(event.currentTarget));
		const parsed = parseAmount(balance, { isBalance: true });
		if (!name || !parsed.ok || isBankMissing) {
			flushSync(() => {
				setHasName(name !== "");
				setWasAttempted(true);
			});
			showFirstError(formRef.current);
			return;
		}
		submit(
			{
				name,
				type,
				parent_id: type === "pocket" ? bankId : null,
				initial_balance_cents: parsed.cents,
				start_date: startDate,
			},
			() => navigate("/cuentas", { replace: true }),
		);
	}

	const rejection = error instanceof ApiError ? error : null;
	const rejectedField = FORM_FIELDS.find(
		(field) => rejection?.kind === "http" && field === rejection.field,
	);
	const errorOf = (field: (typeof FORM_FIELDS)[number]) =>
		field === rejectedField ? rejection?.message : undefined;

	// Con la contraseña vencida ya aparece el login encima.
	const formError =
		rejectedField || rejection?.kind === "unauthorized" ? null : error;

	let buttonLabel = "Crear cuenta";
	if (isSending) {
		buttonLabel = "Creando…";
	} else if (status === "connecting") {
		buttonLabel = "conectando…";
	}

	return (
		<div className="flex flex-col gap-4">
			<h1 className="text-2xl font-semibold">Nueva cuenta</h1>
			<TrackedForm
				ref={formRef}
				className="flex flex-col gap-6"
				onSubmit={handleSubmit}
				onChange={(event) => {
					setHasName(readName(new FormData(event.currentTarget)) !== "");
					if (error && rejection?.kind !== "unknown_outcome") {
						reset();
					}
				}}
				noValidate
			>
				{formError && rejection?.kind === "http" && (
					<FieldError message={formError.message} />
				)}
				<NameField
					maxLength={NAME_MAX_LENGTH}
					error={
						errorOf("name") ??
						(wasAttempted && !hasName
							? ADMIN_MESSAGES.name_required
							: undefined)
					}
				/>
				<fieldset className="min-w-0">
					<legend className="mb-2 text-sm font-medium">Tipo</legend>
					<OptionGrid
						options={TYPES.map((id) => ({
							id,
							label: ACCOUNT_TYPE_LABELS[id],
						}))}
						value={type}
						onChange={(id) => setType(id as AccountType)}
					/>
				</fieldset>
				{type === "pocket" && (
					<OptionField
						legend="Banco del bolsillo"
						noun="cuentas"
						query={accounts}
						error={
							errorOf("parent_id") ??
							(wasAttempted && isBankMissing
								? ADMIN_MESSAGES.bank_required
								: undefined)
						}
					>
						{({ items }) => {
							const banks = items.filter(
								(account) => account.type === "bank" && !account.archived,
							);
							return banks.length > 0 ? (
								<OptionGrid
									options={banks.map(({ id, name }) => ({ id, label: name }))}
									value={bankId}
									onChange={setBankId}
								/>
							) : (
								<p className="text-sm text-muted-foreground">
									Un bolsillo vive dentro de un banco: crea primero el banco.
								</p>
							);
						}}
					</OptionField>
				)}
				<AmountInput
					label="Saldo inicial"
					value={balance}
					onChange={setBalance}
					isBalance
					isRequired={wasAttempted}
					error={errorOf("initial_balance_cents")}
				/>
				<DateChips
					legend="Fecha de inicio"
					today={today}
					value={startDate}
					onChange={setStartDate}
					error={errorOf("start_date")}
				/>
				<p className="text-sm text-muted-foreground">
					El saldo inicial es lo que había al comenzar ese día. Después no se
					puede cambiar ninguno de los dos.
				</p>
				{formError && rejection?.kind !== "http" && (
					<SaveError error={formError} review="accounts" />
				)}
				<Button type="submit" size="lg" disabled={!canSave || isSending}>
					{buttonLabel}
				</Button>
			</TrackedForm>
		</div>
	);
}

/** Botón «Renombrar». Es lo único que se puede editar de una cuenta. */
export function RenameAccount({ account }: { account: AccountOut }) {
	const { api } = useSession();
	const reloadAccountData = useReloadAccountData();
	return (
		<ActionDialog
			trigger="Renombrar"
			title={`Renombrar «${account.name}»`}
			confirmLabel="Guardar"
			busyLabel="Guardando…"
			review="accounts"
			field="name"
			validate={(fields) =>
				readName(fields) ? null : ADMIN_MESSAGES.name_required
			}
			send={(fields) => {
				const body: AccountUpdate = { name: readName(fields) };
				return api.request<AccountOut>("PATCH", `/accounts/${account.id}`, {
					body,
				});
			}}
			onSuccess={reloadAccountData}
			onUnknown={reloadAccountData}
		>
			{(nameError) => (
				<NameField
					maxLength={NAME_MAX_LENGTH}
					defaultValue={account.name}
					error={nameError}
				/>
			)}
		</ActionDialog>
	);
}
