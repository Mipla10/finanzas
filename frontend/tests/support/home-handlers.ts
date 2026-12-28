import { HttpResponse, http } from "msw";

/** Lo que Inicio pide al abrirse, para las pruebas que no tratan de Inicio. */
export function homeHandlers(baseUrl: string) {
	return [
		http.get(`${baseUrl}/api/v1/balances`, () =>
			HttpResponse.json({ accounts: [], groups: [], total_cents: 0 }),
		),
		http.get(`${baseUrl}/api/v1/movements`, () =>
			HttpResponse.json({
				items: [],
				totals: {
					income_cents: 0,
					yield_cents: 0,
					expense_cents: 0,
					net_cents: 0,
				},
				page: { limit: 10, offset: 0, total_items: 0 },
			}),
		),
	];
}
