<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import { portalAuth } from '$lib/stores/portalAuthStore';
	import { PortalClienteService } from '$lib/services/PortalClienteService';
	import { baseSlug, esPortalEmpresa, rutaCliente, rutaEmpresa } from '$lib/portal/rutasPortal';
	import ProductPlaceholder from '$lib/components/portal/ProductPlaceholder.svelte';
	import PrecioPortal from '$lib/components/portal/PrecioPortal.svelte';
	import BultoPortal from '$lib/components/portal/BultoPortal.svelte';
	import { Minus, Plus, Trash2 } from 'lucide-svelte';

	const ruta = $derived($page.params.slug || '');
	const slug = $derived(baseSlug(ruta));
	const prefix = $derived(esPortalEmpresa(ruta) ? rutaEmpresa(slug) : rutaCliente(slug));

	type Linea = {
		codigoArticulo: string;
		descripcion: string;
		cantidad: number;
		precioUnitario: number;
		precio?: number;
		precioSinIva?: number;
		precioConIva?: number;
		ivaIncluido?: boolean;
		subtotal?: number;
		imagen?: string | null;
		unidadesPorBulto?: number | null;
		precioBulto?: number;
		precioUnidad?: number | null;
	};

	let items = $state<Linea[]>([]);
	let total = $state(0);
	let totalSinIva = $state(0);
	let totalConIva = $state(0);
	let ivaIncluido = $state(false);
	let loading = $state(true);
	let enviando = $state(false);
	let error = $state('');
	let enviadoOk = $state(false);
	let preventaNro = $state('');
	let preventasEnviadas = $state<{ tipo?: string; sucursal?: string; numero?: string }[]>([]);
	let saveTimer: ReturnType<typeof setTimeout> | null = null;

	onMount(async () => {
		if (!$portalAuth || $portalAuth.slug !== slug) {
			goto(prefix);
			return;
		}
		await cargar();
	});

	async function cargar() {
		loading = true;
		error = '';
		try {
			const data = await PortalClienteService.getPedido();
			const pedido = data.data;
			aplicarPedido(pedido);
		} catch (e) {
			error = e instanceof Error ? e.message : 'No se pudo cargar el pedido';
		} finally {
			loading = false;
		}
	}

	function fmt(n: number) {
		return Number(n || 0).toLocaleString('es-AR', {
			minimumFractionDigits: 2,
			maximumFractionDigits: 2
		});
	}

	function aplicarPedido(pedido: {
		items?: Linea[];
		importeTotal?: number;
		importeTotalSinIva?: number;
		importeTotalConIva?: number;
		ivaIncluido?: boolean;
	}) {
		items = pedido.items || [];
		ivaIncluido = !!pedido.ivaIncluido;
		totalSinIva = Number(pedido.importeTotalSinIva);
		totalConIva = Number(pedido.importeTotalConIva);
		if (!Number.isFinite(totalSinIva)) {
			totalSinIva = items.reduce((a, i) => a + i.cantidad * (i.precioSinIva ?? i.precioUnitario), 0);
		}
		if (!Number.isFinite(totalConIva)) {
			totalConIva = items.reduce((a, i) => a + i.cantidad * (i.precioConIva ?? i.precioUnitario), 0);
		}
		total = ivaIncluido ? totalConIva : totalSinIva;
	}

	function payload() {
		return items
			.filter((i) => i.cantidad > 0)
			.map((i) => ({ codigoArticulo: i.codigoArticulo, cantidad: i.cantidad }));
	}

	function programarGuardado() {
		if (saveTimer) clearTimeout(saveTimer);
		saveTimer = setTimeout(async () => {
			try {
				const data = await PortalClienteService.guardarPedido(payload());
				aplicarPedido(data.data);
			} catch (e) {
				error = e instanceof Error ? e.message : 'No se pudo guardar';
			}
		}, 350);
	}

	const esAdmin = $derived($portalAuth?.rol === 'admin');

	function redondear2(n: number) {
		return Math.round(n * 100) / 100;
	}

	async function guardarBulto(linea: Linea, n: number | null) {
		try {
			await PortalClienteService.guardarBulto(linea.codigoArticulo, n);
			const bulto = linea.precioBulto ?? linea.precio ?? linea.precioUnitario;
			items = items.map((it) =>
				it.codigoArticulo === linea.codigoArticulo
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

	function setCant(codigo: string, value: number) {
		const n = Math.max(0, value);
		items = items
			.map((i) => (i.codigoArticulo === codigo ? { ...i, cantidad: n } : i))
			.filter((i) => i.cantidad > 0);
		totalSinIva = items.reduce((a, i) => a + i.cantidad * (i.precioSinIva ?? i.precioUnitario), 0);
		totalConIva = items.reduce((a, i) => a + i.cantidad * (i.precioConIva ?? i.precioUnitario), 0);
		total = ivaIncluido ? totalConIva : totalSinIva;
		programarGuardado();
	}

	async function enviar() {
		if (!items.length) return;
		enviando = true;
		error = '';
		try {
			await PortalClienteService.guardarPedido(payload());
			const data = await PortalClienteService.enviarPedido();
			enviadoOk = true;
			preventasEnviadas = data.data?.preventas || (data.data?.preventa ? [data.data.preventa] : []);
			preventaNro = preventasEnviadas[0]?.numero || '';
			items = [];
			total = 0;
			totalSinIva = 0;
			totalConIva = 0;
		} catch (e) {
			error = e instanceof Error ? e.message : 'No se pudo enviar';
		} finally {
			enviando = false;
		}
	}
</script>

<svelte:head>
	<title>Mi pedido</title>
</svelte:head>

<div class="px-4 py-4">
	<h1 class="mb-4 text-2xl font-bold">Tu pedido</h1>

	{#if enviadoOk}
		<div class="rounded-3xl bg-teal-400/15 p-6 text-center ring-1 ring-teal-400/40">
			<p class="text-lg font-semibold text-teal-200">¡Pedido enviado!</p>
			{#if preventasEnviadas.length > 1}
				<p class="mt-2 text-sm text-white/80">
					Se armó en {preventasEnviadas.length} pedidos para respetar el límite de ítems.
				</p>
				<ul class="mt-2 text-sm text-white/70">
					{#each preventasEnviadas as p, i}
						<li>Pedido {i + 1}: {p.numero}</li>
					{/each}
				</ul>
			{:else if preventaNro}
				<p class="mt-1 text-sm text-white/70">Número {preventaNro}</p>
			{/if}
			<p class="mt-3 text-sm text-white/60">Ya lo recibe la empresa. Podés armar uno nuevo cuando quieras.</p>
			<a
				href="{prefix}/catalogo"
				class="mt-5 inline-block rounded-2xl bg-teal-400 px-5 py-3 font-semibold text-slate-950"
			>
				Seguir pidiendo
			</a>
		</div>
	{:else if loading}
		<div class="flex justify-center py-16">
			<div class="h-10 w-10 animate-spin rounded-full border-4 border-teal-400 border-t-transparent"></div>
		</div>
	{:else if items.length === 0}
		<div class="py-16 text-center">
			<p class="text-white/60">Todavía no agregaste productos</p>
			<a href="{prefix}/catalogo" class="mt-4 inline-block text-teal-300 underline">Ir al catálogo</a>
		</div>
	{:else}
		{#if error}
			<p class="mb-3 rounded-xl bg-rose-500/20 px-3 py-2 text-sm text-rose-100">{error}</p>
		{/if}

		<ul class="space-y-3">
			{#each items as linea (linea.codigoArticulo)}
				<li class="flex gap-3 rounded-3xl bg-white/5 p-3 ring-1 ring-white/10">
					<div class="h-20 w-20 overflow-hidden rounded-2xl">
						<ProductPlaceholder nombre={linea.descripcion} imagen={linea.imagen} />
					</div>
					<div class="min-w-0 flex-1">
						<p class="line-clamp-2 font-medium">{linea.descripcion}</p>
						<PrecioPortal
							compacto
							precio={linea.precio ?? linea.precioUnitario}
							precioSinIva={linea.precioSinIva ?? linea.precioUnitario}
							precioConIva={linea.precioConIva ?? linea.precioUnitario}
							ivaIncluido={linea.ivaIncluido ?? ivaIncluido}
						/>
						<BultoPortal
							compacto
							unidadesPorBulto={linea.unidadesPorBulto}
							precioBulto={linea.precioBulto ?? linea.precio}
							precioUnidad={linea.precioUnidad}
							editable={esAdmin}
							onguardar={(n) => guardarBulto(linea, n)}
						/>
						<div class="mt-2 flex items-center gap-2">
							<button
								type="button"
								class="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"
								onclick={() => setCant(linea.codigoArticulo, linea.cantidad - 1)}
							>
								<Minus size={16} />
							</button>
							<span class="min-w-6 text-center font-semibold">{linea.cantidad}</span>
							<button
								type="button"
								class="flex h-9 w-9 items-center justify-center rounded-full bg-teal-400 text-slate-950"
								onclick={() => setCant(linea.codigoArticulo, linea.cantidad + 1)}
							>
								<Plus size={16} />
							</button>
							<button
								type="button"
								class="ml-auto rounded-full p-2 text-rose-300"
								onclick={() => setCant(linea.codigoArticulo, 0)}
								aria-label="Quitar"
							>
								<Trash2 size={18} />
							</button>
						</div>
					</div>
				</li>
			{/each}
		</ul>

		<div class="sticky bottom-24 mt-6 rounded-3xl bg-slate-900 p-4 ring-1 ring-white/10">
			<div class="mb-3 space-y-1">
				<div class="flex items-center justify-between text-sm text-white/70">
					<span>Total sin IVA</span>
					<span>${fmt(totalSinIva)}</span>
				</div>
				<div class="flex items-center justify-between text-lg font-semibold">
					<span>Total con IVA</span>
					<span class="text-teal-300">${fmt(totalConIva)}</span>
				</div>
			</div>
			<button
				type="button"
				class="w-full rounded-2xl bg-teal-400 py-3.5 text-lg font-semibold text-slate-950 disabled:opacity-50"
				onclick={enviar}
				disabled={enviando}
			>
				{enviando ? 'Enviando…' : 'Enviar pedido'}
			</button>
			<p class="mt-2 text-center text-xs text-white/40">Podés seguir cambiándolo hasta que lo envíes</p>
		</div>
	{/if}
</div>
