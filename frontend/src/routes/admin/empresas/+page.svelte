<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { adminAuth } from '$lib/stores/adminAuthStore';
	import { PUBLIC_API_URL } from '$env/static/public';
	import Button from '$lib/components/ui/Button.svelte';

	type EmpresaConexion = {
		id: string;
		nombre: string;
		estado: string;
		db_name: string;
		db_host: string;
		db_port: number;
		usar_replica_lectura: number;
		db_replica_host: string | null;
		db_replica_port: number | null;
		db_replica_user: string | null;
		tiene_clave_replica: boolean;
	};

	type Lado = {
		ok: boolean;
		host?: string;
		port?: number;
		hostname?: string;
		serverId?: number;
		readOnly?: boolean;
		version?: string;
		error?: string;
	};

	type Atraso = {
		disponible: boolean;
		configurada?: boolean;
		ioRunning?: string;
		sqlRunning?: string;
		secondsBehind?: number | null;
		motivo?: string;
	};

	type ResultadoPrueba = {
		success: boolean;
		master: Lado;
		replica: Lado & { atraso?: Atraso };
	};

	let empresas: EmpresaConexion[] = [];
	let loading = true;
	let error = '';
	let mensaje = '';
	let guardando: Record<string, boolean> = {};
	let probando: Record<string, boolean> = {};
	let pruebas: Record<string, ResultadoPrueba | null> = {};
	let claves: Record<string, string> = {};

	function authHeaders(): HeadersInit {
		const token = adminAuth.getToken();
		return {
			'Content-Type': 'application/json',
			Authorization: `Bearer ${token}`
		};
	}

	async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
		const response = await fetch(`${PUBLIC_API_URL}${path}`, {
			...options,
			headers: { ...authHeaders(), ...(options.headers || {}) }
		});
		const data = await response.json().catch(() => ({}));
		if (response.status === 401 || response.status === 403) {
			adminAuth.logout();
			goto('/admin/login');
			throw new Error(data.error || 'Sesión de administrador inválida');
		}
		if (!response.ok) {
			throw new Error(data.error || 'Error en la solicitud');
		}
		return data as T;
	}

	async function cargar() {
		loading = true;
		error = '';
		try {
			const res = await api<{ data: EmpresaConexion[] }>('/admin/empresas/conexiones');
			empresas = res.data || [];
		} catch (e) {
			error = e instanceof Error ? e.message : 'No se pudieron cargar las empresas';
		} finally {
			loading = false;
		}
	}

	function leerDeReplica(empresa: EmpresaConexion) {
		return Number(empresa.usar_replica_lectura) === 1;
	}

	async function guardar(empresa: EmpresaConexion) {
		error = '';
		mensaje = '';
		if (leerDeReplica(empresa) && !String(empresa.db_replica_host || '').trim()) {
			error = 'El host de la réplica es obligatorio cuando la lectura está activada';
			return;
		}
		if (String(empresa.db_replica_user || '').trim() && !claves[empresa.id] && !empresa.tiene_clave_replica) {
			error = 'Indicá la contraseña del usuario de la réplica';
			return;
		}
		guardando = { ...guardando, [empresa.id]: true };
		try {
			const res = await api<{ data: EmpresaConexion }>(`/admin/empresas/${empresa.id}/replica`, {
				method: 'PATCH',
				body: JSON.stringify({
					usar_replica_lectura: leerDeReplica(empresa) ? 1 : 0,
					db_replica_host: empresa.db_replica_host || '',
					db_replica_port: empresa.db_replica_port || '',
					db_replica_user: empresa.db_replica_user || '',
					db_replica_password: claves[empresa.id] || ''
				})
			});
			empresas = empresas.map((item) => (item.id === empresa.id ? { ...item, ...res.data } : item));
			claves = { ...claves, [empresa.id]: '' };
			mensaje = `Configuración guardada para ${empresa.nombre}`;
		} catch (e) {
			error = e instanceof Error ? e.message : 'No se pudo guardar';
		} finally {
			guardando = { ...guardando, [empresa.id]: false };
		}
	}

	async function probar(empresa: EmpresaConexion) {
		error = '';
		mensaje = '';
		if (!String(empresa.db_replica_host || '').trim()) {
			error = 'Indicá el host de la réplica para probarla';
			return;
		}
		probando = { ...probando, [empresa.id]: true };
		pruebas = { ...pruebas, [empresa.id]: null };
		try {
			const res = await api<ResultadoPrueba>(`/admin/empresas/${empresa.id}/probar-replica`, {
				method: 'POST',
				body: JSON.stringify({
					db_replica_host: empresa.db_replica_host,
					db_replica_port: empresa.db_replica_port || 3306,
					db_replica_user: empresa.db_replica_user || '',
					db_replica_password: claves[empresa.id] || ''
				})
			});
			pruebas = { ...pruebas, [empresa.id]: res };
		} catch (e) {
			error = e instanceof Error ? e.message : 'No se pudo probar la réplica';
		} finally {
			probando = { ...probando, [empresa.id]: false };
		}
	}

	function textoLado(lado: Lado) {
		if (!lado.ok) return lado.error || 'Sin conexión';
		const soloLectura = lado.readOnly ? 'solo lectura' : 'acepta escrituras';
		return `${lado.hostname} · server_id ${lado.serverId} · ${soloLectura}`;
	}

	function textoAtraso(atraso: Atraso | undefined) {
		if (!atraso) return '';
		if (!atraso.disponible) {
			return atraso.motivo === 'sin permiso'
				? 'El atraso no se pudo leer: el usuario no tiene permiso de replicación.'
				: 'El atraso no se pudo leer.';
		}
		if (!atraso.configurada) return 'Conecta, pero este servidor no está enganchado como réplica.';
		const segundos = atraso.secondsBehind === null || atraso.secondsBehind === undefined
			? 'desconocido'
			: `${atraso.secondsBehind} s`;
		return `IO ${atraso.ioRunning} · SQL ${atraso.sqlRunning} · atraso ${segundos}`;
	}

	function salir() {
		adminAuth.logout();
		goto('/admin/login');
	}

	onMount(() => {
		if (!adminAuth.hydrate()) {
			goto('/admin/login');
			return;
		}
		cargar();
	});
