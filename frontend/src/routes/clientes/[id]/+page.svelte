<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/stores';
  import { goto, afterNavigate } from '$app/navigation';
  import { get } from 'svelte/store';
  import { tabsStore } from '$lib/stores/tabsStore';
  import Button from '$lib/components/ui/Button.svelte';
  import EntitySelector from '$lib/components/ui/EntitySelector.svelte';
  import type { Cliente } from '$lib/types/cliente';
  import { ClienteService, ClienteGuardarError } from '$lib/services/ClienteService';
  import { CategoriaIvaService, type CategoriaIva } from '$lib/services/CategoriaIvaService';
  import { ProvinciaService, type Provincia } from '$lib/services/ProvinciaService';
  import { LocalidadService, type Localidad } from '$lib/services/LocalidadService';
  import { VendedorService, type VendedorOption } from '$lib/services/VendedorService';
  import { PortalAdminService } from '$lib/services/PortalAdminService';
  import {
    TIPO_CUIT,
    TIPO_DNI,
    categoriaEsConsumidorFinal,
    validarDocumentoCliente
  } from '$lib/utils/documentoCliente';
  
  let isEditing = $page.params.id !== 'nuevo';
  
  // Inicializar cliente vacío
  let cliente: Cliente = {
    Codigo: '',
    Descripcion: '',
    NombreFantasia: '',
    Cuit: '',
    Calle: '',
    Numero: '',
    Piso: '',
    Departamento: '',
    ProvinciaCodigo: '',
    CodigoPostal: '',
    Localidad: '',
    ContactoNombre: '',
    Mail: '',
    Telefono: '',
    TelefonoMovil: '',
    ContactoComercial: '',
    CategoriaIva: '',
    ListaPrecio: '',
    ImporteDeuda: 0,
    CodigoVendedor: '',
    Actualizado: 0,
    SaldoNTCNoAplicado: 0,
    Activo: 1,
    LimiteCredito: 0,
    CanalCodigo: '',
    FechaDeAlta: '',
    FechaDeBaja: '',
    TransporteCodigo: '',
    DirEntregaCalle: '',
    DirEntregaNumero: '',
    DirEntregaPiso: '',
    DirEntregaDpto: '',
    DirEntregaProvinciaCodigo: '',
    DirEntregaLocalidadCodigo: '',
    CondicionVentaCodigo: '',
    PorcentajeBonificacionGeneral: 0,
    GrupoPercepcionIIBBCodigo: '',
    PorcentajePercepcionIIBB: 0,
    GrupoCodigo: '',
    cant_facturas_impagas_max: 0,
    ZonaCodigo: '',
    InvCuentaVentas: null,
    CliCuentaCredito: null,
    TipoDocumento: TIPO_CUIT,
    CodigoLocalidad: ''
  };
  
  // Listas para selects
  let categoriasIva: CategoriaIva[] = [];
  let provincias: Provincia[] = [];
  let codigosPostales: Localidad[] = [];
  let vendedoresOptions: VendedorOption[] = [];
  
  let loading = true;
  let error: string | null = null;
  let errorDetalle: string | null = null;
  let successMessage: string | null = null;
  let formErrors: Record<string, string> = {};
  let portalAcceso: { isActivo: boolean; ultimoIngreso: string | null } | null = null;
  let portalPin: string | null = null;
  let portalLoading = false;
  let portalMsg: string | null = null;

  function tituloPestanaCliente(): string {
    const nombre = String(cliente.Descripcion || '').trim();
    const base = isEditing ? 'Editar cliente' : 'Nuevo cliente';
    return nombre ? `${base} - ${nombre}` : base;
  }

  let tituloPestana = 'Nuevo cliente';

  function actualizarTituloPestana() {
    const tab = get(tabsStore).tabs.find((t) => t.url === $page.url.pathname);
    if (tab && tab.label !== tituloPestana) {
      tabsStore.updateTabLabel(tab.id, tituloPestana);
    }
  }

  $: {
    cliente.Descripcion;
    isEditing;
    $page.url.pathname;
    tituloPestana = tituloPestanaCliente();
    actualizarTituloPestana();
  }

  afterNavigate(() => {
    actualizarTituloPestana();
  });

  const sincronizarLocalidadDesdeCodigoPostal = (): void => {
    if (!cliente.CodigoPostal) return;
    const loc = codigosPostales.find((cp) => cp.Codigo === cliente.CodigoPostal);
    if (loc?.Descripcion) {
      cliente.Localidad = loc.Descripcion;
    }
  };
  
  // Cargar datos
  onMount(async () => {
    try {
      loading = true;
      error = null;
      successMessage = null;
      
      // Si estamos en modo edición, cargar los datos del cliente
      if (isEditing) {
        const clienteData = await ClienteService.obtenerClientePorCodigo($page.params.id);
        if (clienteData) {
          cliente = {
            ...cliente,
            ...clienteData,
            TipoDocumento: clienteData.TipoDocumento || TIPO_CUIT,
            PorcentajeBonificacionGeneral: Number(clienteData.PorcentajeBonificacionGeneral) || 0
          };
        } else {
          throw new Error('Error al cargar los datos del cliente');
        }
      } else {
        // Si es un nuevo cliente, establecer la fecha de alta al día actual
        cliente.FechaDeAlta = new Date().toISOString().split('T')[0];
      }
      
      // Cargar datos de los selectores con manejo de errores individual
      try {
        const categoriasIvaData = await CategoriaIvaService.obtenerCategorias();
        categoriasIva = categoriasIvaData;
      } catch (err) {
        console.error('Error cargando categorías IVA:', err);
        // No bloquear la carga del formulario por este error
      }
      
      try {
        const provinciasData = await ProvinciaService.obtenerProvincias();
        provincias = provinciasData;
      } catch (err) {
        console.error('Error cargando provincias:', err);
        // No bloquear la carga del formulario por este error
      }
      
      try {
        const localidadesData = await LocalidadService.obtenerLocalidades();
        codigosPostales = localidadesData;
        if (isEditing && cliente.CodigoPostal) {
          sincronizarLocalidadDesdeCodigoPostal();
        }
      } catch (err) {
        console.error('Error cargando localidades:', err);
        // No bloquear la carga del formulario por este error
      }
      
      try {
        const vendedoresData = await VendedorService.obtenerVendedoresActivos();
        vendedoresOptions = vendedoresData;
      } catch (err) {
        console.error('Error cargando vendedores:', err);
        // No bloquear la carga del formulario por este error
      }

      if (isEditing && cliente.Codigo) {
        try {
          const acc = await PortalAdminService.getAcceso(cliente.Codigo);
          portalAcceso = acc ? { isActivo: acc.isActivo, ultimoIngreso: acc.ultimoIngreso } : null;
        } catch {
          portalAcceso = null;
        }
      }
      
    } catch (err: unknown) {
      console.error('Error cargando datos del cliente:', err);
      if (err instanceof Error) {
        error = err.message;
      } else {
        error = 'Error desconocido';
      }
    } finally {
      loading = false;
    }
  });
  
  // Función para validar el formulario
  const validateForm = (): boolean => {
    formErrors = {};
    
    if (!cliente.Codigo) formErrors.Codigo = 'El código es obligatorio';
    if (!cliente.Descripcion) formErrors.Descripcion = 'La razón social es obligatoria';
    if (!cliente.CategoriaIva) formErrors.CategoriaIva = 'La categoría IVA es obligatoria';
    const errorDocumento = validarDocumentoCliente(
      cliente.TipoDocumento,
      cliente.Cuit,
      categoriaEsConsumidorFinal(cliente.CategoriaIva, descripcionCategoriaActual())
    );
    if (errorDocumento) formErrors.Cuit = errorDocumento;
    if (!cliente.Calle) formErrors.Calle = 'La calle es obligatoria';
    if (!cliente.ProvinciaCodigo) formErrors.ProvinciaCodigo = 'La provincia es obligatoria';
    if (!cliente.CodigoPostal) formErrors.CodigoPostal = 'La localidad es obligatoria';
    if (!cliente.CodigoVendedor) formErrors.CodigoVendedor = 'El vendedor es obligatorio';
    if (!cliente.ListaPrecio) formErrors.ListaPrecio = 'La lista de precio es obligatoria';

    return Object.keys(formErrors).length === 0;
  };
  
  // Guardar cliente
  const handleSubmit = async (event: Event): Promise<void> => {
    event.preventDefault();
    
    if (!validateForm()) {
      error = `Faltan datos: ${Object.values(formErrors).join('. ')}.`;
      errorDetalle = null;
      return;
    }
    
    try {
      loading = true;
      error = null;
      errorDetalle = null;
      successMessage = null;

      sincronizarLocalidadDesdeCodigoPostal();
      cliente.PorcentajeBonificacionGeneral = Number(cliente.PorcentajeBonificacionGeneral) || 0;

      const payload = {
        ...cliente,
        FechaDeAlta: cliente.FechaDeAlta || null,
        FechaDeBaja: cliente.FechaDeBaja || null
      };
      
      const savedCliente = await ClienteService.guardarCliente(payload, isEditing);
      
      // Actualizar el cliente con los datos del servidor
      cliente = savedCliente;
      
      successMessage = isEditing 
        ? `Cliente "${cliente.Codigo}" actualizado correctamente` 
        : `Cliente "${cliente.Codigo}" creado correctamente`;
      
      // Si es nuevo, redirigir a la página de edición
      if (!isEditing) {
        goto(`/clientes/${cliente.Codigo}`, { replaceState: true });
        isEditing = true;
      }
      goto('/clientes', { replaceState: true });
    } catch (err: unknown) {
      console.error('Error guardando cliente:', err);
      if (err instanceof ClienteGuardarError) {
        error = err.message;
        errorDetalle = err.detalle && err.detalle !== err.message ? err.detalle : null;
        if (err.campo) {
          formErrors = { ...formErrors, [err.campo]: err.message };
        }
      } else if (err instanceof Error) {
        error = err.message;
        errorDetalle = null;
      } else {
        error = 'No se pudo guardar el cliente.';
        errorDetalle = null;
      }
    } finally {
      loading = false;
    }
  };

  function descripcionCategoriaActual(): string {
    return categoriasIva.find((c) => c.Codigo === cliente.CategoriaIva)?.Descripcion || '';
  }

  function alCambiarCategoriaIva(): void {
    if (
      cliente.TipoDocumento === TIPO_DNI &&
      !categoriaEsConsumidorFinal(cliente.CategoriaIva, descripcionCategoriaActual())
    ) {
      cliente.TipoDocumento = TIPO_CUIT;
    }
  }

  $: esConsumidorFinal = categoriaEsConsumidorFinal(
    cliente?.CategoriaIva,
    categoriasIva.find((c) => c.Codigo === cliente?.CategoriaIva)?.Descripcion
  );
  $: esDni = cliente?.TipoDocumento === TIPO_DNI;
  $: clienteActivo = cliente?.Activo === 1;
  $: if (cliente && typeof clienteActivo !== 'undefined') {
    cliente.Activo = clienteActivo ? 1 : 0;
  }
