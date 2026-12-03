import { fetchWithAuth } from '$lib/utils/fetchWithAuth';

export type ArticuloImagen = {
	id: number;
	codigoArticulo: string;
	url: string;
	publicId: string;
	orden: number;
	esPrincipal: boolean;
	createdAt?: string;
};

async function parseJson(res: Response) {
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		throw new Error(data.error || data.message || 'Error de red');
	}
	return data;
}

export class ArticuloImagenService {
	static async listar(codigo: string): Promise<{ items: ArticuloImagen[]; max: number }> {
		const res = await fetchWithAuth(`/articulos/${encodeURIComponent(codigo)}/imagenes`);
		const data = await parseJson(res);
		return { items: data.data || [], max: data.max || 8 };
	}

	static async subir(codigo: string, archivo: File): Promise<ArticuloImagen> {
		const body = new FormData();
		body.append('imagen', archivo);
		const res = await fetchWithAuth(`/articulos/${encodeURIComponent(codigo)}/imagenes`, {
			method: 'POST',
			body
		});
		const data = await parseJson(res);
		return data.data;
	}

	static async marcarPrincipal(codigo: string, imagenId: number): Promise<ArticuloImagen[]> {
		const res = await fetchWithAuth(
			`/articulos/${encodeURIComponent(codigo)}/imagenes/${imagenId}`,
			{ method: 'PUT', body: JSON.stringify({ esPrincipal: true }) }
		);
		const data = await parseJson(res);
		return data.data || [];
	}

	static async eliminar(codigo: string, imagenId: number): Promise<ArticuloImagen[]> {
		const res = await fetchWithAuth(
			`/articulos/${encodeURIComponent(codigo)}/imagenes/${imagenId}`,
			{ method: 'DELETE' }
		);
		const data = await parseJson(res);
		return data.data || [];
	}
}
