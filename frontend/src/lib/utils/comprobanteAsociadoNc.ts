const FACTURA_POR_NC: Record<string, string> = {
	NCA: 'FCA',
	NCB: 'FCB',
	NCC: 'FCC'
};

const ALIAS_COMPROBANTE: Record<string, string> = {
	A: 'FCA',
	B: 'FCB',
	C: 'FCC',
	F: 'PRF'
};

export function normalizarTipoComprobante(tipo?: string | null): string {
	const upper = String(tipo || '').trim().toUpperCase();
	if (!upper) return '';
	return ALIAS_COMPROBANTE[upper] || upper;
}

/** Factura exigida para NCA, NCB y NCC. Null cuando la nota acepta cualquier comprobante (NCF). */
export function facturaEsperadaPorNc(documentoTipo?: string | null): string | null {
	const tipo = String(documentoTipo || '').trim().toUpperCase();
	return FACTURA_POR_NC[tipo] ?? null;
}

export function comprobantePermitidoParaNc(
	documentoTipo?: string | null,
	tipoComprobante?: string | null
): boolean {
	const esperada = facturaEsperadaPorNc(documentoTipo);
	if (!esperada) return true;
	return normalizarTipoComprobante(tipoComprobante) === esperada;
}

/** Mensaje de rechazo, o null si la asociación es válida. NCF sin comprobante también es válida. */
export function mensajeComprobanteAsociado(
	documentoTipo?: string | null,
	tipoComprobante?: string | null
): string | null {
	const esperada = facturaEsperadaPorNc(documentoTipo);
	if (!esperada) return null;
	const letra = esperada.slice(-1);
	const tipo = normalizarTipoComprobante(tipoComprobante);
	if (!tipo) {
		return `La nota de crédito ${letra} debe asociarse a una factura ${letra} (${esperada}).`;
	}
	if (tipo !== esperada) {
		return `Para una nota de crédito ${letra} el comprobante asociado debe ser una factura ${letra} (${esperada}).`;
	}
	return null;
}
