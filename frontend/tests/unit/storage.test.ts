import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearAll, get, remove, STORAGE_PREFIX, set } from "@/lib/storage";

beforeEach(() => {
	localStorage.clear();
	vi.restoreAllMocks();
});

describe("storage", () => {
	it("sets, gets, and removes keys under the finanzas prefix", () => {
		expect(STORAGE_PREFIX).toBe("finanzas.");
		expect(get("v1.password")).toBeNull();

		set("v1.password", "demo-secret");
		expect(localStorage.getItem("finanzas.v1.password")).toBe("demo-secret");
		expect(get("v1.password")).toBe("demo-secret");

		remove("v1.password");
		expect(get("v1.password")).toBeNull();
	});

	it("clearAll removes every finanzas.* key and leaves other keys intact", () => {
		set("v1.password", "demo-secret");
		set("v1.lastAccounts", '{"expense":"a"}');
		localStorage.setItem("finanzas.legacy", "old");
		localStorage.setItem("other.app.key", "keep-me");

		clearAll();

		expect(localStorage.getItem("finanzas.v1.password")).toBeNull();
		expect(localStorage.getItem("finanzas.v1.lastAccounts")).toBeNull();
		expect(localStorage.getItem("finanzas.legacy")).toBeNull();
		expect(localStorage.getItem("other.app.key")).toBe("keep-me");
	});

	it("does not throw if localStorage methods fail", () => {
		const boom = () => {
			throw new DOMException("Blocked", "SecurityError");
		};
		vi.spyOn(Storage.prototype, "getItem").mockImplementation(boom);
		vi.spyOn(Storage.prototype, "setItem").mockImplementation(boom);
		vi.spyOn(Storage.prototype, "removeItem").mockImplementation(boom);
		vi.spyOn(Storage.prototype, "key").mockImplementation(boom);

		expect(get("v1.password")).toBeNull();
		expect(() => set("v1.password", "demo")).not.toThrow();
		expect(() => remove("v1.password")).not.toThrow();
		expect(() => clearAll()).not.toThrow();
	});

	it("skips null key entries returned while clearing", () => {
		localStorage.setItem("finanzas.v1.password", "demo");
		const originalKey = Storage.prototype.key.bind(localStorage);
		vi.spyOn(Storage.prototype, "key").mockImplementation((index: number) =>
			index === 0 ? null : originalKey(index),
		);

		expect(() => clearAll()).not.toThrow();
	});
});
