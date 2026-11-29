import { PORTAL_RESERVED_SLUGS } from '$lib/portal/reservedSlugs';

export function match(param: string): boolean {
	if (!/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(param)) return false;
	return !PORTAL_RESERVED_SLUGS.has(param);
}
