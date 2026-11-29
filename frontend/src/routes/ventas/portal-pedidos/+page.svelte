<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { PortalAdminService } from '$lib/services/PortalAdminService';
	import Button from '$lib/components/ui/Button.svelte';

	let loading = true;
	let error: string | null = null;
	let items: any[] = [];
	let estado = '';
	let page = 1;
	let totalPages = 1;

	async function cargar() {
		loading = true;
		error = null;
		try {
			const data = await PortalAdminService.listarPedidos({
				page,
				estado: estado || undefined
			});
			items = data.items || [];
			totalPages = data.totalPages || 1;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Error al cargar';
		} finally {
			loading = false;
		}
	}

	onMount(cargar);
</script>

<svelte:head>
	<title>Pedidos portal</title>
</svelte:head>

<div class="container mx-auto px-4 py-6">
	<div class="mb-6 flex flex-wrap items-center justify-between gap-3">
		<h1 class="text-2xl font-bold text-gray-800">Pedidos del portal</h1>
		<div class="flex gap-2">
			<select
				class="rounded-md border border-gray-300 px-3 py-2 text-sm"
				bind:value={estado}
				on:change={() => {
					page = 1;
					cargar();
				}}
			>
				<option value="">Todos</option>
				<option value="borrador">Sin enviar</option>
				<option value="enviado">Enviados</option>
			</select>
		</div>
	</div>

	{#if error}
		<p class="mb-4 rounded bg-red-100 px-3 py-2 text-red-700">{error}</p>
	{/if}

	{#if loading}
		<div class="flex justify-center py-16">
			<div class="h-10 w-10 animate-spin rounded-full border-4 border-teal-500 border-t-transparent"></div>
		</div>
	{:else if items.length === 0}
		<p class="text-gray-500">Todavía no hay pedidos del portal.</p>
	{:else}
		<div class="overflow-x-auto rounded-lg bg-white shadow">
			<table class="min-w-full text-sm">
				<thead class="bg-gray-50 text-left text-gray-600">
					<tr>
						<th class="px-4 py-3">Cliente</th>
						<th class="px-4 py-3">Origen</th>
						<th class="px-4 py-3">Estado</th>
						<th class="px-4 py-3">Ítems</th>
						<th class="px-4 py-3">Total</th>
						<th class="px-4 py-3">Actualizado</th>
						<th class="px-4 py-3"></th>
					</tr>
				</thead>
				<tbody>
					{#each items as p}
						<tr class="border-t hover:bg-gray-50">
							<td class="px-4 py-3">
								<div class="font-medium">{p.clienteNombre}</div>
								<div class="text-xs text-gray-500">{p.clienteCodigo}</div>
							</td>
							<td class="px-4 py-3 text-xs text-gray-600">
								{#if p.origen === 'vendedor'}
									Vendedor {p.vendedorCodigo || ''}
								{:else}
									Cliente
								{/if}
							</td>
							<td class="px-4 py-3">
								{#if p.estado === 'borrador'}
									<span class="rounded-full bg-amber-100 px-2 py-1 text-xs text-amber-800">Sin enviar</span>
								{:else}
									<span class="rounded-full bg-green-100 px-2 py-1 text-xs text-green-800">Enviado</span>
								{/if}
							</td>
							<td class="px-4 py-3">{p.items?.length || 0}</td>
							<td class="px-4 py-3">
								${Number(p.importeTotal || 0).toLocaleString('es-AR', { minimumFractionDigits: 2 })}
							</td>
							<td class="px-4 py-3 text-gray-500">
								{p.updatedAt ? new Date(p.updatedAt).toLocaleString('es-AR') : '—'}
							</td>
							<td class="px-4 py-3 text-right">
								<Button variant="secondary" on:click={() => goto(`/ventas/portal-pedidos/${p.id}`)}>
									Ver
								</Button>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		{#if totalPages > 1}
			<div class="mt-4 flex justify-center gap-2">
				<button class="rounded border px-3 py-1" disabled={page <= 1} on:click={() => { page -= 1; cargar(); }}>Anterior</button>
				<span class="py-1 text-sm">{page} / {totalPages}</span>
				<button class="rounded border px-3 py-1" disabled={page >= totalPages} on:click={() => { page += 1; cargar(); }}>Siguiente</button>
			</div>
		{/if}
	{/if}
</div>
