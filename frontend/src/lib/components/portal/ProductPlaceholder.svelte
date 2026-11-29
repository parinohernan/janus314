<script lang="ts">
	let { nombre = '', imagen = null }: { nombre?: string; imagen?: string | null } = $props();
	const inicial = $derived((nombre || '?').trim().charAt(0).toUpperCase());
</script>

{#if imagen}
	<img src={imagen} alt={nombre} class="h-full w-full object-cover" />
{:else}
	<div
		class="flex h-full w-full items-center justify-center bg-gradient-to-br from-teal-400 via-emerald-500 to-cyan-600 text-4xl font-black text-white/90"
	>
		{inicial}
	</div>
{/if}
