<script lang="ts">
	import { X, ChevronLeft, ChevronRight, Camera, Trash2 } from 'lucide-svelte';

	type Foto = { id?: number; url: string };

	let {
		nombre = '',
		imagenes = [],
		fotos = [],
		editable = false,
		subiendo = false,
		oncerrar,
		onsubir,
		oneliminar
	}: {
		nombre?: string;
		imagenes?: string[];
		fotos?: Foto[];
		editable?: boolean;
		subiendo?: boolean;
		oncerrar: () => void;
		onsubir?: (archivo: File) => void | Promise<void>;
		oneliminar?: (id: number) => void | Promise<void>;
	} = $props();

	let indice = $state(0);
	let startX = 0;
	let inputEl: HTMLInputElement | undefined;

	const lista = $derived(
		fotos.length ? fotos.map((f) => f.url) : imagenes
	);
	const total = $derived(lista.length);
	const actual = $derived(lista[indice] || null);
	const actualId = $derived(fotos[indice]?.id);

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

	function onFile(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (file && onsubir) onsubir(file);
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
		{:else}
			<p class="text-sm text-white/50">Sin fotos</p>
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
		<div class="flex justify-center gap-1.5 py-3">
			{#each lista as _, i}
				<button
					type="button"
					class="h-2 w-2 rounded-full {i === indice ? 'bg-teal-400' : 'bg-white/30'}"
					onclick={() => (indice = i)}
					aria-label="Foto {i + 1}"
				></button>
			{/each}
		</div>
	{/if}

	{#if editable}
		<div class="flex items-center justify-center gap-3 px-4 pb-6">
			<input
				bind:this={inputEl}
				type="file"
				accept="image/jpeg,image/png,image/webp"
				class="hidden"
				onchange={onFile}
			/>
			<button
				type="button"
				class="flex items-center gap-2 rounded-2xl bg-teal-400 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-60"
				disabled={subiendo}
				onclick={() => inputEl?.click()}
			>
				<Camera size={18} />
				{subiendo ? 'Subiendo…' : 'Cargar foto'}
			</button>
			{#if actualId && oneliminar}
				<button
					type="button"
					class="flex items-center gap-2 rounded-2xl bg-white/10 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60"
					disabled={subiendo}
					onclick={() => oneliminar(actualId)}
				>
					<Trash2 size={18} />
					Quitar
				</button>
			{/if}
		</div>
	{/if}
</div>
