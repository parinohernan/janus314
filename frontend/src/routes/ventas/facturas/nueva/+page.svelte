<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/stores';
  import type { Cliente, Articulo, ItemFactura, Factura } from '$lib/types/index';
  import { goto, beforeNavigate, afterNavigate } from '$app/navigation';
  import { get } from 'svelte/store';
  import { tabsStore } from '$lib/stores/tabsStore';
  import { browser } from '$app/environment';
  import { navigationState } from '$lib/stores/navigationState';
  import { PUBLIC_API_URL } from '$env/static/public';
  import Button from '$lib/components/ui/Button.svelte';
  import EntitySelector from '$lib/components/ui/EntitySelector.svelte';
  import CaeModal from '$lib/components/facturas/CaeModal.svelte';
  import ImprimirModal from '$lib/components/facturas/ImprimirModal.svelte';
  import { PreventaService } from '$lib/services/PreventaService';
  import { ConfiguracionService } from '$lib/services/ConfiguracionService';
  import type { Preventa } from '$lib/types';
  import { EmpresaService } from '$lib/services/EmpresaService';
	import { fetchWithAuth } from '$lib/utils/fetchWithAuth';
	import { toast, confirm } from '$lib/utils/toast';
	import { datosComercialesDesdeCliente } from '$lib/utils/facturaClienteDefaults';
	import { alicuotaIvaArticulo } from '$lib/utils/ivaArticulo';
  import {
    mapearItemFacturaClonada,
    porcentajeBonificacionEncabezado
  } from '$lib/utils/facturaClonada';
  import { usaMatematicaExacta } from '$lib/utils/matematicaExacta';
  import { calcularTotalesComprobante, redondear2 } from '$lib/utils/comprobanteTotales';
  import { precioListaSinIva } from '$lib/utils/posTicket';
  import { mensajeDatosLegalesFactura } from '$lib/utils/documentoCliente';
  import {
    aplicarImportesDesdeDescuento,
    aplicarImportesDesdePrecio,
    aplicarImportesDesdePrecioConIva,
    esPrecioItemValido
  } from '$lib/utils/facturaRenglon';
  // import { formatDateOnly } from '$lib/utils/dateUtils';

  const FACTURA_NUEVA_PATH = '/ventas/facturas/nueva';
  let skipPersist = false; // Evitar guardar al cancelar o al salir tras guardar

  function actualizarTituloPestana() {
    const nombre = String(factura.Cliente?.Descripcion || '').trim();
    const label = nombre ? `Nueva factura - ${nombre}` : 'Nueva factura';
    const tab = get(tabsStore).tabs.find((t) => t.url === FACTURA_NUEVA_PATH);
    if (tab && tab.label !== label) {
      tabsStore.updateTabLabel(tab.id, label);
    }
  }

  afterNavigate(() => {
    actualizarTituloPestana();
  });

  // Modelo de factura
  const hoy = new Date();
