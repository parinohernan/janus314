<script lang="ts">
	let {
		precio = 0,
		precioSinIva = 0,
		precioConIva = 0,
		ivaIncluido = false,
		compacto = false
	}: {
		precio?: number;
		precioSinIva?: number;
		precioConIva?: number;
		ivaIncluido?: boolean;
		compacto?: boolean;
	} = $props();

	function fmt(n: number) {
		return Number(n || 0).toLocaleString('es-AR', {
			minimumFractionDigits: 2,
			maximumFractionDigits: 2
		});
	}

	const principal = $derived(precio || (ivaIncluido ? precioConIva : precioSinIva));
	const secundario = $derived(ivaIncluido ? precioSinIva : precioConIva);
	const etiquetaSec = $derived(ivaIncluido ? 's/IVA' : 'c/IVA');
</script>

<div class={compacto ? '' : 'space-y-0.5'}>
	<p class="{compacto ? 'text-base' : 'text-lg'} font-bold text-teal-300">
		${fmt(principal)}
	</p>
	<p class="text-[11px] leading-tight text-white/55">
		{ivaIncluido ? 'IVA incluido' : 'sin IVA'}
		{#if secundario > 0 && Math.abs(secundario - principal) > 0.009}
			· {etiquetaSec} ${fmt(secundario)}
		{/if}
	</p>
</div>