</script>

<svelte:head>
  <title>{tituloPestana}</title>
</svelte:head>

<div class="container mx-auto p-4">
  <div class="bg-white p-6 rounded-lg shadow-md">
    {#if loading}
      <div class="flex justify-center items-center h-40">
        <div class="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500"></div>
      </div>
    {:else}
      <form on:submit={handleSubmit}>
        <div class="sticky top-0 z-20 -mx-6 -mt-6 mb-6 flex items-center justify-between gap-3 border-b border-gray-200 bg-white px-6 py-2">
          <h1 class="truncate text-lg font-bold">{isEditing ? 'Editar' : 'Nuevo'} Cliente</h1>
          <div class="flex shrink-0 gap-2">
            <Button
              variant="secondary"
              size="sm"
              type="button"
              on:click={() => goto('/clientes')}
              disabled={loading}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              size="sm"
              type="submit"
              disabled={loading}
            >
              {loading ? 'Guardando...' : 'Guardar'}
            </Button>
          </div>
        </div>
        {#if error}
          <div class="mb-4 p-3 bg-red-100 border border-red-400 text-red-700 rounded">
            <p class="font-medium">{error}</p>
            {#if errorDetalle}
              <p class="mt-1 text-sm text-red-600/80 break-words">{errorDetalle}</p>
            {/if}
          </div>
        {/if}
        {#if successMessage}
          <div class="mb-4 p-3 bg-green-100 border border-green-400 text-green-700 rounded">
            {successMessage}
          </div>
        {/if}
        <div class="space-y-6">
          <!-- Datos principales - Sección 1 -->
          <div>
            <h2 class="text-lg font-medium mb-3 text-gray-800 border-b pb-2">Datos principales</h2>
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label for="codigo" class="block text-sm font-medium text-gray-700 mb-1">
                  Código *
                </label>
                <input
                  type="text"
                  id="codigo"
                  bind:value={cliente.Codigo}
                  required
                  disabled={isEditing}
                  maxlength="8"
                  class="w-full px-3 py-2 border {formErrors.Codigo ? 'border-red-500' : 'border-gray-300'} rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100"
                />
                {#if formErrors.Codigo}
                  <p class="mt-1 text-sm text-red-600">{formErrors.Codigo}</p>
                {/if}
              </div>
              
              <div>
                <label for="descripcion" class="block text-sm font-medium text-gray-700 mb-1">
                  Razón Social *
                </label>
                <input
                  type="text"
                  id="descripcion"
                  bind:value={cliente.Descripcion}
                  required
                  maxlength="50"
                  class="w-full px-3 py-2 border {formErrors.Descripcion ? 'border-red-500' : 'border-gray-300'} rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {#if formErrors.Descripcion}
                  <p class="mt-1 text-sm text-red-600">{formErrors.Descripcion}</p>
                {/if}
              </div>
              
              <div>
                <label for="nombreFantasia" class="block text-sm font-medium text-gray-700 mb-1">
                  Nombre Fantasía
                </label>
                <input
                  type="text"
                  id="nombreFantasia"
                  bind:value={cliente.NombreFantasia}
                  maxlength="80"
                  class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              
              <div>
                <label for="categoriaIva" class="block text-sm font-medium text-gray-700 mb-1">
                  Categoría IVA *
                </label>
                <select
                  id="categoriaIva"
                  bind:value={cliente.CategoriaIva}
                  on:change={alCambiarCategoriaIva}
                  required
                  class="w-full px-3 py-2 border {formErrors.CategoriaIva ? 'border-red-500' : 'border-gray-300'} rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Seleccione...</option>
                  {#each categoriasIva as categoria}
                    <option value={categoria.Codigo}>{categoria.Descripcion}</option>
                  {/each}
                </select>
                {#if formErrors.CategoriaIva}
                  <p class="mt-1 text-sm text-red-600">{formErrors.CategoriaIva}</p>
                {/if}
              </div>
              
              <div>
                <label for="tipoDocumento" class="block text-sm font-medium text-gray-700 mb-1">
                  Tipo de documento
                </label>
                <select
                  id="tipoDocumento"
                  bind:value={cliente.TipoDocumento}
                  class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value={TIPO_CUIT}>CUIT</option>
                  <option value={TIPO_DNI} disabled={!esConsumidorFinal}>
                    DNI{esConsumidorFinal ? '' : ' (solo consumidor final)'}
                  </option>
                  {#if cliente.TipoDocumento === '86'}
                    <option value="86">CUIL</option>
                  {/if}
                  {#if cliente.TipoDocumento === '99'}
                    <option value="99">Sin identificar</option>
                  {/if}
                </select>
              </div>

              <div>
                <label for="cuit" class="block text-sm font-medium text-gray-700 mb-1">
                  {esDni ? 'DNI' : 'CUIT'} *
                </label>
                <input
                  type="text"
                  id="cuit"
                  bind:value={cliente.Cuit}
                  required={cliente.TipoDocumento !== '99'}
                  maxlength={esDni ? 8 : 11}
                  inputmode="numeric"
                  placeholder={esDni ? '7 u 8 dígitos' : '11 dígitos'}
                  class="w-full px-3 py-2 border {formErrors.Cuit ? 'border-red-500' : 'border-gray-300'} rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {#if formErrors.Cuit}
                  <p class="mt-1 text-sm text-red-600">{formErrors.Cuit}</p>
                {/if}
              </div>
              
              <div>
                <label class="flex items-center cursor-pointer">
                  <div class="relative">
                    <input
                      type="checkbox"
                      checked={cliente.Activo === 1}
                      on:change={(e) => {
                        const target = e.target as HTMLInputElement;
                        cliente.Activo = target.checked ? 1 : 0;
                      }}
                      class="sr-only"
                    />
                    <div class="block bg-gray-200 w-14 h-8 rounded-full"></div>
                    <div class="dot absolute left-1 top-1 bg-white w-6 h-6 rounded-full transition transform {cliente.Activo === 1 ? 'translate-x-6 bg-blue-500' : ''}"></div>
                  </div>
                  <div class="ml-3 text-sm font-medium text-gray-700">
                    {cliente.Activo === 1 ? 'Activo' : 'Inactivo'}
                  </div>
                </label>
              </div>
            </div>
          </div>
          
          <!-- Dirección -->
          <div>
            <h2 class="text-lg font-medium mb-3 text-gray-800 border-b pb-2">Dirección</h2>
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label for="calle" class="block text-sm font-medium text-gray-700 mb-1">
                  Calle *
                </label>
                <input
                  type="text"
                  id="calle"
                  bind:value={cliente.Calle}
                  required
                  maxlength="50"
                  class="w-full px-3 py-2 border {formErrors.Calle ? 'border-red-500' : 'border-gray-300'} rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {#if formErrors.Calle}
                  <p class="mt-1 text-sm text-red-600">{formErrors.Calle}</p>
                {/if}
              </div>
              
              <div>
                <label for="numero" class="block text-sm font-medium text-gray-700 mb-1">
                  Número
                </label>
                <input
                  type="text"
                  id="numero"
                  bind:value={cliente.Numero}
                  maxlength="15"
                  class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              
              <div>
                <label for="piso" class="block text-sm font-medium text-gray-700 mb-1">
                  Piso
                </label>
                <input
                  type="text"
                  id="piso"
                  bind:value={cliente.Piso}
                  maxlength="10"
                  class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              
              <div>
                <label for="departamento" class="block text-sm font-medium text-gray-700 mb-1">
                  Departamento
                </label>
                <input
                  type="text"
                  id="departamento"
                  bind:value={cliente.Departamento}
                  maxlength="10"
                  class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              
              <div>
                <label for="provinciaCodigo" class="block text-sm font-medium text-gray-700 mb-1">
                  Provincia *
                </label>
                <select
                  id="provinciaCodigo"
                  bind:value={cliente.ProvinciaCodigo}
                  required
                  class="w-full px-3 py-2 border {formErrors.ProvinciaCodigo ? 'border-red-500' : 'border-gray-300'} rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Seleccione...</option>
                  {#each provincias as provincia}
                    <option value={provincia.Codigo}>{provincia.Descripcion}</option>
                  {/each}
                </select>
                {#if formErrors.ProvinciaCodigo}
                  <p class="mt-1 text-sm text-red-600">{formErrors.ProvinciaCodigo}</p>
                {/if}
              </div>
              
              <div>
                <label for="codigoPostal" class="block text-sm font-medium text-gray-700 mb-1">
                  C.P. Localidad *
                </label>
                <select
                  id="codigoPostal"
                  bind:value={cliente.CodigoPostal}
                  on:change={sincronizarLocalidadDesdeCodigoPostal}
                  required
                  class="w-full px-3 py-2 border {formErrors.CodigoPostal ? 'border-red-500' : 'border-gray-300'} rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Seleccione...</option>
                  {#each codigosPostales as cp}
                    <option value={cp.Codigo}>{cp.Codigo} - {cp.Descripcion}</option>
                  {/each}
                </select>
                {#if formErrors.CodigoPostal}
                  <p class="mt-1 text-sm text-red-600">{formErrors.CodigoPostal}</p>
                {/if}
              </div>
            </div>
          </div>
          
          <!-- Contacto -->
          <div>
            <h2 class="text-lg font-medium mb-3 text-gray-800 border-b pb-2">Contacto</h2>
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label for="contactoNombre" class="block text-sm font-medium text-gray-700 mb-1">
                  Nombre de Contacto
                </label>
                <input
                  type="text"
                  id="contactoNombre"
                  bind:value={cliente.ContactoNombre}
                  maxlength="100"
                  class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              
              <div>
                <label for="mail" class="block text-sm font-medium text-gray-700 mb-1">
                  Email
                </label>
                <input
                  type="email"
                  id="mail"
                  bind:value={cliente.Mail}
                  maxlength="50"
                  class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              
              <div>
                <label for="telefono" class="block text-sm font-medium text-gray-700 mb-1">
                  Teléfono
                </label>
                <input
                  type="text"
                  id="telefono"
                  bind:value={cliente.Telefono}
                  maxlength="50"
                  class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              
              <div>
                <label for="telefonoMovil" class="block text-sm font-medium text-gray-700 mb-1">
                  Teléfono Móvil
                </label>
                <input
                  type="text"
                  id="telefonoMovil"
                  bind:value={cliente.TelefonoMovil}
                  maxlength="50"
                  class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              
              <div class="col-span-full">
                <label for="contactoComercial" class="block text-sm font-medium text-gray-700 mb-1">
                  Observaciones
                </label>
                <textarea
                  id="contactoComercial"
                  bind:value={cliente.ContactoComercial}
                  rows="3"
                  class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                ></textarea>
              </div>
            </div>
          </div>
          
          <!-- Datos comerciales -->
          <div>
            <h2 class="text-lg font-medium mb-3 text-gray-800 border-b pb-2">Datos comerciales</h2>
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label for="vendedor" class="block text-sm font-medium text-gray-700 mb-1">
                  Vendedor *
                </label>
                <select
                  id="vendedor"
                  bind:value={cliente.CodigoVendedor}
                  required
                  class="w-full px-3 py-2 border {formErrors.CodigoVendedor ? 'border-red-500' : 'border-gray-300'} rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Seleccione...</option>
                  {#each vendedoresOptions as vendedor}
                    <option value={vendedor.value}>{vendedor.label}</option>
                  {/each}
                </select>
                {#if formErrors.CodigoVendedor}
                  <p class="mt-1 text-sm text-red-600">{formErrors.CodigoVendedor}</p>
                {/if}
              </div>
              
              <div>
                <label for="listaPrecio" class="block text-sm font-medium text-gray-700 mb-1">
                  Lista de Precio *
                </label>
                <select
                  id="listaPrecio"
                  bind:value={cliente.ListaPrecio}
                  required
                  class="w-full px-3 py-2 border {formErrors.ListaPrecio ? 'border-red-500' : 'border-gray-300'} rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Seleccione...</option>
                  <option value="1">Lista 1</option>
                  <option value="2">Lista 2</option>
                  <option value="3">Lista 3</option>
                  <option value="4">Lista 4</option>
                  <option value="5">Lista 5</option>
                </select>
                {#if formErrors.ListaPrecio}
                  <p class="mt-1 text-sm text-red-600">{formErrors.ListaPrecio}</p>
                {/if}
              </div>
              
              <div>
                <label for="limiteCredito" class="block text-sm font-medium text-gray-700 mb-1">
                  Límite de Crédito
                </label>
                <input
                  type="number"
                  id="limiteCredito"
                  bind:value={cliente.LimiteCredito}
                  step="0.01"
                  min="0"
                  class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              
              <div>
                <label for="condicionVentaCodigo" class="block text-sm font-medium text-gray-700 mb-1">
                  Condición de Venta
                </label>
                <input
                  type="text"
                  id="condicionVentaCodigo"
                  bind:value={cliente.CondicionVentaCodigo}
                  maxlength="3"
                  class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              
              <div>
                <label for="porcentajeBonificacionGeneral" class="block text-sm font-medium text-gray-700 mb-1">
                  % Bonificación General
                </label>
                <input
                  type="number"
                  id="porcentajeBonificacionGeneral"
                  bind:value={cliente.PorcentajeBonificacionGeneral}
                  step="0.01"
                  min="0"
                  class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              
              <div>
                <label for="fechaDeAlta" class="block text-sm font-medium text-gray-700 mb-1">
                  Fecha de Alta
                </label>
                <input
                  type="date"
                  id="fechaDeAlta"
                  bind:value={cliente.FechaDeAlta}
                  disabled={isEditing}
                  class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100"
                />
              </div>
              
              <div>
                <label for="fechaDeBaja" class="block text-sm font-medium text-gray-700 mb-1">
                  Fecha de Baja
                </label>
                <input
                  type="date"
                  id="fechaDeBaja"
                  bind:value={cliente.FechaDeBaja}
                  class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>
        </div>
        
        {#if isEditing}
          <div class="rounded-lg border border-teal-200 bg-teal-50 p-4">
            <h2 class="mb-2 text-lg font-medium text-gray-800">Acceso al portal web</h2>
            {#if portalAcceso}
              <p class="text-sm text-gray-700">
                Estado: <strong>{portalAcceso.isActivo ? 'activo' : 'desactivado'}</strong>
                {#if portalAcceso.ultimoIngreso}
                  · último ingreso {new Date(portalAcceso.ultimoIngreso).toLocaleString('es-AR')}
                {/if}
              </p>
            {:else}
              <p class="text-sm text-gray-600">Este cliente todavía no tiene acceso al portal.</p>
            {/if}
            {#if portalPin}
              <p class="mt-2 rounded bg-white px-3 py-2 font-mono text-2xl tracking-[0.3em] text-center">{portalPin}</p>
              <p class="mt-1 text-xs text-gray-500">Copiá el PIN y dáselo al cliente. No se vuelve a mostrar igual de claro si no lo pedís de nuevo.</p>
            {/if}
            {#if portalMsg}
              <p class="mt-2 text-sm text-teal-800">{portalMsg}</p>
            {/if}
            <div class="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                class="rounded-md bg-teal-600 px-3 py-2 text-sm text-white disabled:opacity-50"
                disabled={portalLoading}
                on:click={async () => {
                  portalLoading = true;
                  portalMsg = null;
                  try {
                    const data = await PortalAdminService.habilitar(cliente.Codigo);
                    portalAcceso = { isActivo: true, ultimoIngreso: portalAcceso?.ultimoIngreso || null };
                    portalPin = data.pin;
                    portalMsg = 'Acceso habilitado';
                  } catch (err) {
                    portalMsg = err instanceof Error ? err.message : 'Error';
                  } finally {
                    portalLoading = false;
                  }
                }}
              >
                {portalAcceso ? 'Regenerar / mostrar PIN' : 'Habilitar acceso'}
              </button>
              {#if portalAcceso}
                <button
                  type="button"
                  class="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm disabled:opacity-50"
                  disabled={portalLoading}
                  on:click={async () => {
                    portalLoading = true;
                    portalMsg = null;
                    try {
                      const data = await PortalAdminService.mostrarPin(cliente.Codigo);
                      portalPin = data.pin;
                    } catch (err) {
                      portalMsg = err instanceof Error ? err.message : 'Error';
                    } finally {
                      portalLoading = false;
                    }
                  }}
                >
                  Ver PIN
                </button>
                {#if portalAcceso.isActivo}
                  <button
                    type="button"
                    class="rounded-md border border-red-300 bg-white px-3 py-2 text-sm text-red-700 disabled:opacity-50"
                    disabled={portalLoading}
                    on:click={async () => {
                      portalLoading = true;
                      portalMsg = null;
                      try {
                        await PortalAdminService.desactivar(cliente.Codigo);
                        portalAcceso = { ...portalAcceso, isActivo: false };
                        portalMsg = 'Acceso desactivado';
                      } catch (err) {
                        portalMsg = err instanceof Error ? err.message : 'Error';
                      } finally {
                        portalLoading = false;
                      }
                    }}
                  >
                    Desactivar
                  </button>
                {/if}
              {/if}
            </div>
          </div>
        {/if}

      </form>
    {/if}
  </div>
</div> 