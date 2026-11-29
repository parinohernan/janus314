export const PORTAL_RESERVED_SLUGS = new Set([
	'login',
	'admin',
	'arca',
	'articulos',
	'ayuda',
	'caja',
	'clientes',
	'compras',
	'configuracion',
	'desarrollador',
	'empresa',
	'localidades',
	'notascredito',
	'productos',
	'provincias',
	'rubros',
	'sincronizacion',
	'tablas',
	'ventas',
	'api',
	'health',
	'favicon'
]);

export function esRutaPortalPath(pathname: string): boolean {
	const first = pathname.split('/').filter(Boolean)[0] || '';
	if (!first) return false;
	return !PORTAL_RESERVED_SLUGS.has(first.toLowerCase());
}
