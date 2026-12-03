<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import { portalAuth } from '$lib/stores/portalAuthStore';
	import { PortalClienteService } from '$lib/services/PortalClienteService';
	import ProductPlaceholder from '$lib/components/portal/ProductPlaceholder.svelte';
	import PrecioPortal from '$lib/components/portal/PrecioPortal.svelte';
	import StockBateria from '$lib/components/portal/StockBateria.svelte';
	import GaleriaProducto from '$lib/components/portal/GaleriaProducto.svelte';
	import { Minus, Plus, Search } from 'lucide-svelte';

	const slug = $derived($page.params.slug || '');

	type ItemCat = {
		codigo: string;
		descripcion: string;
		precio: number;
		precioSinIva: number;
		precioConIva: number;
		ivaIncluido: boolean;
		imagen: string | null;
		imagenes?: string[];
		stock?: 'empty' | 'low' | 'medium' | 'high';
		unidad?: string;
	};

	let search = $state('');
	let items = $state<ItemCat[]>([]);
	let loading = $state(true);
	let error = $state('');
	let cantidades = $state<Record<string, number>>({});
	let guardando = $state(false);
	let mostrarBienvenida = $state(false);
	let galeria = $state<{ nombre: string; imagenes: string[] } | null>(null);
	let searchTimer: ReturnType<typeof setTimeout> | null = null;
	let saveTimer: ReturnType<typeof setTimeout> | null = null;

	onMount(async () => {
		if (!$portalAuth || $portalAuth.slug !== slug) {
			goto(`/${slug}`);
			return;
		}
		if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('portalWelcomePedido') === '1') {
			sessionStorage.removeItem('portalWelcomePedido');
			mostrarBienvenida = true;
		}
		try {
			const pedido = await PortalClienteService.getPedido();
			const map: Record<string, number> = {};
			for (const it of pedido.data?.items || []) {
				map[it.codigoArticulo] = it.cantidad;
			}
			cantidades = map;
		} catch {
			/* vacío */
		}
		await cargar();
	});

	async function cargar() {
		loading = true;
		error = '';
		try {
			const data = await PortalClienteService.catalogo({ search, page: 1, limit: 48 });
			items = data.data.items;
		} catch (e) {
			error = e instanceof Error ? e.message : 'No se pudo cargar el catálogo';
		} finally {
			loading = false;
		}
	}

	function onSearch() {
		if (searchTimer) clearTimeout(searchTimer);
		searchTimer = setTimeout(() => cargar(), 280);
	}

	function itemsPedido() {
		return Object.entries(cantidades)
			.filter(([, c]) => c > 0)
			.map(([codigoArticulo, cantidad]) => ({ codigoArticulo, cantidad }));
	}

	function programarGuardado() {
		if (saveTimer) clearTimeout(saveTimer);
		saveTimer = setTimeout(async () => {
			guardando = true;
			try {
				await PortalClienteService.guardarPedido(itemsPedido());
			} catch (e) {
				error = e instanceof Error ? e.message : 'No se pudo guardar';
			} finally {
				guardando = false;
			}
		}, 400);
	}

	function fotosDe(prod: ItemCat) {
		if (prod.imagenes && prod.imagenes.length) return prod.imagenes;
		return prod.imagen ? [prod.imagen] : [];
	}

	function abrirGaleria(prod: ItemCat) {
		const fotos = fotosDe(prod);
		if (!fotos.length) return;
		galeria = { nombre: prod.descripcion, imagenes: fotos };
	}

	function setCant(codigo: string, value: number) {
		const n = Math.max(0, value);
		cantidades = { ...cantidades, [codigo]: n };
		programarGuardado();
	}

	const totalUnidades = $derived(Object.values(cantidades).reduce((a, b) => a + (b > 0 ? b : 0), 0));
	const totalProductos = $derived(Object.values(cantidades).filter((c) => c > 0).length);
</script>

<svelte:head>
	<title>Catálogo</title>
</svelte:head>

