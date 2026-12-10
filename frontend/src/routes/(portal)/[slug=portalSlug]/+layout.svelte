<script lang="ts">
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import { portalAuth } from '$lib/stores/portalAuthStore';
	import { PortalClienteService } from '$lib/services/PortalClienteService';
	import { baseSlug, esPortalEmpresa, rutaCliente, rutaEmpresa } from '$lib/portal/rutasPortal';
	import { ShoppingBag, LayoutGrid, LogOut, History, Users } from 'lucide-svelte';

	let { children } = $props();

	const ruta = $derived($page.params.slug || '');
	const slug = $derived(baseSlug(ruta));
	const portalEmpresa = $derived(esPortalEmpresa(ruta));
	const path = $derived($page.url.pathname);
	const esLogin = $derived(path === `/${ruta}` || path === `/${ruta}/`);
	const enCatalogo = $derived(path.includes('/catalogo'));
	const enPedido = $derived(path.includes('/pedido'));
	const enHistorial = $derived(path.includes('/historial'));
	const enElegirCliente = $derived(path.includes('/elegir-cliente'));
	const logueado = $derived(!!$portalAuth && $portalAuth.slug === slug);
	const esVendedor = $derived($portalAuth?.rol === 'vendedor' || $portalAuth?.rol === 'admin');
	const esAdmin = $derived($portalAuth?.rol === 'admin');
	const clienteElegido = $derived(!!$portalAuth?.cliente?.codigo);
	const puedePedir = $derived(logueado && (!esVendedor || clienteElegido));
	const prefix = $derived(esVendedor ? rutaEmpresa(slug) : rutaCliente(slug));

	let razonSocial = $state('');
	let logoUrl = $state<string | null>(null);

	const nombreVisible = $derived(
		razonSocial || $portalAuth?.empresa?.nombre || ''
	);
	const logoVisible = $derived(logoUrl || $portalAuth?.empresa?.logoUrl || null);
	const inicial = $derived((nombreVisible || '?').trim().charAt(0).toUpperCase());

	async function cargarEmpresa(s: string) {
		if (!s) return;
		try {
			const info = await PortalClienteService.infoEmpresa(s);
			razonSocial = info.nombre;
			logoUrl = info.logoUrl;
		} catch {
			razonSocial = $portalAuth?.empresa?.nombre || '';
			logoUrl = $portalAuth?.empresa?.logoUrl || null;
		}
	}

	$effect(() => {
		cargarEmpresa(slug);
	});

	$effect(() => {
		if (!logueado || esLogin) return;
		if (esVendedor && !portalEmpresa) {
			const resto = path.slice(`/${ruta}`.length) || '/catalogo';
			goto(`${rutaEmpresa(slug)}${resto}`);
			return;
		}
		if (!esVendedor && portalEmpresa) {
			goto(`${rutaCliente(slug)}/catalogo`);
			return;
		}
		if (esVendedor && !clienteElegido && !enElegirCliente) {
			goto(`${rutaEmpresa(slug)}/elegir-cliente`);
		}
	});

	function salir() {
		portalAuth.logout();
		goto(esVendedor ? rutaEmpresa(slug) : rutaCliente(slug));
	}
</script>

<div class="portal-shell min-h-[100dvh] bg-slate-950 text-white">
	{#if !esLogin}
	<header class="sticky top-0 z-20 border-b border-white/10 bg-slate-950/95 backdrop-blur">
		<div class="mx-auto flex max-w-lg items-center gap-3 px-4 py-3">
			{#if logoVisible}
				<img
					src={logoVisible}
					alt={nombreVisible}
					class="h-12 w-12 shrink-0 rounded-xl bg-white object-contain p-1"
				/>
			{:else}
				<div
					class="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-emerald-600 text-lg font-black"
				>
					{inicial}
				</div>
			{/if}
			<div class="min-w-0 flex-1">
				<p class="truncate text-base font-semibold leading-tight">{nombreVisible || 'Portal de pedidos'}</p>
				{#if logueado && esVendedor}
					<p class="truncate text-xs text-teal-300/80">
						{esAdmin ? 'Admin' : 'Vendedor'}
						{$portalAuth?.vendedor?.nombre || $portalAuth?.vendedor?.codigo}
					</p>
					{#if clienteElegido}
						<p class="truncate text-xs text-white/60">Cliente: {$portalAuth?.cliente?.nombre}</p>
					{:else}
						<p class="truncate text-xs text-white/60">Elegí un cliente</p>
					{/if}
				{:else if logueado}
					<p class="truncate text-xs text-white/60">Hola, {$portalAuth?.cliente?.nombre}</p>
				{:else}
					<p class="truncate text-xs text-teal-300/80">Portal de pedidos</p>
				{/if}
			</div>
			{#if logueado && !esLogin}
				<div class="flex shrink-0 items-center gap-1">
					{#if esVendedor}
						<a
							href="{prefix}/elegir-cliente"
							class="rounded-full p-2 {enElegirCliente ? 'text-teal-300 bg-white/10' : 'text-white/70 hover:bg-white/10'}"
							aria-label="Cambiar cliente"
							title="Cambiar cliente"
						>
							<Users size={20} />
						</a>
					{/if}
					<a
						href="{prefix}/historial"
						class="rounded-full p-2 {enHistorial ? 'text-teal-300 bg-white/10' : 'text-white/70 hover:bg-white/10'}"
						aria-label="Historial de pedidos"
						title="Historial de pedidos"
					>
						<History size={20} />
					</a>
					<button
						type="button"
						class="rounded-full p-2 text-white/70 hover:bg-white/10"
						onclick={salir}
						aria-label="Salir"
					>
						<LogOut size={20} />
					</button>
				</div>
			{/if}
		</div>
	</header>
	{/if}

	<div class="{esLogin ? '' : 'mx-auto max-w-lg'} {puedePedir && !esLogin ? 'pb-24' : ''}">
		{@render children()}
	</div>

	{#if puedePedir && !esLogin && !enElegirCliente}
		<nav
			class="fixed bottom-0 left-0 right-0 z-30 border-t border-white/10 bg-slate-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
		>
			<div class="mx-auto grid max-w-lg grid-cols-2">
				<a
					href="{prefix}/catalogo"
					class="flex flex-col items-center gap-1 py-3 text-xs {enCatalogo
						? 'text-teal-300'
						: 'text-white/60'}"
				>
					<LayoutGrid size={22} />
					Catálogo
				</a>
				<a
					href="{prefix}/pedido"
					class="flex flex-col items-center gap-1 py-3 text-xs {enPedido
						? 'text-teal-300'
						: 'text-white/60'}"
				>
					<ShoppingBag size={22} />
					Mi pedido
				</a>
			</div>
		</nav>
	{/if}
</div>

<style>
	.portal-shell {
		font-family: ui-sans-serif, system-ui, sans-serif;
	}
</style>
