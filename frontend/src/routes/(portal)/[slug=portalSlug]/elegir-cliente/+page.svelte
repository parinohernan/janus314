<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import { portalAuth } from '$lib/stores/portalAuthStore';
	import { PortalClienteService } from '$lib/services/PortalClienteService';
	import { baseSlug, rutaEmpresa } from '$lib/portal/rutasPortal';
	import { Search } from 'lucide-svelte';

	const ruta = $derived($page.params.slug || '');
	const slug = $derived(baseSlug(ruta));
	const prefix = $derived(rutaEmpresa(slug));

	type ClienteRow = {
		codigo: string;
		nombre: string;
		fantasia?: string | null;
		cuit?: string | null;
		codigoVendedor?: string | null;
	};

	let search = $state('');
	let items = $state<ClienteRow[]>([]);
	let loading = $state(true);
	let error = $state('');
	let eligiendo = $state<string | null>(null);
	let searchTimer: ReturnType<typeof setTimeout> | null = null;

	onMount(async () => {
		if (!$portalAuth || $portalAuth.slug !== slug) {
			goto(prefix);
			return;
		}
		if ($portalAuth.rol !== 'vendedor' && $portalAuth.rol !== 'admin') {
			goto(`${prefix}/catalogo`);
			return;
		}
		await cargar();
	});

	async function cargar() {
		loading = true;
		error = '';
		try {
			const data = await PortalClienteService.buscarClientes(search);
			items = data.data || [];
		} catch (e) {
			error = e instanceof Error ? e.message : 'No se pudieron cargar los clientes';
		} finally {
			loading = false;
		}
	}

	function onSearch() {
		if (searchTimer) clearTimeout(searchTimer);
		searchTimer = setTimeout(() => cargar(), 280);
	}

	async function elegir(cliente: ClienteRow) {
		eligiendo = cliente.codigo;
		error = '';
		try {
			await PortalClienteService.elegirCliente(cliente.codigo);
			goto(`${prefix}/catalogo`);
		} catch (e) {
			error = e instanceof Error ? e.message : 'No se pudo elegir el cliente';
		} finally {
			eligiendo = null;
		}
	}
</script>

<svelte:head>
	<title>Elegir cliente</title>
</svelte:head>

<div class="px-4 py-5">
	<h1 class="text-xl font-bold">Elegí un cliente</h1>
	<p class="mt-1 text-sm text-white/60">Podés tomar el pedido de cualquier cliente activo.</p>

	<label class="relative mt-4 block">
		<Search class="pointer-events-none absolute left-3 top-3.5 text-white/40" size={18} />
		<input
			class="w-full rounded-2xl border border-white/10 bg-white/5 py-3 pl-10 pr-4 outline-none ring-teal-400 focus:ring-2"
			placeholder="Código, nombre o CUIT"
			bind:value={search}
			oninput={onSearch}
		/>
	</label>

	{#if error}
		<p class="mt-3 rounded-xl bg-rose-500/20 px-3 py-2 text-sm text-rose-200">{error}</p>
	{/if}

	{#if loading}
		<div class="flex justify-center py-16">
			<div class="h-10 w-10 animate-spin rounded-full border-4 border-teal-400 border-t-transparent"></div>
		</div>
	{:else if items.length === 0}
		<p class="mt-8 text-center text-white/50">No hay clientes para esa búsqueda.</p>
	{:else}
		<ul class="mt-4 space-y-2">
			{#each items as c}
				<li>
					<button
						type="button"
						class="w-full rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-left hover:bg-white/10 disabled:opacity-50"
						disabled={eligiendo !== null}
						onclick={() => elegir(c)}
					>
						<p class="font-semibold leading-tight">{c.nombre}</p>
						<p class="mt-0.5 text-xs text-white/50">
							{c.codigo}{c.cuit ? ` · ${c.cuit}` : ''}{c.codigoVendedor ? ` · vend. ${c.codigoVendedor}` : ''}
						</p>
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</div>
