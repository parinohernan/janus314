import { PUBLIC_API_URL } from '$env/static/public';
import { browser } from '$app/environment';
import { portalAuth, type PortalSession } from '$lib/stores/portalAuthStore';

function apiUrl(path: string): string {
	return `${PUBLIC_API_URL}${path.startsWith('/') ? '' : '/'}${path}`;
}

async function parseJson(res: Response) {
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		throw new Error(data.error || data.message || 'Error de red');
	}
	return data;
}

function sessionFromLogin(data: any): PortalSession {
	return {
		token: data.token,
		slug: data.empresa.slug,
		rol: data.rol === 'vendedor' ? 'vendedor' : 'cliente',
		cliente: data.cliente || null,
		vendedor: data.vendedor || null,
		empresa: data.empresa
	};
}

export class PortalClienteService {
	static async infoEmpresa(slug: string) {
		const res = await fetch(apiUrl(`/portal/empresa/${slug}`));
		const data = await parseJson(res);
		return data.data as { slug: string; nombre: string; logoUrl: string | null };
	}

	static async login(slug: string, clienteCodigo: string, password: string): Promise<PortalSession> {
		const res = await fetch(apiUrl('/portal/auth/login'), {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
			body: JSON.stringify({ slug, clienteCodigo, password })
		});
		const data = await parseJson(res);
		const session = sessionFromLogin(data);
		portalAuth.setSession(session);
		return session;
	}

	static async loginVendedor(slug: string, vendedorCodigo: string, password: string): Promise<PortalSession> {
		const res = await fetch(apiUrl('/portal/auth/login-vendedor'), {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
			body: JSON.stringify({ slug, vendedorCodigo, password })
		});
		const data = await parseJson(res);
		const session = sessionFromLogin(data);
		portalAuth.setSession(session);
		return session;
	}

	static async authed(path: string, options: RequestInit & { params?: Record<string, string | number> } = {}) {
		const token = browser ? localStorage.getItem('portalToken') : null;
		if (!token) throw new Error('Sesión expirada');
		let url = apiUrl(path);
		if (options.params) {
			const q = new URLSearchParams();
			for (const [k, v] of Object.entries(options.params)) q.set(k, String(v));
			url += `?${q.toString()}`;
		}
		const { params: _p, ...rest } = options;
		const res = await fetch(url, {
			...rest,
			headers: {
				Accept: 'application/json',
				Authorization: `Bearer ${token}`,
				...(rest.body ? { 'Content-Type': 'application/json' } : {}),
				...(rest.headers || {})
			}
		});
		if (res.status === 401) {
			portalAuth.logout();
			throw new Error('Sesión expirada');
		}
		return parseJson(res);
	}

	static catalogo(params: { search?: string; page?: number; limit?: number }) {
		const query: Record<string, string | number> = {};
		if (params.search) query.search = params.search;
		if (params.page) query.page = params.page;
		if (params.limit) query.limit = params.limit;
		return this.authed('/portal/catalogo', { params: query });
	}

	static buscarClientes(search: string) {
		const query: Record<string, string | number> = { limit: 40 };
		if (search) query.search = search;
		return this.authed('/portal/clientes', { params: query });
	}

	static async elegirCliente(clienteCodigo: string): Promise<PortalSession> {
		const data = await this.authed('/portal/sesion/cliente', {
			method: 'POST',
			body: JSON.stringify({ clienteCodigo })
		});
		const session = sessionFromLogin(data);
		portalAuth.setSession(session);
		return session;
	}

	static getPedido() {
		return this.authed('/portal/pedido');
	}

	static guardarPedido(items: { codigoArticulo: string; cantidad: number }[]) {
		return this.authed('/portal/pedido', {
			method: 'PUT',
			body: JSON.stringify({ items })
		});
	}

	static enviarPedido() {
		return this.authed('/portal/pedido/enviar', { method: 'POST' });
	}
}
