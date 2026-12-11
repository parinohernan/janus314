<script lang="ts">
  import { onMount } from 'svelte';
  import { beforeNavigate } from '$app/navigation';
  import { browser } from '$app/environment';
  import { fetchWithAuth } from '$lib/utils/fetchWithAuth';
  import { aISOFecha, deISOFecha } from '$lib/utils/fechaCampos';
  import { rangoFecha } from '$lib/utils/rangosFecha';
  import FiltroPeriodoFechas from '$lib/components/ui/FiltroPeriodoFechas.svelte';
  import Button from '$lib/components/ui/Button.svelte';
  import Icon from '$lib/components/ui/Icon.svelte';
  import { navigationState } from '$lib/stores/navigationState';
  import { FileSpreadsheet } from 'lucide-svelte';

  const PAGE_PATH = '/ventas/informes/dinamicas';
  const PROVEEDOR_INICIAL = 'LF';
  const SUCURSAL = '0003';

  const CODIGOS_NOSOTRAS = [
    '107260', '107240', '107430', '107414', '110127', '120347', '110273', '110281',
    '110188', '204400', '110187', '110129', '120907', '120349', '120351', '42424',
    '42422', '42423', '42347', '120272'
  ];
  const CODIGOS_CALIPSO = [
    '105104', '105103', '105753', '105752', '105608', '105607', '105606', '105609',
    '109369', '101759', '109370', '101757', '102370', '102533', '102534'
  ];

  interface ArticuloFila {
    codigoProveedor: string;
    codigo: string;
    descripcion: string;
  }

  interface ProveedorOpcion {
    codigo: string;
    descripcion: string;
  }

  const periodoInicial = rangoFecha('mes_actual');
  let fechaDesde = $state(periodoInicial.desde);
  let fechaHasta = $state(periodoInicial.hasta);
  let nombre1 = $state('Nosotras');
  let nombre2 = $state('Calipso');
  let codigos1 = $state<string[]>([...CODIGOS_NOSOTRAS]);
  let codigos2 = $state<string[]>([...CODIGOS_CALIPSO]);
  let proveedorCodigo = $state(PROVEEDOR_INICIAL);
  let proveedorAplicado = PROVEEDOR_INICIAL;
  let proveedores = $state<ProveedorOpcion[]>([]);
  let articulos = $state<ArticuloFila[]>([]);
  let busqueda = $state('');
  let cargandoArticulos = $state(true);
  let generando = $state(false);
  let error = $state<string | null>(null);

  let filas = $derived.by(() => {
    const vistos = new Set(articulos.map((fila) => fila.codigoProveedor));
    const extras: ArticuloFila[] = [];
    for (const codigo of [...codigos1, ...codigos2]) {
      if (!vistos.has(codigo)) {
        vistos.add(codigo);
        extras.push({
          codigoProveedor: codigo,
          codigo: '',
          descripcion: 'No está en el catálogo de este proveedor'
        });
      }
    }
    const todas = [...articulos, ...extras];
    const texto = busqueda.trim().toLowerCase();
    if (!texto) return todas;
    return todas.filter((fila) =>
      fila.codigoProveedor.toLowerCase().includes(texto) ||
      fila.codigo.toLowerCase().includes(texto) ||
      fila.descripcion.toLowerCase().includes(texto)
    );
  });

  function marcar(grupo: 1 | 2, codigo: string, activo: boolean) {
    if (grupo === 1) {
      codigos1 = activo ? [...new Set([...codigos1, codigo])] : codigos1.filter((item) => item !== codigo);
      if (activo) codigos2 = codigos2.filter((item) => item !== codigo);
      return;
    }
    codigos2 = activo ? [...new Set([...codigos2, codigo])] : codigos2.filter((item) => item !== codigo);
    if (activo) codigos1 = codigos1.filter((item) => item !== codigo);
  }

  function borrarGrupo(grupo: 1 | 2) {
    if (grupo === 1) codigos1 = [];
    else codigos2 = [];
  }

  function aplicarProveedor(codigo: string) {
    if (codigo === 'LF') {
      nombre1 = 'Nosotras';
      nombre2 = 'Calipso';
      codigos1 = [...CODIGOS_NOSOTRAS];
      codigos2 = [...CODIGOS_CALIPSO];
      return;
    }
    codigos1 = [];
    codigos2 = [];
  }

  function cambiarProveedor() {
    if (proveedorCodigo === proveedorAplicado) return;
    proveedorAplicado = proveedorCodigo;
    aplicarProveedor(proveedorCodigo);
    cargarArticulos();
  }

  async function cargarProveedores() {
    try {
      const params = new URLSearchParams({
        limit: '1000',
        activo: 'todos',
        field: 'Descripcion',
        order: 'ASC'
      });
      const response = await fetchWithAuth(`/proveedores?${params}`);
      if (!response.ok) throw new Error('No se pudieron cargar los proveedores');
      const result = await response.json();
      const items = (result.items || []) as Array<{ Codigo?: string; Descripcion?: string }>;
      proveedores = items
        .map((item) => ({
          codigo: String(item.Codigo || '').trim(),
          descripcion: String(item.Descripcion || '').trim()
        }))
        .filter((item) => item.codigo)
        .sort((a, b) => a.descripcion.localeCompare(b.descripcion, 'es'));
    } catch (err) {
      error = err instanceof Error ? err.message : 'No se pudieron cargar los proveedores';
    }
  }

  async function cargarArticulos() {
    try {
      cargandoArticulos = true;
      const params = new URLSearchParams({
        proveedor: proveedorCodigo,
        limit: '1000',
        activo: '-1',
        field: 'Descripcion',
        order: 'ASC'
      });
      const response = await fetchWithAuth(`/articulos?${params}`);
      if (!response.ok) throw new Error('No se pudieron cargar los artículos del proveedor');
      const result = await response.json();
      const items = (result.items || result.data || []) as Array<{
        Codigo?: string;
        Descripcion?: string;
        ProveedorArticuloCodigo?: string;
      }>;
      const vistos = new Set<string>();
      const filasCargadas: ArticuloFila[] = [];
      for (const item of items) {
        const codigoProveedor = String(item.ProveedorArticuloCodigo || '').trim();
        if (!codigoProveedor || vistos.has(codigoProveedor)) continue;
        vistos.add(codigoProveedor);
        filasCargadas.push({
          codigoProveedor,
          codigo: String(item.Codigo || ''),
          descripcion: String(item.Descripcion || '')
        });
      }
      articulos = filasCargadas;
    } catch (err) {
      error = err instanceof Error ? err.message : 'No se pudieron cargar los artículos';
      articulos = [];
    } finally {
      cargandoArticulos = false;
    }
  }

  function rotuloMes(fecha: Date): string {
    const meses = [
      'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
      'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
    ];
    return `${meses[fecha.getMonth()]}-${fecha.getFullYear()}`;
  }

  async function descargar() {
    const nombreGrupo1 = nombre1.trim();
    const nombreGrupo2 = nombre2.trim();
    if (!nombreGrupo1 || !nombreGrupo2) {
      error = 'Cada grupo necesita un nombre';
      return;
    }
    if (nombreGrupo1.toLowerCase() === nombreGrupo2.toLowerCase()) {
      error = 'Los nombres de los grupos tienen que ser distintos';
      return;
    }
    if (codigos1.length === 0 || codigos2.length === 0) {
      error = 'Cada grupo tiene que tener al menos un producto';
      return;
    }

    try {
      generando = true;
      error = null;
      const response = await fetchWithAuth('/informes/dinamicas/excel', {
        method: 'POST',
        body: JSON.stringify({
          fechaDesde: aISOFecha(fechaDesde),
          fechaHasta: aISOFecha(fechaHasta),
          proveedorCodigo,
          grupos: [
            { nombre: nombreGrupo1, codigosProveedor: codigos1 },
            { nombre: nombreGrupo2, codigosProveedor: codigos2 }
          ]
        })
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.message || 'Error al generar el Excel');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = `reporte-dinamicas-mes-${rotuloMes(fechaDesde)}.xlsx`;
      enlace.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      error = err instanceof Error ? err.message : 'Error al generar el Excel';
    } finally {
      generando = false;
    }
  }

  onMount(() => {
    if (browser) {
      const saved = navigationState.getState(PAGE_PATH)?.filters as {
        fechaDesde?: string;
        fechaHasta?: string;
        nombre1?: string;
        nombre2?: string;
        proveedorCodigo?: string;
        codigos1?: string[];
        codigos2?: string[];
      } | undefined;
      fechaDesde = deISOFecha(saved?.fechaDesde ?? '') ?? fechaDesde;
      fechaHasta = deISOFecha(saved?.fechaHasta ?? '', fechaHasta) ?? fechaHasta;
      if (saved?.nombre1) nombre1 = saved.nombre1;
      if (saved?.nombre2) nombre2 = saved.nombre2;
      if (saved?.proveedorCodigo) {
        proveedorCodigo = saved.proveedorCodigo;
        proveedorAplicado = saved.proveedorCodigo;
      }
      if (Array.isArray(saved?.codigos1)) codigos1 = saved.codigos1;
      if (Array.isArray(saved?.codigos2)) codigos2 = saved.codigos2;
    }
    cargarProveedores();
    cargarArticulos();
  });

  beforeNavigate(({ from }) => {
    if (from?.url.pathname === PAGE_PATH && browser) {
      const current = navigationState.getState(PAGE_PATH) || {};
      navigationState.saveState(PAGE_PATH, {
        ...current,
        filters: {
          fechaDesde: aISOFecha(fechaDesde),
          fechaHasta: aISOFecha(fechaHasta),
          nombre1,
          nombre2,
          proveedorCodigo,
          codigos1,
          codigos2
        }
      });
    }
  });
</script>

<div class="space-y-6">
  <div class="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
    <div>
      <h1 class="text-2xl font-bold text-gray-900">Dinámicas</h1>
      <p class="mt-1 text-gray-600">
        Sucursal {SUCURSAL}. Una hoja por grupo y una hoja general.
      </p>
    </div>
    <Button variant="success" disabled={generando || cargandoArticulos} on:click={descargar}>
      <span class="inline-flex items-center gap-2">
        <Icon icon={FileSpreadsheet} size={18} strokeWidth={2.5} />
        {generando ? 'Generando...' : 'Descargar Excel'}
      </span>
    </Button>
  </div>

  <div class="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
    <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div class="space-y-4">
        <div>
          <label for="proveedor" class="mb-2 block text-sm font-medium text-gray-700">Proveedor</label>
          <select
            id="proveedor"
            bind:value={proveedorCodigo}
            onchange={cambiarProveedor}
            class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
          >
            {#if !proveedores.some((proveedor) => proveedor.codigo === proveedorCodigo)}
              <option value={proveedorCodigo}>{proveedorCodigo}</option>
            {/if}
            {#each proveedores as proveedor (proveedor.codigo)}
              <option value={proveedor.codigo}>{proveedor.codigo} — {proveedor.descripcion}</option>
            {/each}
          </select>
        </div>
        <FiltroPeriodoFechas bind:desde={fechaDesde} bind:hasta={fechaHasta} idPrefix="dinamicas" />
      </div>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label for="grupo-1" class="mb-2 block text-sm font-medium text-gray-700">Grupo 1</label>
          <input
            id="grupo-1"
            bind:value={nombre1}
            class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
          <p class="mt-1 text-xs text-gray-500">{codigos1.length} productos</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-2"
            disabled={codigos1.length === 0}
            on:click={() => borrarGrupo(1)}
          >
            Borrar seleccionados
          </Button>
        </div>
        <div>
          <label for="grupo-2" class="mb-2 block text-sm font-medium text-gray-700">Grupo 2</label>
          <input
            id="grupo-2"
            bind:value={nombre2}
            class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
          <p class="mt-1 text-xs text-gray-500">{codigos2.length} productos</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-2"
            disabled={codigos2.length === 0}
            on:click={() => borrarGrupo(2)}
          >
            Borrar seleccionados
          </Button>
        </div>
      </div>
    </div>
  </div>

  {#if error}
    <div class="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
      <p class="text-sm">{error}</p>
    </div>
  {/if}

  <div class="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
    <div class="flex flex-col gap-3 border-b border-gray-200 p-4 sm:flex-row sm:items-center sm:justify-between">
      <h2 class="text-lg font-semibold text-gray-900">Productos</h2>
      <input
        bind:value={busqueda}
        type="search"
        placeholder="Buscar por código o descripción"
        class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm sm:max-w-xs"
      />
    </div>
    {#if cargandoArticulos}
      <p class="p-8 text-center text-sm text-gray-600">Cargando artículos...</p>
    {:else}
      <div class="overflow-x-auto">
        <table class="min-w-full divide-y divide-gray-200 text-sm">
          <thead class="bg-gray-50">
            <tr>
              <th class="px-4 py-3 text-left font-semibold text-gray-700">Código proveedor</th>
              <th class="px-4 py-3 text-left font-semibold text-gray-700">Descripción</th>
              <th class="px-4 py-3 text-center font-semibold text-gray-700">{nombre1.trim() || 'Grupo 1'}</th>
              <th class="px-4 py-3 text-center font-semibold text-gray-700">{nombre2.trim() || 'Grupo 2'}</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100">
            {#each filas as fila (fila.codigoProveedor)}
              <tr class="hover:bg-gray-50">
                <td class="px-4 py-2 font-mono whitespace-nowrap">{fila.codigoProveedor}</td>
                <td class="px-4 py-2">{fila.descripcion}</td>
                <td class="px-4 py-2 text-center">
                  <input
                    type="checkbox"
                    aria-label={`${nombre1.trim() || 'Grupo 1'} ${fila.codigoProveedor}`}
                    checked={codigos1.includes(fila.codigoProveedor)}
                    onchange={(event) =>
                      marcar(1, fila.codigoProveedor, (event.currentTarget as HTMLInputElement).checked)}
                  />
                </td>
                <td class="px-4 py-2 text-center">
                  <input
                    type="checkbox"
                    aria-label={`${nombre2.trim() || 'Grupo 2'} ${fila.codigoProveedor}`}
                    checked={codigos2.includes(fila.codigoProveedor)}
                    onchange={(event) =>
                      marcar(2, fila.codigoProveedor, (event.currentTarget as HTMLInputElement).checked)}
                  />
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </div>
</div>
