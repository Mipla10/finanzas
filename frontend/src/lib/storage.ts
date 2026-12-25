export const STORAGE_PREFIX = "finanzas.";

function fullKey(key: string): string {
	return `${STORAGE_PREFIX}${key}`;
}

export function get(key: string): string | null {
	try {
		return localStorage.getItem(fullKey(key));
	} catch {
		return null;
	}
}

export function set(key: string, value: string): void {
	try {
		localStorage.setItem(fullKey(key), value);
	} catch {
		// Ignorar errores de cuota o almacenamiento bloqueado.
	}
}

export function remove(key: string): void {
	try {
		localStorage.removeItem(fullKey(key));
	} catch {
		// Ignorar errores de almacenamiento bloqueado.
	}
}

export function clearAll(): void {
	try {
		const keysToRemove: string[] = [];
		for (let i = 0; i < localStorage.length; i++) {
			const key = localStorage.key(i);
			if (key?.startsWith(STORAGE_PREFIX)) {
				keysToRemove.push(key);
			}
		}
		for (const key of keysToRemove) {
			localStorage.removeItem(key);
		}
	} catch {
		// Ignorar errores de almacenamiento bloqueado.
	}
}
