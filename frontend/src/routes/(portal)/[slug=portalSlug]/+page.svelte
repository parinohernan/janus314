<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import { portalAuth } from '$lib/stores/portalAuthStore';
	import { PortalClienteService } from '$lib/services/PortalClienteService';
	import { baseSlug, esPortalEmpresa, rutaCliente, rutaEmpresa } from '$lib/portal/rutasPortal';

	const ruta = $derived($page.params.slug || '');
	const slug = $derived(baseSlug(ruta));
	const portalEmpresa = $derived(esPortalEmpresa(ruta));

	let empresaNombre = $state('');
	let logoUrl = $state<string | null>(null);
	let codigo = $state('');
	let pin = $state('');
	let clave = $state('');
	let error = $state('');
	let loading = $state(false);
	let cargandoEmpresa = $state(true);
	let empresaOk = $state(false);

	function destino(session: { rol: string; slug: string; cliente?: { codigo: string } | null }) {
		const staff = session.rol === 'vendedor' || session.rol === 'admin';
		const prefix = staff ? rutaEmpresa(session.slug) : rutaCliente(session.slug);
		if (staff && !session.cliente?.codigo) return `${prefix}/elegir-cliente`;
		return `${prefix}/catalogo`;
	}

	onMount(async () => {
		if ($portalAuth && $portalAuth.slug === slug) {
			goto(destino($portalAuth));
			return;
		}
		if ($portalAuth && $portalAuth.slug !== slug) {
			portalAuth.logout();
		}
		try {
			const info = await PortalClienteService.infoEmpresa(slug);
			empresaNombre = info.nombre;
			logoUrl = info.logoUrl || null;
			empresaOk = true;
		} catch (e) {
			error = e instanceof Error ? e.message : 'No encontramos esta empresa';
			empresaOk = false;
		} finally {
			cargandoEmpresa = false;
		}
	});

	async function entrarCliente() {
		error = '';
		loading = true;
		try {
			await PortalClienteService.login(slug, codigo.trim(), pin.trim());
			try {
				const pedido = await PortalClienteService.getPedido();
				const items = pedido.data?.items || [];
				if (items.length > 0 && typeof sessionStorage !== 'undefined') {
					sessionStorage.setItem('portalWelcomePedido', '1');
				}
			} catch {
				/* el catálogo carga el pedido igual */
			}
			goto(`${rutaCliente(slug)}/catalogo`);
		} catch (e) {
			error = e instanceof Error ? e.message : 'No se pudo entrar';
		} finally {
			loading = false;
		}
	}

	const campo =
		'w-full rounded-2xl border border-white/10 bg-white/[0.07] px-4 py-3.5 text-lg outline-none transition placeholder:text-white/25 ring-teal-400/80 focus:border-teal-400/40 focus:bg-white/10 focus:ring-2';
	const inicial = $derived((empresaNombre || '?').trim().charAt(0).toUpperCase());

	async function entrarEmpresa() {
		error = '';
		loading = true;
		try {
			const session = await PortalClienteService.loginEmpresa(slug, codigo.trim(), clave.trim());
			goto(destino(session));
		} catch (e) {
			error = e instanceof Error ? e.message : 'No se pudo entrar';
		} finally {
			loading = false;
		}
	}
</script>

<svelte:head>
	<title>{empresaNombre || 'Pedidos'} · {portalEmpresa ? 'Empresa' : 'Portal'}</title>
	<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
</svelte:head>