<div class="px-4 py-4 pb-28">
	<div class="relative mb-4">
		<div class="pointer-events-none absolute left-3 top-3.5 text-white/40">
			<Search size={18} />
		</div>
		<input
			class="w-full rounded-2xl border border-white/10 bg-white/5 py-3 pl-10 pr-4 outline-none ring-teal-400 focus:ring-2"
			placeholder="Buscar producto…"
			bind:value={search}
			oninput={onSearch}
		/>
	</div>

	{#if error}
		<p class="mb-3 rounded-xl bg-rose-500/20 px-3 py-2 text-sm text-rose-100">{error}</p>
	{/if}

	{#if loading}
		<div class="flex justify-center py-16">
			<div class="h-10 w-10 animate-spin rounded-full border-4 border-teal-400 border-t-transparent"></div>
		</div>
	{:else if items.length === 0}
		<p class="py-16 text-center text-white/50">No hay productos para mostrar</p>
	{:else}
		<ul class="grid grid-cols-2 gap-3">
			{#each items as prod (prod.codigo)}
				<li class="overflow-hidden rounded-3xl bg-white/5 ring-1 ring-white/10">
					<div class="relative aspect-square">
						<button
							type="button"
							class="block h-full w-full"
							onclick={() => abrirGaleria(prod)}
							disabled={fotosDe(prod).length === 0}
						>
							<ProductPlaceholder nombre={prod.descripcion} imagen={prod.imagen} />
						</button>
						<div class="pointer-events-none absolute right-2 top-2">
							<StockBateria nivel={prod.stock ?? 'empty'} />
						</div>
						{#if fotosDe(prod).length > 1}
							<span
								class="pointer-events-none absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white"
							>
								{fotosDe(prod).length} fotos
							</span>
						{/if}
					</div>
					<div class="space-y-2 p-3">
						<p class="line-clamp-2 min-h-10 text-sm font-medium leading-snug">{prod.descripcion}</p>
						<PrecioPortal
							precio={prod.precio}
							precioSinIva={prod.precioSinIva}
							precioConIva={prod.precioConIva}
							ivaIncluido={prod.ivaIncluido}
						/>
						<div class="flex items-center justify-between rounded-full bg-slate-900 p-1">
							<button
								type="button"
								class="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"
								onclick={() => setCant(prod.codigo, (cantidades[prod.codigo] || 0) - 1)}
							>
								<Minus size={16} />
							</button>
							<span class="min-w-6 text-center text-base font-semibold">
								{cantidades[prod.codigo] || 0}
							</span>
							<button
								type="button"
								class="flex h-9 w-9 items-center justify-center rounded-full bg-teal-400 text-slate-950"
								onclick={() => setCant(prod.codigo, (cantidades[prod.codigo] || 0) + 1)}
							>
								<Plus size={16} />
							</button>
						</div>
					</div>
				</li>
			{/each}
		</ul>
	{/if}

	<a
		href="/{slug}/pedido"
		class="fixed bottom-[4.75rem] left-1/2 z-20 flex w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 items-center justify-between rounded-2xl bg-teal-400 px-4 py-3 font-semibold text-slate-950 shadow-lg shadow-teal-900/40"
	>
		<span>Ver pedido</span>
		<span class="text-right text-sm leading-tight">
			{totalProductos} {totalProductos === 1 ? 'producto' : 'productos'}
			· {totalUnidades} {totalUnidades === 1 ? 'unidad' : 'unidades'}{guardando ? ' · guardando' : ''}
		</span>
	</a>
</div>

{#if galeria}
	<GaleriaProducto
		nombre={galeria.nombre}
		imagenes={galeria.imagenes}
		oncerrar={() => (galeria = null)}
	/>
{/if}

{#if mostrarBienvenida}
	<div class="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center">
		<div class="w-full max-w-sm rounded-3xl bg-slate-900 p-6 text-center ring-1 ring-teal-400/40">
			<p class="text-xs uppercase tracking-[0.25em] text-teal-300">Portal de pedidos</p>
			<h2 class="mt-2 text-2xl font-bold">Bienvenido</h2>
			<p class="mt-3 text-sm leading-relaxed text-white/70">
				Tenés un pedido sin enviar. Podés seguir agregando productos o enviarlo cuando quieras.
			</p>
			<div class="mt-6 flex flex-col gap-2">
				<a
					href="/{slug}/pedido"
					class="rounded-2xl bg-teal-400 py-3 font-semibold text-slate-950"
					onclick={() => (mostrarBienvenida = false)}
				>
					Ver mi pedido
				</a>
				<button
					type="button"
					class="rounded-2xl py-3 text-sm text-white/70"
					onclick={() => (mostrarBienvenida = false)}
				>
					Seguir en el catálogo
				</button>
			</div>
		</div>
	</div>
{/if}