</script>

<div class="min-h-screen bg-slate-100">
	<header class="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
		<div>
			<h1 class="text-lg font-semibold">Réplicas de lectura</h1>
			<p class="text-xs text-slate-300">Las escrituras siguen en el master. La réplica se usa solo si la casilla está activa.</p>
		</div>
		<div class="flex items-center gap-3">
			<a href="/admin/cuentas" class="text-sm text-slate-200 hover:text-white">Cuentas</a>
			<Button type="button" variant="secondary" size="sm" on:click={salir}>Cerrar sesión</Button>
		</div>
	</header>

	<main class="max-w-5xl mx-auto p-6 space-y-4">
		{#if error}
			<div class="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded">{error}</div>
		{/if}
		{#if mensaje}
			<div class="bg-green-100 border border-green-400 text-green-800 px-4 py-3 rounded">{mensaje}</div>
		{/if}

		{#if loading}
			<p class="text-sm text-gray-500">Cargando…</p>
		{:else if empresas.length === 0}
			<p class="text-sm text-gray-500">No hay empresas.</p>
		{:else}
			{#each empresas as empresa (empresa.id)}
				{@const resultado = pruebas[empresa.id]}
				<section class="bg-white rounded shadow p-5 space-y-4">
					<div class="flex flex-wrap items-baseline justify-between gap-2">
						<h2 class="text-base font-medium">{empresa.nombre}</h2>
						<p class="text-xs text-gray-500">{empresa.estado} · {empresa.db_name}</p>
					</div>

					<p class="text-sm text-gray-700">
						Master: {empresa.db_host}:{empresa.db_port}
					</p>

					<label class="flex items-center gap-2 text-sm text-gray-800">
						<input
							type="checkbox"
							checked={leerDeReplica(empresa)}
							on:change={(event) => {
								const marcado = event.currentTarget.checked;
								empresas = empresas.map((item) =>
									item.id === empresa.id ? { ...item, usar_replica_lectura: marcado ? 1 : 0 } : item
								);
							}}
						>
						Leer desde la réplica
					</label>

					<div class="grid grid-cols-1 md:grid-cols-2 gap-3">
						<div>
							<label class="block text-sm font-medium text-gray-700" for={"user-" + empresa.id}>Usuario de la réplica</label>
							<input
								id={"user-" + empresa.id}
								class="mt-1 w-full border rounded px-3 py-2 text-sm"
								bind:value={empresa.db_replica_user}
								placeholder="Vacío: el usuario de la empresa"
								autocomplete="off"
							>
						</div>
						<div>
							<label class="block text-sm font-medium text-gray-700" for={"pass-" + empresa.id}>Contraseña de la réplica</label>
							<input
								id={"pass-" + empresa.id}
								type="password"
								class="mt-1 w-full border rounded px-3 py-2 text-sm"
								value={claves[empresa.id] || ''}
								placeholder={empresa.tiene_clave_replica ? 'Guardada. Completá solo para cambiarla' : 'Vacío: la clave de la empresa'}
								autocomplete="new-password"
								on:input={(event) => {
									claves = { ...claves, [empresa.id]: event.currentTarget.value };
								}}
							>
						</div>
					</div>

					<div class="grid grid-cols-1 md:grid-cols-3 gap-3">
						<div class="md:col-span-2">
							<label class="block text-sm font-medium text-gray-700" for={"host-" + empresa.id}>Host de la réplica</label>
							<input
								id={"host-" + empresa.id}
								class="mt-1 w-full border rounded px-3 py-2 text-sm"
								bind:value={empresa.db_replica_host}
								placeholder="127.0.0.1"
							>
						</div>
						<div>
							<label class="block text-sm font-medium text-gray-700" for={"port-" + empresa.id}>Puerto</label>
							<input
								id={"port-" + empresa.id}
								type="number"
								min="1"
								max="65535"
								class="mt-1 w-full border rounded px-3 py-2 text-sm"
								bind:value={empresa.db_replica_port}
								placeholder="3306"
							>
						</div>
					</div>

					<div class="flex gap-2">
						<Button type="button" size="sm" variant="primary" disabled={guardando[empresa.id]} on:click={() => guardar(empresa)}>
							{guardando[empresa.id] ? 'Guardando…' : 'Guardar'}
						</Button>
						<Button type="button" size="sm" variant="secondary" disabled={probando[empresa.id]} on:click={() => probar(empresa)}>
							{probando[empresa.id] ? 'Probando…' : 'Probar'}
						</Button>
					</div>

					{#if resultado}
						<div class="text-sm rounded border px-3 py-2 space-y-1 {resultado.success ? 'border-green-300 bg-green-50' : 'border-amber-300 bg-amber-50'}">
							<p>Master: {textoLado(resultado.master)}</p>
							<p>Réplica: {textoLado(resultado.replica)}</p>
							{#if resultado.replica.ok}
								<p>{textoAtraso(resultado.replica.atraso)}</p>
							{/if}
						</div>
					{/if}
				</section>
			{/each}
		{/if}
	</main>
</div>
