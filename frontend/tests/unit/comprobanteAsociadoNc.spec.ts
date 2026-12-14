import { describe, expect, it } from 'vitest';
import {
	comprobantePermitidoParaNc,
	facturaEsperadaPorNc,
	mensajeComprobanteAsociado
} from '../../src/lib/utils/comprobanteAsociadoNc';

describe('comprobante asociado de nota de crédito', () => {
	it('exige factura de la misma letra en A, B y C', () => {
		expect(facturaEsperadaPorNc('NCA')).toBe('FCA');
		expect(facturaEsperadaPorNc('NCB')).toBe('FCB');
		expect(facturaEsperadaPorNc('NCC')).toBe('FCC');
		expect(comprobantePermitidoParaNc('NCA', 'FCA')).toBe(true);
		expect(comprobantePermitidoParaNc('NCB', 'FCA')).toBe(false);
		expect(comprobantePermitidoParaNc('NCC', 'PRF')).toBe(false);
		expect(mensajeComprobanteAsociado('NCA', '')).toMatch(/factura A/);
		expect(mensajeComprobanteAsociado('NCB', 'FCC')).toMatch(/factura B/);
	});

	it('deja asociar la nota F a cualquier comprobante', () => {
		expect(facturaEsperadaPorNc('NCF')).toBeNull();
		for (const tipo of ['FCA', 'FCB', 'FCC', 'PRF', 'TKB', '']) {
			expect(comprobantePermitidoParaNc('NCF', tipo)).toBe(true);
			expect(mensajeComprobanteAsociado('NCF', tipo)).toBeNull();
		}
	});
});