hoy.setHours(hoy.getHours() - 3);
const fechaFormateada = hoy.toISOString().substring(0, 10);
  let factura = {
    DocumentoTipo: '',
    DocumentoSucursal: '0001',
    DocumentoNumero: '',
    Fecha: fechaFormateada,// esto es la fecha de hoy
    ClienteCodigo: '',
    Cliente: null as Cliente | null,
    ListaPrecio: '1',
    ImporteBruto: 0,
    PorcentajeBonificacion: 0,
    ImporteBonificado: 0,
    ImporteNeto: 0,
    ImporteIva1: 0,
    ImporteIva2: 0,
    BaseImponible1: 0,
    BaseImponible2: 0,
    PorcentajeIngresosBrutos: 0,
    ImporteIngresosBrutos: 0,
    ImporteIva: 0,
    ImporteTotal: 0,
    Observacion: '',
    FormaPagoCodigo: '',
    FormaPago: null as { value: string, label: string } | null,
    Items: [] as ItemFactura[],
    VendedorCodigo: '',
    Vendedor: null as { value: string, label: string } | null,
  };
  console.log("fecha de hoy", new Date().toISOString().substring(0, 10));
  // Estados para selectores
  let tiposDocumento: {value: string, label: string}[] = [];
  
  let clientesBusqueda = '';
  let clientesOptions: Cliente[] = [];
  let clientesLoading = false;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  
  let articuloBusqueda = '';
  let articulosOptions: Articulo[] = [];
  let articulosLoading = false;
  let articuloTimeoutId: ReturnType<typeof setTimeout> | null = null;
  
  // Artículo seleccionado actualmente
  let articuloSeleccionado: Articulo | null = null;
  let cantidadArticulo = 1;
  let descuentoArticulo = 0;
  // Estados
  let loading: boolean = true;
  let error: string | null = null;
  let clienteParaCorregir: string | null = null;
  let guardadoExitoso = false;
  
  // Variable para mostrar sucursal y número
  let sucursalNumeroDisplay = '';
  
  // Actualizar la variable cuando cambian los valores
  $: sucursalNumeroDisplay = factura.DocumentoSucursal + " - " + (factura.DocumentoNumero ? factura.DocumentoNumero.toString().padStart(8, '0') : '00000000');
  
  // Agregar esto junto a las otras variables de estado
  let formasPago: { value: string, label: string }[] = [];
  
  // Agregar variable para controlar la visibilidad del encabezado completo
  let mostrarEncabezadoCompleto = true;
  
  // Añadir variables para vendedores

  let vendedoresOptions: { value: string, label: string }[] = [];
  let vendedoresLoading = false;
  let vendedorTimeoutId: ReturnType<typeof setTimeout> | null = null;
  
  // Agregar esta variable para controlar la visibilidad del selector de clientes
  let mostrarSelectorClientes = false;
  
  // Variables para el modal de CAE
  let showCaeModal = false;
  let facturaCreada:any = null;
  
  // Variables para el modal de impresión
  let showImprimirModal = false;
  
  // Datos de la preventa (si se está facturando una)
  let preventaParam = $page.url.searchParams.get('preventa');
  let preventaCargada: Preventa | null = null;
  
  // Control de límite de artículos
  let cantidadMaximaItems = 0;
  let cargandoConfiguracion = true;
  
  // Variable reactiva para detectar si hay algún item en edición
  $: hayItemEnEdicion = factura.Items.some(item => item.enEdicion);
  
  // Variables para comparación de precios de preventa
  let mostrarModalPrecios = false;
  let itemsConPreciosDiferentes: Array<{
    item: ItemFactura;
    precioPreventa: number;
    precioActual: number;
    diferencia: number;
    porcentajeDiferencia: number;
  }> = [];
  let usarPreciosActuales = false;
  
  // Función asíncrona para inicializar la sucursal (hasta que /datos-empresa confirme en el otro onMount)
  async function inicializarSucursal() {
    try {
      factura.DocumentoSucursal = await EmpresaService.obtenerSucursal();
    } catch (error) {
      console.error('Error al obtener sucursal:', error);
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    inicializarSucursal();
  });

  // Cargar formas de pago desde la API
  onMount(async () => {
    try {
      // Obtener configuración de cantidad máxima de ítems
      cargandoConfiguracion = true;
      const configCantItems = await ConfiguracionService.obtenerConfiguracion('CANT_ITEMS');
      if (configCantItems && configCantItems.ValorConfig) {
        cantidadMaximaItems = parseInt(configCantItems.ValorConfig, 10);
      }
      cargandoConfiguracion = false;
      
      
      try {
        // Obtener formas de pago
        const response = await fetchWithAuth(`/tipos-pago`);
        if (response.ok) {
          const data = await response.json();
          console.log("data",data);
          formasPago = data.items.map((item: { Codigo: string, Descripcion: string }) => ({
            value: item.Codigo,
            label: item.Descripcion
          }));
        }
      } catch (error) {
        console.error('Error cargando datos:', error);
      }
      
      // Obtener datos de la empresa para la sucursal
      const responseEmpresa = await fetchWithAuth(`/datos-empresa`);
        
      if (!responseEmpresa.ok) {
        throw new Error('Error al cargar datos de la empresa');
      }
        
      const { data } = await responseEmpresa.json();
      
      if (!data || !data.Sucursal) {
        throw new Error('No se encontró configuración de sucursal');
      }
      // Establecer la sucursal automáticamente
      factura.DocumentoSucursal = data.Sucursal;
      
      // Cargar vendedores
      try {
        const responseVendedores = await fetchWithAuth(`/vendedores`);
        
        if (responseVendedores.ok) {
          const {data} = await responseVendedores.json();
          console.log("Datos de vendedores recibidos:", data);
          
          // Verificar la estructura de los datos
          if (data  && Array.isArray(data)) {
            // Filtrar solo vendedores activos antes de mapear
            vendedoresOptions = data
            .filter((item: { Codigo: string, Descripcion: string, Activo: number }) => item.Activo == 1)
            .map((item: { Codigo: string, Descripcion: string }) => ({
              value: item.Codigo || '',
              label: item.Descripcion || 'Sin nombre'
            }));
            console.log("vendedoresOptions procesados:", vendedoresOptions);
          } else {
            console.error("Estructura de datos de vendedores inesperada:", data);
          }
        }
      } catch (error) {
        console.error('Error cargando vendedores:', error);
        vendedoresOptions = [];
      }
      
      // Cargar una preventa si viene en los parámetros de URL
      if (preventaParam) {
        await cargarPreventa();
      } else {
        // Verificar si viene de una clonación
        const esClonacion = $page.url.searchParams.get('clonada') === 'true';
        if (esClonacion) {
          await cargarFacturaClonada();
        } else if (browser) {
          // Restaurar estado persistido (misma técnica que compras/ordenes/nueva)
          const savedState = navigationState.getState(FACTURA_NUEVA_PATH);
          const filters = savedState?.filters as {
            factura?: typeof factura;
            items?: ItemFactura[];
            clientesBusqueda?: string;
          } | undefined;
          if (filters?.factura) {
            Object.assign(factura, filters.factura);
          }
          if (filters?.items && Array.isArray(filters.items) && filters.items.length > 0) {
            factura.Items = filters.items.map((it) => ({
              ...it,
              enEdicion: false
            }));
            recalcularTotales();
          }
          if (filters?.clientesBusqueda) {
            clientesBusqueda = filters.clientesBusqueda;
          }
          if (factura.Cliente?.CategoriaIva) {
            actualizarTiposDocumento(factura.Cliente.CategoriaIva);
          }
          if (factura.DocumentoTipo) {
            await obtenerProximoNumero();
          }
          actualizarTituloPestana();
          if (savedState?.scroll && typeof window !== 'undefined') {
            requestAnimationFrame(() => window.scrollTo(0, savedState.scroll));
          }
        }
      }
    } catch (error) {
      console.error('Error en inicialización:', error);
      cargandoConfiguracion = false;
    }
  });
  
  // Actualizar tipos de documento según categoría IVA del cliente
  const actualizarTiposDocumento = (categoriaIva: string) => {
    // Por defecto, solo PRF está disponible
    tiposDocumento = [
      { value: 'PRF', label: 'Prefactura' }
    ];
    
    // Según la categoría IVA, añadir opciones
    if (categoriaIva === 'I' || categoriaIva === 'M') {
      tiposDocumento.push({ value: 'FCA', label: 'Factura A' });
    } else if (categoriaIva === 'F' || categoriaIva === 'E') {
      tiposDocumento.push({ value: 'FCB', label: 'Factura B' });
    }
    
    // No establecer automáticamente el tipo de documento, dejar que el usuario elija
    factura.DocumentoTipo = '';
  };
  
  let actualizandoProximoNumero = false;

  /** Próximo número de control: siempre usa la sucursal del comprobante (`factura.DocumentoSucursal`). */
  const obtenerProximoNumero = async (opciones?: { mostrarFeedback?: boolean }) => {
    const mostrarFeedback = opciones?.mostrarFeedback ?? false;
    const tipo = factura.DocumentoTipo?.trim();
    const sucursal = factura.DocumentoSucursal?.trim();
    if (!tipo || !sucursal) {
      if (mostrarFeedback) {
        toast.error(
          !tipo
            ? 'Seleccione el tipo de documento.'
            : 'No hay sucursal cargada. Recargue la página o revise la conexión.'
        );
      }
      return null;
    }
    actualizandoProximoNumero = true;
    try {
      const response = await fetchWithAuth(`/numeros-control/${tipo}/${sucursal}`);
      if (response.ok) {
        const data = await response.json();
        factura.DocumentoNumero = data.data.proximoNumero;
        if (mostrarFeedback) toast.success('Próximo número actualizado');
        return data.data.proximoNumero;
      }
      if (mostrarFeedback) toast.error('No se pudo obtener el próximo número');
    } catch (error) {
      console.error('Error obteniendo próximo número:', error);
      if (mostrarFeedback) toast.error('Error de red al obtener el próximo número');
    } finally {
      actualizandoProximoNumero = false;
    }
    return null;
  };
  
  // Funciones de búsqueda
  const buscarClientes = async (busqueda = '') => {
    if (timeoutId) clearTimeout(timeoutId);
    
    if (!busqueda || busqueda.length < 2) {
      clientesOptions = [];
      return;
    }
    
    clientesLoading = true;
    
    timeoutId = setTimeout(async () => {
      try {
        const response = await fetchWithAuth(`/clientes`, {
          params: {
            search: busqueda,
            limit: 10
          }
        });
        
        if (!response.ok) {
          throw new Error('Error al buscar clientes');
        }
        
        const data = await response.json();
        console.log("data",data);
        clientesOptions = data.items;
      } catch (error) {
        console.error('Error buscando clientes:', error);
        clientesOptions = [];
      } finally {
        clientesLoading = false;
      }
    }, 300);
  };
  
  const buscarArticulos = async (busqueda = '') => {
    if (articuloTimeoutId) clearTimeout(articuloTimeoutId);
    
    if (!busqueda || busqueda.length < 2) {
      articulosOptions = [];
      return;
    }
    
    articulosLoading = true;
    
    articuloTimeoutId = setTimeout(async () => {
      try {
        const response = await fetchWithAuth(`/articulos`, {
          params: {
            search: busqueda,
            limit: 10
          }
        });
        
        if (!response.ok) {
          throw new Error('Error al buscar artículos');
        }
        
        const data = await response.json();
        articulosOptions = data.items;
      } catch (error) {
        console.error('Error buscando artículos:', error);
        articulosOptions = [];
      } finally {
        articulosLoading = false;
      }
    }, 300);
  };

  // Cargar factura clonada
  const cargarFacturaClonada = async () => {
    try {
      console.log('🔍 Iniciando carga de factura clonada...');
      const facturaClonadaData = sessionStorage.getItem('facturaClonada');
      console.log('🔍 Datos en sessionStorage:', facturaClonadaData);
      
      if (!facturaClonadaData) {
        console.log('❌ No hay datos de factura clonada en sessionStorage');
        return;
      }

      const facturaData = JSON.parse(facturaClonadaData);
      console.log('✅ Datos parseados de factura clonada:', facturaData);
      console.log('Datos de lista de precios:', {
        ListaNumero: facturaData.encabezado?.ListaNumero,
        ListaPrecio: facturaData.encabezado?.ListaPrecio
      });

      // Cargar datos del encabezado
      const encabezado = facturaData.encabezado;
      
      // Establecer datos básicos (sin número de documento)
      factura.DocumentoTipo = encabezado.DocumentoTipo;
      factura.DocumentoSucursal = encabezado.DocumentoSucursal;
      factura.DocumentoNumero = ''; // Se asignará automáticamente
      factura.Fecha = fechaFormateada; // Fecha actual
      factura.ListaPrecio = encabezado.ListaNumero?.toString() || '1';
      factura.PorcentajeBonificacion = porcentajeBonificacionEncabezado(encabezado);
      factura.Observacion = encabezado.Observacion || '';
      factura.FormaPagoCodigo = encabezado.PagoTipo || '';
      factura.VendedorCodigo = encabezado.VendedorCodigo || '';
      
      console.log('✅ Lista de precios asignada:', factura.ListaPrecio);

      // Cargar cliente
      if (encabezado.Cliente) {
        factura.ClienteCodigo = encabezado.Cliente.Codigo;
        factura.Cliente = encabezado.Cliente;
        clientesBusqueda = `${encabezado.Cliente.Codigo} - ${encabezado.Cliente.Descripcion}`;
        
        // Actualizar tipos de documento según categoría IVA
        actualizarTiposDocumento(encabezado.Cliente.CategoriaIva);
        avisoDatosLegales(encabezado.Cliente);
        actualizarTituloPestana();
      }

      // Cargar forma de pago
      if (encabezado.PagoTipo) {
        factura.FormaPagoCodigo = encabezado.PagoTipo;
        const formaPagoEncontrada = formasPago.find(fp => fp.value === encabezado.PagoTipo);
        if (formaPagoEncontrada) {
          factura.FormaPago = formaPagoEncontrada;
        }
      }

      // Cargar vendedor
      if (encabezado.VendedorCodigo) {
        factura.VendedorCodigo = encabezado.VendedorCodigo;
        const vendedorEncontrado = vendedoresOptions.find(v => v.value === encabezado.VendedorCodigo);
        if (vendedorEncontrado) {
          factura.Vendedor = vendedorEncontrado;
        }
      }

      // Cargar items
      if (facturaData.items && Array.isArray(facturaData.items)) {
        factura.Items = facturaData.items.map((item: any) => {
          const mapeado = mapearItemFacturaClonada(item);
          recalcularItem(mapeado);
          return mapeado;
        });
      }

      recalcularTotales();

      // Obtener próximo número de comprobante
      await obtenerProximoNumero();

      // Limpiar datos de sessionStorage
      sessionStorage.removeItem('facturaClonada');

      console.log('Factura clonada cargada exitosamente');
    } catch (error) {
      console.error('Error cargando factura clonada:', error);
      error = 'Error al cargar los datos de la factura clonada';
    }
  };
  
  const aplicarDatosComercialesCliente = async (cliente: Cliente) => {
    const { listaPrecio, porcentajeBonificacion } = datosComercialesDesdeCliente(cliente);
    factura.ListaPrecio = listaPrecio;
    factura.PorcentajeBonificacion = porcentajeBonificacion;
    if (factura.Items.length > 0) {
      await cambiarListaPrecio();
      return;
    }
    recalcularTotales();
  };

  // Seleccionar cliente
  const seleccionarCliente = (cliente: Cliente) => {
    factura.ClienteCodigo = cliente.Codigo;
    factura.Cliente = cliente;
    
    // Cerrar el selector de cliente
    mostrarSelectorClientes = false;
    clientesBusqueda = `${cliente.Codigo} - ${cliente.Descripcion}`;
    clientesOptions = [];
    
    // Asignar el vendedor del cliente si existe

    if (cliente.CodigoVendedor) {
      console.log("cliente.CodigoVendedor", cliente.CodigoVendedor);
      factura.VendedorCodigo = cliente.CodigoVendedor;
      
      // Buscar datos del vendedor si es necesario
      buscarDatosVendedor(cliente.CodigoVendedor);
    }

    aplicarDatosComercialesCliente(cliente);
    avisoDatosLegales(cliente);
    actualizarTituloPestana();
    
    // Actualizar tipos de documento según categoría IVA
    actualizarTiposDocumento(cliente.CategoriaIva);
    
    // Obtener próximo número de comprobante
    obtenerProximoNumero();

  };
  
  // Seleccionar artículo
  const seleccionarArticulo = (articulo: Articulo) => {
    articuloSeleccionado = articulo;
    articuloBusqueda = `${articulo.Codigo} - ${articulo.Descripcion}`;
    articulosOptions = [];
  };
  
  // Agregar artículo a la factura (actualizado)
  const agregarArticulo = () => {
    if (!articuloSeleccionado) return;
    
    // Verificar límite de artículos si está configurado
    if (cantidadMaximaItems > 0 && factura.Items.length >= cantidadMaximaItems) {
      error = `No puede agregar más de ${cantidadMaximaItems} artículos a la factura según la configuración del sistema.`;
      return;
    }
    
    // Obtener precio según la lista seleccionada
    const precioLista = precioListaSinIva(articuloSeleccionado, factura.ListaPrecio);
    // Usar el PorcentajeIVA1 del artículo o 21 como valor predeterminado
    const porcentajeIva = alicuotaIvaArticulo(articuloSeleccionado);
    
    const porcentajeDescuento = Number(descuentoArticulo) || 0;

    const nuevoItem: ItemFactura = {
      ArticuloCodigo: articuloSeleccionado.Codigo,
      Descripcion: articuloSeleccionado.Descripcion,
      Cantidad: cantidadArticulo,
      PrecioLista: precioLista,
      PorcentajeBonificado: porcentajeDescuento,
      ImporteBonificado: 0, // Se calculará en recalcularItem
      PrecioUnitario: precioLista, // Inicialmente igual al precio de lista (sin descuento)
      PorcentajeIva: porcentajeIva,
      PrecioUnitarioConIva: 0, // Se calculará en recalcularItem
      Total: 0, // Se calculará en recalcularItem
      enEdicion: false,
      Existencia: articuloSeleccionado.Existencia, // Agregar existencia al nuevo ítem
    };
    
    // Verificar existencia pero permitir agregar con advertencia
    const existencia = nuevoItem.Existencia ?? 0;
    if (nuevoItem.Cantidad > existencia) {
      error = `Advertencia: No hay suficiente stock del artículo "${nuevoItem.Descripcion}". Disponible: ${existencia}`;
    }
    
    // Calcular valores derivados
    recalcularItem(nuevoItem);
    
    factura.Items = [...factura.Items, nuevoItem];
    recalcularTotales();
    
    // Resetear selección
    articuloSeleccionado = null;
    articuloBusqueda = '';
    cantidadArticulo = 1;
    descuentoArticulo = 0;
  };
  
  let origenEdicionRenglon: 'descuento' | 'precio' | 'precioIva' = 'descuento';

  const recalcularItem = (item: ItemFactura) => {
    aplicarImportesDesdeDescuento(item);
  };

  const onCambioDescuentoRenglon = (index: number) => {
    origenEdicionRenglon = 'descuento';
    const items = [...factura.Items];
    aplicarImportesDesdeDescuento(items[index]);
    factura.Items = items;
  };

  const onCambioPrecioRenglon = (index: number) => {
    origenEdicionRenglon = 'precio';
    const items = [...factura.Items];
    aplicarImportesDesdePrecio(items[index]);
    factura.Items = items;
  };

  const onCambioPrecioIvaRenglon = (index: number) => {
    origenEdicionRenglon = 'precioIva';
    const items = [...factura.Items];
    aplicarImportesDesdePrecioConIva(items[index]);
    factura.Items = items;
  };

  const totalSinIvaItem = (item: ItemFactura) =>
    redondear2((Number(item.PrecioUnitario) || 0) * (Number(item.Cantidad) || 0));
  
  // Activar/desactivar modo edición para un ítem
  const toggleEdicion = (index: number) => {
    origenEdicionRenglon = 'descuento';
    factura.Items = factura.Items.map((item, i) => {
      if (i === index) {
        return { ...item, enEdicion: !item.enEdicion };
      }
      return { ...item, enEdicion: false }; // Desactivar edición en otros ítems
    });
  };
  
  // Actualizar un ítem después de edición
  const actualizarItem = (index: number) => {
    // Crear una copia del array para mantener reactividad
    const items = [...factura.Items];
    
    // Verificar existencia pero permitir actualizar con advertencia
    const existencia = items[index].Existencia ?? 0;
    if (items[index].Cantidad > existencia) {
      error = `Advertencia: No hay suficiente stock del artículo "${items[index].Descripcion}". Disponible: ${existencia}`;
      // No retornamos aquí, permitimos continuar
    }
    
    if (origenEdicionRenglon === 'precio') {
      aplicarImportesDesdePrecio(items[index]);
    } else if (origenEdicionRenglon === 'precioIva') {
      aplicarImportesDesdePrecioConIva(items[index]);
    } else {
      aplicarImportesDesdeDescuento(items[index]);
    }
    
    // Desactivar modo edición
    items[index].enEdicion = false;
    
    // Actualizar el array de ítems
    factura.Items = items;
    
    // Recalcular totales de la factura
    recalcularTotales();
  };
  
  // Eliminar artículo de la factura
  const eliminarItem = (index: number) => {
    factura.Items = factura.Items.filter((_, i) => i !== index);
    recalcularTotales();
  };
  
  const esFacturaTotalPorSumaItems = () =>
    factura.DocumentoTipo === 'FCB' || factura.DocumentoTipo === 'PRF';

  const recalcularTotales = () => {
    if (usaMatematicaExacta(factura.Fecha)) {
      const preliminar = calcularTotalesComprobante({
        items: factura.Items,
        tipo: factura.DocumentoTipo,
        porcentajeBonificacion: factura.PorcentajeBonificacion,
        percepcion: 0
      });
      const iibb = redondear2(
        preliminar.ImporteNeto * ((factura.PorcentajeIngresosBrutos || 0) / 100)
      );
      const totales = calcularTotalesComprobante({
        items: factura.Items,
        tipo: factura.DocumentoTipo,
        porcentajeBonificacion: factura.PorcentajeBonificacion,
        percepcion: iibb
      });
      factura.ImporteBruto = totales.ImporteBruto;
      factura.ImporteBonificado = totales.ImporteBonificado;
      factura.ImporteNeto = totales.ImporteNeto;
      factura.ImporteIva1 = totales.ImporteIva1;
      factura.ImporteIva2 = totales.ImporteIva2;
      factura.ImporteIva = totales.ImporteIva;
      factura.BaseImponible1 = totales.BaseImponible1;
      factura.BaseImponible2 = totales.BaseImponible2;
      factura.ImporteIngresosBrutos = iibb;
      factura.ImporteTotal = totales.ImporteTotal;
      return;
    }

    let importeBruto = 0;
    let importeIva1 = 0;
    let importeIva2 = 0;

    factura.Items.forEach((item) => {
      importeBruto += item.PrecioUnitario * item.Cantidad;
    });

    factura.ImporteBruto = parseFloat(importeBruto.toFixed(2));

    factura.ImporteBonificado = parseFloat(
      (factura.ImporteBruto * (factura.PorcentajeBonificacion / 100)).toFixed(2)
    );

    factura.ImporteNeto = parseFloat(
      (factura.ImporteBruto - factura.ImporteBonificado).toFixed(2)
    );

    let baseIva21 = 0;
    let baseIva10_5 = 0;

    factura.Items.forEach((item) => {
      const importeItem = item.PrecioUnitario * item.Cantidad;
      const importeItemConDescuento =
        importeItem * (1 - factura.PorcentajeBonificacion / 100);

      if (item.PorcentajeIva === 21) {
        baseIva21 += importeItemConDescuento;
      } else if (item.PorcentajeIva === 10.5) {
        baseIva10_5 += importeItemConDescuento;
      }
    });

    importeIva1 = baseIva21 * 0.21;
    importeIva2 = baseIva10_5 * 0.105;

    factura.ImporteIva1 = parseFloat(importeIva1.toFixed(2));
    factura.ImporteIva2 = parseFloat(importeIva2.toFixed(2));
    factura.ImporteIva = parseFloat((importeIva1 + importeIva2).toFixed(2));
    factura.BaseImponible1 = parseFloat(baseIva21.toFixed(2));
    factura.BaseImponible2 = parseFloat(baseIva10_5.toFixed(2));

    factura.ImporteIngresosBrutos = parseFloat(
      (factura.ImporteNeto * (factura.PorcentajeIngresosBrutos / 100)).toFixed(2)
    );

    const totalPorNetoIva =
      factura.ImporteNeto +
      factura.ImporteIva1 +
      factura.ImporteIva2 +
      factura.ImporteIngresosBrutos;

    const sinBonifNiIibb =
      (factura.PorcentajeBonificacion || 0) === 0 &&
      (factura.PorcentajeIngresosBrutos || 0) === 0;

    if (esFacturaTotalPorSumaItems() && sinBonifNiIibb && factura.Items.length > 0) {
      const sumaItems = factura.Items.reduce(
        (s, it) => s + (Number(it.Total) || 0),
        0
      );
      factura.ImporteTotal = parseFloat(sumaItems.toFixed(2));
    } else {
      factura.ImporteTotal = parseFloat(totalPorNetoIva.toFixed(2));
    }
  };
  
  // Actualizar descuento general
  const actualizarBonificacionGeneral = () => {
    recalcularTotales();
  };
  
  // Cambiar lista de precios (actualizado)
  const cambiarListaPrecio = async () => {
    if (factura.Items.length === 0) return;

    const items = [...factura.Items];
    await Promise.all(
      items.map(async (item) => {
        try {
          const response = await fetchWithAuth(`/articulos/${item.ArticuloCodigo}`);
          if (response.ok) {
            const articulo = await response.json();
            item.PrecioLista = precioListaSinIva(articulo, factura.ListaPrecio);
            recalcularItem(item);
          }
        } catch (error) {
          console.error('Error actualizando precio del artículo:', error);
        }
      })
    );

    factura.Items = items;
    recalcularTotales();
  };
  
  // Funciones de validación modularizadas
  function facturaExigeDatosLegales(): boolean {
    const tipo = String(factura.DocumentoTipo || '').toUpperCase();
    return tipo === 'FCA' || tipo === 'FCB';
  }

  function avisoDatosLegales(cliente: { Codigo?: string; TipoDocumento?: string | null; Cuit?: string | null } | null) {
    if (!facturaExigeDatosLegales()) {
      if (clienteParaCorregir) {
        clienteParaCorregir = null;
        error = null;
      }
      return;
    }
    const codigo = String(cliente?.Codigo || factura.ClienteCodigo || '').trim();
    if (!codigo || codigo.toUpperCase() === 'CF') {
      clienteParaCorregir = null;
      return;
    }
    const mensaje = mensajeDatosLegalesFactura(cliente);
    if (mensaje) {
      error = mensaje;
      clienteParaCorregir = codigo;
      return;
    }
    if (clienteParaCorregir === codigo) {
      clienteParaCorregir = null;
      error = null;
    }
  }

  const validarCliente = () => {
    if (!factura.ClienteCodigo) {
      return "Debe seleccionar un cliente";
    }
    return null;
  };

  const validarItems = () => {
    if (factura.Items.length === 0) {
      return "Debe agregar al menos un artículo a la factura";
    }
    const indiceInvalido = factura.Items.findIndex((item) => !esPrecioItemValido(item.PrecioUnitario));
    if (indiceInvalido >= 0) {
      return `El precio del ítem ${indiceInvalido + 1} no puede ser negativo`;
    }
    return null;
  };

  const validarFormaPago = () => {
    if (!factura.FormaPagoCodigo) {
      return "Debe seleccionar una forma de pago";
    }
    return null;
  };

  const validarTipoDocumento = () => {
    if (!factura.DocumentoTipo) {
      return "Debe seleccionar un tipo de documento";
    }
    return null;
  };

  // Función principal de validación
  const validarFactura = () => {
    const validaciones = [
      validarCliente(),
      validarTipoDocumento(),
      validarItems(),
      validarFormaPago()
    ];
    
    // Filtrar solo los mensajes de error (no nulos)
    const errores = validaciones.filter(v => v !== null);
    
    if (errores.length > 0) {
      error = errores[0]; // Mostrar el primer error encontrado
      return false;
    }
    
    error = null;
    return true;
  };
  
  // Función para crear factura
  const crearFactura = async () => {
    // Verificar si hay algún item en edición
    if (hayItemEnEdicion) {
      error = 'Debe terminar de editar el renglón antes de guardar';
      return;
    }
    
    // Comprobar límite de artículos
    if (cantidadMaximaItems > 0 && factura.Items.length > cantidadMaximaItems) {
      error = `No puede guardar una factura con más de ${cantidadMaximaItems} artículos según la configuración del sistema.`;
      return;
    }
    
    if (!validarFactura()) {
      clienteParaCorregir = null;
      return;
    }

    if (facturaExigeDatosLegales()) {
      const codigo = String(factura.ClienteCodigo || '').trim();
      if (codigo && codigo.toUpperCase() !== 'CF') {
        const clienteActual = await cargarClientePorCodigo(codigo);
        const mensajeLegal = mensajeDatosLegalesFactura(clienteActual);
        if (mensajeLegal) {
          error = mensajeLegal;
          clienteParaCorregir = codigo;
          return;
        }
      }
    }
    clienteParaCorregir = null;
    
    loading = true;
    error = null;
    guardadoExitoso = false;
    
    try {
      // Realizar las operaciones para guardar la factura...
      const response = await fetchWithAuth(`/facturas`, {
        method: 'POST',
        body: JSON.stringify(factura)
      });
      
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Error al crear la factura');
      }
      
      const responseData = await response.json();
      console.log('Respuesta completa del backend:', responseData);
      
      // La respuesta tiene estructura anidada: { factura: {...}, items: [...] }
      const facturaCreadaData = responseData.factura || responseData.data || responseData;
      console.log('Datos de la factura creada:', facturaCreadaData);
      
      // Guardar la factura creada para usarla en el modal de CAE
      // Si la respuesta tiene estructura {factura: {...}, items: [...]}, extraer solo la factura
      facturaCreada = facturaCreadaData.factura || facturaCreadaData;
      guardadoExitoso = true;
      
      // Deshabilitar el formulario para evitar duplicaciones
      loading = true;

      // Si estamos facturando una preventa, actualizar también la preventa
      if (preventaCargada) {
        try {
          await PreventaService.facturarPreventa(
            preventaCargada.preventa.DocumentoTipo,
            preventaCargada.preventa.DocumentoSucursal,
            preventaCargada.preventa.DocumentoNumero,
            factura.DocumentoTipo,
            factura.DocumentoSucursal,
            factura.DocumentoNumero
          );
        } catch (err) {
          console.error('Error al actualizar la preventa:', err);
          // No interrumpimos el flujo si falla la actualización de la preventa
          // pero lo registramos en la consola
        }
      }
      
      // Mostrar modal de CAE para facturas electrónicas (A/B) o modal de impresión para PRF
      if (factura.DocumentoTipo !== 'PRF') {
        showCaeModal = true;
      } else {
        console.log('Mostrando modal de impresión con facturaCreada:', facturaCreada);
        showImprimirModal = true;
      }
    } catch (err) {
      console.error('Error al crear factura:', err);
      error = err instanceof Error ? err.message : 'Error desconocido';
    } finally {
      loading = false;
    }
  };
  
  // Manejador para cuando se obtiene el CAE
  const handleCaeObtenido = (event: any) => {
    const caeData = event.detail;
    console.log('CAE obtenido:', caeData);
    
    // Aquí puedes guardar el CAE en la factura si es necesario
    // mediante otra llamada a la API
  };
  
  // Manejador para cerrar el modal de CAE
  const handleCloseCaeModal = () => {
    console.log('Cerrando modal CAE, facturaCreada:', facturaCreada);
    showCaeModal = false;
    // Mostrar modal de impresión después del CAE
    showImprimirModal = true;
  };
  
  // Manejador para imprimir la factura
  const handleImprimirFactura = () => {
    console.log('facturaCreada en handleImprimirFactura:', facturaCreada);
    
    if (!facturaCreada || !facturaCreada.DocumentoTipo || !facturaCreada.DocumentoSucursal || !facturaCreada.DocumentoNumero) {
      console.error('Datos de factura incompletos:', facturaCreada);
      toast.error('Error: No se pudieron obtener los datos completos de la factura creada');
      return;
    }
    
    skipPersist = true;
    if (browser) navigationState.clearState(FACTURA_NUEVA_PATH);
    const url = `/ventas/facturas/imprimir/${facturaCreada.DocumentoTipo}/${facturaCreada.DocumentoSucursal}/${facturaCreada.DocumentoNumero}`;
    console.log('Redirigiendo a:', url);
    goto(url);
  };
  
  // Manejadores para el modal de impresión
  const handleImprimirModalImprimir = () => {
    console.log('Imprimiendo factura:', facturaCreada);
    showImprimirModal = false;
    handleImprimirFactura();
  };
  
  const handleImprimirModalCancelar = () => {
    console.log('Cancelando impresión');
    showImprimirModal = false;
    skipPersist = true;
    if (browser) navigationState.clearState(FACTURA_NUEVA_PATH);
    if (preventaCargada) {
      goto('/ventas/preventas/');
    } else {
      goto('/ventas/facturas/');
    }
  };
  
  const handleImprimirModalClose = () => {
    console.log('Cerrando modal de impresión');
    showImprimirModal = false;
    skipPersist = true;
    if (browser) navigationState.clearState(FACTURA_NUEVA_PATH);
    if (preventaCargada) {
      goto('/ventas/preventas/');
    } else {
      goto('/ventas/facturas/');
    }
  };

  // Cancelar creación
  const cancelar = async () => {
    const ok = await confirm('¿Está seguro que desea cancelar? Perderá todos los datos ingresados.');
    if (ok) {
      skipPersist = true;
      if (browser) navigationState.clearState(FACTURA_NUEVA_PATH);
      goto('/ventas/facturas');
    }
  };

  // Guardar estado al salir (persistencia como en compras/ordenes/nueva)
  beforeNavigate(({ from }) => {
    if (skipPersist) {
      skipPersist = false;
      return;
    }
    if (from?.url.pathname === FACTURA_NUEVA_PATH && browser) {
      const currentState = navigationState.getState(FACTURA_NUEVA_PATH) || {};
      navigationState.saveState(FACTURA_NUEVA_PATH, {
        ...currentState,
        scroll: typeof window !== 'undefined' ? window.scrollY : 0,
        filters: {
          factura: { ...factura },
          items: [...factura.Items],
          clientesBusqueda
        }
      });
    }
  });

  // Opciones para listas de precios
  const listasPrecio = [
    { value: '1', label: 'Lista 1' },
    { value: '2', label: 'Lista 2' },
    { value: '3', label: 'Lista 3' },
    { value: '4', label: 'Lista 4' },
    { value: '5', label: 'Lista 5' }
  ];

  // Función para buscar datos del vendedor por código
  const buscarDatosVendedor = async (codigoVendedor: string) => {
    try {
      const response = await fetchWithAuth(`/vendedores/${codigoVendedor}`);
      if (response.ok) {
        const data = await response.json();
        factura.Vendedor = data;
      }
    } catch (error) {
      console.error('Error obteniendo datos del vendedor:', error);
    }
  };

  // Función para manejar la selección de vendedor
  const seleccionarVendedor = (vendedor: { value: string, label: string }) => {
    factura.VendedorCodigo = vendedor.value;
    factura.Vendedor = vendedor;
  };

  // Función para buscar vendedores
  const buscarVendedores = async (busqueda = '') => {
    if (vendedorTimeoutId) clearTimeout(vendedorTimeoutId);
    
    if (!busqueda || busqueda.length < 2) {
      vendedoresOptions = [];
      return;
    }
    
    vendedoresLoading = true;
    
    vendedorTimeoutId = setTimeout(async () => {
      try {
        const response = await fetchWithAuth(`/vendedores`, {
          params: {
            search: busqueda,
            limit: 10
          }
        });
        
        if (!response.ok) {
          throw new Error('Error al buscar vendedores');
        }
        
        const data = await response.json();
        vendedoresOptions = data.items;
      } catch (error) {
        console.error('Error buscando vendedores:', error);
      } finally {
        vendedoresLoading = false;
      }
    }, 300);
  };

  // Función para cargar datos completos del cliente por código
  async function cargarClientePorCodigo(codigoCliente: string) {
    if (!codigoCliente) return null;
    
    try {
      const response = await fetchWithAuth(`/clientes/${codigoCliente}`);
      if (!response.ok) {
        throw new Error('Error al cargar datos del cliente');
      }
      const cliente = await response.json();
      return cliente;
    } catch (error) {
      console.error('Error al cargar cliente:', error);
      return null;
    }
  }

  // Función para comparar precios de preventa con precios actuales
  function compararPrecios(item: any, articuloActualizado: Articulo): {
    precioPreventa: number;
    precioActual: number;
    diferencia: number;
    porcentajeDiferencia: number;
  } {
    // El precio de la preventa viene con IVA incluido, lo quitamos para comparar
    const precioPreventaConIva = item.PrecioLista || 0;
    const porcentajeIva = alicuotaIvaArticulo(item.Articulo);
    const precioPreventa = precioPreventaConIva / (1 + porcentajeIva / 100);
    
    // El precio actual viene sin IVA
    const precioActual = precioListaSinIva(articuloActualizado, factura.ListaPrecio);
    
    const diferencia = precioActual - precioPreventa;
    const porcentajeDiferencia = precioPreventa > 0 ? (diferencia / precioPreventa) * 100 : 0;
    
    return {
      precioPreventa,
      precioActual,
      diferencia,
      porcentajeDiferencia
    };
  }

  // Función para cargar la preventa desde la API
  async function cargarPreventa() {
    try {
      loading = true;
      error = null;
      
      const [tipo, sucursal, numero] = preventaParam!.split('/');
      
      // Cargar la preventa con el servicio
      preventaCargada = await PreventaService.obtenerPreventa(tipo, sucursal, numero);
      
      // Llenar el formulario con los datos de la preventa
      if (preventaCargada) {
        console.log("preventaCargada cliente", preventaCargada.preventa.ClienteCodigo);
        
        // Setear cliente
        if (preventaCargada.preventa.ClienteCodigo) {
          // Cargar datos completos del cliente
          const cliente = await cargarClientePorCodigo(preventaCargada.preventa.ClienteCodigo);
          
          if (cliente) {
            seleccionarCliente(cliente);
          }
        }
        
        // Setear observación
        factura.Observacion = preventaCargada.preventa.Observacion || '';
        // Forma de pago por defecto según la preventa
        if (preventaCargada?.preventa?.PagoTipo) {
          factura.FormaPagoCodigo = preventaCargada.preventa.PagoTipo;
          const formaPagoEncontrada = formasPago.find(fp => fp.value === preventaCargada?.preventa?.PagoTipo);
          if (formaPagoEncontrada) {
            factura.FormaPago = formaPagoEncontrada;
          }
       }
        // Cargar items de la preventa
        if (preventaCargada.items && preventaCargada.items.length > 0) {
          // Limpiar items actuales
          factura.Items = [];
          itemsConPreciosDiferentes = [];
          
          // Agregar items de la preventa
          for (const item of preventaCargada.items) {
            // Si el artículo existe, agregarlo a la factura
            if (item.Articulo) {
              try {
                const response = await fetchWithAuth(`/articulos/${item.CodigoArticulo}`);
                const articuloActualizado = await response.json();
                console.log("Artículo actualizado:", articuloActualizado.Descripcion);
                
                // Comparar precios
                const comparacion = compararPrecios(item, articuloActualizado);
                
                // Si hay diferencia significativa (más del 1%), agregar a la lista
                if (Math.abs(comparacion.porcentajeDiferencia) > 1) {
                  itemsConPreciosDiferentes.push({
                    item: null as any, // Se asignará después
                    ...comparacion
                  });
                }
                
                // Crear nuevo item para la factura con la existencia actualizada
                // El precio de la preventa viene con IVA incluido, lo quitamos
                const precioPreventaConIva = item.PrecioLista || 0;
                const porcentajeIva = alicuotaIvaArticulo(articuloActualizado);
                const precioPreventaSinIva = precioPreventaConIva / (1 + porcentajeIva / 100);
                
                const facturaItem: ItemFactura = {
                  ArticuloCodigo: item.CodigoArticulo,
                  Descripcion: item.Articulo.Descripcion,
                  Cantidad: item.Cantidad || 0,
                  PrecioLista: precioPreventaSinIva,
                  PorcentajeBonificado: item.PorcentajeBonificacion || 0,
                  ImporteBonificado: 0, // Se calculará en recalcularItem
                  PrecioUnitario: precioPreventaSinIva * (1 - (item.PorcentajeBonificacion || 0) / 100),
                  PorcentajeIva: porcentajeIva,
                  PrecioUnitarioConIva: 0,
                  Total: 0,
                  enEdicion: false,
                  Existencia: articuloActualizado.Existencia ?? 0
                };
                
                // Calcular precio con IVA y total
                facturaItem.PrecioUnitarioConIva = Number(facturaItem.PrecioUnitario) * (1 + Number(facturaItem.PorcentajeIva) / 100);
                facturaItem.Total = Number(facturaItem.PrecioUnitarioConIva) * Number(facturaItem.Cantidad);
                
                // Asignar el item a la comparación
                if (itemsConPreciosDiferentes.length > 0) {
                  const ultimaComparacion = itemsConPreciosDiferentes[itemsConPreciosDiferentes.length - 1];
                  if (ultimaComparacion.item === null) {
                    ultimaComparacion.item = facturaItem;
                  }
                }
                
                // Verificar si hay stock insuficiente
                const existencia = facturaItem.Existencia ?? 0;
                if (facturaItem.Cantidad > existencia) {
                  error = `Advertencia: No hay suficiente stock del artículo "${facturaItem.Descripcion}". Disponible: ${existencia}`;
                }
                
                // Agregar a la lista de items
                factura.Items = [...factura.Items, facturaItem];
              } catch (error) {
                console.error('Error al obtener datos actualizados del artículo:', error);
                // Si falla la obtención del artículo actualizado, usar los datos de la preventa
                // El precio de la preventa viene con IVA incluido, lo quitamos
                const precioPreventaConIva = item.PrecioLista || 0;
                const porcentajeIva = alicuotaIvaArticulo(item.Articulo);
                const precioPreventaSinIva = precioPreventaConIva / (1 + porcentajeIva / 100);
                
                const facturaItem: ItemFactura = {
                  ArticuloCodigo: item.CodigoArticulo,
                  Descripcion: item.Articulo.Descripcion,
                  Cantidad: item.Cantidad || 0,
                  PrecioLista: precioPreventaSinIva,
                  PorcentajeBonificado: item.PorcentajeBonificacion || 0,
                  ImporteBonificado: 0, // Se calculará en recalcularItem
                  PrecioUnitario: precioPreventaSinIva * (1 - (item.PorcentajeBonificacion || 0) / 100),
                  PorcentajeIva: porcentajeIva,
                  PrecioUnitarioConIva: 0,
                  Total: 0,
                  enEdicion: false,
                  Existencia: item.Articulo.Existencia ?? 0 // Usar el operador de coalescencia nula
                };
                
                // Calcular precio con IVA y total
                facturaItem.PrecioUnitarioConIva = Number(facturaItem.PrecioUnitario) * (1 + Number(facturaItem.PorcentajeIva) / 100);
                facturaItem.Total = Number(facturaItem.PrecioUnitarioConIva) * Number(facturaItem.Cantidad);
                
                // Agregar a la lista de items
                factura.Items = [...factura.Items, facturaItem];
              }
            }
          }
          
          // Si hay precios diferentes, mostrar el modal
          if (itemsConPreciosDiferentes.length > 0) {
            mostrarModalPrecios = true;
          }
          
          // Recalcular totales
          recalcularTotales();
        }
      }
    } catch (err) {
      console.error('Error al cargar preventa:', err);
      error = err instanceof Error ? err.message : 'Error desconocido';
    } finally {
      loading = false;
    }
  }

  // Función para aplicar precios actuales a los items
  function aplicarPreciosActuales() {
    itemsConPreciosDiferentes.forEach(comparacion => {
      const item = comparacion.item;
      if (item) {
        // Actualizar precio de lista con el precio actual (sin IVA)
        item.PrecioLista = comparacion.precioActual;
        // Recalcular precio unitario
        item.PrecioUnitario = comparacion.precioActual * (1 - (item.PorcentajeBonificado || 0) / 100);
        // Recalcular precio con IVA
        item.PrecioUnitarioConIva = Number(item.PrecioUnitario) * (1 + Number(item.PorcentajeIva) / 100);
        // Recalcular total
        item.Total = Number(item.PrecioUnitarioConIva) * Number(item.Cantidad);
      }
    });
    
    // Recalcular totales de la factura
    recalcularTotales();
    
    // Cerrar modal
    mostrarModalPrecios = false;
    itemsConPreciosDiferentes = [];
  }

  // Función para mantener precios de preventa
  function mantenerPreciosPreventa() {
    // Simplemente cerrar el modal, los precios ya están cargados de la preventa
    mostrarModalPrecios = false;
    itemsConPreciosDiferentes = [];
  }

  // Función para guardar la factura
  async function guardarFactura() {
    // Resto del código existente...
    
    try {
      // ...código existente...
      
      // Si estamos facturando una preventa, actualizar también la preventa
      if (preventaCargada) {
        // Obtener el número de factura generado
        // Actualizar la preventa con los datos de la factura
        await PreventaService.facturarPreventa(
          preventaCargada.preventa.DocumentoTipo,
          preventaCargada.preventa.DocumentoSucursal,
          preventaCargada.preventa.DocumentoNumero,
          factura.DocumentoTipo,
          factura.DocumentoSucursal,
          factura.DocumentoNumero
        );
      }
      
      // ...resto del código existente...
    } catch (err) {
      // ...resto del código existente...
    }
  }
