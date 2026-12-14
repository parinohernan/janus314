<script lang="ts">
  import { onMount } from 'svelte';
  import { goto, beforeNavigate } from '$app/navigation';
  import { browser } from '$app/environment';
  import { navigationState } from '$lib/stores/navigationState';
  import { NotaCreditoService } from '$lib/services/NotaCreditoService';
  import { EmpresaService } from '$lib/services/EmpresaService';
  import type { NotaCredito, ItemNotaCredito, ClienteNotaCredito } from '$lib/types';
  import Button from '$lib/components/ui/Button.svelte';
  import { formatCurrency } from '$lib/utils/formatters';
  import { PUBLIC_API_URL } from '$env/static/public';
  import { FacturaService } from '$lib/services/FacturaService';
  import { fetchWithAuth } from '$lib/utils/fetchWithAuth';
  import CaeModal from '$lib/components/facturas/CaeModal.svelte';
  import ImprimirModal from '$lib/components/facturas/ImprimirModal.svelte';
  import DetalleFacturaModal from '$lib/components/facturas/DetalleFacturaModal.svelte';
  import { toast, confirm } from '$lib/utils/toast';
  import {
    calcularTotalesNotaCredito,
    porcentajeBonificacionDesdeFactura
  } from '$lib/utils/notaCreditoTotales';
  import { alicuotaIvaArticulo, alicuotaIvaValor } from '$lib/utils/ivaArticulo';
  import { getTodayISOArgentina } from '$lib/utils/dateUtils';
  import {
    comprobantePermitidoParaNc,
    facturaEsperadaPorNc,
    mensajeComprobanteAsociado
  } from '$lib/utils/comprobanteAsociadoNc';

  const NOTA_CREDITO_NUEVA_PATH = '/ventas/notascredito/nueva';

  function aplicarFechaHoyNc() {
    notaCredito.Fecha = getTodayISOArgentina();
  }
  let skipPersist = false;

  // Agregar variable para formas de pago
  let formasPago: { value: string, label: string }[] = [];

  // Variables para el modal de CAE y de impresión
  let showCaeModal = false;
  let showImprimirModal = false;
  let notaCreditoCreada: any = null;
  let guardadoExitoso = false;

  // Inicializar notaCredito con valores por defecto
  let notaCredito: NotaCredito = {
    DocumentoTipo: 'NCA',
    DocumentoSucursal: '',
    DocumentoNumero: '',
    Fecha: getTodayISOArgentina(),
    CodigoCliente: '',
    Cliente: null,
    ListaNumero: '1',
    ImporteBruto: 0,
    PorcentajeBonificacion: 0,
    ImporteBonificado: 0,
    ImporteNeto: 0,
    ImporteIva1: 0,
    ImporteIva2: 0,
    BaseImponible1: 0,
    BaseImponible2: 0,
    PorcentajeIva1: 21,
    PorcentajeIva2: 10.5,
    ImporteTotal: 0,
    ImporteUtilizado: 0,
    Observacion: '',
    PorStock: true,
    Items: [], // Inicializar el array vacío
    FormaPagoCodigo: '',
  };

  let loading = false;
  let error: string | null = null;
  let clienteBusqueda = '';
  let clientesOptions: any[] = [];
  let clientesLoading = false;
  let timeoutId: ReturnType<typeof setTimeout>;
  let articuloBusqueda = '';
  let articulosOptions: any[] = [];
  let articulosLoading = false;
  let itemEnEdicion: ItemNotaCredito | null = null;
  let facturaReferenciaBusqueda = '';
  let facturasOptions: any[] = [];
  let facturasLoading = false;
  const TAMANIO_PAGINA_FACTURAS = 5;
  let facturasPagina = 1;
  let facturasTotal = 0;
  let facturasTotalPaginas = 1;
  let verTodasFacturas = false;
  let articuloSeleccionado: any = null;
  let cantidadArticulo = 1;
  
  // Variables para el modal de detalle de factura
  let showDetalleFacturaModal = false;
  let facturaSeleccionadaParaDetalle: any = null;
  let itemsFacturaDetalle: any[] = [];
  let cargandoDetalleFactura = false;

  // Variable reactiva para detectar si hay algún item en edición
  $: hayItemEnEdicion = notaCredito.Items.some(item => item.enEdicion);

  // Tipos de documento disponibles
  const tiposDocumento = [
    { value: 'NCA', label: 'Nota de Crédito A' },
    { value: 'NCB', label: 'Nota de Crédito B' },
    { value: 'NCC', label: 'Nota de Crédito C' },
    { value: 'NCF', label: 'Nota de Crédito F' }
  ];

  $: facturaEsperada = facturaEsperadaPorNc(notaCredito.DocumentoTipo);

  onMount(async () => {
    try {
      // Obtener sucursal
      notaCredito.DocumentoSucursal = await EmpresaService.obtenerSucursal();
      console.log("sucursal", notaCredito.DocumentoSucursal);
      // Obtener próximo número
      notaCredito.DocumentoNumero = await NotaCreditoService.obtenerProximoNumero(
        notaCredito.DocumentoTipo,
        notaCredito.DocumentoSucursal
      );

      // Obtener formas de pago
      const response = await fetchWithAuth('/tipos-pago');
      if (response.ok) {
        const data = await response.json();
        formasPago = data.items.map((item: { Codigo: string, Descripcion: string }) => ({
          value: item.Codigo,
          label: item.Descripcion
        }));
      }

      // Restaurar estado persistido (misma técnica que compras/ordenes/nueva)
      if (browser) {
        const savedState = navigationState.getState(NOTA_CREDITO_NUEVA_PATH);
        const filters = savedState?.filters as {
          notaCredito?: typeof notaCredito;
          items?: ItemNotaCredito[];
          clienteBusqueda?: string;
          facturaReferenciaBusqueda?: string;
        } | undefined;
        if (filters?.notaCredito) {
          Object.assign(notaCredito, filters.notaCredito);
        }
        if (
          notaCredito.FacturaReferencia &&
          !comprobantePermitidoParaNc(
            notaCredito.DocumentoTipo,
            notaCredito.FacturaReferencia.tipo
          )
        ) {
          notaCredito.FacturaReferencia = undefined;
          facturaReferenciaBusqueda = '';
        }
        if (filters?.items && Array.isArray(filters.items) && filters.items.length > 0) {
          notaCredito.Items = filters.items.map((it) => ({ ...it, enEdicion: false }));
        }
        if (filters?.clienteBusqueda) {
          clienteBusqueda = filters.clienteBusqueda;
        }
        if (filters?.facturaReferenciaBusqueda) {
          facturaReferenciaBusqueda = filters.facturaReferenciaBusqueda;
        }
        if (notaCredito.CodigoCliente) {
          await buscarFacturasCliente(notaCredito.CodigoCliente);
        }
        if (notaCredito.DocumentoTipo && notaCredito.DocumentoSucursal) {
          notaCredito.DocumentoNumero = await NotaCreditoService.obtenerProximoNumero(
            notaCredito.DocumentoTipo,
            notaCredito.DocumentoSucursal
          );
        }
        if (savedState?.scroll && typeof window !== 'undefined') {
          requestAnimationFrame(() => window.scrollTo(0, savedState.scroll));
        }
      }
      aplicarFechaHoyNc();
      if (notaCredito.Items.length > 0) {
        calcularTotales();
      }
    } catch (err) {
      console.error('Error en inicialización:', err);
      error = err instanceof Error ? err.message : 'Error desconocido';
    }
  });

  // Búsqueda de facturas para referencia
  async function buscarFacturas(busqueda: string) {
    if (timeoutId) clearTimeout(timeoutId);
    if (!busqueda || busqueda.length < 3) {
      facturasOptions = [];
      return;
    }

    facturasLoading = true;
    timeoutId = setTimeout(async () => {
      try {
        const response = await fetchWithAuth(
          `/facturas?search=${encodeURIComponent(busqueda)}&limit=10`
        );
        if (!response.ok) throw new Error('Error al buscar facturas');
        
        const data = await response.json();
        facturasOptions = data.items.map((factura: any) => ({
          tipo: factura.DocumentoTipo,
          sucursal: factura.DocumentoSucursal,
          numero: factura.DocumentoNumero,
          fecha: factura.Fecha,
          cliente: factura.Cliente?.Descripcion,
          total: factura.ImporteTotal,
          label: `${factura.DocumentoTipo}-${factura.DocumentoSucursal}-${factura.DocumentoNumero} (${factura.Cliente?.Descripcion})`
        }));
      } catch (error) {
        console.error('Error buscando facturas:', error);
        facturasOptions = [];
      } finally {
        facturasLoading = false;
      }
    }, 300);
  }

  // Seleccionar cliente
  async function seleccionarCliente(cliente: any) {
    notaCredito.CodigoCliente = cliente.codigo;
    const clienteNC: ClienteNotaCredito = {
      Codigo: cliente.codigo,
      Descripcion: cliente.descripcion,
      CategoriaIva: cliente.categoriaIva
    };
    notaCredito.Cliente = clienteNC;
    clienteBusqueda = cliente.label;
    clientesOptions = [];
    
    verTodasFacturas = false;
    facturasPagina = 1;
    await buscarFacturasCliente(cliente.codigo, 1);
  }

  async function buscarFacturasCliente(codigoCliente: string, pagina = 1) {
    try {
      facturasLoading = true;
      facturasPagina = pagina;
      const tipoFiltro = facturaEsperadaPorNc(notaCredito.DocumentoTipo) || undefined;
      const resultado = await FacturaService.obtenerUltimasFacturasCliente(
        codigoCliente,
        TAMANIO_PAGINA_FACTURAS,
        pagina,
        tipoFiltro
      );

      if (resultado.success && resultado.data) {
        facturasOptions = resultado.data.map((factura: any) => ({
          tipo: factura.tipo,
          sucursal: factura.sucursal,
          numero: factura.numero,
          fecha: factura.fecha,
          cliente: factura.cliente,
          total: factura.total,
          label: `${factura.tipo}-${factura.sucursal}-${factura.numero} (${new Date(factura.fecha).toLocaleDateString()})`
        }));
        facturasTotal = resultado.total ?? resultado.data.length;
        facturasTotalPaginas = resultado.totalPages ?? 1;
      } else {
        error = resultado.error || 'Error al buscar facturas del cliente';
      }
    } catch (err) {
      console.error('Error buscando facturas:', err);
      error = err instanceof Error ? err.message : 'Error desconocido';
    } finally {
      facturasLoading = false;
    }
  }

  function mostrarTodasFacturas() {
    if (!notaCredito.CodigoCliente) return;
    verTodasFacturas = true;
    buscarFacturasCliente(notaCredito.CodigoCliente, 1);
  }

  function volverUltimasFacturas() {
    if (!notaCredito.CodigoCliente) return;
    verTodasFacturas = false;
    buscarFacturasCliente(notaCredito.CodigoCliente, 1);
  }

  function irPaginaFacturas(pagina: number) {
    if (!notaCredito.CodigoCliente) return;
    if (pagina < 1 || pagina > facturasTotalPaginas) return;
    buscarFacturasCliente(notaCredito.CodigoCliente, pagina);
  }
  
  // Nueva función para abrir el modal de detalle de factura
  async function abrirDetalleFactura(factura: any) {
    try {
      cargandoDetalleFactura = true;
      showDetalleFacturaModal = true;
      facturaSeleccionadaParaDetalle = factura;
      itemsFacturaDetalle = [];
      
      const resultado = await FacturaService.obtenerDetalleFactura(
        factura.tipo,
        factura.sucursal,
        factura.numero
      );
      
      if (resultado.success && resultado.data) {
        itemsFacturaDetalle = resultado.data.items;
      } else {
        error = resultado.error || 'Error al obtener detalle de factura';
        showDetalleFacturaModal = false;
      }
    } catch (err) {
      console.error('Error al cargar detalle de factura:', err);
      error = err instanceof Error ? err.message : 'Error desconocido';
      showDetalleFacturaModal = false;
    } finally {
      cargandoDetalleFactura = false;
    }
  }

  // Actualizar seleccionarFactura para manejar el tipo de documento y cargar items
  async function seleccionarFactura(factura: any) {
    try {
      const rechazo = mensajeComprobanteAsociado(notaCredito.DocumentoTipo, factura.tipo);
      if (rechazo) {
        error = rechazo;
        return;
      }
      error = null;

      // Obtener detalle de la factura y cargar items
      const resultado = await FacturaService.obtenerDetalleFactura(
        factura.tipo,
        factura.sucursal,
        factura.numero
      );
      
      if (resultado.success && resultado.data) {
        const { data } = resultado;
        
        // Actualizar referencia de factura
        notaCredito.FacturaReferencia = {
          tipo: factura.tipo,
          sucursal: factura.sucursal,
          numero: factura.numero
        };
        
        // Copiar items de la factura con la estructura correcta
        notaCredito.Items = data.items.map((item: any) => {
          const porcentajeIva = alicuotaIvaValor(
            item.PorcentajeIva ?? item.PorcentajeIVA1 ?? item.porcentajeIva1
          );
          const cantidad = item.Cantidad || item.cantidad;
          const precioUnitario = item.PrecioUnitario || item.precioUnitario;
          return {
            CodigoArticulo: item.CodigoArticulo || item.codigoArticulo,
            Descripcion: item.Descripcion || item.descripcion || item.Articulo?.Descripcion,
            Cantidad: cantidad,
            PrecioUnitario: precioUnitario,
            PorcentajeBonificacion: item.PorcentajeBonificado || item.porcentajeBonificado || 0,
            PorcentajeIva: porcentajeIva,
            PrecioUnitarioConIva: precioUnitario * (1 + porcentajeIva / 100),
            Total: cantidad * precioUnitario,
            TotalConIva: cantidad * precioUnitario * (1 + porcentajeIva / 100),
            enEdicion: false
          };
        });

        notaCredito.PorcentajeBonificacion = porcentajeBonificacionDesdeFactura(
          data.encabezado || data
        );
        
        // Actualizar búsqueda y limpiar opciones
        facturaReferenciaBusqueda = factura.label;
        facturasOptions = [];
        
        // Recalcular totales
        calcularTotales();
      } else {
        throw new Error(resultado.error || 'Error al obtener detalle de factura');
      }
    } catch (err) {
      console.error('Error al cargar detalle de factura:', err);
      error = err instanceof Error ? err.message : 'Error desconocido';
    }
  }

  // Búsqueda de clientes
  async function buscarClientes(busqueda: string) {
    if (timeoutId) clearTimeout(timeoutId);
    if (!busqueda || busqueda.length < 2) {
      clientesOptions = [];
      return;
    }

    clientesLoading = true;
    timeoutId = setTimeout(async () => {
      try {
        const response = await fetchWithAuth(
          `/clientes?search=${encodeURIComponent(busqueda)}&limit=10`
        );
        if (!response.ok) throw new Error('Error al buscar clientes');
        
        const data = await response.json();
        clientesOptions = data.items.map((cliente: any) => ({
          codigo: cliente.Codigo,
          descripcion: cliente.Descripcion,
          categoriaIva: cliente.CategoriaIva,
          label: `${cliente.Codigo} - ${cliente.Descripcion}`
        }));
      } catch (error) {
        console.error('Error buscando clientes:', error);
        clientesOptions = [];
      } finally {
        clientesLoading = false;
      }
    }, 300);
  }

  // Búsqueda de artículos
  async function buscarArticulos(busqueda: string) {
    if (!busqueda || busqueda.length < 2) {
      articulosOptions = [];
      return;
    }

    articulosLoading = true;
    if (timeoutId) clearTimeout(timeoutId);

    timeoutId = setTimeout(async () => {
      try {
        const response = await fetchWithAuth(
          `/articulos?search=${encodeURIComponent(busqueda)}&limit=10`
        );
        if (!response.ok) throw new Error('Error al buscar artículos');
        
        const data = await response.json();
        articulosOptions = data.items.map((articulo: any) => ({
          codigo: articulo.Codigo,
          descripcion: articulo.Descripcion,
          precio: articulo.PrecioVenta1 || articulo.Lista1 || 0,
          iva: alicuotaIvaArticulo(articulo),
          label: `${articulo.Codigo} - ${articulo.Descripcion}`
        }));
      } catch (error) {
        console.error('Error buscando artículos:', error);
        articulosOptions = [];
      } finally {
        articulosLoading = false;
      }
    }, 300);
  }

  // Seleccionar artículo
  function seleccionarArticulo(articulo: any) {
    articuloSeleccionado = articulo;
    articuloBusqueda = `${articulo.codigo} - ${articulo.descripcion}`;
    articulosOptions = [];
  }

  // Calcular total de un item
  function calcularTotalItem(item: ItemNotaCredito) {
    // Calcular precio con descuento
    const precioConDescuento = item.PrecioUnitario * (1 - (item.PorcentajeBonificacion || 0) / 100);
    
    // Calcular precio con IVA
    item.PrecioUnitarioConIva = precioConDescuento * (1 + item.PorcentajeIva / 100);
    item.Total = item.Cantidad * precioConDescuento;
    item.TotalConIva = item.Cantidad * item.PrecioUnitarioConIva;
    calcularTotales();
  }

  // Calcular totales de la nota de crédito
  function calcularTotales() {
    if (!notaCredito?.Items) return;

    const totales = calcularTotalesNotaCredito(
      notaCredito.Items,
      notaCredito.PorcentajeBonificacion || 0,
      notaCredito.DocumentoTipo,
      notaCredito.Fecha
    );
    notaCredito = { ...notaCredito, ...totales };
  }

  function actualizarBonificacionGeneral() {
    calcularTotales();
  }

  // Eliminar item
  function eliminarItem(index: number) {
    notaCredito.Items = notaCredito.Items.filter((_, i) => i !== index);
    calcularTotales();
  }

  // Agregar validación de forma de pago
  function validarNotaCredito() {
    if (!notaCredito.CodigoCliente) {
      error = 'Debe seleccionar un cliente';
      return false;
    }

    if (notaCredito.Items.length === 0) {
      error = 'Debe agregar al menos un ítem';
      return false;
    }

    if (!notaCredito.FormaPagoCodigo) {
      error = 'Debe seleccionar una forma de pago';
      return false;
    }

    const rechazoAsociado = mensajeComprobanteAsociado(
      notaCredito.DocumentoTipo,
      notaCredito.FacturaReferencia?.tipo
    );
    if (rechazoAsociado) {
      error = rechazoAsociado;
      return false;
    }

    return true;
  }

  // Modificar la función guardarNotaCredito para usar la nueva validación
  async function guardarNotaCredito() {
    // Verificar si hay algún item en edición
    if (hayItemEnEdicion) {
      error = 'Debe terminar de editar el renglón antes de guardar';
      return;
    }
    
    if (!validarNotaCredito()) return;

    aplicarFechaHoyNc();

    try {
      loading = true;
      error = null;
      
      // ImporteUtilizado lo define el servidor según FormaPagoCodigo (CO = total, CC = 0).
      if (notaCredito.FormaPagoCodigo === 'CO' || notaCredito.FormaPagoCodigo === 'CT') {
        notaCredito.ImporteUtilizado = notaCredito.ImporteTotal;
      } else {
        notaCredito.ImporteUtilizado = 0;
      }
      
      // Agregar log para debug
      console.log('Datos de nota de crédito a enviar:', JSON.stringify(notaCredito, null, 2));
      
      const resultado = await NotaCreditoService.crearNotaCredito(notaCredito);
      
      if (resultado.success) {
        // El servidor puede devolver resultado.data o resultado.data.data dependiendo del servicio
        // Manejar ambos casos
        notaCreditoCreada = resultado.data?.data || resultado.data;
        guardadoExitoso = true;
        
        console.log('Nota de crédito creada exitosamente:', notaCreditoCreada);
        
        // Verificar que los datos estén completos antes de mostrar el modal
        if (!notaCreditoCreada?.DocumentoSucursal || !notaCreditoCreada?.DocumentoNumero) {
          console.error('❌ Datos incompletos en notaCreditoCreada:', notaCreditoCreada);
          error = 'Nota de crédito creada pero con datos incompletos. Por favor, recargue la página.';
          return;
        }
        
        console.log('✅ Datos completos, mostrando modal');
        
        // Mostrar modal de CAE para notas de crédito electrónicas (NCA/NCB) o modal de impresión para NCF
        if (notaCredito.DocumentoTipo !== 'NCF') {
          showCaeModal = true;
        } else {
          showImprimirModal = true;
        }
      } else {
        throw new Error(resultado.error || 'Error al crear la nota de crédito');
      }
    } catch (err) {
      console.error('Error al guardar nota de crédito:', err);
      error = err instanceof Error ? err.message : 'Error desconocido';
    } finally {
      loading = false;
    }
  }

  // Función para agregar artículo
  const agregarArticulo = () => {
    if (!articuloSeleccionado) return;
    
    // Validar que los valores necesarios existan
    if (!articuloSeleccionado.codigo || !articuloSeleccionado.precio || !cantidadArticulo) {
      error = 'Faltan datos del artículo o la cantidad';
      return;
    }

    // Validar que la cantidad sea mayor a 0
    if (cantidadArticulo <= 0) {
      error = 'La cantidad debe ser mayor a 0';
      return;
    }

    const nuevoItem: ItemNotaCredito = {
      CodigoArticulo: articuloSeleccionado.codigo,
      Descripcion: articuloSeleccionado.descripcion,
      Cantidad: cantidadArticulo,
      PrecioUnitario: articuloSeleccionado.precio,
      PorcentajeIva: articuloSeleccionado.iva,
      PrecioUnitarioConIva: 0,
      Total: 0,
      TotalConIva: 0,
      enEdicion: false
    };

    try {
      // Calcular valores con IVA y total
      calcularTotalItem(nuevoItem);
      
      // Agregar el nuevo item a la lista
    notaCredito.Items = [...notaCredito.Items, nuevoItem];
      error = null; // Limpiar cualquier error previo

    // Resetear selección
    articuloSeleccionado = null;
    articuloBusqueda = '';
    cantidadArticulo = 1;
    } catch (err) {
      console.error('Error al agregar artículo:', err);
      error = 'Error al agregar el artículo';
    }
  };

  // Agregar función para toggle de edición
  function toggleEdicion(index: number) {
    notaCredito.Items = notaCredito.Items.map((item, i) => ({
      ...item,
      enEdicion: i === index ? !item.enEdicion : false
    }));
  }

  // Agregar función para actualizar item después de edición
  function actualizarItem(index: number) {
    const item = notaCredito.Items[index];
    calcularTotalItem(item);
    item.enEdicion = false;
    notaCredito.Items = [...notaCredito.Items]; // Forzar actualización
  }

  // Agregar una nueva función para actualizar el número al cambiar el tipo
  async function actualizarNumeroComprobante() {
    try {
      notaCredito.DocumentoNumero = await NotaCreditoService.obtenerProximoNumero(
        notaCredito.DocumentoTipo,
        notaCredito.DocumentoSucursal
      );
      if (
        notaCredito.FacturaReferencia &&
        !comprobantePermitidoParaNc(
          notaCredito.DocumentoTipo,
          notaCredito.FacturaReferencia.tipo
        )
      ) {
        notaCredito.FacturaReferencia = undefined;
        facturaReferenciaBusqueda = '';
      }
      facturasPagina = 1;
      if (notaCredito.CodigoCliente) {
        await buscarFacturasCliente(notaCredito.CodigoCliente, 1);
      }
    } catch (err) {
      console.error('Error al obtener nuevo número de comprobante:', err);
      error = err instanceof Error ? err.message : 'Error desconocido';
    }
  }

  // Manejador para cuando se obtiene el CAE
  const handleCaeObtenido = (event: any) => {
    const caeData = event.detail;
    console.log('CAE obtenido para nota de crédito:', caeData);
  };

  // Manejador para cerrar el modal de CAE
  const handleCloseCaeModal = () => {
    console.log('Cerrando modal CAE, notaCreditoCreada:', notaCreditoCreada);
    showCaeModal = false;
    // Mostrar modal de impresión después del CAE
    showImprimirModal = true;
  };

  // Manejador para imprimir la nota de crédito
  const handleImprimirNotaCredito = () => {
    console.log('notaCreditoCreada en handleImprimirNotaCredito:', notaCreditoCreada);
    
    if (!notaCreditoCreada || !notaCreditoCreada.DocumentoTipo || !notaCreditoCreada.DocumentoSucursal || !notaCreditoCreada.DocumentoNumero) {
      console.error('Datos de nota de crédito incompletos:', notaCreditoCreada);
      toast.error('Error: No se pudieron obtener los datos completos de la nota de crédito creada');
      return;
    }
    
    skipPersist = true;
    if (browser) navigationState.clearState(NOTA_CREDITO_NUEVA_PATH);
    const url = `/ventas/notascredito/imprimir/${notaCreditoCreada.DocumentoTipo}/${notaCreditoCreada.DocumentoSucursal}/${notaCreditoCreada.DocumentoNumero}`;
    console.log('Redirigiendo a:', url);
    goto(url);
  };

  // Manejadores para el modal de impresión
  const handleImprimirModalImprimir = () => {
    console.log('Imprimiendo nota de crédito:', notaCreditoCreada);
    showImprimirModal = false;
    handleImprimirNotaCredito();
  };

  const handleImprimirModalCancelar = () => {
    console.log('Cancelando impresión');
    showImprimirModal = false;
    skipPersist = true;
    if (browser) navigationState.clearState(NOTA_CREDITO_NUEVA_PATH);
    goto('/ventas/notascredito/');
  };

  const handleImprimirModalClose = () => {
    console.log('Cerrando modal de impresión');
    showImprimirModal = false;
    skipPersist = true;
    if (browser) navigationState.clearState(NOTA_CREDITO_NUEVA_PATH);
    goto('/ventas/notascredito/');
  };

  const cancelar = async () => {
    const ok = await confirm('¿Está seguro que desea cancelar? Perderá todos los datos ingresados.');
    if (ok) {
      skipPersist = true;
      if (browser) navigationState.clearState(NOTA_CREDITO_NUEVA_PATH);
      goto('/ventas/notascredito');
    }
  };

  beforeNavigate(({ from }) => {
    if (skipPersist) {
      skipPersist = false;
      return;
    }
    if (from?.url.pathname === NOTA_CREDITO_NUEVA_PATH && browser) {
      const currentState = navigationState.getState(NOTA_CREDITO_NUEVA_PATH) || {};
      navigationState.saveState(NOTA_CREDITO_NUEVA_PATH, {
        ...currentState,
        scroll: typeof window !== 'undefined' ? window.scrollY : 0,
        filters: {
          notaCredito: { ...notaCredito },
          items: [...notaCredito.Items],
          clienteBusqueda,
          facturaReferenciaBusqueda
        }
      });
    }
  });
