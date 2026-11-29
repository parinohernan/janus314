import { writable } from 'svelte/store';
import { browser } from '$app/environment';

const TOKEN_KEY = 'portalToken';
const SESSION_KEY = 'portalSession';

export type PortalSession = {
	token: string;
	slug: string;
	cliente: { codigo: string; nombre: string };
	empresa: { slug: string; nombre: string; logoUrl: string | null };
};

function loadSession(): PortalSession | null {
	if (!browser) return null;
	try {
		const raw = localStorage.getItem(SESSION_KEY);
		const token = localStorage.getItem(TOKEN_KEY);
		if (!raw || !token) return null;
		const parsed = JSON.parse(raw) as PortalSession;
		if (!parsed?.slug || !parsed?.cliente?.codigo) return null;
		return { ...parsed, token };
	} catch {
		return null;
	}
}

function createPortalAuth() {
	const { subscribe, set } = writable<PortalSession | null>(loadSession());

	return {
		subscribe,
		setSession(session: PortalSession) {
			if (browser) {
				localStorage.setItem(TOKEN_KEY, session.token);
				localStorage.setItem(SESSION_KEY, JSON.stringify({
					slug: session.slug,
					cliente: session.cliente,
					empresa: session.empresa
				}));
			}
			set(session);
		},
		logout() {
			if (browser) {
				localStorage.removeItem(TOKEN_KEY);
				localStorage.removeItem(SESSION_KEY);
			}
			set(null);
		},
		token(): string | null {
			if (!browser) return null;
			return localStorage.getItem(TOKEN_KEY);
		}
	};
}

export const portalAuth = createPortalAuth();
