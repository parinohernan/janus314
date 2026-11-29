<script lang="ts">
	import '../app.css';
	import MainBar from '$lib/components/MainBar.svelte';
	import Toaster from '$lib/components/Toaster.svelte';
	import Sidebar from '$lib/components/Sidebar.svelte';
	import TabBar from '$lib/components/TabBar.svelte';
	import { beforeNavigate, afterNavigate } from '$app/navigation';
	import { navigationState } from '$lib/stores/navigationState';
	import { auth } from '$lib/stores/authStore';
	import { esCajero, esContador, RUTA_INICIO_CAJERO, RUTA_INICIO_CONTADOR } from '$lib/utils/permisos';
	import { sidebarCollapsed } from '$lib/stores/sidebarStore';
	import { tabsStore } from '$lib/stores/tabsStore';
	import { getLabelFromUrl, getIconFromUrl } from '$lib/utils/navigation';
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import { browser } from '$app/environment';
	import { JANUS314_VERSION } from '$lib/constants/app';
	import { esRutaPortalPath } from '$lib/portal/reservedSlugs';
	
	// Página móvil de subida (Compras): sin layout ERP; sigue exigiendo login como el resto
	let esSubirImagenMovil = $derived($page.url.pathname === '/compras/subir-imagen');
	let esRutaAdmin = $derived($page.url.pathname.startsWith('/admin'));
	let esRutaPortal = $derived(esRutaPortalPath($page.url.pathname));

	let esPosSupermercado = $derived($page.url.pathname.startsWith('/ventas/pos'));

	// MainBar, TabBar, Sidebar y footer solo en el ERP “completo”
	let usarChromePrincipal = $derived(
		!$page.url.pathname.includes('/ventas/bot/') &&
			!esSubirImagenMovil &&
			!esRutaAdmin &&
			!esPosSupermercado &&
			!esRutaPortal
	);

	// Margen fijo del rail (16); el panel expandido del sidebar flota encima sin empujar el layout
	let leftMargin = $derived(usarChromePrincipal ? 'ml-16' : '');
	
	let { children } = $props();
	let isLoading = $state(true);
	
	// Detectar si estamos en la miniweb de Telegram
	let esMiniWebTelegram = $derived($page.url.pathname.includes('/ventas/bot/'));

	function redirigirContadorSiHaceFalta() {
		if (!browser || esMiniWebTelegram || esRutaAdmin || esRutaPortal) return;
		if (!esContador($auth.user)) return;
		const path = $page.url.pathname;
		if (path === '/login') return;
		if (!path.startsWith('/ventas/informes')) {
			goto(RUTA_INICIO_CONTADOR);
		}
	}

	function redirigirCajeroSiHaceFalta() {
		if (!browser || esMiniWebTelegram || esRutaAdmin || esRutaPortal) return;
		if (!esCajero($auth.user)) return;
		const path = $page.url.pathname;
		if (path === '/login' || path.startsWith('/ventas/pos')) return;
		goto(RUTA_INICIO_CAJERO);
	}
	
	onMount(async () => {
		// Solo verificar autenticación si no estamos en una ruta del bot ni del admin Janus
		if (!esMiniWebTelegram && !esRutaAdmin && !esRutaPortal) {
			const isAuthenticated = await auth.verifySession();
			if (!isAuthenticated && $page.url.pathname !== '/login') {
				goto('/login');
			} else if (isAuthenticated) {
				redirigirContadorSiHaceFalta();
				redirigirCajeroSiHaceFalta();
			}
		} else if (esMiniWebTelegram) {
			// Si es una ruta del bot y no hay token, configurar uno temporal
			if (typeof localStorage !== 'undefined' && !localStorage.getItem('authToken')) {
				localStorage.setItem('authToken', 'bot-telegram-token-temporal');
			}
		}
		isLoading = false;
	});
	
	// Effect para manejar cambios en la autenticación
	$effect(() => {
		if (browser && !isLoading && !esMiniWebTelegram && !esRutaAdmin && !esRutaPortal) {
			const token = localStorage.getItem('authToken');
			if (!$auth.isAuthenticated && token && $page.url.pathname !== '/login') {
				// Si hay token pero no está autenticado, verificar la sesión
				auth.verifySession();
			} else if (!$auth.isAuthenticated && !token && $page.url.pathname !== '/login') {
				// Si no hay token y no está autenticado, redirigir a login
				goto('/login');
			} else if ($auth.isAuthenticated) {
				redirigirContadorSiHaceFalta();
				redirigirCajeroSiHaceFalta();
			}
		}
	});
	
  beforeNavigate(({ from, to, cancel }) => {
    if (
      esContador($auth.user) &&
      to &&
      to.url.pathname !== '/login' &&
      !to.url.pathname.startsWith('/ventas/informes') &&
      !to.url.pathname.startsWith('/admin') &&
      !to.url.pathname.includes('/ventas/bot/') &&
      !esRutaPortalPath(to.url.pathname)
    ) {
      cancel();
      goto(RUTA_INICIO_CONTADOR);
      return;
    }
    if (
      esCajero($auth.user) &&
      to &&
      to.url.pathname !== '/login' &&
      !to.url.pathname.startsWith('/ventas/pos') &&
      !to.url.pathname.startsWith('/admin') &&
      !to.url.pathname.includes('/ventas/bot/') &&
      !esRutaPortalPath(to.url.pathname)
    ) {
      cancel();
      goto(RUTA_INICIO_CAJERO);
      return;
    }
		if (from) {
			// Fusionar con estado existente para no sobrescribir filtros/datos de páginas hijas
			const currentState = navigationState.getState(from.url.pathname) || {};
			navigationState.saveState(from.url.pathname, {
				...currentState,
				scroll: window.scrollY
			});
		}
	});
	
	afterNavigate(({ from, to }) => {
		// Obtener estado guardado
		if (to) {
			const savedState = navigationState.getState(to.url.pathname);
			
			if (savedState?.scroll !== undefined) {
				// Restaurar posición de scroll
				setTimeout(() => {
					window.scrollTo(0, savedState.scroll);
				}, 0);
			} else {
				// Si es una página nueva, ir al inicio
				window.scrollTo(0, 0);
			}
			
			// Crear tab automáticamente para la página actual (excepto login, bot y subir imagen móvil)
			if (
				browser &&
				!to.url.pathname.includes('/ventas/bot/') &&
				!to.url.pathname.startsWith('/ventas/pos') &&
				to.url.pathname !== '/compras/subir-imagen' &&
				to.url.pathname !== '/login' &&
				!to.url.pathname.startsWith('/admin') &&
				!esRutaPortalPath(to.url.pathname) &&
				to.url.pathname !== '/'
			) {
				const label = getLabelFromUrl(to.url.pathname);
				const icon = getIconFromUrl(to.url.pathname);
				
				// Determinar el tipo de tab basado en la URL
				let type: 'view' | 'edit' | 'create' = 'view';
				if (to.url.pathname.includes('/nueva') || to.url.pathname.includes('/nuevo')) {
					type = 'create';
				} else if (to.url.pathname.includes('/editar') || to.url.pathname.match(/\/[^/]+\/[a-zA-Z0-9-]+$/)) {
					type = 'edit';
				}
				
				tabsStore.openTab({
					url: to.url.pathname,
					label,
					icon,
					type
				});
			}
		}
	});
