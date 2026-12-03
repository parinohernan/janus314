<script lang="ts">
	import { fetchWithAuth } from '$lib/utils/fetchWithAuth';
	import ArticuloImagenes from '$lib/components/productos/ArticuloImagenes.svelte';
	import { Search } from 'lucide-svelte';

	type ArticuloHit = { Codigo: string; Descripcion: string };

	let search = '';
	let resultados: ArticuloHit[] = [];
	let buscando = false;
	let seleccionado: ArticuloHit | null = null;
	let timer: ReturnType<typeof setTimeout> | null = null;

	async function buscar() {
		const term = search.trim();
		if (term.length < 2) {
			resultados = [];
			return;
		}
		buscando = true;
		try {
			const res = await fetchWithAuth('/articulos', {
				params: { search: term, limit: 20, activo: 1 }
			});
			if (!res.ok) {
				resultados = [];
				return;
			}
			const data = await res.json();
			resultados = (data.items || []).map((a: ArticuloHit) => ({
				Codigo: a.Codigo,
				Descripcion: a.Descripcion
			}));
		} catch {
			resultados = [];
		} finally {
			buscando = false;
		}
	}

	function onSearch() {
		if (timer) clearTimeout(timer);
		timer = setTimeout(buscar, 280);
	}

	function elegir(a: ArticuloHit) {
		seleccionado = a;
		resultados = [];
		search = `${a.Codigo} — ${a.Descripcion}`;
	}
</script>

<svelte:head>
	<title>Imágenes de productos</title>
</svelte:head>

<div class="container mx-auto px-4 py-6">
	<h1 class="mb-2 text-2xl font-bold text-gray-800">Imágenes de productos</h1>
	<p class="mb-6 text-sm text-gray-600">
		Buscá un artículo y cargá hasta 8 fotos. Se guardan en la nube y la principal se muestra en el portal.
	</p>

	<div class="relative mb-6 max-w-xl">
		<Search class="pointer-events-none absolute left-3 top-3 text-gray-400" size={18} />
		<input
			class="w-full rounded-md border border-gray-300 py-2.5 pl-10 pr-3 focus:outline-none focus:ring-2 focus:ring-teal-500"
			placeholder="Código o descripción (mínimo 2 letras)"
			bind:value={search}
			on:input={onSearch}
		/>
		{#if buscando}
			<p class="mt-1 text-xs text-gray-400">Buscando…</p>
		{/if}
		{#if resultados.length > 0}
			<ul class="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded-md border bg-white shadow-lg">
				{#each resultados as a}
					<li>
						<button
							type="button"
							class="w-full px-3 py-2 text-left text-sm hover:bg-teal-50"
							on:click={() => elegir(a)}
						>
							<span class="font-medium">{a.Codigo}</span>
							<span class="text-gray-600">— {a.Descripcion}</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</div>

	{#if seleccionado}
		<div class="rounded-lg bg-white p-4 shadow">
			<div class="mb-4">
				<h2 class="text-lg font-semibold text-gray-800">{seleccionado.Descripcion}</h2>
				<p class="text-sm text-gray-500">Código {seleccionado.Codigo}</p>
			</div>
			<ArticuloImagenes codigo={seleccionado.Codigo} />
		</div>
	{/if}
</div>
