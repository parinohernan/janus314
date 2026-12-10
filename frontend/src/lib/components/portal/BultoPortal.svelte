<script lang="ts">
	let {
		unidadesPorBulto = null,
		precioBulto = 0,
		precioUnidad = null,
		compacto = false,
		editable = false,
		onguardar
	}: {
		unidadesPorBulto?: number | null;
		precioBulto?: number;
		precioUnidad?: number | null;
		compacto?: boolean;
		editable?: boolean;
		onguardar?: (n: number | null) => void | Promise<void>;
	} = $props();

	let texto = $state(
		typeof unidadesPorBulto === 'number' && unidadesPorBulto >= 1 ? String(unidadesPorBulto) : ''
	);
	let guardando = $state(false);

	function fmt(n: number) {
		return Number(n || 0).toLocaleString('es-AR', {
			minimumFractionDigits: 2,
			maximumFractionDigits: 2
		});
	}

	function parseTexto(raw: string): number | null {
		const t = raw.trim();
		if (!t) return null;
		const n = parseInt(t, 10);
		if (!Number.isFinite(n) || n < 1) return null;
		return n;
	}

	const nLocal = $derived(parseTexto(texto));
	const tieneBulto = $derived(nLocal != null);
	const cUnit = $derived(
		nLocal != null && precioBulto
			? precioBulto / nLocal
			: nLocal != null && precioUnidad != null
				? precioUnidad
				: null
	);

	async function confirmar() {
		if (!editable || !onguardar) return;
		const actual =
			typeof unidadesPorBulto === 'number' && unidadesPorBulto >= 1 ? unidadesPorBulto : null;
		const siguiente = parseTexto(texto);
		texto = siguiente != null ? String(siguiente) : '';
		if (siguiente === actual) return;
		guardando = true;
		try {
			await onguardar(siguiente);
		} catch {
			texto = actual != null ? String(actual) : '';
		} finally {
			guardando = false;
		}
	}
</script>

<div class={compacto ? 'space-y-0.5 text-[11px] leading-tight text-white/70' : 'space-y-0.5 text-xs text-white/70'}>
	<p class="flex flex-wrap items-center gap-1">
		Bulto:
		{#if editable}
			<input
				class="w-14 rounded-lg border border-white/20 bg-slate-950 px-1.5 py-0.5 text-center font-semibold text-white outline-none ring-teal-400 focus:ring-1"
				inputmode="numeric"
				pattern="[0-9]*"
				placeholder="—"
				aria-label="Unidades por bulto"
				bind:value={texto}
				disabled={guardando}
				onblur={() => confirmar()}
				onkeydown={(e) => {
					if (e.key === 'Enter') {
						(e.currentTarget as HTMLInputElement).blur();
					}
				}}
			/>
			<span class="font-semibold text-white/90">un.</span>
			{#if nLocal == null}
				<span class="text-amber-200">consultar</span>
			{/if}
		{:else if tieneBulto}
			<span class="font-semibold text-white/90">{nLocal} un.</span>
		{:else}
			<span class="font-semibold text-amber-200">consultar</span>
		{/if}
	</p>
	{#if tieneBulto && cUnit != null}
		<p class="text-white/55">c/u ${fmt(cUnit)} final</p>
	{/if}
</div>
