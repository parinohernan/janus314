<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import { portalAuth } from '$lib/stores/portalAuthStore';
	import { PortalClienteService } from '$lib/services/PortalClienteService';
	import { baseSlug, esPortalEmpresa, rutaCliente, rutaEmpresa } from '$lib/portal/rutasPortal';
	import ProductPlaceholder from '$lib/components/portal/ProductPlaceholder.svelte';
	import PrecioPortal from '$lib/components/portal/PrecioPortal.svelte';
	import BultoPortal from '$lib/components/portal/BultoPortal.svelte';
	import StockBateria from '$lib/components/portal/StockBateria.svelte';
	import GaleriaProducto from '$lib/components/portal/GaleriaProducto.svelte';
	import { Camera, Minus, Plus, Search, X } from 'lucide-svelte';

	const ruta = $derived($page.params.slug || '');
	const slug = $derived(baseSlug(ruta));
	const prefix = $derived(esPortalEmpresa(ruta) ? rutaEmpresa(slug) : rutaCliente(slug));

	type ItemCat = {
		codigo: string;
		descripcion: string;
		precio: number;
		precioSinIva: number;
		precioConIva: number;
		ivaIncluido: boolean;
		imagen: string | null;
		imagenes?: string[];
		fotos?: { id: number; url: string; esPrincipal?: boolean }[];
		stock?: 'empty' | 'low' | 'medium' | 'high';
		unidad?: string;
		unidadesPorBulto?: number | null;
		precioBulto?: number;
		precioUnidad?: number | null;
	};

	let search = $state('');
	let items = $state<ItemCat[]>([]);
	let loading = $state(true);
	let error = $state('');
	let cantidades = $state<Record<string, number>>({});
	let guardando = $state(false);
	let mostrarBienvenida = $state(false);
	let galeria = $state<{
		codigo: string;
		nombre: string;
		imagenes: string[];
		fotos: { id: number; url: string }[];
	} | null>(null);
	let subiendoFoto = $state(false);
	let inputFoto: HTMLInputElement | undefined;
	let codigoFoto = $state('');
	let searchTimer: ReturnType<typeof setTimeout> | null = null;
	let saveTimer: ReturnType<typeof setTimeout> | null = null;
	let searchEl: HTMLDivElement | undefined;
	let inputFijo: HTMLInputElement | undefined;
	let searchEnVista = $state(true);
	let searchFijada = $state(false);
	let headerH = $state(72);

	onMount(async () => {
		if (!$portalAuth || $portalAuth.slug !== slug) {
			goto(prefix);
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

		const header = document.querySelector('.portal-shell header');
		const medir = () => {
			headerH = header?.getBoundingClientRect().height ?? 72;
		};
		medir();

		const io = new IntersectionObserver(
			([entry]) => {
				searchEnVista = entry.isIntersecting;
				if (entry.isIntersecting) searchFijada = false;
			},
			{ rootMargin: `-${headerH + 8}px 0px 0px 0px`, threshold: 0 }
		);
		if (searchEl) io.observe(searchEl);
		return () => io.disconnect();
	});

	async function abrirBusqueda() {
		searchFijada = true;
		await tick();
		inputFijo?.focus();
	}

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
		if (prod.fotos?.length) return prod.fotos.map((f) => f.url);
		if (prod.imagenes && prod.imagenes.length) return prod.imagenes;
		return prod.imagen ? [prod.imagen] : [];
	}

	function abrirGaleria(prod: ItemCat) {
		const urls = fotosDe(prod);
		if (!urls.length && $portalAuth?.rol !== 'admin') return;
		galeria = {
			codigo: prod.codigo,
			nombre: prod.descripcion,
			imagenes: urls,
			fotos: prod.fotos || []
		};
	}

	function aplicarFotos(
		codigo: string,
		data: { imagen?: string | null; imagenes?: string[]; fotos?: ItemCat['fotos'] }
	) {
		const fotos = data.fotos || [];
		const imagenes = data.imagenes || fotos.map((f) => f.url);
		const imagen = data.imagen ?? imagenes[0] ?? null;
		items = items.map((it) =>
			it.codigo === codigo ? { ...it, imagen, imagenes, fotos } : it
		);
		if (galeria?.codigo === codigo) {
			galeria = { ...galeria, imagenes, fotos: fotos || [] };
		}
	}

	async function subirFoto(codigo: string, archivo: File) {
		subiendoFoto = true;
		error = '';
		try {
			const data = await PortalClienteService.subirImagenArticulo(codigo, archivo);
			aplicarFotos(codigo, data.data);
		} catch (e) {
			error = e instanceof Error ? e.message : 'No se pudo subir la imagen';
		} finally {
			subiendoFoto = false;
		}
	}

	async function quitarFoto(codigo: string, imagenId: number) {
		subiendoFoto = true;
		error = '';
		try {
			const data = await PortalClienteService.eliminarImagenArticulo(codigo, imagenId);
			aplicarFotos(codigo, data.data);
		} catch (e) {
			error = e instanceof Error ? e.message : 'No se pudo quitar la imagen';
		} finally {
			subiendoFoto = false;
		}
	}

	function pedirFoto(codigo: string) {
		codigoFoto = codigo;
		inputFoto?.click();
	}

	function onInputFoto(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (file && codigoFoto) subirFoto(codigoFoto, file);
	}

	function setCant(codigo: string, value: number) {
		const n = Math.max(0, value);
		cantidades = { ...cantidades, [codigo]: n };
		programarGuardado();
	}

	const totalUnidades = $derived(Object.values(cantidades).reduce((a, b) => a + (b > 0 ? b : 0), 0));
	const totalProductos = $derived(Object.values(cantidades).filter((c) => c > 0).length);
	const esAdmin = $derived($portalAuth?.rol === 'admin');

	function redondear2(n: number) {
		return Math.round(n * 100) / 100;
	}

	async function guardarBulto(prod: ItemCat, n: number | null) {
		try {
			await PortalClienteService.guardarBulto(prod.codigo, n);
			const bulto = prod.precioBulto ?? prod.precio;
			items = items.map((it) =>
				it.codigo === prod.codigo
					? {
							...it,
							unidadesPorBulto: n,
							precioUnidad: n ? redondear2(bulto / n) : null
						}
					: it
			);
		} catch (e) {
			error = e instanceof Error ? e.message : 'No se pudo guardar el bulto';
			throw e;
		}
	}
