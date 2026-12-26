export function normalizeSearchText(text: string): string {
	return text
		.trim()
		.replace(/\s+/g, " ")
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLowerCase();
}

export function matchesSearch(candidate: string, query: string): boolean {
	return normalizeSearchText(candidate).includes(normalizeSearchText(query));
}
