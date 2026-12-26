import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Toast } from "@/components/Toast";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("toast", () => {
	it("announces the message without taking the focus", () => {
		const { container } = render(
			<Toast notice={{ message: "Gasto guardado" }} onClose={() => {}} />,
		);

		expect(screen.getByText("Gasto guardado")).toBeVisible();
		expect(container.querySelector("[aria-live=polite]")).toHaveTextContent(
			"Gasto guardado",
		);
		expect(document.body).toHaveFocus();
	});

	it("keeps its live region when there is nothing to say", () => {
		const { container } = render(<Toast notice={null} onClose={() => {}} />);

		expect(container.querySelector("[aria-live=polite]")).toBeEmptyDOMElement();
	});

	it("goes away by itself after four seconds", () => {
		const onClose = vi.fn();
		render(<Toast notice={{ message: "Gasto guardado" }} onClose={onClose} />);

		pass(3900);
		expect(onClose).not.toHaveBeenCalled();
		pass(200);
		expect(onClose).toHaveBeenCalledOnce();
	});

	it("stays longer if there is something to read calmly", () => {
		const onClose = vi.fn();
		render(
			<Toast
				notice={{ message: "Gasto guardado", details: ["Saldo negativo."] }}
				onClose={onClose}
			/>,
		);

		pass(9900);
		expect(onClose).not.toHaveBeenCalled();
		pass(200);
		expect(onClose).toHaveBeenCalledOnce();
	});

	it("can be closed by hand", () => {
		const onClose = vi.fn();
		render(<Toast notice={{ message: "Gasto guardado" }} onClose={onClose} />);
		fireEvent.click(screen.getByRole("button", { name: "Cerrar aviso" }));

		expect(onClose).toHaveBeenCalledOnce();
	});
});