</script>

<svelte:head>
	<title>Catálogo</title>
</svelte:head>

<div class="px-4 py-4 pb-28">
	<div class="relative mb-4" bind:this={searchEl}>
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

	{#if !searchEnVista && !searchFijada}
		<button
			type="button"
			class="fixed right-4 z-30 flex h-12 w-12 items-center justify-center rounded-full bg-teal-400 text-slate-950 shadow-lg shadow-teal-900/40"
			style="top: {headerH + 10}px"
			onclick={abrirBusqueda}
			aria-label="Buscar producto"
		>
			<Search size={22} />
			{#if search.trim()}
				<span class="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-rose-400 ring-2 ring-slate-950"></span>
			{/if}
		</button>
	{/if}

	{#if searchFijada}
		<div
			class="fixed inset-x-0 z-30 border-b border-white/10 bg-slate-950/95 backdrop-blur"
			style="top: {headerH}px"
		>
			<div class="mx-auto flex max-w-lg items-center gap-2 px-4 py-3">
				<div class="relative flex-1">
					<div class="pointer-events-none absolute left-3 top-3.5 text-white/40">
						<Search size={18} />
					</div>
					<input
						bind:this={inputFijo}
						class="w-full rounded-2xl border border-white/10 bg-white/5 py-3 pl-10 pr-4 outline-none ring-teal-400 focus:ring-2"
						placeholder="Buscar producto…"
						bind:value={search}
						oninput={onSearch}
					/>
				</div>
				<button
					type="button"
					class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/80"
					onclick={() => (searchFijada = false)}
					aria-label="Cerrar búsqueda"
				>
					<X size={18} />
				</button>
			</div>
		</div>
	{/if}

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
							disabled={fotosDe(prod).length === 0 && !esAdmin}
						>
							<ProductPlaceholder nombre={prod.descripcion} imagen={prod.imagen} />
						</button>
						<div class="pointer-events-none absolute right-2 top-2">
							<StockBateria nivel={prod.stock ?? 'empty'} />
						</div>
						{#if esAdmin}
							<button
								type="button"
								class="absolute bottom-2 right-2 z-10 rounded-full bg-teal-400 p-2 text-slate-950 shadow"
								onclick={() => pedirFoto(prod.codigo)}
								aria-label="Cargar foto"
							>
								<Camera size={16} />
							</button>
						{/if}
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
						<BultoPortal
							unidadesPorBulto={prod.unidadesPorBulto}
							precioBulto={prod.precioBulto ?? prod.precio}
							precioUnidad={prod.precioUnidad}
							editable={esAdmin}
							onguardar={(n) => guardarBulto(prod, n)}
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
		href="{prefix}/pedido"
		class="fixed bottom-[4.75rem] left-1/2 z-20 flex w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 items-center justify-between rounded-2xl bg-teal-400 px-4 py-3 font-semibold text-slate-950 shadow-lg shadow-teal-900/40"
	>
		<span>Ver pedido</span>
		<span class="text-right text-sm leading-tight">
			{totalProductos} {totalProductos === 1 ? 'producto' : 'productos'}
			· {totalUnidades} {totalUnidades === 1 ? 'unidad' : 'unidades'}{guardando ? ' · guardando' : ''}
		</span>
	</a>
</div>

<input
	bind:this={inputFoto}
	type="file"
	accept="image/jpeg,image/png,image/webp"
	class="hidden"
	onchange={onInputFoto}
/>

{#if galeria}
	<GaleriaProducto
		nombre={galeria.nombre}
		imagenes={galeria.imagenes}
		fotos={galeria.fotos}
		editable={esAdmin}
		subiendo={subiendoFoto}
		oncerrar={() => (galeria = null)}
		onsubir={(archivo) => subirFoto(galeria.codigo, archivo)}
		oneliminar={(id) => quitarFoto(galeria.codigo, id)}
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
					href="{prefix}/pedido"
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
