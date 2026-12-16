import { describe, expect, it } from 'vitest';
import {
	categoriaEsConsumidorFinal,
	mensajeDatosLegalesFactura,
	validarDocumentoCliente
} from '../../src/lib/utils/documentoCliente';

describe('documento del cliente', () => {
	it('permite DNI solo en consumidor final', () => {
		expect(categoriaEsConsumidorFinal('F', 'Consumidor Final')).toBe(true);
		expect(categoriaEsConsumidorFinal('I', 'Responsable Inscripto')).toBe(false);
		expect(validarDocumentoCliente('96', '12345678', true)).toBeNull();
		expect(validarDocumentoCliente('96', '12345678', false)).toMatch(/consumidor final/);
		expect(validarDocumentoCliente('80', '20123456786', false)).toBeNull();
		expect(validarDocumentoCliente('80', '12345678', true)).toMatch(/11 dígitos/);
	});

	it('exige tipo y número bien formados para facturar', () => {
		expect(mensajeDatosLegalesFactura({ TipoDocumento: '80', Cuit: '20123456786' })).toBeNull();
		expect(mensajeDatosLegalesFactura({ TipoDocumento: '96', Cuit: '1234567' })).toBeNull();
		expect(mensajeDatosLegalesFactura({ TipoDocumento: '', Cuit: '20123456786' })).toMatch(/tipo de documento/);
		expect(mensajeDatosLegalesFactura({ TipoDocumento: '80', Cuit: '123' })).toMatch(/11 dígitos/);
	});
});
