export const SUFIJO_PORTAL_EMPRESA = '-2';

export function baseSlug(ruta: string): string {
	const s = String(ruta || '')
		.trim()
		.toLowerCase();
	if (s.endsWith(SUFIJO_PORTAL_EMPRESA) && s.length > SUFIJO_PORTAL_EMPRESA.length) {
		return s.slice(0, -SUFIJO_PORTAL_EMPRESA.length);
	}
	return s;
}

export function esPortalEmpresa(ruta: string): boolean {
	const s = String(ruta || '')
		.trim()
		.toLowerCase();
	return s.endsWith(SUFIJO_PORTAL_EMPRESA) && baseSlug(s).length > 0;
}

export function rutaCliente(slugEmpresa: string): string {
	return `/${baseSlug(slugEmpresa)}`;
}

export function rutaEmpresa(slugEmpresa: string): string {
	return `/${baseSlug(slugEmpresa)}${SUFIJO_PORTAL_EMPRESA}`;
}

export function prefixPortal(rutaActual: string): string {
	return `/${String(rutaActual || '').replace(/^\/+|\/+$/g, '')}`;
}
