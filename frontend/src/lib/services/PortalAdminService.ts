import { fetchWithAuth } from '$lib/utils/fetchWithAuth';

async function parse(res: Response) {
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		throw new Error(data.error || data.message || 'Error de red');
	}
	return data;
}

export class PortalAdminService {
	static async getConfig() {
		const res = await fetchWithAuth('/portal-admin/config');
		const data = await parse(res);
		return data.data as { slug: string; urlPath: string | null };
	}

	static async putSlug(slug: string) {
		const res = await fetchWithAuth('/portal-admin/slug', {
			method: 'PUT',
			body: JSON.stringify({ slug })
		});
		const data = await parse(res);
		return data.data as { slug: string | null; urlPath: string | null };
	}

	static async getAcceso(clienteCodigo: string) {
		const res = await fetchWithAuth(`/portal-admin/accesos/${clienteCodigo}`);
		const data = await parse(res);
		return data.data as { cliente: string; isActivo: boolean; ultimoIngreso: string | null } | null;
	}

	static async habilitar(clienteCodigo: string) {
		const res = await fetchWithAuth(`/portal-admin/accesos/${clienteCodigo}/habilitar`, {
			method: 'POST'
		});
		const data = await parse(res);
		return data.data as { cliente: string; isActivo: boolean; pin: string };
	}

	static async mostrarPin(clienteCodigo: string) {
		const res = await fetchWithAuth(`/portal-admin/accesos/${clienteCodigo}/pin`, {
			method: 'POST'
		});
		const data = await parse(res);
		return data.data as { cliente: string; pin: string; isActivo: boolean };
	}

	static async desactivar(clienteCodigo: string) {
		const res = await fetchWithAuth(`/portal-admin/accesos/${clienteCodigo}/desactivar`, {
			method: 'POST'
		});
		const data = await parse(res);
		return data.data as { cliente: string; isActivo: boolean };
	}

	static async listarPedidos(params: { page?: number; estado?: string; cliente?: string } = {}) {
		const res = await fetchWithAuth('/portal-admin/pedidos', {
			params: {
				page: params.page || 1,
				limit: 30,
				...(params.estado ? { estado: params.estado } : {}),
				...(params.cliente ? { cliente: params.cliente } : {})
			}
		});
		const data = await parse(res);
		return data.data;
	}

	static async getPedido(id: number) {
		const res = await fetchWithAuth(`/portal-admin/pedidos/${id}`);
		const data = await parse(res);
		return data.data;
	}
}