<div class="flex min-h-[100dvh] flex-col">
	{#if cargandoEmpresa}
		<div class="flex flex-1 items-center justify-center">
			<div class="h-12 w-12 animate-spin rounded-full border-4 border-teal-400 border-t-transparent"></div>
		</div>
	{:else if !empresaOk}
		<div class="flex flex-1 flex-col items-center justify-center px-5 text-center">
			<p class="text-lg font-semibold">Este enlace no está activo</p>
			<p class="mt-2 text-sm text-white/60">{error}</p>
		</div>
	{:else}
		<div
			class="relative h-[42dvh] min-h-[220px] w-full shrink-0 overflow-hidden pt-[env(safe-area-inset-top)]"
		>
			<img
				src="/distribuidora.jpeg"
				alt=""
				class="absolute inset-0 h-full w-full object-cover object-[center_38%]"
			/>
			<div class="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/25 to-black/45"></div>
		</div>

		<div
			class="relative z-10 -mt-12 flex flex-1 flex-col rounded-t-[1.75rem] bg-slate-950 px-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] shadow-[0_-12px_40px_rgba(0,0,0,0.35)]"
		>
			<div class="mx-auto w-full max-w-lg">
				<div class="mb-7 flex flex-col items-center text-center">
					{#if logoUrl}
						<img
							src={logoUrl}
							alt={empresaNombre}
							class="-mt-10 mb-3 h-[4.5rem] w-[4.5rem] rounded-2xl bg-white object-contain p-1.5 shadow-xl ring-4 ring-slate-950"
						/>
					{:else}
						<div
							class="-mt-10 mb-3 flex h-[4.5rem] w-[4.5rem] items-center justify-center rounded-2xl bg-gradient-to-br from-teal-400 to-emerald-600 text-2xl font-black shadow-xl ring-4 ring-slate-950"
						>
							{inicial}
						</div>
					{/if}
					<h1 class="max-w-[18rem] text-xl font-semibold leading-snug tracking-tight">
						{empresaNombre}
					</h1>
					<p class="mt-1 text-sm text-white/50">
						{portalEmpresa ? 'Acceso del equipo' : 'Hacé tu pedido'}
					</p>
				</div>

				{#if portalEmpresa}
					<form
						class="space-y-3.5"
						onsubmit={(e) => {
							e.preventDefault();
							entrarEmpresa();
						}}
					>
						<label class="block">
							<span class="mb-1.5 block text-xs font-medium uppercase tracking-wider text-white/45">Usuario</span>
							<input class={campo} bind:value={codigo} autocomplete="username" required />
						</label>
						<label class="block">
							<span class="mb-1.5 block text-xs font-medium uppercase tracking-wider text-white/45">Contraseña</span>
							<input
								class={campo}
								bind:value={clave}
								type="password"
								autocomplete="current-password"
								required
							/>
						</label>
						{#if error}
							<p class="rounded-xl bg-rose-500/20 px-3 py-2 text-center text-sm text-rose-200">{error}</p>
						{/if}
						<button
							type="submit"
							class="mt-1 w-full rounded-2xl bg-teal-400 py-3.5 text-base font-semibold text-slate-950 shadow-[0_8px_24px_rgba(45,212,191,0.28)] disabled:opacity-50"
							disabled={loading}
						>
							{loading ? 'Entrando…' : 'Entrar'}
						</button>
					</form>
				{:else}
					<form
						class="space-y-3.5"
						onsubmit={(e) => {
							e.preventDefault();
							entrarCliente();
						}}
					>
						<label class="block">
							<span class="mb-1.5 block text-xs font-medium uppercase tracking-wider text-white/45">Código de cliente</span>
							<input
								class="{campo} text-center tracking-wide"
								bind:value={codigo}
								autocomplete="username"
								inputmode="text"
								required
							/>
						</label>
						<label class="block">
							<span class="mb-1.5 block text-xs font-medium uppercase tracking-wider text-white/45">Clave de 8 dígitos</span>
							<input
								class="{campo} text-center text-2xl tracking-[0.35em]"
								bind:value={pin}
								type="password"
								inputmode="numeric"
								pattern="[0-9]*"
								maxlength="8"
								autocomplete="current-password"
								required
							/>
						</label>
						{#if error}
							<p class="rounded-xl bg-rose-500/20 px-3 py-2 text-center text-sm text-rose-200">{error}</p>
						{/if}
						<button
							type="submit"
							class="mt-1 w-full rounded-2xl bg-teal-400 py-3.5 text-base font-semibold text-slate-950 shadow-[0_8px_24px_rgba(45,212,191,0.28)] disabled:opacity-50"
							disabled={loading}
						>
							{loading ? 'Entrando…' : 'Entrar'}
						</button>
					</form>
				{/if}
			</div>
		</div>
	{/if}
</div>
