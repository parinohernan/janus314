export const TIPO_CUIT = '80';
export const TIPO_DNI = '96';

export function categoriaEsConsumidorFinal(codigo?: string | null, descripcion?: string | null): boolean {
	const c = String(codigo || '').trim().toUpperCase();
	if (c === 'F') return true;
	return /consumidor\s*final/i.test(String(descripcion || ''));
}

export function validarDocumentoCliente(
	tipoDocumento: string | null | undefined,
	cuit: string | null | undefined,
	esConsumidorFinal: boolean
): string | null {
	const tipo = String(tipoDocumento || TIPO_CUIT).trim() || TIPO_CUIT;
	const numero = String(cuit || '').replace(/\D/g, '');

	if (tipo === TIPO_DNI) {
		if (!esConsumidorFinal) {
			return 'El DNI solo puede usarse en un cliente consumidor final.';
		}
		if (!/^\d{7,8}$/.test(numero)) {
			return 'El DNI debe tener 7 u 8 dígitos.';
		}
		return null;
	}

	if (tipo === '99') return null;

	if (!/^\d{11}$/.test(numero)) {
		return 'El CUIT es obligatorio y debe tener 11 dígitos.';
	}
	return null;
}

/** Factura A o B: null si el cliente tiene CUIT o DNI con el formato correcto. */
export function mensajeDatosLegalesFactura(cliente?: {
	TipoDocumento?: string | null;
	Cuit?: string | null;
} | null): string | null {
	const tipo = String(cliente?.TipoDocumento || '').trim();
	const numero = String(cliente?.Cuit || '').replace(/\D/g, '');

	if (!tipo) {
		return 'El cliente no tiene tipo de documento. Actualizá la ficha del cliente antes de emitir la factura.';
	}
	if (tipo === TIPO_CUIT || tipo === '86') {
		if (!/^\d{11}$/.test(numero)) {
			return 'El CUIT del cliente debe tener 11 dígitos. Actualizá la ficha del cliente antes de emitir la factura.';
		}
		return null;
	}
	if (tipo === TIPO_DNI) {
		if (!/^\d{7,8}$/.test(numero)) {
			return 'El DNI del cliente debe tener 7 u 8 dígitos. Actualizá la ficha del cliente antes de emitir la factura.';
		}
		return null;
	}
	return 'El cliente debe tener CUIT o DNI como tipo de documento. Actualizá la ficha del cliente antes de emitir la factura.';
}
