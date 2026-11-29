<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import { PortalAdminService } from '$lib/services/PortalAdminService';
	import Button from '$lib/components/ui/Button.svelte';

	let loading = true;
	let error: string | null = null;
	let pedido: any = null;

	const accionLabel: Record<string, string> = {
		agrego: 'Agregó',
		quito: 'Quitó',
		modifico: 'Modificó'
	};

	onMount(async () => {
		try {
			pedido = await PortalAdminService.getPedido(Number($page.params.id));
		} catch (err) {
			error = err instanceof Error ? err.message : 'Error al cargar';
		} finally {
			loading = false;
		}
	});
</script>

<svelte:head>
	<title>Pedido portal</title>
</svelte:head>

<div class="container mx-auto max-w-4xl px-4 py-6">
	<div class="mb-4">
		<Button variant="secondary" on:click={() => goto('/ventas/portal-pedidos')}>Volver</Button>
	</div>

	{#if loading}
		<div class="flex justify-center py-16">
			<div class="h-10 w-10 animate-spin rounded-full border-4 border-teal-500 border-t-transparent"></div>
		</div>
	{:else if error}
		<p class="rounded bg-red-100 px-3 py-2 text-red-700">{error}</p>
	{:else if pedido}
		<div class="rounded-lg bg-white p-6 shadow">
			<div class="mb-4 flex flex-wrap items-start justify-between gap-3">
				<div>
					<h1 class="text-2xl font-bold text-gray-800">{pedido.clienteNombre}</h1>
					<p class="text-sm text-gray-500">Cliente {pedido.clienteCodigo}</p>
				</div>
				{#if pedido.estado === 'borrador'}
					<span class="rounded-full bg-amber-100 px-3 py-1 text-sm text-amber-800">Sin enviar</span>
				{:else}
					<span class="rounded-full bg-green-100 px-3 py-1 text-sm text-green-800">Enviado</span>
				{/if}
			</div>

			{#if pedido.preventas?.length}
				<p class="mb-4 text-sm">
					{pedido.preventas.length > 1 ? 'Preventas' : 'Preventa'}
					{#each pedido.preventas as p, i}
						{#if i > 0}<span class="text-gray-400"> · </span>{/if}
						<a
							class="text-teal-700 underline"
							href="/ventas/preventas/nueva?editar={p.tipo}/{p.sucursal}/{p.numero}"
						>
							{p.tipo}-{p.sucursal}-{p.numero}
						</a>
					{/each}
				</p>
			{:else if pedido.preventa}
				<p class="mb-4 text-sm">
					Preventa
					<a
						class="text-teal-700 underline"
						href="/ventas/preventas/nueva?editar={pedido.preventa.tipo}/{pedido.preventa.sucursal}/{pedido.preventa.numero}"
					>
						{pedido.preventa.tipo}-{pedido.preventa.sucursal}-{pedido.preventa.numero}
					</a>
				</p>
			{/if}

			<h2 class="mb-2 font-semibold text-gray-800">Ítems actuales</h2>
			{#if !pedido.items?.length}
				<p class="mb-6 text-sm text-gray-500">El pedido está vacío.</p>
			{:else}
				<table class="mb-8 min-w-full text-sm">
					<thead class="text-left text-gray-500">
						<tr>
							<th class="py-2">Artículo</th>
							<th class="py-2">Cant.</th>
							<th class="py-2">Precio</th>
							<th class="py-2">Subtotal</th>
						</tr>
					</thead>
					<tbody>
						{#each pedido.items as it}
							<tr class="border-t">
								<td class="py-2">
									<div>{it.descripcion}</div>
									<div class="text-xs text-gray-400">{it.codigoArticulo}</div>
								</td>
								<td class="py-2">{it.cantidad}</td>
								<td class="py-2">${Number(it.precioUnitario).toFixed(2)}</td>
								<td class="py-2">${(it.cantidad * it.precioUnitario).toFixed(2)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
				<p class="mb-8 text-right font-semibold">
					Total ${Number(pedido.importeTotal).toLocaleString('es-AR', { minimumFractionDigits: 2 })}
				</p>
			{/if}

			<h2 class="mb-2 font-semibold text-gray-800">Historial de cambios</h2>
			{#if !pedido.eventos?.length}
				<p class="text-sm text-gray-500">Todavía no hay movimientos.</p>
			{:else}
				<ol class="space-y-3 border-l-2 border-teal-200 pl-4">
					{#each pedido.eventos as ev}
						<li>
							<p class="text-sm">
								<span class="font-medium">{accionLabel[ev.accion] || ev.accion}</span>
								{ev.descripcion || ev.codigoArticulo}
							</p>
							<p class="text-xs text-gray-500">
								{ev.cantidadAnterior ?? 0} → {ev.cantidadNueva ?? 0}
								· {ev.createdAt ? new Date(ev.createdAt).toLocaleString('es-AR') : ''}
							</p>
						</li>
					{/each}
				</ol>
			{/if}
		</div>
	{/if}
</div>
