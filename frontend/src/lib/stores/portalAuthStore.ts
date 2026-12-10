import { writable } from 'svelte/store';
import { browser } from '$app/environment';

const TOKEN_KEY = 'portalToken';
const SESSION_KEY = 'portalSession';

export type PortalRol = 'cliente' | 'vendedor' | 'admin';

export type PortalPersona = { codigo: string; nombre: string };

export type PortalSession = {
	token: string;
	slug: string;
	rol: PortalRol;
	cliente: PortalPersona | null;
	vendedor: PortalPersona | null;
	empresa: { slug: string; nombre: string; logoUrl: string | null };
};

function loadSession(): PortalSession | null {
	if (!browser) return null;
	try {
		const raw = localStorage.getItem(SESSION_KEY);
		const token = localStorage.getItem(TOKEN_KEY);
		if (!raw || !token) return null;
		const parsed = JSON.parse(raw) as PortalSession;
		if (!parsed?.slug) return null;
		const rol: PortalRol =
			parsed.rol === 'admin' ? 'admin' : parsed.rol === 'vendedor' ? 'vendedor' : 'cliente';
		if (rol === 'cliente' && !parsed?.cliente?.codigo) return null;
		return {
			...parsed,
			rol,
			cliente: parsed.cliente || null,
			vendedor: parsed.vendedor || null,
			token
		};
	} catch {
		return null;
	}
}

function persist(session: PortalSession) {
	localStorage.setItem(TOKEN_KEY, session.token);
	localStorage.setItem(
		SESSION_KEY,
		JSON.stringify({
			slug: session.slug,
			rol: session.rol,
			cliente: session.cliente,
			vendedor: session.vendedor,
			empresa: session.empresa
		})
	);
}

function createPortalAuth() {
	const { subscribe, set, update } = writable<PortalSession | null>(loadSession());

	return {
		subscribe,
		setSession(session: PortalSession) {
			if (browser) persist(session);
			set(session);
		},
		updateSession(partial: Partial<PortalSession>) {
			update((current) => {
				if (!current) return current;
				const next = { ...current, ...partial } as PortalSession;
				if (browser) persist(next);
				return next;
			});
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