</script>

<div class="container mx-auto px-4 py-8">
  <div class="flex justify-between items-center mb-6">
    <h1 class="text-2xl font-bold text-gray-800">Nueva Nota de Crédito</h1>
    <div class="space-x-2">
      <Button variant="secondary" on:click={cancelar}>Cancelar</Button>
      <Button variant="primary" on:click={guardarNotaCredito} disabled={loading || hayItemEnEdicion}>
        {#if loading}
          <div class="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
        {:else}
          Guardar
        {/if}
      </Button>
    </div>
  </div>

  {#if error}
    <div class="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4">
      {error}
    </div>
  {/if}

  {#if hayItemEnEdicion}
    <div class="bg-yellow-100 border border-yellow-400 text-yellow-700 px-4 py-3 rounded mb-4">
      <div class="flex items-center">
        <svg class="w-5 h-5 mr-2" fill="currentColor" viewBox="0 0 20 20">
          <path fill-rule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clip-rule="evenodd" />
        </svg>
        <span>Termine de editar el renglón antes de guardar la nota de crédito</span>
      </div>
    </div>
  {/if}

  <div class="bg-white rounded-lg shadow-sm p-6 mb-6">
    <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
      <!-- Cliente -->
      <div class="relative md:col-span-2">  
        <label for="cliente" class="block text-sm font-medium text-gray-700 mb-1">
          Cliente
        </label>
        <input
          id="cliente"
          type="text"
          bind:value={clienteBusqueda}
          on:input={() => buscarClientes(clienteBusqueda)}
          placeholder="Buscar cliente..."
          autocomplete="off"
          class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        {#if clientesLoading}
          <div class="absolute right-3 top-9">
            <div class="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-500"></div>
          </div>
        {/if}
        {#if clientesOptions.length > 0}
          <div class="absolute z-10 w-full mt-1 bg-white shadow-lg max-h-60 rounded-md overflow-auto">
            {#each clientesOptions as cliente}
              <button
                class="w-full text-left px-4 py-2 hover:bg-gray-100"
                on:click={() => seleccionarCliente(cliente)}
              >
                {cliente.label}
              </button>
            {/each}
          </div>
          {/if}
        </div>
      </div>
      <!-- Tipo de documento: define qué comprobantes se pueden asociar -->
      <div>
        <label for="tipoDocumento" class="block text-sm font-medium text-gray-700 mb-1">
          Tipo de Documento
        </label>
        <select
          id="tipoDocumento"
          bind:value={notaCredito.DocumentoTipo}
          on:change={actualizarNumeroComprobante}
          class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          {#each tiposDocumento as tipo}
            <option value={tipo.value}>{tipo.label}</option>
          {/each}
        </select>
      </div>
      <!-- Panel fijo de Facturas de Referencia -->
      <div class="md:col-span-3">
        <label class="block text-sm font-medium text-gray-700 mb-1">
          {facturaEsperada ? 'Facturas de Referencia' : 'Comprobantes de referencia'}
          {#if facturasTotal > 0}
            <span class="font-normal text-gray-500">
              {#if verTodasFacturas}
                · {facturasTotal} factura(s)
              {:else}
                · últimas {Math.min(TAMANIO_PAGINA_FACTURAS, facturasTotal)}
                {#if facturasTotal > TAMANIO_PAGINA_FACTURAS}
                  de {facturasTotal}
                {/if}
              {/if}
            </span>
          {/if}
        </label>
        <p class="text-sm text-gray-500 mb-2">
          {#if facturaEsperada}
            Una nota de crédito {facturaEsperada.slice(-1)} solo puede asociarse a una factura {facturaEsperada.slice(-1)} ({facturaEsperada}).
          {:else}
            La nota de crédito F puede asociarse a cualquier comprobante del cliente.
          {/if}
        </p>
        <div class="border border-gray-300 rounded-md bg-gray-50" style="height: 300px; overflow-y: auto;">
          {#if facturasLoading}
            <div class="flex justify-center items-center h-full">
              <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
            </div>
          {:else if facturasOptions.length > 0}
            <table class="min-w-full divide-y divide-gray-200">
              <thead class="bg-gray-100 sticky top-0">
                <tr>
                  <th class="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Tipo</th>
                  <th class="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Número</th>
                  <th class="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Fecha</th>
                  <th class="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase">Total</th>
                  <th class="px-4 py-2 text-center text-xs font-medium text-gray-500 uppercase">Acciones</th>
                </tr>
              </thead>
              <tbody class="bg-white divide-y divide-gray-200">
                {#each facturasOptions as factura}
                  <tr class="hover:bg-blue-50 cursor-pointer" on:click={() => seleccionarFactura(factura)}>
                    <td class="px-4 py-2 text-sm">{factura.tipo}</td>
                    <td class="px-4 py-2 text-sm">{factura.sucursal}-{factura.numero}</td>
                    <td class="px-4 py-2 text-sm">{new Date(factura.fecha).toLocaleDateString('es-AR')}</td>
                    <td class="px-4 py-2 text-sm text-right">{formatCurrency(factura.total)}</td>
                    <td class="px-4 py-2 text-center">
                      <button
                        on:click|stopPropagation={() => abrirDetalleFactura(factura)}
                        class="text-blue-600 hover:text-blue-900"
                        aria-label="Ver detalle"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                      </button>
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          {:else if notaCredito.CodigoCliente}
            <div class="flex justify-center items-center h-full text-gray-500 px-4 text-center">
              <p>
                {#if facturaEsperada}
                  Este cliente no tiene facturas {facturaEsperada.slice(-1)}.
                {:else}
                  No se encontraron comprobantes para este cliente.
                {/if}
              </p>
            </div>
          {:else}
            <div class="flex justify-center items-center h-full text-gray-500">
              <p>Seleccione un cliente para ver sus facturas</p>
            </div>
          {/if}
        </div>
        {#if notaCredito.CodigoCliente && (verTodasFacturas || facturasTotal > TAMANIO_PAGINA_FACTURAS || facturasOptions.length >= TAMANIO_PAGINA_FACTURAS)}
          <div class="mt-2 flex flex-wrap items-center gap-2">
            {#if !verTodasFacturas}
              <Button variant="secondary" size="sm" on:click={mostrarTodasFacturas}>
                Ver todas ({facturasTotal})
              </Button>
            {:else}
              <Button
                variant="secondary"
                size="sm"
                on:click={() => irPaginaFacturas(facturasPagina - 1)}
                disabled={facturasLoading || facturasPagina <= 1}
              >
                Anterior
              </Button>
              <span class="text-sm text-gray-600">
                Página {facturasPagina} de {facturasTotalPaginas}
              </span>
              <Button
                variant="secondary"
                size="sm"
                on:click={() => irPaginaFacturas(facturasPagina + 1)}
                disabled={facturasLoading || (facturasPagina >= facturasTotalPaginas && facturasOptions.length < TAMANIO_PAGINA_FACTURAS)}
              >
                Siguiente
              </Button>
              <Button variant="secondary" size="sm" on:click={volverUltimasFacturas}>
                Ver últimas 5
              </Button>
            {/if}
          </div>
        {/if}
        {#if notaCredito.FacturaReferencia}
          <p class="text-sm text-gray-600 mt-2">
            Factura seleccionada: <span class="font-medium">{notaCredito.FacturaReferencia.tipo}-{notaCredito.FacturaReferencia.sucursal}-{notaCredito.FacturaReferencia.numero}</span>
          </p>
        {/if}
      </div>

      <!-- Forma de Pago -->
      <div>
        <label for="formaPago" class="block text-sm font-medium text-gray-700 mb-1">
          Forma de Pago *
        </label>
        <select 
          id="formaPago" 
          bind:value={notaCredito.FormaPagoCodigo}
          class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">Seleccionar forma de pago</option>
          {#each formasPago as forma}
            <option value={forma.value}>{forma.label}</option>
          {/each}
        </select>
      </div>

      <!-- Número -->
      <div>
        <label for="numeroDocumento" class="block text-sm font-medium text-gray-700 mb-1">
          Número
        </label>
        <input
          id="numeroDocumento"
          type="text"
          readonly
          value={`${notaCredito.DocumentoSucursal}-${notaCredito.DocumentoNumero}`}
          class="w-full px-3 py-2 bg-gray-100 border border-gray-300 rounded-md"
        />
      </div>

      <!-- Fecha -->
      <div>
        <label for="fecha" class="block text-sm font-medium text-gray-700 mb-1">
          Fecha
        </label>
        <input
          id="fecha"
          type="date"
          readonly
          bind:value={notaCredito.Fecha}
          class="w-full px-3 py-2 bg-gray-100 border border-gray-300 rounded-md cursor-default"
          title="La nota de crédito siempre se emite con la fecha del día"
        />
      </div>



    <!-- Items -->
    <div class="bg-white rounded-lg shadow-sm p-6 mb-6">
      <h2 class="text-lg font-bold text-gray-800 mb-4">Ítems</h2>
      
      <!-- Agregar artículo manualmente -->
      <div class="mb-6 p-4 bg-gray-50 rounded-lg">
        <h3 class="text-md font-semibold text-gray-700 mb-3">Agregar artículo</h3>
        <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
          <!-- Búsqueda de artículo -->
          <div class="md:col-span-2 relative">
            <label for="articulo" class="block text-sm font-medium text-gray-700 mb-1">
              Artículo
            </label>
            <input
              id="articulo"
              type="text"
              bind:value={articuloBusqueda}
              on:input={() => buscarArticulos(articuloBusqueda)}
              placeholder="Buscar artículo por código o descripción..."
              class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {#if articulosLoading}
              <div class="absolute right-3 top-9">
                <div class="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-500"></div>
              </div>
            {/if}
            {#if articulosOptions.length > 0}
              <div class="absolute z-10 w-full mt-1 bg-white shadow-lg max-h-60 rounded-md overflow-auto">
                {#each articulosOptions as articulo}
                  <button
                    class="w-full text-left px-4 py-2 hover:bg-gray-100"
                    on:click={() => seleccionarArticulo(articulo)}
                  >
                    <div class="font-medium">{articulo.codigo} - {articulo.descripcion}</div>
                    <div class="text-sm text-gray-600">Precio: {formatCurrency(articulo.precio)} | IVA: {articulo.iva}%</div>
                  </button>
                {/each}
              </div>
            {/if}
          </div>
          
          <!-- Cantidad -->
          <div>
            <label for="cantidad" class="block text-sm font-medium text-gray-700 mb-1">
              Cantidad
            </label>
            <input
              id="cantidad"
              type="number"
              bind:value={cantidadArticulo}
              min="1"
              step="1"
              class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          
          <!-- Botón agregar -->
          <div class="flex items-end">
            <button
              on:click={agregarArticulo}
              disabled={!articuloSeleccionado}
              class="w-full px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
            >
              <div class="flex items-center justify-center">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 mr-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
                </svg>
                Agregar
              </div>
            </button>
          </div>
        </div>
        
        {#if articuloSeleccionado}
          <div class="mt-3 p-3 bg-blue-50 rounded border border-blue-200">
            <p class="text-sm text-gray-700">
              <span class="font-semibold">Artículo seleccionado:</span> 
              {articuloSeleccionado.codigo} - {articuloSeleccionado.descripcion}
              <span class="ml-2 text-gray-600">| Precio: {formatCurrency(articuloSeleccionado.precio)} | IVA: {articuloSeleccionado.iva}%</span>
            </p>
          </div>
        {/if}
      </div>
      
      <div class="overflow-x-auto">
        <table class="min-w-full divide-y divide-gray-200">
          <thead>
            <tr>
              <th class="px-6 py-3 bg-gray-50 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Artículo
              </th>
              <th class="px-6 py-3 bg-gray-50 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Descripción
              </th>
              <th class="px-6 py-3 bg-gray-50 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Cantidad
              </th>
              <th class="px-6 py-3 bg-gray-50 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Precio Unitario
              </th>
              <th class="px-6 py-3 bg-gray-50 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                % Bonif.
              </th>
              <th class="px-6 py-3 bg-gray-50 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Precio c/Bonif.
              </th>
              <th class="px-6 py-3 bg-gray-50 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                % IVA
              </th>
              <th class="px-6 py-3 bg-gray-50 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Total
              </th>
              <th class="px-6 py-3 bg-gray-50 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Total c/IVA
              </th>
              <th class="px-6 py-3 bg-gray-50 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Acciones
              </th>
            </tr>
          </thead>
          <tbody class="bg-white divide-y divide-gray-200">
            {#each notaCredito.Items as item, i}
              <tr class={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                <td class="px-4 py-3 whitespace-nowrap text-sm">{item.CodigoArticulo}</td>
                <td class="px-4 py-3 whitespace-nowrap text-sm">{item.Descripcion}</td>
                <td class="px-4 py-3 whitespace-nowrap text-sm text-right">
                  {#if item.enEdicion}
                    <input
                      type="number"
                      bind:value={item.Cantidad}
                      min="1"
                      step="1"
                      class="w-20 px-2 py-1 text-right border border-gray-300 rounded-md"
                    />
                  {:else}
                    {item.Cantidad}
                  {/if}
                </td>
                <td class="px-4 py-3 whitespace-nowrap text-sm text-right">
                  {#if item.enEdicion}
                    <input
                      type="number"
                      bind:value={item.PrecioUnitario}
                      min="0"
                      step="0.01"
                      class="w-24 px-2 py-1 text-right border border-gray-300 rounded-md"
                    />
                  {:else}
                    ${item.PrecioUnitario.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                  {/if}
                </td>
                <td class="px-4 py-3 whitespace-nowrap text-sm text-right">
                  {#if item.enEdicion}
                    <input
                      type="number"
                      bind:value={item.PorcentajeBonificacion}
                      min="0"
                      max="100"
                      step="0.01"
                      class="w-20 px-2 py-1 text-right border border-gray-300 rounded-md"
                    />
                  {:else}
                    {item.PorcentajeBonificacion}%
                  {/if}
                </td>
                <td class="px-4 py-3 whitespace-nowrap text-sm text-right">
                  ${(item.PrecioUnitario * (1 - (item.PorcentajeBonificacion || 0) / 100)).toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                </td>
                <td class="px-4 py-3 whitespace-nowrap text-sm text-right">{item.PorcentajeIva}%</td>
                <td class="px-4 py-3 whitespace-nowrap text-sm text-right">
                  ${item.Total.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                </td>
                <td class="px-4 py-3 whitespace-nowrap text-sm text-right">
                  ${item.TotalConIva.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                </td>
                <td class="px-4 py-3 text-center">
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
      </div>
    </div>

    <!-- Totales -->
    <div class="bg-white rounded-lg shadow-sm p-6">
      <div class="flex flex-col gap-2 items-end">
        <div class="w-80 flex justify-between">
          <span class="text-gray-600">Importe bruto:</span>
          <span class="font-medium">${notaCredito.ImporteBruto.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</span>
        </div>
        <div class="w-80 flex justify-between items-center">
          <span class="text-gray-600">Bonificación (%):</span>
          <div class="flex items-center">
            <input
              type="number"
              bind:value={notaCredito.PorcentajeBonificacion}
              on:change={actualizarBonificacionGeneral}
              min="0"
              max="100"
              step="0.1"
              class="w-16 px-2 py-1 text-right border border-gray-300 rounded mr-2"
            />
            <span class="font-medium">${(notaCredito.ImporteBonificado || 0).toLocaleString('es-AR', { minimumFractionDigits: 2 })}</span>
          </div>
        </div>
        <div class="w-80 flex justify-between">
          <span class="text-gray-600">Importe neto:</span>
          <span class="font-medium">${notaCredito.ImporteNeto.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</span>
        </div>
        <div class="w-80 flex justify-between">
          <span class="text-gray-600">IVA 21%:</span>
          <span class="font-medium">${notaCredito.ImporteIva1.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</span>
        </div>
        <div class="w-80 flex justify-between">
          <span class="text-gray-600">IVA 10.5%:</span>
          <span class="font-medium">${notaCredito.ImporteIva2.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</span>
        </div>
        <div class="w-80 flex justify-between border-t pt-2">
          <span class="text-gray-800 font-semibold">Total:</span>
          <span class="font-bold text-lg">${notaCredito.ImporteTotal.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</span>
        </div>
      </div>
    </div>
  </div>
</div>

<!-- Modal de CAE -->
<CaeModal 
  bind:show={showCaeModal} 
  factura={notaCreditoCreada}
  on:close={handleCloseCaeModal}
  on:caeObtenido={handleCaeObtenido}
  on:imprimir={handleImprimirNotaCredito}
/>

<!-- Modal de impresión -->
<ImprimirModal 
  bind:show={showImprimirModal} 
  factura={notaCreditoCreada}
  on:close={handleImprimirModalClose}
  on:imprimir={handleImprimirModalImprimir}
  on:cancelar={handleImprimirModalCancelar}
/>

<!-- Modal de detalle de factura -->
<DetalleFacturaModal
  bind:show={showDetalleFacturaModal}
  factura={facturaSeleccionadaParaDetalle}
  items={itemsFacturaDetalle}
  loading={cargandoDetalleFactura}
  on:close={() => showDetalleFacturaModal = false}
  on:seleccionar={(event) => seleccionarFactura(event.detail)}
/>