import { PORTAL_RESERVED_SLUGS } from '$lib/portal/reservedSlugs';
import { baseSlug } from '$lib/portal/rutasPortal';

function slugValido(value: string): boolean {
	if (!/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(value)) return false;
	return !PORTAL_RESERVED_SLUGS.has(value);
}

export function match(param: string): boolean {
	const s = String(param || '').toLowerCase();
	const base = baseSlug(s);
	if (!base || !slugValido(base)) return false;
	if (s.endsWith('-2') && s === `${base}-2`) return true;
	return s === base;
}
