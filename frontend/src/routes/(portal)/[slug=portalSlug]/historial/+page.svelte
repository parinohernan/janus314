<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import { portalAuth } from '$lib/stores/portalAuthStore';
	import { baseSlug, esPortalEmpresa, rutaCliente, rutaEmpresa } from '$lib/portal/rutasPortal';
	import { Construction } from 'lucide-svelte';

	const ruta = $derived($page.params.slug || '');
	const slug = $derived(baseSlug(ruta));
	const prefix = $derived(esPortalEmpresa(ruta) ? rutaEmpresa(slug) : rutaCliente(slug));

	onMount(() => {
		if (!$portalAuth || $portalAuth.slug !== slug) {
			goto(prefix);
		}
	});
</script>

<svelte:head>
	<title>Historial de pedidos</title>
</svelte:head>

<div class="flex min-h-[70dvh] flex-col items-center justify-center px-6 py-12 text-center">
	<div class="mb-5 flex h-20 w-20 items-center justify-center rounded-3xl bg-amber-400/15 text-amber-300">
		<Construction size={40} />
	</div>
	<h1 class="text-2xl font-bold">Historial de pedidos</h1>
	<p class="mt-2 text-lg text-teal-200">Sección en desarrollo</p>
	<p class="mt-3 max-w-sm text-sm leading-relaxed text-white/60">
		Pronto vas a poder ver acá los pedidos que ya enviaste. Mientras tanto seguí armando el pedido actual desde el catálogo.
	</p>
	<a
		href="{prefix}/catalogo"
		class="mt-8 rounded-2xl bg-teal-400 px-6 py-3 font-semibold text-slate-950"
	>
		Volver al catálogo
	</a>
</div>
