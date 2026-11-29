<script lang="ts">
	let { nivel = 'medium' }: { nivel?: 'empty' | 'low' | 'medium' | 'high' } = $props();

	const barras = $derived(nivel === 'high' ? 3 : nivel === 'medium' ? 2 : nivel === 'low' ? 1 : 0);
	const color = $derived(
		nivel === 'high' ? '#34d399' : nivel === 'medium' ? '#fbbf24' : nivel === 'low' ? '#fb7185' : '#64748b'
	);
	const titulo = $derived(
		nivel === 'high' ? 'Stock alto' : nivel === 'medium' ? 'Stock medio' : nivel === 'low' ? 'Stock bajo' : 'Sin stock'
	);
</script>

<div
	class="inline-flex items-center gap-1 rounded-full bg-slate-950/70 px-1.5 py-1 backdrop-blur-sm"
	title={titulo}
	aria-label={titulo}
>
	<svg width="22" height="12" viewBox="0 0 22 12" fill="none" aria-hidden="true">
		<rect x="0.75" y="1.75" width="17.5" height="8.5" rx="1.8" stroke="white" stroke-opacity="0.85" stroke-width="1.5" />
		<rect x="19.2" y="4" width="2.2" height="4" rx="0.6" fill="white" fill-opacity="0.85" />
		{#if barras >= 1}
			<rect x="2.4" y="3.3" width="4.2" height="5.4" rx="0.6" fill={color} />
		{/if}
		{#if barras >= 2}
			<rect x="7.2" y="3.3" width="4.2" height="5.4" rx="0.6" fill={color} />
		{/if}
		{#if barras >= 3}
			<rect x="12" y="3.3" width="4.2" height="5.4" rx="0.6" fill={color} />
		{/if}
	</svg>
</div>
