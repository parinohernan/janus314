<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import { portalAuth } from '$lib/stores/portalAuthStore';
	import { PortalClienteService } from '$lib/services/PortalClienteService';

	const slug = $derived($page.params.slug || '');

	let modo = $state<'cliente' | 'vendedor'>('cliente');
	let empresaNombre = $state('');
	let codigo = $state('');
	let pin = $state('');
	let clave = $state('');
	let error = $state('');
	let loading = $state(false);
	let cargandoEmpresa = $state(true);
	let empresaOk = $state(false);

	function destino(session: { rol: string; cliente?: { codigo: string } | null }) {
		if (session.rol === 'vendedor' && !session.cliente?.codigo) {
			return `/${slug}/elegir-cliente`;
		}
		return `/${slug}/catalogo`;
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
			goto(`/${slug}/catalogo`);
		} catch (e) {
			error = e instanceof Error ? e.message : 'No se pudo entrar';
		} finally {
			loading = false;
		}
	}

	async function entrarVendedor() {
		error = '';
		loading = true;
		try {
			const session = await PortalClienteService.loginVendedor(slug, codigo.trim(), clave.trim());
			goto(destino(session));
		} catch (e) {
			error = e instanceof Error ? e.message : 'No se pudo entrar';
		} finally {
			loading = false;
		}
	}
</script>

<svelte:head>
	<title>{empresaNombre || 'Pedidos'} · Portal</title>
	<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
</svelte:head>

<div class="flex min-h-[100dvh] flex-col justify-center px-5 py-10">
	{#if cargandoEmpresa}
		<div class="flex justify-center">
			<div class="h-12 w-12 animate-spin rounded-full border-4 border-teal-400 border-t-transparent"></div>
		</div>
	{:else if !empresaOk}
		<div class="text-center">
			<p class="text-lg font-semibold">Este enlace no está activo</p>
			<p class="mt-2 text-sm text-white/60">{error}</p>
		</div>
	{:else}
		<div class="mb-6 text-center">
			<h1 class="text-xl font-bold tracking-tight">Ingresar</h1>
			<p class="mt-1 text-sm text-teal-200/80">Pedí cuando quieras, desde el celular</p>
		</div>

		<div class="mb-5 grid grid-cols-2 rounded-2xl bg-white/5 p-1">
			<button
				type="button"
				class="rounded-xl py-2 text-sm font-semibold {modo === 'cliente' ? 'bg-teal-400 text-slate-950' : 'text-white/70'}"
				onclick={() => {
					modo = 'cliente';
					error = '';
				}}
			>
				Cliente
			</button>
			<button
				type="button"
				class="rounded-xl py-2 text-sm font-semibold {modo === 'vendedor' ? 'bg-teal-400 text-slate-950' : 'text-white/70'}"
				onclick={() => {
					modo = 'vendedor';
					error = '';
				}}
			>
				Vendedor
			</button>
		</div>

		{#if modo === 'cliente'}
			<form class="space-y-4" onsubmit={(e) => { e.preventDefault(); entrarCliente(); }}>
				<label class="block">
					<span class="mb-1 block text-sm text-white/70">Código de cliente</span>
					<input
						class="w-full rounded-2xl border border-white/10 bg-white/5 px-4 py-3.5 text-lg tracking-wide outline-none ring-teal-400 focus:ring-2"
						bind:value={codigo}
						autocomplete="username"
						inputmode="text"
						required
					/>
				</label>
				<label class="block">
					<span class="mb-1 block text-sm text-white/70">Contraseña (8 dígitos)</span>
					<input
						class="w-full rounded-2xl border border-white/10 bg-white/5 px-4 py-3.5 text-center text-2xl tracking-[0.4em] outline-none ring-teal-400 focus:ring-2"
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
					class="w-full rounded-2xl bg-teal-400 py-3.5 text-lg font-semibold text-slate-950 disabled:opacity-50"
					disabled={loading}
				>
					{loading ? 'Entrando…' : 'Entrar'}
				</button>
			</form>
		{:else}
			<form class="space-y-4" onsubmit={(e) => { e.preventDefault(); entrarVendedor(); }}>
				<label class="block">
					<span class="mb-1 block text-sm text-white/70">Código de vendedor</span>
					<input
						class="w-full rounded-2xl border border-white/10 bg-white/5 px-4 py-3.5 text-lg tracking-wide outline-none ring-teal-400 focus:ring-2"
						bind:value={codigo}
						autocomplete="username"
						required
					/>
				</label>
				<label class="block">
					<span class="mb-1 block text-sm text-white/70">Contraseña</span>
					<input
						class="w-full rounded-2xl border border-white/10 bg-white/5 px-4 py-3.5 text-lg outline-none ring-teal-400 focus:ring-2"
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
					class="w-full rounded-2xl bg-teal-400 py-3.5 text-lg font-semibold text-slate-950 disabled:opacity-50"
					disabled={loading}
				>
					{loading ? 'Entrando…' : 'Entrar'}
				</button>
			</form>
		{/if}
	{/if}
</div>