</script>

{#if isLoading}
	<div class="flex items-center justify-center h-screen">
		<div class="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500"></div>
	</div>
{:else}
	<Toaster />
	<div class="min-h-screen flex flex-col">
		{#if usarChromePrincipal}
			<MainBar />
			<TabBar />
			<Sidebar />
		{/if}
		<main
			class="flex-grow min-w-0 transition-all duration-300 {leftMargin} {usarChromePrincipal
				? 'w-full max-w-none px-4 sm:px-5 lg:px-10 py-6'
				: esPosSupermercado
					? 'w-full h-[calc(100dvh/var(--pos-zoom,1))] min-h-0 overflow-hidden p-0'
					: 'w-full min-h-0'}"
		>
			{@render children()}
		</main>
		{#if usarChromePrincipal}
			<footer class="bg-gray-800 text-white text-center py-4 text-sm transition-all duration-300 {leftMargin}">
				<div class="flex items-center justify-center">
					<img src="/janus314.png" alt="janus314" class="w-10 h-10">
					<span>janus314 - sistema de gestión comercial &copy; 2025 - Hernan Parino - v{JANUS314_VERSION}</span>
					<img src="/janus314.png" alt="janus314" class="w-10 h-10">
				</div>
			</footer>
		{/if}
	</div>
{/if}
