<script lang="ts">
	import { X, ChevronLeft, ChevronRight } from 'lucide-svelte';

	let {
		nombre = '',
		imagenes = [],
		oncerrar
	}: {
		nombre?: string;
		imagenes: string[];
		oncerrar: () => void;
	} = $props();

	let indice = $state(0);
	let startX = 0;

	const total = $derived(imagenes.length);
	const actual = $derived(imagenes[indice] || null);

	function anterior() {
		if (total < 2) return;
		indice = (indice - 1 + total) % total;
	}

	function siguiente() {
		if (total < 2) return;
		indice = (indice + 1) % total;
	}

	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape') oncerrar();
		if (e.key === 'ArrowLeft') anterior();
		if (e.key === 'ArrowRight') siguiente();
	}

	function pointerDown(e: PointerEvent) {
		startX = e.clientX;
	}

	function pointerUp(e: PointerEvent) {
		const dx = e.clientX - startX;
		if (dx > 40) anterior();
		else if (dx < -40) siguiente();
	}
</script>

<svelte:window onkeydown={onKey} />

<div
	class="fixed inset-0 z-[60] flex flex-col bg-black/90"
	role="dialog"
	aria-modal="true"
	aria-label={nombre || 'Fotos del producto'}
>
	<div class="flex items-center justify-between px-4 py-3 text-white">
		<p class="min-w-0 flex-1 truncate pr-3 text-sm font-medium">{nombre}</p>
		<button
			type="button"
			class="rounded-full p-2 text-white/80 hover:bg-white/10"
			onclick={oncerrar}
			aria-label="Cerrar"
		>
			<X size={22} />
		</button>
	</div>

	<div
		class="relative flex min-h-0 flex-1 items-center justify-center px-2"
		onpointerdown={pointerDown}
		onpointerup={pointerUp}
	>
		{#if actual}
			<img src={actual} alt={nombre} class="max-h-full max-w-full object-contain" draggable="false" />
		{/if}
		{#if total > 1}
			<button
				type="button"
				class="absolute left-2 rounded-full bg-black/40 p-2 text-white"
				onclick={anterior}
				aria-label="Foto anterior"
			>
				<ChevronLeft size={24} />
			</button>
			<button
				type="button"
				class="absolute right-2 rounded-full bg-black/40 p-2 text-white"
				onclick={siguiente}
				aria-label="Foto siguiente"
			>
				<ChevronRight size={24} />
			</button>
		{/if}
	</div>

	{#if total > 1}
		<div class="flex justify-center gap-1.5 py-4">
			{#each imagenes as _, i}
				<button
					type="button"
					class="h-2 w-2 rounded-full {i === indice ? 'bg-teal-400' : 'bg-white/30'}"
					onclick={() => (indice = i)}
					aria-label="Foto {i + 1}"
				></button>
			{/each}
		</div>
	{/if}
</div>
