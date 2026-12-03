<script lang="ts">
	import { ArticuloImagenService, type ArticuloImagen } from '$lib/services/ArticuloImagenService';
	import { ImagePlus, Star, Trash2 } from 'lucide-svelte';

	export let codigo: string;

	let imagenes: ArticuloImagen[] = [];
	let max = 8;
	let loading = false;
	let subiendo = false;
	let error: string | null = null;
	let fileInput: HTMLInputElement;
	let codigoCargado = '';

	$: if (codigo && codigo !== codigoCargado) {
		codigoCargado = codigo;
		cargar(codigo);
	}

	async function cargar(cod: string) {
		loading = true;
		error = null;
		try {
			const data = await ArticuloImagenService.listar(cod);
			imagenes = data.items;
			max = data.max;
		} catch (e) {
			error = e instanceof Error ? e.message : 'No se pudieron cargar las imágenes';
			imagenes = [];
		} finally {
			loading = false;
		}
	}

	async function onFiles(event: Event) {
		const input = event.target as HTMLInputElement;
		const files = Array.from(input.files || []);
		input.value = '';
		if (!files.length || !codigo) return;

		const cupo = max - imagenes.length;
		if (cupo <= 0) {
			error = `Máximo ${max} imágenes por producto`;
			return;
		}

		subiendo = true;
		error = null;
		try {
			for (const file of files.slice(0, cupo)) {
				await ArticuloImagenService.subir(codigo, file);
			}
			await cargar(codigo);
		} catch (e) {
			error = e instanceof Error ? e.message : 'No se pudo subir la imagen';
		} finally {
			subiendo = false;
		}
	}

	async function principal(img: ArticuloImagen) {
		try {
			imagenes = await ArticuloImagenService.marcarPrincipal(codigo, img.id);
		} catch (e) {
			error = e instanceof Error ? e.message : 'No se pudo marcar como principal';
		}
	}

	async function borrar(img: ArticuloImagen) {
		if (!confirm('¿Eliminar esta imagen?')) return;
		try {
			imagenes = await ArticuloImagenService.eliminar(codigo, img.id);
		} catch (e) {
			error = e instanceof Error ? e.message : 'No se pudo eliminar';
		}
	}
</script>

<div class="space-y-3">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<p class="text-sm text-gray-600">
			{imagenes.length} / {max} fotos. La marcada con estrella es la del catálogo.
		</p>
		<button
			type="button"
			class="inline-flex items-center gap-2 rounded-md bg-teal-600 px-3 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
			disabled={subiendo || imagenes.length >= max}
			on:click={() => fileInput?.click()}
		>
			<ImagePlus size={16} />
			{subiendo ? 'Subiendo…' : 'Agregar fotos'}
		</button>
		<input
			bind:this={fileInput}
			type="file"
			accept="image/jpeg,image/png,image/webp"
			multiple
			class="hidden"
			on:change={onFiles}
		/>
	</div>

	{#if error}
		<p class="rounded bg-red-100 px-3 py-2 text-sm text-red-700">{error}</p>
	{/if}

	{#if loading}
		<div class="flex justify-center py-6">
			<div class="h-8 w-8 animate-spin rounded-full border-4 border-teal-500 border-t-transparent"></div>
		</div>
	{:else if imagenes.length === 0}
		<p class="rounded-lg border border-dashed border-gray-300 px-4 py-8 text-center text-sm text-gray-500">
			Todavía no hay fotos. Subí JPG, PNG o WebP (hasta 5 MB).
		</p>
	{:else}
		<ul class="grid grid-cols-2 gap-3 sm:grid-cols-4">
			{#each imagenes as img (img.id)}
				<li class="relative overflow-hidden rounded-lg border bg-white shadow-sm">
					<img src={img.url} alt="Foto del producto" class="h-36 w-full object-cover" />
					{#if img.esPrincipal}
						<span class="absolute left-2 top-2 rounded bg-amber-400 px-2 py-0.5 text-xs font-semibold text-slate-900">
							Principal
						</span>
					{/if}
					<div class="flex justify-end gap-1 p-2">
						<button
							type="button"
							class="rounded p-1.5 {img.esPrincipal ? 'text-amber-500' : 'text-gray-400 hover:text-amber-500'}"
							title="Usar en el catálogo"
							on:click={() => principal(img)}
						>
							<Star size={18} fill={img.esPrincipal ? 'currentColor' : 'none'} />
						</button>
						<button
							type="button"
							class="rounded p-1.5 text-gray-400 hover:text-red-600"
							title="Eliminar"
							on:click={() => borrar(img)}
						>
							<Trash2 size={18} />
						</button>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>