</script>

<div class="container mx-auto px-4 py-8">
  <div class="flex justify-between items-center mb-6">
    <div class="flex items-center space-x-4">
      <h1 class="text-2xl font-bold text-gray-800">Nueva Factura</h1>
      <div class="bg-blue-100 text-blue-800 px-3 py-1 rounded-full text-sm font-medium">
        {factura.Items.length} {factura.Items.length === 1 ? 'artículo' : 'artículos'}
      </div>
    </div>
    <div class="flex space-x-2">
      <Button variant="secondary" on:click={cancelar}>Cancelar</Button>
      <Button variant="primary" on:click={crearFactura} disabled={loading || hayItemEnEdicion}>
        {loading ? 'Guardando...' : 'Guardar Factura'}
      </Button>
    </div>
  </div>
  
  {#if error}
    <div class="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4">
      <p>{error}</p>
      {#if clienteParaCorregir}
        <a href="/clientes/{clienteParaCorregir}" class="mt-2 inline-block font-medium underline">
          Abrir la ficha del cliente
        </a>
      {/if}
    </div>
  {/if}

  {#if hayItemEnEdicion}
    <div class="bg-yellow-100 border border-yellow-400 text-yellow-700 px-4 py-3 rounded mb-4">
      <div class="flex items-center">
        <svg class="w-5 h-5 mr-2" fill="currentColor" viewBox="0 0 20 20">
          <path fill-rule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clip-rule="evenodd" />
        </svg>
        <span>Termine de editar el renglón antes de guardar la factura</span>
      </div>
    </div>
  {/if}
  
  {#if guardadoExitoso}
    <div class="bg-green-100 border border-green-400 text-green-700 px-4 py-3 rounded mb-4">
      <p>Factura guardada correctamente. Redirigiendo...</p>
    </div>
  {/if}
  
  <!-- Si viene de una preventa, mostrar información adicional -->
  {#if preventaCargada}
    <div class="bg-blue-50 p-4 rounded-md mb-4">
      <p class="text-sm text-blue-700">
        Facturando Preventa: {preventaCargada.preventa.DocumentoTipo}-{preventaCargada.preventa.DocumentoSucursal}-{preventaCargada.preventa.DocumentoNumero}
        del {preventaCargada.preventa.Fecha ? new Date(preventaCargada.preventa.Fecha).toLocaleDateString() : ''}
      </p>
    </div>
  {/if}
  
  <!-- Información sobre límite de ítems cuando está cargando la configuración -->
  <!-- {#if cargandoConfiguracion}
    <div class="bg-blue-100 border border-blue-300 text-blue-700 px-4 py-3 rounded mb-4">
      <p>Cargando configuraciones del sistema...</p>
    </div>
  {:else if cantidadMaximaItems > 0}
    <div class="bg-blue-50 border border-blue-200 text-blue-700 px-4 py-2 rounded mb-4 text-sm">
      <p>Límite de artículos por factura: {cantidadMaximaItems} (Artículos actuales: {factura.Items.length})</p>
    </div>
  {/if} -->
  
  <!-- Datos de la factura (reestructurado) -->
  <div class="bg-white p-6 rounded-lg shadow-md mb-6">
    <div class="flex justify-between items-center mb-4">
      <h2 class="text-xl font-semibold">Datos de la Factura</h2>
    </div>
    
    <!-- Primera fila - siempre visible -->
    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4 mb-4">
      <!-- Cliente (siempre visible) - reducido de col-span-2 a col-span-3 -->
      <div class="relative lg:col-span-3">
        <label for="cliente" class="block text-sm font-medium text-gray-700 mb-1">Cliente *</label>
        <input
          type="text"
          id="cliente"
          class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
          placeholder="Buscar cliente..."
          bind:value={clientesBusqueda}
          on:input={() => {
            buscarClientes(clientesBusqueda);
            mostrarSelectorClientes = clientesBusqueda.length >= 2;
          }}
          on:focus={() => {
            if (clientesBusqueda.length >= 2) {
              mostrarSelectorClientes = true;
            }
          }}
          on:blur={() => {
            // Retrasar el cierre para permitir que se capture el clic en las opciones
            setTimeout(() => {
              mostrarSelectorClientes = false;
            }, 200);
          }}
          autocomplete="off"
        />
        
        {#if clientesLoading}
          <div class="absolute right-3 top-9">
            <div class="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-500"></div>
          </div>
        {/if}
        
        {#if mostrarSelectorClientes && clientesOptions.length > 0}
          <div class="absolute z-10 mt-1 w-full bg-white border border-gray-300 shadow-lg max-h-60 rounded-md py-1 text-base overflow-auto focus:outline-none sm:text-sm">
            <ul>
              {#each clientesOptions as cliente}
                <li>
                  <button 
                    class="cursor-pointer select-none relative py-2 pl-3 pr-9 hover:bg-gray-100 w-full text-left"
                    on:click={() => seleccionarCliente(cliente)}
                    on:mousedown|preventDefault
                  >
                    <div class="flex items-center">
                      <span class="font-normal block truncate">{cliente.Codigo} - {cliente.Descripcion}</span>
                    </div>
                  </button>
                </li>
              {/each}
            </ul>
          </div>
        {/if}
      </div>
      
      {#if mostrarEncabezadoCompleto}
        <!-- Tipo de Documento - aumentado a col-span-4 -->
        <div class="lg:col-span-4">
          <label for="tipoDocumento" class="block text-sm font-medium text-gray-700 mb-1">Tipo de Documento *</label>
          <div class="flex flex-wrap items-center gap-2">
            <select 
              id="tipoDocumento" 
              bind:value={factura.DocumentoTipo}
              on:change={async () => {
                await obtenerProximoNumero();
                recalcularTotales();
                avisoDatosLegales(factura.Cliente);
              }}
              class="w-full sm:w-2/5 min-w-[8rem] px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">Seleccionar tipo</option>
              {#each tiposDocumento as tipo}
                <option value={tipo.value}>{tipo.label}</option>
              {/each}
            </select>
            
            <div class="flex flex-1 min-w-0 items-center gap-1 sm:w-3/5">
              <input 
                id="sucursal" 
                type="text" 
                bind:value={sucursalNumeroDisplay}
                disabled
                class="min-w-0 flex-1 px-3 py-2 border border-gray-300 rounded-md bg-gray-50 text-gray-700"
                title="Sucursal y próximo número de documento"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="shrink-0 px-2"
                disabled={!factura.DocumentoTipo || actualizandoProximoNumero}
                title="Actualizar próximo número"
                on:click={() => obtenerProximoNumero({ mostrarFeedback: true })}
              >
                {#if actualizandoProximoNumero}
                  <span class="inline-block h-4 w-4 animate-spin rounded-full border-2 border-gray-500 border-t-transparent" aria-hidden="true"></span>
                {:else}
                  <span class="text-xs font-medium">Actualizar</span>
                {/if}
              </Button>
            </div>
          </div>
        </div>
        
        <!-- Forma de Pago - reducido a col-span-2 -->
        <div class="lg:col-span-2">
          <label for="formaPago" class="block text-sm font-medium text-gray-700 mb-1">Forma de Pago</label>
          <select 
            id="formaPago" 
            bind:value={factura.FormaPagoCodigo}
            class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Forma de pago</option>
            {#each formasPago as forma}
              <option value={forma.value}>{forma.label}</option>
            {/each}
          </select>
        </div>
        
        <!-- Lista de Precios y Fecha - se mantiene en col-span-3 -->
        <div class="lg:col-span-3">
          <div class="grid grid-cols-2 gap-2">
            <div>
              <label for="listaPrecio" class="block text-sm font-medium text-gray-700 mb-1">Lista de Precios</label>
              <select 
                id="listaPrecio" 
                bind:value={factura.ListaPrecio}
                on:change={cambiarListaPrecio}
                class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {#each listasPrecio as lista}
                  <option value={lista.value}>{lista.label}</option>
                {/each}
              </select>
            </div>
            <div>
              <label for="fecha" class="block text-sm font-medium text-gray-700 mb-1">Fecha</label>
              <input 
                id="fecha" 
                type="date" 
                bind:value={factura.Fecha}
                class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
        </div>
      {/if}
    </div>
    
    <!-- Segunda fila - Observación (visible solo si mostrarEncabezadoCompleto es true)
    {#if mostrarEncabezadoCompleto}
      <div class="mb-4">
        <label for="observacion" class="block text-sm font-medium text-gray-700 mb-1">Observación</label>
        <textarea 
          id="observacion" 
          bind:value={factura.Observacion}
          rows="2"
          class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
        ></textarea>
      </div>
      
      <!-- Sucursal - Número (opcional, puedes moverlo donde prefieras)
      <div class="mb-4">
        <label for="sucursal" class="block text-sm font-medium text-gray-700 mb-1">Sucursal - Número</label>
        <input 
          id="sucursal" 
          type="text" 
          bind:value={sucursalNumeroDisplay}
          disabled
          class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div> 
    {/if} -->
  </div>
  
  <!-- Artículos de la factura -->
  <div class="bg-white rounded-lg shadow-sm p-6 mb-6">
    <h2 class="text-lg font-semibold mb-4">Artículos</h2>
    
    <div class="grid grid-cols-1 md:grid-cols-4 lg:grid-cols-5 gap-4 mb-4">
      <div class="md:col-span-2 lg:col-span-2">
        <label for="articulo" class="block text-sm font-medium text-gray-700 mb-1">Artículo</label>
        <div class="relative">
          <input
            type="text"
            id="articulo"
            class="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm"
            placeholder="Buscar artículo..."
            bind:value={articuloBusqueda}
            on:input={() => buscarArticulos(articuloBusqueda)}
            autocomplete="off"
          />
          
          {#if articulosLoading}
            <div class="absolute right-3 top-1/2 -translate-y-1/2">
              <div class="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-500"></div>
            </div>
          {/if}
          
          {#if articulosOptions.length > 0}
            <div class="absolute z-10 mt-1 w-full bg-white shadow-lg max-h-60 rounded-md py-1 text-base overflow-auto focus:outline-none sm:text-sm">
              <ul>
                {#each articulosOptions as articulo}
                  <li>
                    <button 
                      class="cursor-pointer select-none relative py-2 pl-3 pr-9 hover:bg-gray-100 w-full text-left"
                      on:click={() => seleccionarArticulo(articulo)}
                    >
                      <div class="flex items-center">
                        <span class="font-normal block truncate">{articulo.Codigo} - {articulo.Descripcion}</span>
                      </div>
                    </button>
                  </li>
                {/each}
              </ul>
            </div>
          {/if}
        </div>
      </div>
      <div>
        <label for="cantidad" class="block text-sm font-medium text-gray-700 mb-1">Cantidad</label>
        <input 
          id="cantidad" 
          type="number" 
          min="1" 
          step="1"
          bind:value={cantidadArticulo}
          class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      <div>
        <label for="descuento" class="block text-sm font-medium text-gray-700 mb-1">% Desc.</label>
        <input
          id="descuento"
          type="number"
          step="0.1"
          bind:value={descuentoArticulo}
          class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>
      
      <div>
        <label for="btnAgregar" class="invisible block text-sm font-medium text-gray-700 mb-1">Agregar</label>
        <Button 
          id="btnAgregar"
          variant="secondary" 
          on:click={agregarArticulo} 
          disabled={!articuloSeleccionado}
          class="w-full"
        >
          Agregar
        </Button>
      </div>
    </div>
    
    <!-- Tabla de artículos (actualizada) -->
    {#if factura.Items.length > 0}
      <div class="overflow-x-auto">
        <table class="min-w-full divide-y divide-gray-200">
          <thead class="bg-gray-50">
            <tr>
              <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Código</th>
              <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Descripción</th>
              <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Existencia</th>
              <th class="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Cantidad</th>
              <th class="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Precio Lista</th>
              <th class="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">% Desc.</th>
              <th class="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Precio Unit.</th>
              <th class="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">% IVA</th>
              <th class="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Precio C/IVA</th>
              <th class="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Total s/IVA</th>
              <th class="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Total</th>
              <th class="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Acciones</th>
            </tr>
          </thead>
          <tbody class="bg-white divide-y divide-gray-200">
            {#each factura.Items as item, i}
              <tr class={`${i % 2 === 0 ? 'bg-white' : 'bg-gray-50'} ${item.Cantidad > (item.Existencia ?? 0) ? 'text-red-500' : ''}`}>
                <td class="px-4 py-3 whitespace-nowrap text-sm">{item.ArticuloCodigo}</td>
                <td class="px-4 py-3 whitespace-nowrap text-sm">{item.Descripcion}</td>
                <td class="px-4 py-3 whitespace-nowrap text-sm text-right">{item.Existencia}</td> 
                <!-- Cantidad -->
                <td class="px-4 py-3 whitespace-nowrap text-sm text-right">
                  {#if item.enEdicion}
                    <input 
                      type="number" 
                      bind:value={item.Cantidad} 
                      min="1" 
                      step="1"
                      class="w-16 px-2 py-1 text-right border border-gray-300 rounded"
                    />
                  {:else}
                    {item.Cantidad}
                  {/if}
                </td>
                
                <!-- Precio Lista -->
                <td class="px-4 py-3 whitespace-nowrap text-sm text-right">
                  ${item.PrecioLista.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </td>
                
                <!-- % Descuento -->
                <td class="px-4 py-3 whitespace-nowrap text-sm text-right">
                  {#if item.enEdicion}
                    <input 
                      type="number" 
                      bind:value={item.PorcentajeBonificado} 
                      step="0.1"
                      class="w-16 px-2 py-1 text-right border border-gray-300 rounded"
                      on:input={() => onCambioDescuentoRenglon(i)}
                    />
                  {:else}
                    {item.PorcentajeBonificado}%
                  {/if}
                </td>
                
                <!-- Precio Unitario (con descuento, sin IVA) -->
                <td class="px-4 py-3 whitespace-nowrap text-sm text-right">
                  {#if item.enEdicion}
                    <input
                      type="number"
                      bind:value={item.PrecioUnitario}
                      step="0.01"
                      class="w-24 px-2 py-1 text-right border border-gray-300 rounded"
                      on:input={() => onCambioPrecioRenglon(i)}
                    />
                  {:else}
                    ${item.PrecioUnitario.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  {/if}
                </td>
                
                <!-- % IVA (no editable) -->
                <td class="px-4 py-3 whitespace-nowrap text-sm text-right">
                  {item.PorcentajeIva}%
                </td>
                
                <!-- Precio con IVA -->
                <td class="px-4 py-3 whitespace-nowrap text-sm text-right">
                  {#if item.enEdicion}
                    <input
                      type="number"
                      bind:value={item.PrecioUnitarioConIva}
                      step="0.01"
                      class="w-24 px-2 py-1 text-right border border-gray-300 rounded"
                      on:input={() => onCambioPrecioIvaRenglon(i)}
                    />
                  {:else}
                    ${item.PrecioUnitarioConIva.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  {/if}
                </td>

                <td class="px-4 py-3 whitespace-nowrap text-sm text-right">
                  ${totalSinIvaItem(item).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </td>
                
                <!-- Total -->
                <td class="px-4 py-3 whitespace-nowrap text-sm text-right">
                  ${item.Total.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </td>
                
                <td class="px-4 py-3 whitespace-nowrap text-center">
                  {#if item.enEdicion}
                    <button 
                      class="text-green-600 hover:text-green-900 mr-2"
                      on:click={() => actualizarItem(i)}
                      aria-label="Guardar cambios"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
                      </svg>
                    </button>
                  {:else}
                    <button 
                      class="text-blue-600 hover:text-blue-900 mr-2"
                      on:click={() => toggleEdicion(i)}
                      aria-label="Editar ítem"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                    </button>
                  {/if}
                  
                  <button 
                    class="text-red-600 hover:text-red-900"
                    on:click={() => eliminarItem(i)}
                    aria-label="Eliminar ítem"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
        
        <!-- Mensaje de advertencia si se acerca al límite -->
        {#if cantidadMaximaItems > 0 && factura.Items.length >= cantidadMaximaItems * 0.8}
          <div class="mt-4 bg-yellow-50 border border-yellow-200 text-yellow-700 px-4 py-2 rounded text-sm">
            <p>Atención: Se está acercando al límite máximo de {cantidadMaximaItems} artículos por factura.</p>
          </div>
        {/if}
      </div>
      
      <!-- Totales -->
      <div class="mt-6 flex justify-end">
        <div class="w-96 space-y-2">
          <div class="flex justify-between">
            <span class="font-medium">Importe Bruto:</span>
            <span>${factura.ImporteBruto.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
          
          <div class="flex justify-between items-center">
            <span class="font-medium">Bonificación (%):</span>
            <div class="flex items-center">
              <input 
                type="number" 
                bind:value={factura.PorcentajeBonificacion} 
                on:change={actualizarBonificacionGeneral}
                min="0" 
                max="100" 
                step="0.1"
                class="w-16 px-2 py-1 text-right border border-gray-300 rounded mr-2"
              />
              <span>${factura.ImporteBonificado.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
          </div>
          
          <div class="flex justify-between">
            <span class="font-medium">Importe Neto:</span>
            <span>${factura.ImporteNeto.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
          
          <div class="flex justify-between text-sm text-gray-600">
            <span>Base imponible 21%:</span>
            <span>${factura.BaseImponible1.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
          <div class="flex justify-between">
            <span class="font-medium">IVA 21%:</span>
            <span>${factura.ImporteIva1.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
          
          <div class="flex justify-between text-sm text-gray-600">
            <span>Base imponible 10,5%:</span>
            <span>${factura.BaseImponible2.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
          <div class="flex justify-between">
            <span class="font-medium">IVA 10,5%:</span>
            <span>${factura.ImporteIva2.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
          
          <div class="flex justify-between items-center">
            <span class="font-medium">Ingresos Brutos (%):</span>
            <div class="flex items-center">
              <input 
                type="number" 
                bind:value={factura.PorcentajeIngresosBrutos} 
                on:change={actualizarBonificacionGeneral}
                min="0" 
                max="100" 
                step="0.1"
                class="w-16 px-2 py-1 text-right border border-gray-300 rounded mr-2"
              />
              <span>${factura.ImporteIngresosBrutos.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
          </div>
          
          <div class="flex justify-between text-lg font-bold pt-2 border-t border-gray-200">
            <span>Total:</span>
            <span>${factura.ImporteTotal.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
        </div>
      </div>
    {:else}
      <div class="bg-yellow-50 border border-yellow-200 text-yellow-800 px-4 py-3 rounded mb-4">
        <p>No hay artículos agregados a la factura.</p>
      </div>
    {/if}
  </div>

  <!-- Añadir el selector de vendedor en la sección de detalles -->
  {#if mostrarEncabezadoCompleto}
    <div class="card">
      <div class="card-header d-flex justify-content-between align-items-center">
        <h5>Detalles adicionales</h5>
        <Button variant="secondary" size="sm" on:click={() => mostrarEncabezadoCompleto = false}>
          Ocultar detalles
        </Button>
      </div>
      <div class="card-body">
        <div class="row">
          <!-- Otras filas existentes para detalles adicionales -->
          <!-- Segunda fila - Observación (visible solo si mostrarEncabezadoCompleto es true) -->
    
    <div class="mb-4">
      <label for="observacion" class="block text-sm font-medium text-gray-700 mb-1">Observación</label>
      <textarea 
        id="observacion" 
        bind:value={factura.Observacion}
        rows="2"
        class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
      ></textarea>
    </div>
    
          <!-- Nuevo selector de vendedor similar al de forma de pago -->
          <div class="col-md-6 mb-3">
            <label for="vendedor" class="block text-sm font-medium text-gray-700 mb-1">Vendedor</label>
            <select 
              id="vendedor" 
              bind:value={factura.VendedorCodigo}
              class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">Seleccionar vendedor</option>
              {#each vendedoresOptions as vendedor}
                <option value={vendedor.value}>{vendedor.label}</option>
              {/each}
            </select>
          </div>
          
          <!-- Otras columnas de detalles -->
        </div>
      </div>
    </div>
  {:else}
    <div class="d-flex justify-content-end mb-3">
      <Button variant="secondary"  on:click={() => mostrarEncabezadoCompleto = true}>
        Mostrar más detalles
      </Button>
    </div>
  {/if}
</div> 

<!-- Modal de comparación de precios -->
{#if mostrarModalPrecios}
  <div class="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
    <div class="relative top-20 mx-auto p-5 border w-11/12 md:w-3/4 lg:w-1/2 shadow-lg rounded-md bg-white">
      <div class="mt-3">
        <div class="flex items-center justify-between mb-4">
          <h3 class="text-lg font-medium text-gray-900">Diferencias de Precios Detectadas</h3>
          <button 
            on:click={mantenerPreciosPreventa}
            class="text-gray-400 hover:text-gray-600"
            aria-label="Cerrar modal de comparación de precios"
          >
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path>
            </svg>
          </button>
        </div>
        
        <div class="mb-4">
          <p class="text-sm text-gray-600">
            Se detectaron diferencias entre los precios de la preventa y los precios actuales. 
            Puede elegir usar los precios actuales o mantener los de la preventa.
          </p>
        </div>
        
        <div class="max-h-96 overflow-y-auto">
          <table class="min-w-full divide-y divide-gray-200">
            <thead class="bg-gray-50">
              <tr>
                <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Artículo</th>
                <th class="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Precio Preventa</th>
                <th class="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Precio Actual</th>
                <th class="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Diferencia</th>
                <th class="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">%</th>
              </tr>
            </thead>
            <tbody class="bg-white divide-y divide-gray-200">
              {#each itemsConPreciosDiferentes as comparacion}
                <tr class={comparacion.diferencia > 0 ? 'bg-red-50' : 'bg-green-50'}>
                  <td class="px-4 py-3 text-sm text-gray-900">
                    {comparacion.item?.Descripcion || 'Artículo'}
                  </td>
                  <td class="px-4 py-3 text-sm text-right text-gray-900">
                    ${comparacion.precioPreventa.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td class="px-4 py-3 text-sm text-right text-gray-900">
                    ${comparacion.precioActual.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td class="px-4 py-3 text-sm text-right font-medium {comparacion.diferencia > 0 ? 'text-red-600' : 'text-green-600'}">
                    {comparacion.diferencia > 0 ? '+' : ''}${comparacion.diferencia.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td class="px-4 py-3 text-sm text-right font-medium {comparacion.diferencia > 0 ? 'text-red-600' : 'text-green-600'}">
                    {comparacion.diferencia > 0 ? '+' : ''}{comparacion.porcentajeDiferencia.toFixed(1)}%
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        
        <div class="flex justify-end space-x-3 mt-6">
          <Button variant="secondary" on:click={mantenerPreciosPreventa}>
            Mantener Precios de Preventa
          </Button>
          <Button variant="primary" on:click={aplicarPreciosActuales}>
            Usar Precios Actuales
          </Button>
        </div>
      </div>
    </div>
  </div>
{/if}

<!-- Al final del HTML, añadir el componente modal: -->
<CaeModal 
  bind:show={showCaeModal} 
  factura={facturaCreada}
  on:close={handleCloseCaeModal}
  on:caeObtenido={handleCaeObtenido}
  on:imprimir={handleImprimirFactura}
/>

<!-- Modal de impresión -->
<ImprimirModal 
  bind:show={showImprimirModal} 
  factura={facturaCreada}
  on:close={handleImprimirModalClose}
  on:imprimir={handleImprimirModalImprimir}
  on:cancelar={handleImprimirModalCancelar}
/>