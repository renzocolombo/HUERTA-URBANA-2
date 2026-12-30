/* HUERTA URBANA - LOGIC & CART SYSTEM (Catalogo Extendido) */

if ('serviceWorker' in navigator) {
  const registrarSW = () => {
    try {
      navigator.serviceWorker.register('/sw.js?v=188', { scope: '/' });
    } catch (eSw) {}
  };
  const programarSW = () => {
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(registrarSW, { timeout: 5000 });
    } else {
      setTimeout(registrarSW, 4000);
    }
  };
  if (typeof window !== 'undefined' && document.readyState === 'complete') {
    programarSW();
  } else if (typeof window !== 'undefined') {
    window.addEventListener('load', programarSW, { once: true });
  }
}

let _authModulePromise = null;
window.cargarAuthModule = function() {
  if (_authModulePromise) return _authModulePromise;
  _authModulePromise = new Promise((resolve, reject) => {
    if (typeof document === 'undefined') { resolve(false); return; }
    if (document.getElementById('huerta-auth-module')) { resolve(true); return; }
    const s = document.createElement('script');
    s.id = 'huerta-auth-module';
    s.type = 'module';
    s.src = 'auth.js?v=60.0';
    s.onload = () => setTimeout(() => resolve(true), 0);
    s.onerror = (err) => {
      _authModulePromise = null;
      reject(err);
    };
    document.body.appendChild(s);
  });
  return _authModulePromise;
};

window.solicitarLoginGoogle = async function(msg) {
  try {
    const fnPrev = window.solicitarLoginGoogle;
    await window.cargarAuthModule();
    if (typeof window.solicitarLoginGoogle === 'function' && window.solicitarLoginGoogle !== fnPrev) {
      return window.solicitarLoginGoogle(msg);
    }
  } catch (eAuth) {
    console.warn('[AUTH] No se pudo cargar auth.js:', eAuth);
  }
};

function tieneSesionFirebaseGuardada() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('firebase:authUser:')) return true;
    }
  } catch (e) {}
  return false;
}

const APP_VERSION = 'v188';
const APP_LOAD_TS = Date.now();
const MAX_SESSION_AGE_MS = 6 * 60 * 60 * 1000;
const CATALOGO_REFRESH_MS = 2 * 60 * 1000;
const VERSION_CHECK_MS = 5 * 60 * 1000;
const AUTO_RELOAD_COOLDOWN_MS = 10 * 60 * 1000;
const AUTO_RELOAD_TS_KEY = 'huerta_last_auto_reload_ts';
const AUTO_RELOAD_STATE_KEY = 'huerta_auto_reload_state';
const CART_LOCAL_KEY = 'huerta_cart_persist';
let hayVersionNueva = false;
let ultimoCheckVersionTs = 0;
let _pendienteRecargaTimer = null;

function enFlujoPagoOCheckout() {
  try {
    if (typeof orderSubmitting !== 'undefined' && orderSubmitting) return true;
    if (typeof document === 'undefined') return false;
    if (document.body && document.body.classList.contains('is-checkout-open')) return true;
    const ids = ['payment-choice-modal', 'login-bottom-sheet', 'mp-return-modal'];
    for (const id of ids) {
      const el = document.getElementById(id);
      if (!el) continue;
      if (el.classList && el.classList.contains('hidden')) continue;
      const disp = (typeof getComputedStyle === 'function') ? getComputedStyle(el).display : el.style.display;
      if (disp && disp !== 'none') return true;
    }
    return false;
  } catch (e) {
    return false;
  }
}

function hayActividadQueBloqueaRecarga() {
  if (enFlujoPagoOCheckout()) return true;
  try {
    if (typeof document === 'undefined') return false;
    const modalesIds = [
      'cart-modal',
      'user-panel',
      'stock-adjust-modal',
      'repeat-order-modal',
      'upsell-modal',
      'product-detail-modal',
      'success-modal',
      'credit-confirm-modal'
    ];
    for (const id of modalesIds) {
      const el = document.getElementById(id);
      if (!el) continue;
      if (el.classList && el.classList.contains('hidden')) continue;
      const disp = (typeof getComputedStyle === 'function') ? getComputedStyle(el).display : el.style.display;
      if (disp && disp !== 'none') return true;
    }
    const active = document.activeElement;
    if (active) {
      const tag = String(active.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active.isContentEditable) {
        return true;
      }
    }
    return false;
  } catch (e) {
    return false;
  }
}

function guardarCarritoPersistente() {
  try {
    const raw = JSON.stringify(cart);
    sessionStorage.setItem('huerta_cart', raw);
    localStorage.setItem(CART_LOCAL_KEY, raw);
  } catch (e) {}
}

function guardarEstadoAntesDeRecargar() {
  guardarCarritoPersistente();
  try {
    const estado = {
      view: (typeof activeView !== 'undefined') ? activeView : 'home',
      section: (typeof activeSection !== 'undefined') ? activeSection : 'Todas',
      family: (typeof activeFamily !== 'undefined') ? activeFamily : 'Todas',
      scrollY: (typeof window !== 'undefined' && typeof window.scrollY === 'number') ? Math.round(window.scrollY) : 0
    };
    sessionStorage.setItem(AUTO_RELOAD_STATE_KEY, JSON.stringify(estado));
  } catch (e) {}
}

function restaurarEstadoPostRecarga() {
  try {
    const raw = sessionStorage.getItem(AUTO_RELOAD_STATE_KEY);
    if (!raw) return;
    sessionStorage.removeItem(AUTO_RELOAD_STATE_KEY);
    const estado = JSON.parse(raw);
    if (!estado || typeof estado !== 'object') return;
    if (estado.view === 'category' && estado.section && typeof mostrarVistaCategoria === 'function') {
      mostrarVistaCategoria(estado.section, false);
      if (estado.family && estado.family !== 'Todas' && typeof switchFamily === 'function') {
        switchFamily(estado.family);
      }
    }
    if (typeof estado.scrollY === 'number' && estado.scrollY > 0 && typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      setTimeout(() => window.scrollTo(0, estado.scrollY), 120);
    }
  } catch (e) {}
}

function puedeRecargarPorCooldown() {
  try {
    const lastTs = Number(sessionStorage.getItem(AUTO_RELOAD_TS_KEY) || 0);
    if (lastTs > 0 && (Date.now() - lastTs) < AUTO_RELOAD_COOLDOWN_MS) {
      return false;
    }
    return true;
  } catch (e) {
    return true;
  }
}

function programarReintentoRecargaSegura() {
  if (_pendienteRecargaTimer || typeof setTimeout !== 'function') return;
  _pendienteRecargaTimer = setTimeout(() => {
    _pendienteRecargaTimer = null;
    if (hayVersionNueva) {
      intentarRecargaSegura();
    }
  }, 5000);
}

window.aplicarActualizacionWeb = async function() {
  guardarEstadoAntesDeRecargar();
  try {
    sessionStorage.setItem(AUTO_RELOAD_TS_KEY, String(Date.now()));
  } catch (e) {}
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        await reg.update().catch(() => {});
        if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
    }
  } catch (e) {}
  window.location.reload();
};

function intentarRecargaSegura() {
  if (hayActividadQueBloqueaRecarga()) {
    if (hayVersionNueva) programarReintentoRecargaSegura();
    return false;
  }
  const vencida6h = (Date.now() - APP_LOAD_TS) >= MAX_SESSION_AGE_MS;
  if (!hayVersionNueva && !vencida6h) return false;
  if (!puedeRecargarPorCooldown()) return false;
  guardarEstadoAntesDeRecargar();
  try {
    sessionStorage.setItem(AUTO_RELOAD_TS_KEY, String(Date.now()));
  } catch (e) {}
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker.getRegistration) {
      navigator.serviceWorker.getRegistration().then((reg) => {
        if (reg && reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
      }).catch(() => {});
    }
  } catch (e) {}
  window.location.reload();
  return true;
}

async function verificarVersionWeb(force = false) {
  if (typeof fetch !== 'function') return;
  if (!force && (Date.now() - ultimoCheckVersionTs) < 60000) return;
  ultimoCheckVersionTs = Date.now();
  try {
    const resp = await fetch('/version.json?t=' + Date.now(), { cache: 'no-store' });
    if (!resp.ok) return;
    const data = await resp.json();
    if (data && data.version && String(data.version).trim() !== APP_VERSION) {
      hayVersionNueva = true;
      intentarRecargaSegura();
    }
  } catch (e) {}
}

// Bandera para ocultar/mostrar fácilmente los links e íconos de redes sociales
const REDES_VISIBLES = { instagram: false, tiktok: false };

function aplicarVisibilidadRedes() {
  if (typeof document === 'undefined') return;
  const igVisible = Boolean(REDES_VISIBLES.instagram);
  const ttVisible = Boolean(REDES_VISIBLES.tiktok);

  document.querySelectorAll('.social-btn.instagram, [data-red="instagram"]').forEach((el) => {
    el.classList.toggle('is-visible', igVisible);
  });
  document.querySelectorAll('.social-btn.tiktok, [data-red="tiktok"]').forEach((el) => {
    el.classList.toggle('is-visible', ttVisible);
  });

  document.querySelectorAll('.social-links').forEach((container) => {
    const links = Array.from(container.querySelectorAll('a, button'));
    const algunoVisible = links.some((el) => {
      if (el.classList.contains('instagram') || el.getAttribute('data-red') === 'instagram') return igVisible;
      if (el.classList.contains('tiktok') || el.getAttribute('data-red') === 'tiktok') return ttVisible;
      return true;
    });
    container.classList.toggle('has-visible-red', algunoVisible);
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', aplicarVisibilidadRedes);
  } else {
    aplicarVisibilidadRedes();
  }
}

// Bandera para desactivar/activar fácilmente el cartel "Armá tu lista" (mínimo 25 productos)
const LISTA_25_HABILITADA = false;

function aplicarEstadoLista25() {
  if (typeof document === 'undefined') return;
  const card = document.getElementById('card-arma-tu-lista');
  const badge = document.getElementById('badge-lista-25-proximamente');
  const btn = document.getElementById('btn-arma-tu-lista');
  if (!card) return;

  if (!LISTA_25_HABILITADA) {
    if (card.classList) card.classList.add('is-proximamente');
    if (badge) badge.style.display = 'inline-flex';
    if (btn) {
      btn.setAttribute('aria-disabled', 'true');
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (typeof mostrarAviso === 'function') {
          mostrarAviso('¡Muy pronto vas a poder armar tu lista del 25!');
        }
      });
    }
  } else {
    if (card.classList) card.classList.remove('is-proximamente');
    if (badge) badge.style.display = 'none';
    if (btn) btn.removeAttribute('aria-disabled');
  }
}

if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('DOMContentLoaded', aplicarEstadoLista25);
}

// Constantes y estado de método de pago (Tienda abierta al público)
const TIENDA_VISTA_DESBLOQUEADA = true;

const PRUEBA_ONLINE_URL =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('prueba') === 'online';

let pagoOnlineHabilitadoServidor = false;

function esPagoOnlineHabilitado() {
  return Boolean(pagoOnlineHabilitadoServidor || PRUEBA_ONLINE_URL);
}

const MP_RETRY_STORAGE_KEY = 'huerta_mp_retry_v1';
const MP_RETRY_TTL_MS = 30 * 60 * 1000;

function esNavegadorInternoMP() {
  try {
    const ua = (navigator && navigator.userAgent) ? navigator.userAgent.toLowerCase() : '';
    return ua.includes('instagram') || ua.includes('fbav') || ua.includes('fban') || ua.includes('whatsapp');
  } catch (e) {
    return false;
  }
}

function estaTiendaBloqueada() {
  return false;
}
function esModoVistaPrevia() {
  return false;
}

const METODO_PAGO_ONLINE = 'online';
const METODO_PAGO_AL_RECIBIR = 'efectivo';
let metodoPagoSeleccionado = METODO_PAGO_AL_RECIBIR;
let orderSubmitting = false;
let openedFromCart = false;

/* ── PWA: Sistema de Instalación (solo modal central) ─ */
let deferredPrompt = null;

const PWA_MODAL_DISMISS_SESSION_KEY = 'huerta_pwa_modal_dismissed';
const PWA_MODAL_LAST_SHOWN_DAY_KEY = 'huerta_pwa_modal_last_shown_day';
const PWA_RESET_URL =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('pwa') === 'reset';

// Limpiar bloqueos viejos si existían en localStorage/sessionStorage
try {
  localStorage.removeItem('huerta_pwa_dismissed_until');
  sessionStorage.removeItem('huerta_pwa_dismissed_session');
} catch (e) {}

if (PWA_RESET_URL) {
  try {
    localStorage.removeItem('huerta_pwa_instalada');
    localStorage.removeItem('huerta_pwa_dismissed_until');
    localStorage.removeItem(PWA_MODAL_LAST_SHOWN_DAY_KEY);
    sessionStorage.removeItem('huerta_pwa_dismissed_session');
    sessionStorage.removeItem(PWA_MODAL_DISMISS_SESSION_KEY);
  } catch (e) {}
}

let pwaModalPollTimer = null;

function hoyClavePWA() {
  try {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  } catch (e) {
    return '';
  }
}

function hayOtroModalAbiertoPWA() {
  try {
    if (document.body && document.body.classList.contains('is-checkout-open')) return true;
    const ids = [
      'login-bottom-sheet',
      'cart-modal',
      'upsell-modal',
      'payment-choice-modal',
      'success-modal',
      'mp-return-modal',
      'product-detail-modal',
      'ios-install-modal',
      'credit-confirm-modal'
    ];
    for (const id of ids) {
      const el = document.getElementById(id);
      if (!el) continue;
      if (el.classList && el.classList.contains('hidden')) continue;
      const disp = (typeof getComputedStyle === 'function') ? getComputedStyle(el).display : el.style.display;
      if (disp && disp !== 'none') return true;
    }
    return false;
  } catch (e) {
    return false;
  }
}

function esIOSPWA() {
  try {
    const ua = String(navigator.userAgent || '').toLowerCase();
    return /iphone|ipad|ipod/i.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  } catch (e) {
    return false;
  }
}

function esAndroidPWA() {
  try {
    return /android/i.test(String(navigator.userAgent || '').toLowerCase());
  } catch (e) {
    return false;
  }
}

function instruccionManualPWA() {
  if (esIOSPWA()) return 'Compartir → Agregar a inicio';
  if (esAndroidPWA()) return 'Menú ⋮ → Instalar app';
  return 'Ícono de instalar en la barra o Menú → Instalar';
}

function pwaEnStandalone() {
  try {
    const standaloneMedia = Boolean(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    const standaloneIOS = Boolean(window.navigator && window.navigator.standalone === true);
    return standaloneMedia || standaloneIOS;
  } catch (e) {
    return false;
  }
}

function pwaEstaInstalada() {
  try {
    return pwaEnStandalone() || localStorage.getItem('huerta_pwa_instalada') === 'true';
  } catch (e) {
    return false;
  }
}

function soportaGetInstalledRelatedApps() {
  return typeof navigator !== 'undefined' && typeof navigator.getInstalledRelatedApps === 'function';
}

async function verificarAppsRelacionadasPWA() {
  if (pwaEnStandalone()) return true;
  if (soportaGetInstalledRelatedApps()) {
    try {
      const apps = await navigator.getInstalledRelatedApps();
      if (Array.isArray(apps) && apps.length > 0) {
        try { localStorage.setItem('huerta_pwa_instalada', 'true'); } catch (e) {}
        return true;
      }
      // Si el navegador confirma explícitamente [] y no está en standalone, no está instalada
      try { localStorage.removeItem('huerta_pwa_instalada'); } catch (e) {}
      return false;
    } catch (e) {}
  }
  return pwaEstaInstalada();
}

function pwaModalDescartado() {
  try {
    return sessionStorage.getItem(PWA_MODAL_DISMISS_SESSION_KEY) === '1';
  } catch (e) {
    return false;
  }
}

function pwaModalYaMostradoHoy() {
  try {
    return localStorage.getItem(PWA_MODAL_LAST_SHOWN_DAY_KEY) === hoyClavePWA();
  } catch (e) {
    return false;
  }
}

function configurarTextoPwaModal() {
  const modalTitle = document.getElementById('pwa-modal-title');
  if (modalTitle) {
    modalTitle.textContent = esIOSPWA() || esAndroidPWA()
      ? 'Instalá la app en tu celular'
      : 'Instalá la app en tu computadora';
  }
}

function abrirPwaInstallModal(forzar = false) {
  const modal = document.getElementById('pwa-install-modal');
  if (!modal) return false;
  if (!forzar && (pwaEstaInstalada() || pwaModalDescartado())) return false;
  if (!forzar && !deferredPrompt && !soportaGetInstalledRelatedApps() && pwaModalYaMostradoHoy()) {
    return false;
  }
  if (!forzar && hayOtroModalAbiertoPWA()) {
    programarEsperaModalPWA();
    return false;
  }
  if (pwaModalPollTimer) {
    clearTimeout(pwaModalPollTimer);
    pwaModalPollTimer = null;
  }
  configurarTextoPwaModal();
  const stepsEl = document.getElementById('pwa-modal-steps');
  if (stepsEl) stepsEl.style.display = 'none';
  try { localStorage.setItem(PWA_MODAL_LAST_SHOWN_DAY_KEY, hoyClavePWA()); } catch (e) {}
  modal.classList.remove('is-closing');
  modal.style.display = 'flex';
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => modal.classList.add('is-open'));
  } else {
    modal.classList.add('is-open');
  }
  return true;
}

window.cerrarPwaInstallModal = function() {
  const modal = document.getElementById('pwa-install-modal');
  if (modal) {
    modal.classList.remove('is-open');
    modal.classList.add('is-closing');
    setTimeout(() => {
      modal.style.display = 'none';
      modal.classList.remove('is-closing');
    }, 220);
  }
  try { sessionStorage.setItem(PWA_MODAL_DISMISS_SESSION_KEY, '1'); } catch (e) {}
};

function programarEsperaModalPWA() {
  if (pwaModalPollTimer) return;
  pwaModalPollTimer = setTimeout(async () => {
    pwaModalPollTimer = null;
    if (pwaModalDescartado()) return;
    const instalada = await verificarAppsRelacionadasPWA();
    if (instalada) return;
    if (hayOtroModalAbiertoPWA()) {
      programarEsperaModalPWA();
      return;
    }
    abrirPwaInstallModal(false);
  }, 1500);
}

// 1. Capturar el evento nativo de Chrome/Edge/Android (PC y celular)
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
});

// 2. Guardar estado si el usuario instala la app (incluye instalación desde el menú ⋮)
window.addEventListener('appinstalled', () => {
  try { localStorage.setItem('huerta_pwa_instalada', 'true'); } catch (e) {}
  deferredPrompt = null;
  const modal = document.getElementById('pwa-install-modal');
  if (modal) {
    modal.style.display = 'none';
    modal.classList.remove('is-open', 'is-closing');
  }
});

// 3. Mostrar modal central 1 vez por sesión a los 5 s (o al instante con ?pwa=reset)
if (PWA_RESET_URL) {
  document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => abrirPwaInstallModal(true), 400);
  });
} else {
  setTimeout(async () => {
    const instalada = await verificarAppsRelacionadasPWA();
    if (instalada) return;
    if (!pwaModalDescartado()) {
      abrirPwaInstallModal(false);
    }
  }, 5000);
}

// 4. Listener del botón del modal central
document.addEventListener('DOMContentLoaded', () => {
  const btnModalInstall = document.getElementById('pwa-modal-install-btn');
  btnModalInstall?.addEventListener('click', async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        try { localStorage.setItem('huerta_pwa_instalada', 'true'); } catch (e) {}
        const modal = document.getElementById('pwa-install-modal');
        if (modal) modal.style.display = 'none';
      }
      deferredPrompt = null;
    } else {
      const stepsEl = document.getElementById('pwa-modal-steps');
      if (stepsEl) {
        stepsEl.textContent = `Para instalar: ${instruccionManualPWA()}`;
        stepsEl.style.display = 'block';
      }
    }
  });
});

const PRODUCTS = {
    combos: [],
    individual: {
        'verduras': [],
        'frutas': [],
        'market': []
    }
};

// Compatibilidad por si algún script antiguo accede a .extras
if (!PRODUCTS.individual.extras) {
    Object.defineProperty(PRODUCTS.individual, 'extras', {
        get() { return this.market; },
        set(v) { this.market = v; }
    });
}

const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzWSEDWrGAkLRPj_ugVL6ZIm9qZBxLu93VemH6eSXv0xx6RNSyakn-4q2T7Ik6TpyX7/exec';

let MIN_PURCHASE = 30000;
const COSTO_ENVIO = 3500;
const ENVIO_GRATIS_DESDE = 80000;
let costoEnvioConfig = COSTO_ENVIO;
let envioGratisDesdeConfig = ENVIO_GRATIS_DESDE;
const WHATSAPP_NEGOCIO_DEFAULT = '5491178865740';
let whatsappNegocioConfig = WHATSAPP_NEGOCIO_DEFAULT;

function obtenerWhatsappNegocio() {
    const limpio = String(whatsappNegocioConfig || WHATSAPP_NEGOCIO_DEFAULT).replace(/\D/g, '');
    return limpio || WHATSAPP_NEGOCIO_DEFAULT;
}

function formatearTelefonoLegible(wa) {
    const d = String(wa || '').replace(/\D/g, '');
    if (d === '5491178865740') return '11 7886-5740';
    if (d.startsWith('54911') && d.length === 13) {
        return `11 ${d.slice(5, 9)}-${d.slice(9)}`;
    }
    return d || '11 7886-5740';
}

function actualizarLinksWhatsappNegocio() {
    if (typeof document === 'undefined' || !document.querySelectorAll) return;
    const wa = obtenerWhatsappNegocio();
    const legible = formatearTelefonoLegible(wa);
    document.querySelectorAll('a[href*="wa.me/"]').forEach(a => {
        const href = a.getAttribute('href') || '';
        const qIdx = href.indexOf('?');
        const query = qIdx >= 0 ? href.slice(qIdx) : '';
        a.setAttribute('href', `https://wa.me/${wa}${query}`);
        const span = a.querySelector('span');
        if (span && /11\s*\d{4}-\d{4}/.test(span.textContent || '')) {
            span.textContent = span.textContent.replace(/11\s*\d{4}-\d{4}/, legible);
        }
    });
}
let bannersCatalogo = [];
let seccionesDashboard = [];
let subcategoriasDashboard = [];
let activeSection = 'Todas';
let activeFamily = 'Todas';
let activeView = 'home'; // 'home' | 'category' | 'checkout'
let floatingCartMinimized = false;
let catalogSearchTerm = '';
let cart = {};
try {
    const savedCart = sessionStorage.getItem('huerta_cart') || localStorage.getItem(CART_LOCAL_KEY);
    if (savedCart) {
        const parsed = JSON.parse(savedCart);
        if (parsed && typeof parsed === 'object') {
            cart = parsed;
            sessionStorage.setItem('huerta_cart', savedCart);
        }
    }
} catch (e) {
    cart = {};
}
let activeCategory = 'verduras';

let cuponAplicado = null;
let cupon_codigo = '';         // cupón de bienvenida (ej: BIENVENIDO10)
let codigo_referido_usado = ''; // código de referido (HU-XXXX)
let creditoAplicado = 0; // v5.5
let credito_usado = 0;   // v5.6 - monto real aplicado al pedido

// Capturar ?ref=CODIGO de la URL y guardarlo en sessionStorage
try {
    const refUrl = new URLSearchParams(window.location.search).get('ref');
    if (refUrl && refUrl.trim()) {
        sessionStorage.setItem('huerta_ref_pendiente', refUrl.trim().toUpperCase());
    }
} catch (e) {}

function obtenerTipoEntregaActual() {
    try {
        if (typeof document === 'undefined' || !document.querySelector) return 'domicilio';
        const radio = document.querySelector('input[name="tipo_entrega"]:checked, input[name="modo_entrega"]:checked');
        if (radio && String(radio.value || '').toLowerCase().includes('retiro')) return 'retiro';
        const sel = document.querySelector('select[name="tipo_entrega"], select[name="modo_entrega"]');
        if (sel && String(sel.value || '').toLowerCase().includes('retiro')) return 'retiro';
    } catch (e) {}
    return 'domicilio';
}

function evaluarAvisoEnvioBonificado(subtotalNeto, esRetiro = false) {
    if (esRetiro || !(envioGratisDesdeConfig > 0) || subtotalNeto <= 0) {
        return { visible: false, bonificado: false, falta: 0, pct: 0, texto: '' };
    }
    const pct = Math.min(100, Math.round((subtotalNeto / envioGratisDesdeConfig) * 100));
    if (subtotalNeto >= envioGratisDesdeConfig) {
        return {
            visible: true,
            bonificado: true,
            falta: 0,
            pct: 100,
            texto: '🎉 ¡Tenés envío bonificado!'
        };
    }
    const falta = Math.ceil(envioGratisDesdeConfig - subtotalNeto);
    const umbralMostrar = envioGratisDesdeConfig * 0.6; // falta menos del 40%
    if (subtotalNeto >= umbralMostrar) {
        return {
            visible: true,
            bonificado: false,
            falta,
            pct,
            texto: `Te faltan $${falta.toLocaleString('es-AR')} para el envío bonificado`
        };
    }
    return { visible: false, bonificado: false, falta, pct, texto: '' };
}

function calcularTotalesCarrito(baseTotal, opciones = null) {
    let descuentoCupon = 0;
    if (cuponAplicado) {
        if (cuponAplicado.tipo === 'monto') {
            descuentoCupon = Math.min(baseTotal, Math.round(Number(cuponAplicado.valor) || 0));
        } else if (cuponAplicado.tipo === 'porcentaje') {
            descuentoCupon = Math.floor(baseTotal * cuponAplicado.valor / 100);
        }
    }
    const subtotalPostCupon = Math.max(0, baseTotal - descuentoCupon);
    let actualDescuentoCredito = 0;
    if (creditoAplicado > 0) {
        actualDescuentoCredito = Math.floor(Math.min(subtotalPostCupon, creditoAplicado));
    }
    const subtotalNeto = Math.max(0, subtotalPostCupon - actualDescuentoCredito);
    const tipoEntrega = (opciones && opciones.tipoEntrega) ? String(opciones.tipoEntrega).toLowerCase() : obtenerTipoEntregaActual();
    const esRetiro = Boolean((opciones && opciones.esRetiro === true) || tipoEntrega.includes('retiro'));
    const envioBonificado = !esRetiro && baseTotal > 0 && subtotalNeto >= envioGratisDesdeConfig;
    const costoEnvio = (!esRetiro && baseTotal > 0 && subtotalNeto < envioGratisDesdeConfig) ? costoEnvioConfig : 0;
    const totalFinal = Math.max(0, Math.round(subtotalNeto + costoEnvio));
    return { baseTotal, descuentoCupon, subtotalPostCupon, actualDescuentoCredito, subtotalNeto, esRetiro, envioBonificado, costoEnvio, totalFinal };
}

// ==================== CALENDARIO Y ENTREGAS (v2) ====================
const FERIADOS_CACHE_KEY = 'huerta_feriados_cache_v1';
const FERIADOS_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
let serverTimeOffset = 0;
let feriadosCerrados = [];

async function sincronizarFeriadosYReloj(force = false) {
    if (!force) {
        try {
            const raw = localStorage.getItem(FERIADOS_CACHE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                const age = Date.now() - Number(parsed?.cachedAt || 0);
                if (parsed?.cachedAt && age >= 0 && age < FERIADOS_CACHE_TTL_MS) {
                    if (typeof parsed.serverTimeOffset === 'number' && !isNaN(parsed.serverTimeOffset)) {
                        serverTimeOffset = parsed.serverTimeOffset;
                    }
                    if (Array.isArray(parsed.feriados)) {
                        feriadosCerrados = parsed.feriados;
                    }
                    return;
                }
            }
        } catch (e) {}
    }

    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4000);

        const response = await fetch(APPS_SCRIPT_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain' },
            body: JSON.stringify({ accion: 'getFeriados', action: 'getFeriados' }),
            signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (!response.ok) throw new Error('Respuesta HTTP no exitosa: ' + response.status);
        const data = await response.json();
        if (data && data.ahora) {
            const parsedServer = Date.parse(data.ahora);
            if (!isNaN(parsedServer)) {
                serverTimeOffset = parsedServer - Date.now();
            }
        }
        if (data && Array.isArray(data.feriados)) {
            feriadosCerrados = data.feriados;
        }
        try {
            localStorage.setItem(FERIADOS_CACHE_KEY, JSON.stringify({
                serverTimeOffset,
                feriados: feriadosCerrados,
                cachedAt: Date.now()
            }));
        } catch (e) {}
    } catch (e) {
        console.warn('No se pudo sincronizar feriados/reloj con el servidor (fallback reloj local y feriados vacíos):', e);
        serverTimeOffset = 0;
        feriadosCerrados = [];
    }
}

function obtenerAhoraServidor() {
    return new Date(Date.now() + serverTimeOffset);
}

function actualizarSelectorEntregas() {
    const select = document.getElementById('delivery-day');
    const hiddenTime = document.getElementById('delivery-time');
    if (!select) return;

    const ahora = obtenerAhoraServidor();
    const horizonte = (typeof HORIZONTE_DIAS !== 'undefined' ? HORIZONTE_DIAS : 14);
    const disponibles = (typeof bloquesDisponibles === 'function' 
        ? bloquesDisponibles(ahora, feriadosCerrados, horizonte) 
        : (window.EntregaCalendario ? window.EntregaCalendario.bloquesDisponibles(ahora, feriadosCerrados, horizonte) : []));

    const valorPrevio = select.value;
    select.innerHTML = '';

    if (!disponibles || disponibles.length === 0) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'No hay entregas disponibles';
        opt.disabled = true;
        opt.selected = true;
        select.appendChild(opt);
        if (hiddenTime) hiddenTime.value = '';
        actualizarTextoEntregaAuto(null);
        return;
    }

    const gruposPorDia = {};
    disponibles.forEach(({ ymd, bloque }) => {
        if (!gruposPorDia[ymd]) gruposPorDia[ymd] = [];
        gruposPorDia[ymd].push(bloque);
    });

    let primeraOpcionValida = null;
    let opcionCoincidente = null;
    const diasNombres = (typeof DIAS !== 'undefined' ? DIAS : ["Domingo", "Lunes", "Martes", "Miercoles", "Jueves", "Viernes", "Sabado"]);

    Object.keys(gruposPorDia).forEach((ymd) => {
        const [y, m, d] = ymd.split('-');
        const dow = (typeof dowDeYmd === 'function' ? dowDeYmd(ymd) : new Date(Date.UTC(Number(y), Number(m)-1, Number(d))).getUTCDay());
        const labelDia = `${diasNombres[dow]} ${d}/${m}`;

        const optgroup = document.createElement('optgroup');
        optgroup.label = labelDia;

        gruposPorDia[ymd].forEach((bloque) => {
            const opt = document.createElement('option');
            const val = (typeof formatoDiaEntrega === 'function' 
                ? formatoDiaEntrega(ymd, bloque) 
                : `${diasNombres[dow]} ${d}/${m}/${y} ${bloque === 'M' ? 'Mañana' : 'Tarde'}`);
            opt.value = val;
            opt.dataset.ymd = ymd;
            opt.dataset.bloque = bloque;
            opt.textContent = (typeof etiquetaBloque === 'function' 
                ? etiquetaBloque(bloque) 
                : (bloque === 'M' ? 'Mañana (8 a 12 h)' : 'Tarde (14 a 17 h)'));

            if (!primeraOpcionValida) {
                primeraOpcionValida = val;
            }
            if (val === valorPrevio) {
                opcionCoincidente = val;
            }

            optgroup.appendChild(opt);
        });

        select.appendChild(optgroup);
    });

    select.value = opcionCoincidente || primeraOpcionValida;
    sincronizarHorarioEntrega();
    actualizarTextoEntregaAuto(select.value);
}

function actualizarTextoEntregaAuto(valorSeleccionado) {
    const autoTextEl = document.getElementById('delivery-auto-text');
    if (!autoTextEl) return;

    if (!valorSeleccionado) {
        autoTextEl.textContent = 'No hay entregas disponibles';
        return;
    }

    const parsed = (typeof parseDiaEntrega === 'function' ? parseDiaEntrega(valorSeleccionado) : null);
    if (parsed && parsed.ymd && parsed.bloque) {
        const [y, m, d] = parsed.ymd.split('-');
        const dow = (typeof dowDeYmd === 'function' 
            ? dowDeYmd(parsed.ymd) 
            : new Date(Date.UTC(Number(y), Number(m) - 1, Number(d))).getUTCDay());
        const diasNombres = (typeof DIAS !== 'undefined' 
            ? DIAS 
            : ["Domingo", "Lunes", "Martes", "Miercoles", "Jueves", "Viernes", "Sabado"]);
        const nombresConTilde = {
            "Domingo": "Domingo",
            "Lunes": "Lunes",
            "Martes": "Martes",
            "Miercoles": "Miércoles",
            "Miércoles": "Miércoles",
            "Jueves": "Jueves",
            "Viernes": "Viernes",
            "Sabado": "Sábado",
            "Sábado": "Sábado"
        };
        const rawDia = diasNombres[dow] || 'Día';
        const diaLindo = nombresConTilde[rawDia] || rawDia;
        const bloqueTexto = parsed.bloque === 'M' ? 'la Mañana' : 'la Tarde';
        autoTextEl.textContent = `${diaLindo} ${d}/${m} por ${bloqueTexto}`;
    } else {
        autoTextEl.textContent = valorSeleccionado;
    }
}

function sincronizarHorarioEntrega() {
    const select = document.getElementById('delivery-day');
    const hiddenTime = document.getElementById('delivery-time');
    if (!select || !hiddenTime) return;

    let bloque = null;
    const opt = select.selectedOptions && select.selectedOptions[0];
    if (opt && opt.dataset.bloque) {
        bloque = opt.dataset.bloque;
    } else {
        const parsed = (typeof parseDiaEntrega === 'function' ? parseDiaEntrega(select.value) : null);
        if (parsed && parsed.bloque) {
            bloque = parsed.bloque;
        }
    }

    if (bloque === 'M') {
        hiddenTime.value = '8 a 12 hs';
    } else if (bloque === 'T') {
        hiddenTime.value = '14 a 17 hs';
    } else {
        hiddenTime.value = '';
    }
}

function normalizarIdProducto(nombre) {
  return (nombre || '')
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '-');
}

function mostrarAviso(mensaje) {
  let toast = document.getElementById('huerta-toast-aviso');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'huerta-toast-aviso';
    toast.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%) translateY(100px);background:#1a1a1a;color:#fff;padding:12px 24px;border-radius:30px;font-size:14px;font-weight:600;box-shadow:0 10px 25px rgba(0,0,0,0.35);z-index:999999;display:flex;align-items:center;gap:10px;opacity:0;pointer-events:none;transition:all 0.3s cubic-bezier(0.16,1,0.3,1);max-width:90vw;border:1px solid #333;';
    document.body.appendChild(toast);
  }
  toast.innerHTML = `<span>🔄</span> <span>${mensaje}</span>`;
  requestAnimationFrame(() => {
    toast.style.transform = 'translateX(-50%) translateY(0)';
    toast.style.opacity = '1';
    toast.style.pointerEvents = 'auto';
  });

  if (window._huertaToastTimer) clearTimeout(window._huertaToastTimer);
  window._huertaToastTimer = setTimeout(() => {
    toast.style.transform = 'translateX(-50%) translateY(100px)';
    toast.style.opacity = '0';
    toast.style.pointerEvents = 'none';
  }, 4500);
}

function buscarProductoCatalogo(id, type) {
  if (type === 'combo') {
    return PRODUCTS.combos?.find(c => c.id === id) || null;
  }
  for (const cat of ['verduras', 'frutas', 'huevos', 'market']) {
    const prod = PRODUCTS.individual[cat]?.find(p => p.id === id);
    if (prod) return prod;
  }
  return PRODUCTS.combos?.find(c => c.id === id) || null;
}

function recalcularCarrito() {
  let huboCambios = false;
  let cambiosPrecio = false;
  let productosQuitados = false;

  const itemIds = Object.keys(cart);
  if (itemIds.length === 0) {
    return { huboCambios: false, cambiosPrecio: false, productosQuitados: false };
  }

  itemIds.forEach(id => {
    const cartItem = cart[id];
    if (!cartItem) return;

    const productoActual = buscarProductoCatalogo(id, cartItem.type);

    if (!productoActual) {
      // El producto ya no existe en el catálogo o está inactivo (apagado)
      delete cart[id];
      huboCambios = true;
      productosQuitados = true;
    } else {
      if (cartItem.price !== productoActual.price) {
        cartItem.price = productoActual.price;
        huboCambios = true;
        cambiosPrecio = true;
      }
      if (productoActual.name && cartItem.name !== productoActual.name) {
        cartItem.name = productoActual.name;
      }
      if (productoActual.unit && cartItem.unit !== productoActual.unit) {
        cartItem.unit = productoActual.unit;
      }
    }
  });

  if (huboCambios) {
    mostrarAviso('Actualizamos los precios de tu carrito');
    updateSummary();
    renderCombos();
    renderCustomProducts();
  }

  return { huboCambios, cambiosPrecio, productosQuitados };
}

let cargandoPreciosPromise = null;
let ultimoFetchPrecios = 0;
let preciosCargadosOk = false;

function deshabilitarBotonFinalizar() {
  const submitBtn = document.getElementById('submit-btn');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.classList.add('btn-disabled');
    if (typeof actualizarTextoBotonFinalizar === 'function') {
      actualizarTextoBotonFinalizar();
    }
  }
}

function mostrarAvisoErrorPrecios() {
  let aviso = document.getElementById('aviso-error-precios');
  if (!aviso) {
    aviso = document.createElement('div');
    aviso.id = 'aviso-error-precios';
    aviso.className = 'aviso-error-precios';
    aviso.setAttribute('role', 'alert');
    aviso.innerHTML = `
      <div class="aviso-error-precios-inner">
        <div class="aviso-error-precios-msg">
          <span class="aviso-icon">⚠️</span>
          <span class="aviso-texto">No pudimos cargar los precios actualizados. Reintenta en unos minutos</span>
        </div>
        <button type="button" id="btn-reintentar-precios" class="btn-reintentar-precios">Reintentar</button>
      </div>
    `;
    const target = document.getElementById('header') || (typeof document !== 'undefined' && document.body ? document.body.firstChild : null);
    if (target && target.parentNode) {
      target.parentNode.insertBefore(aviso, target);
    } else if (typeof document !== 'undefined' && document.body) {
      document.body.prepend(aviso);
    }
  }

  aviso.style.display = 'block';

  const btn = document.getElementById('btn-reintentar-precios');
  if (btn) {
    btn.onclick = async () => {
      btn.disabled = true;
      btn.textContent = 'Cargando...';
      try {
        await cargarPrecios(true);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Reintentar';
      }
    };
  }

  deshabilitarBotonFinalizar();
}

function ocultarAvisoErrorPrecios() {
  const aviso = document.getElementById('aviso-error-precios');
  if (aviso) {
    aviso.style.display = 'none';
  }
}

async function fetchPreciosWeb(bypassCache = false) {
  const host = (typeof window !== 'undefined' && window.location && window.location.hostname) ? window.location.hostname : '';
  const proto = (typeof window !== 'undefined' && window.location && window.location.protocol) ? window.location.protocol : '';
  const esGithubPages = /\.github\.io$/i.test(host);

  if (!bypassCache && !esGithubPages && proto.startsWith('http')) {
    try {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 11000) : null;
      const respApi = await fetch('/api/catalogo', controller ? { signal: controller.signal } : undefined);
      if (timer) clearTimeout(timer);
      if (respApi.ok) {
        const dataApi = await respApi.json();
        if (dataApi && dataApi.success) {
          return dataApi;
        }
      }
    } catch (eApi) {
      console.warn('[PRECIOS] /api/catalogo no disponible, usando fallback Apps Script:', eApi?.message || eApi);
    }
  }

  const response = await fetch(APPS_SCRIPT_URL + '?accion=getPreciosWeb&t=' + Date.now());
  if (!response.ok) {
    throw new Error('HTTP ' + response.status);
  }
  const data = await response.json();
  if (!data || !data.success) {
    throw new Error((data && data.error) ? data.error : 'Respuesta sin éxito de getPreciosWeb');
  }
  return data;
}

const CATALOGO_CACHE_KEY = 'huerta_catalogo_cache_v1';
const CATALOGO_CACHE_TTL_MS = 30 * 60 * 1000;
let ultimaFirmaCatalogo = '';
const perfT0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

function optimizarUrlFoto(url, ancho = 300) {
  const u = String(url || '').trim();
  if (!u) return '';
  if (u.includes('lh3.googleusercontent.com')) {
    const base = u.split('?')[0];
    const matchSize = base.match(/=([ws])(\d+)(-rw)?$/i);
    if (matchSize) {
      const current = Number(matchSize[2]) || 0;
      const targetSize = current > ancho ? ancho : current;
      return base.replace(/=([ws])\d+(-rw)?$/i, `=w${targetSize}-rw`);
    }
    if (base.includes('/d/')) {
      return `${base}=w${ancho}-rw`;
    }
  }
  return u;
}

function precargarPrimerasFotos(listaProductos, cantidad = 6) {
  if (typeof document === 'undefined' || !Array.isArray(listaProductos)) return;
  let cargadas = 0;
  for (let i = 0; i < listaProductos.length && cargadas < cantidad; i++) {
    const f = listaProductos[i]?.foto;
    if (!f) continue;
    cargadas++;
    try {
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';
      img.src = f;
    } catch (e) {}
  }
}

function mostrarEsqueletosCatalogo() {
  const catGrid = document.getElementById('category-cards-grid');
  if (catGrid) {
    catGrid.innerHTML = Array.from({ length: 4 }).map(() => `
      <div class="category-photo-card skeleton-card" aria-hidden="true">
        <div class="cat-card-media skeleton-box"></div>
        <div class="cat-card-info">
          <div class="skeleton-line skeleton-line--md"></div>
          <div class="skeleton-line skeleton-line--sm"></div>
        </div>
      </div>
    `).join('');
  }
  const offersGrid = document.getElementById('home-offers-grid');
  if (offersGrid) {
    offersGrid.innerHTML = Array.from({ length: 3 }).map(() => `
      <div class="market-product-card skeleton-card" aria-hidden="true">
        <div class="market-card-media skeleton-box"></div>
        <div class="market-card-body">
          <div class="skeleton-line skeleton-line--lg"></div>
          <div class="skeleton-line skeleton-line--sm"></div>
          <div class="skeleton-line skeleton-line--md" style="margin-top:12px;"></div>
        </div>
      </div>
    `).join('');
  }
  const prodCont = document.getElementById('custom-products-container');
  if (prodCont) {
    prodCont.innerHTML = `<div class="market-products-grid">${Array.from({ length: 6 }).map(() => `
      <div class="market-product-card skeleton-card" aria-hidden="true">
        <div class="market-card-media skeleton-box"></div>
        <div class="market-card-body">
          <div class="skeleton-line skeleton-line--lg"></div>
          <div class="skeleton-line skeleton-line--sm"></div>
          <div class="skeleton-line skeleton-line--md" style="margin-top:12px;"></div>
        </div>
      </div>
    `).join('')}</div>`;
  }
}

function normalizarBoolConfig(val) {
  if (val === true || val === 1) return true;
  const s = String(val ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return s === 'true' || s === '1' || s === 'si';
}

function aplicarDatosCatalogo(data) {
  if (!data || !data.success) return;
  const firmaNueva = JSON.stringify({
    m: data.pedido_minimo ?? data.monto_minimo ?? null,
    ce: data.costo_envio ?? null,
    eg: data.envio_gratis_desde ?? null,
    po: data.pago_online_habilitado ?? null,
    b: data.banners || [],
    s: data.secciones || [],
    sc: data.subcategorias || [],
    p: data.productos || [],
    c: data.combos || []
  });
  if (firmaNueva === ultimaFirmaCatalogo) return;
  ultimaFirmaCatalogo = firmaNueva;

  if (data.pago_online_habilitado !== undefined) {
    pagoOnlineHabilitadoServidor = normalizarBoolConfig(data.pago_online_habilitado);
  }

  const minRaw = data.pedido_minimo !== undefined && data.pedido_minimo !== null ? data.pedido_minimo : data.monto_minimo;
  if (minRaw !== undefined && minRaw !== null && !isNaN(Number(minRaw))) {
    MIN_PURCHASE = Number(minRaw);
  }
  if (data.costo_envio !== undefined && data.costo_envio !== null && !isNaN(Number(data.costo_envio))) {
    costoEnvioConfig = Number(data.costo_envio);
  }
  if (data.envio_gratis_desde !== undefined && data.envio_gratis_desde !== null && !isNaN(Number(data.envio_gratis_desde))) {
    envioGratisDesdeConfig = Number(data.envio_gratis_desde);
  }
  const waRaw = data.whatsapp_negocio || data.telefono_negocio || '';
  if (waRaw && String(waRaw).replace(/\D/g, '').length >= 8) {
    whatsappNegocioConfig = String(waRaw).replace(/\D/g, '');
    actualizarLinksWhatsappNegocio();
  }
  if (Array.isArray(data.banners)) {
    bannersCatalogo = data.banners.filter(b => b && (b.imagen || b.titulo));
  }
  if (Array.isArray(data.secciones)) {
    seccionesDashboard = data.secciones;
  }
  if (Array.isArray(data.subcategorias)) {
    subcategoriasDashboard = data.subcategorias;
  }
  if (data.productos) actualizarProductos(data.productos);
  if (data.combos) actualizarCombos(data.combos);
  actualizarTextos();
  actualizarVisibilidadPagoOnline();
  renderBanners();
  renderCombos();
  renderSidebarDynamic();
  renderCategoryCards();
  renderOffersRow();
  if (typeof renderHomeMobileSections === 'function') {
    const progMob = () => renderHomeMobileSections();
    if (typeof requestIdleCallback === 'function') requestIdleCallback(progMob, { timeout: 1200 });
    else setTimeout(progMob, 80);
  }
  if (activeView !== 'home') {
    renderFamilyChips();
    renderCustomProducts();
  }
  preciosCargadosOk = true;
  ocultarAvisoErrorPrecios();
}

function hidratarCatalogoDesdeCache() {
  try {
    const raw = localStorage.getItem(CATALOGO_CACHE_KEY);
    if (!raw) {
      mostrarEsqueletosCatalogo();
      return false;
    }
    const parsed = JSON.parse(raw);
    const cachedAt = Number(parsed?.cachedAt || 0);
    if (!cachedAt || (Date.now() - cachedAt) > CATALOGO_CACHE_TTL_MS) {
      try { localStorage.removeItem(CATALOGO_CACHE_KEY); } catch (eRm) {}
      mostrarEsqueletosCatalogo();
      return false;
    }
    if (parsed && parsed.success && Array.isArray(parsed.productos) && parsed.productos.length > 0) {
      aplicarDatosCatalogo(parsed);
      recalcularCarrito();
      const tMs = Math.round(((performance?.now ? performance.now() : Date.now()) - perfT0));
      window.__huertaPerf = { ...(window.__huertaPerf || {}), renderConCacheMs: tMs };
      return true;
    }
  } catch (e) {}
  mostrarEsqueletosCatalogo();
  return false;
}

async function cargarPrecios(force = false, bypassCache = false) {
  if (cargandoPreciosPromise) {
    return cargandoPreciosPromise;
  }
  if (!force && !bypassCache && Date.now() - ultimoFetchPrecios < 3000) {
    return { huboCambios: false, cambiosPrecio: false, productosQuitados: false };
  }

  cargandoPreciosPromise = (async () => {
    let cargoExitoso = false;
    ultimoFetchPrecios = Date.now();

    let data = null;
    try {
      data = await fetchPreciosWeb(bypassCache);
    } catch (e1) {
      console.warn('[PRECIOS] Falló intento 1 de getPreciosWeb:', e1.message);
    }

    // Reintentar una vez a los 2 segundos si falló el primer intento
    if (!data) {
      console.log('[PRECIOS] Reintentando getPreciosWeb en 2 segundos...');
      await new Promise(resolve => setTimeout(resolve, 2000));
      try {
        data = await fetchPreciosWeb(bypassCache);
      } catch (e2) {
        console.warn('[PRECIOS] Falló intento 2 (reintento) de getPreciosWeb:', e2.message);
      }
    }

    if (data && data.success) {
      aplicarDatosCatalogo(data);
      try {
        localStorage.setItem(CATALOGO_CACHE_KEY, JSON.stringify({
          success: true,
          cachedAt: Date.now(),
          monto_minimo: data.monto_minimo,
          pedido_minimo: data.pedido_minimo,
          costo_envio: data.costo_envio,
          envio_gratis_desde: data.envio_gratis_desde,
          pago_online_habilitado: data.pago_online_habilitado,
          telefono_negocio: data.telefono_negocio,
          whatsapp_negocio: data.whatsapp_negocio,
          banners: data.banners,
          secciones: data.secciones,
          subcategorias: data.subcategorias,
          productos: data.productos,
          combos: data.combos
        }));
      } catch (eCache) {}
      const tNetMs = Math.round(((performance?.now ? performance.now() : Date.now()) - perfT0));
      window.__huertaPerf = { ...(window.__huertaPerf || {}), renderRedMs: tNetMs };
      cargoExitoso = true;
    } else {
      // Si vuelve a fallar tras el reintento: solo mostrar error si tampoco teníamos caché cargado
      if (!preciosCargadosOk) {
        cargoExitoso = false;
        mostrarAvisoErrorPrecios();
      } else {
        cargoExitoso = true;
      }
    }

    const res = recalcularCarrito();
    if (!cargoExitoso) {
      deshabilitarBotonFinalizar();
    }
    return res;
  })();

  try {
    return await cargandoPreciosPromise;
  } finally {
    cargandoPreciosPromise = null;
  }
}

function actualizarTextos() {
  const monto = '$' + MIN_PURCHASE.toLocaleString('es-AR')
  const montoEnvio = '$' + costoEnvioConfig.toLocaleString('es-AR')
  const montoEnvioGratis = '$' + envioGratisDesdeConfig.toLocaleString('es-AR')
  console.log(`[TEXTOS] Sincronizando con MIN_PURCHASE: ${MIN_PURCHASE}`);
  
  const ids = ['compra-minima-monto', 'footer-minima-monto', 'header-minima-monto', 'terms-minima-monto', 'strip-minima-monto']
  ids.forEach(id => {
    const el = document.getElementById(id)
    if (el) el.textContent = monto
  })
  const elEnvioStrip = document.getElementById('strip-envio-monto')
  if (elEnvioStrip) elEnvioStrip.textContent = montoEnvio
  const elEnvioGratis = document.getElementById('envio-gratis-monto')
  if (elEnvioGratis) elEnvioGratis.textContent = montoEnvioGratis
  const elEnvioGratisStrip = document.getElementById('strip-envio-gratis-monto')
  if (elEnvioGratisStrip) elEnvioGratisStrip.textContent = montoEnvioGratis
  const elEnvioGratisMob = document.getElementById('how-mobile-envio-gratis-label')
  if (elEnvioGratisMob) elEnvioGratisMob.textContent = `Envío gratis desde ${montoEnvioGratis}`
  const elMinimaMob = document.getElementById('how-mobile-minima-label')
  if (elMinimaMob) elMinimaMob.textContent = `Compra mínima ${monto}`
  if (Object.keys(cart || {}).length === 0) {
    const elFreeCart = document.getElementById('progress-free-text')
    if (elFreeCart) elFreeCart.textContent = `Envío gratis desde ${montoEnvioGratis}`
    const elFreeModal = document.getElementById('cart-modal-free-text')
    if (elFreeModal) elFreeModal.textContent = `Envío gratis desde ${montoEnvioGratis}`
  }
  const step3Title = document.getElementById('how-step-3-title')
  if (step3Title) {
    step3Title.textContent = pagoOnlineHabilitadoServidor ? 'Pagás al recibir u online' : 'Pagás al recibir'
  }
  const step3MobTop = document.getElementById('how-mobile-step-3-label')
  if (step3MobTop) {
    step3MobTop.textContent = pagoOnlineHabilitadoServidor ? 'Pagás al recibir u online' : 'Pagás al recibir'
  }
}

function pluralizar(cantidad, palabra) {
  if (!palabra || cantidad <= 1) return palabra;
  const p = palabra.toLowerCase().trim();
  if (p === 'kg' || p === 'kilo') return 'kilos';
  if (p === 'unidad') return 'unidades';
  if (p === 'atado') return 'atados';
  if (p === 'maple') return 'maples';
  if (p === 'cabeza') return 'cabezas';
  if (p === 'bandeja') return 'bandejas';
  
  if (palabra.toLowerCase().endsWith('ón')) return palabra.slice(0, -2) + 'ones';
  if (/[aeiouáéíóú]$/i.test(palabra)) return palabra + 's';
  return palabra + 'es';
}

// Familias del catálogo Market (orden oficial, sin Enlatados/Lácteos/Otros)
const FAMILIAS_CATALOGO = [
  { id: 'Todas', label: 'Todo', icon: 'grid-outline' },
  { id: 'Frutas', label: 'Frutas', icon: 'nutrition-outline' },
  { id: 'Verduras', label: 'Verduras', icon: 'leaf-outline' },
  { id: 'Almacén', label: 'Almacén', icon: 'basket-outline' },
  { id: 'Bebidas', label: 'Bebidas', icon: 'wine-outline' },
  { id: 'Galletitas', label: 'Galletitas', icon: 'cafe-outline' },
  { id: 'Snacks', label: 'Snacks', icon: 'sparkles-outline' },
  { id: 'Limpieza', label: 'Limpieza', icon: 'water-outline' },
  { id: 'Higiene personal', label: 'Higiene personal', icon: 'heart-outline' }
];
const FAMILIAS_ORDEN = FAMILIAS_CATALOGO.filter(f => f.id !== 'Todas').map(f => f.id);
let activeMarketSubcategory = 'Todos';

function normalizarTextoCatalogo(txt) {
  return String(txt || '').toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function determinarCategoria(p) {
  const sec = normalizarTextoCatalogo(p.seccion);
  if (sec.includes('fruta')) return 'frutas';
  if (sec.includes('verdura')) return 'verduras';
  if (sec.includes('conserva') || sec.includes('huevo')) return 'huevos';
  if (sec.includes('market') || sec.includes('almacen')) return 'market';

  const cat = normalizarTextoCatalogo(p.categoria || p.categoriaPrincipal || p.category || '');
  if (cat.includes('verdura')) return 'verduras';
  if (cat.includes('fruta')) return 'frutas';
  if (cat.includes('conserva') || cat.includes('huevo')) return 'huevos';
  if (cat.includes('almacen') || cat.includes('market') || cat.includes('extra')) return 'market';

  if (p.subcategoria || p.subCategory || p.familia || p.codigo_ean || p.ean) return 'market';

  const n = normalizarTextoCatalogo(p.nombre || '');
  if (n.includes('huevo') || n.includes('maple')) return 'huevos';
  if (n.includes('miel')) return 'market';

  const frutasConocidas = ['palta', 'manzana', 'banana', 'naranja', 'limon', 'durazno', 'pomelo', 'uva', 'arandano', 'pera', 'frutilla', 'mandarina', 'kiwi', 'ciruela', 'melon', 'sandia'];
  if (frutasConocidas.some(f => n.includes(f))) return 'frutas';
  if (n === 'choclo' || n.startsWith('choclo ')) return 'verduras';

  const marketKeywords = [
    'fideos', 'arroz', 'aceite', 'azucar', 'harina', 'yerba', 'atun',
    'pure de tomate', 'arveja', 'mayonesa', 'lata', 'coca', 'agua mineral',
    'soda', 'jugo', 'leche', 'yogur', 'queso', 'manteca', 'dulce de leche',
    'galletita', 'alfajor', 'snack', 'detergente', 'lavandina', 'jabon', 'papel',
    'shampoo', 'desodorante'
  ];
  if (marketKeywords.some(k => n.includes(k))) return 'market';

  return 'verduras';
}

const ICONOS_POR_FAMILIA = {
  'todas': 'grid-outline',
  'frutas': 'nutrition-outline',
  'verduras': 'leaf-outline',
  'huevos': 'egg-outline',
  'market': 'storefront-outline',
  'almacen': 'basket-outline',
  'bebidas': 'wine-outline',
  'galletitas': 'cafe-outline',
  'snacks': 'sparkles-outline',
  'limpieza': 'water-outline',
  'higiene personal': 'heart-outline'
};

function iconoDeFamilia(nombre) {
  const k = normalizarTextoCatalogo(nombre);
  if (ICONOS_POR_FAMILIA[k]) return ICONOS_POR_FAMILIA[k];
  if (k.includes('fruta')) return 'nutrition-outline';
  if (k.includes('verdura')) return 'leaf-outline';
  if (k.includes('bebida')) return 'wine-outline';
  if (k.includes('galletit')) return 'cafe-outline';
  if (k.includes('snack')) return 'sparkles-outline';
  if (k.includes('limpieza')) return 'water-outline';
  if (k.includes('higiene')) return 'heart-outline';
  return 'pricetag-outline';
}

function determinarFamiliaProducto(p, categoriaBase) {
  if (categoriaBase === 'frutas') return 'Frutas';
  if (categoriaBase === 'verduras') return 'Verduras';
  if (categoriaBase === 'huevos') return 'Huevos';

  const rawOriginal = String(p.familia || p.subcategoria || p.subCategory || '').trim();
  if (rawOriginal) {
    return rawOriginal.charAt(0).toUpperCase() + rawOriginal.slice(1);
  }

  const rawFam = normalizarTextoCatalogo(p.categoria || '');
  const n = normalizarTextoCatalogo(p.nombre || '');
  const fuente = rawFam + ' ' + n;

  if (/\b(coca|pepsi|sprite|fanta|agua|soda|jugo|gaseosa|cerveza|vino|fernet|levite|aquarius|cepita|baggio)\b/.test(fuente)) {
    return 'Bebidas';
  }
  if (/\b(galletit|oreo|chocolinas|pepitos|sonrisas|rumba|traviata|criollitas|bizcocho|vainilla|oblea)\b/.test(fuente)) {
    return 'Galletitas';
  }
  if (/\b(snack|papas fritas|lays|doritos|cheetos|mani|nachos|palitos|tutuca|barrita|frutos secos|mix)\b/.test(fuente)) {
    return 'Snacks';
  }
  if (/\b(limpieza|detergente|lavandina|desinfectante|suavizante|limpiador|esponja|cif|ayudin|ala|skip|ariel)\b/.test(fuente)) {
    return 'Limpieza';
  }
  if (/\b(higiene|shampoo|acondicionador|desodorante|pasta dental|cepillo|jabon de tocador|papel higienico|pañuelo|toallita|crema)\b/.test(fuente)) {
    return 'Higiene personal';
  }
  return 'Almacén';
}

function capitalizarTituloProducto(texto) {
  const str = String(texto || '').trim();
  if (!str) return '';
  return str.replace(/\S+/g, (word) => {
    if (/^\d+([.,]\d+)?$/.test(word) || /^(ml|cc|gr|g|kg|l|lt|lts|u|un)$/i.test(word)) {
      return word.toUpperCase() === 'L' ? 'L' : word.toLowerCase();
    }
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  });
}

function construirTituloYSubtitulo(p, familia) {
  const marca = String(p.marca || '').trim();
  const variedad = String(p.variedad || '').trim();
  const contenido = String(p.contenido || (p.contenido_valor && p.contenido_medida ? `${p.contenido_valor} ${p.contenido_medida}` : '') || '').trim();
  const nombreOriginal = String(p.nombre || '').trim();

  let titulo = capitalizarTituloProducto(nombreOriginal);
  if (marca && !normalizarTextoCatalogo(nombreOriginal).includes(normalizarTextoCatalogo(marca))) {
    titulo = [marca, variedad || nombreOriginal, contenido].filter(Boolean).join(' ');
  } else if (contenido && !normalizarTextoCatalogo(nombreOriginal).includes(normalizarTextoCatalogo(contenido))) {
    titulo = `${titulo} ${contenido}`.trim();
  }

  const subRaw = String(p.subcategoria || p.subCategory || p.tipo || p.variedad || '').trim();
  let subtitulo = subRaw;
  if (!subtitulo || normalizarTextoCatalogo(subtitulo) === normalizarTextoCatalogo(titulo)) {
    subtitulo = familia;
  } else {
    subtitulo = subtitulo.charAt(0).toUpperCase() + subtitulo.slice(1);
  }
  return { titulo, subtitulo };
}

const FOTOS_LOCALES_PRODUCTOS = {
  'banana': 'img/productos/banana.webp',
  'manzana roja': 'img/productos/manzana-roja.webp',
  'manzana verde': 'img/productos/manzana-verde.webp',
  'pera': 'img/productos/pera.webp',
  'naranja': 'img/productos/naranja.webp',
  'limon': 'img/productos/limon.webp',
  'frutilla': 'img/productos/frutilla.webp',
  'durazno': 'img/productos/durazno.webp',
  'ciruela': 'img/productos/ciruela.webp',
  'uva': 'img/productos/uva.webp',
  'cereza': 'img/productos/cereza.webp',
  'kiwi': 'img/productos/kiwi.webp',
  'palta': 'img/productos/palta.webp',
  'mango': 'img/productos/mango.webp',
  'sandia': 'img/productos/sandia.webp',
  'melon': 'img/productos/melon.webp',
  'papa': 'img/productos/papa.webp',
  'batata': 'img/productos/batata.webp',
  'cebolla': 'img/productos/cebolla.webp',
  'zanahoria': 'img/productos/zanahoria.webp',
  'tomate': 'img/productos/tomate.webp',
  'tomate redondo': 'img/productos/tomate.webp',
  'tomate perita': 'img/productos/tomate-perita.webp',
  'tomate cherry': 'img/productos/tomate-cherry.webp',
  'lechuga': 'img/productos/lechuga.webp',
  'rucula': 'img/productos/rucula.webp',
  'espinaca': 'img/productos/espinaca.webp',
  'zapallito': 'img/productos/zapallito.webp',
  'zapallo anco': 'img/productos/zapallo-anco.webp',
  'zapallo cabutia': 'img/productos/zapallo-cabutia.webp',
  'zapallo cabutiá': 'img/productos/zapallo-cabutia.webp',
  'zapallo kabutia': 'img/productos/zapallo-cabutia.webp',
  'zapallo japones': 'img/productos/zapallo-cabutia.webp',
  'zapallo japonés': 'img/productos/zapallo-cabutia.webp',
  'berenjena': 'img/productos/berenjena.webp',
  'morron rojo': 'img/productos/morron-rojo.webp',
  'morron amarillo': 'img/productos/morron-amarillo.webp',
  'morrón amarillo': 'img/productos/morron-amarillo.webp',
  'morron verde': 'img/productos/morron-verde.webp',
  'morrón verde': 'img/productos/morron-verde.webp',
  'pepino': 'img/productos/pepino.webp',
  'choclo': 'img/productos/choclo.webp',
  'ajo': 'img/productos/ajo.webp',
  'huevos': 'img/productos/huevos.webp',
  'huevos blancos': 'img/productos/huevos.webp',
  'huevos de color': 'img/productos/huevos-colorados.webp',
  'huevos colorados': 'img/productos/huevos-colorados.webp',
  'huevo colorado': 'img/productos/huevos-colorados.webp',
  'huevos n°1': 'img/productos/huevos.webp',
  'huevos n 1': 'img/productos/huevos.webp'
};

const FOTOS_LOCALES_VERSION = '2';

function fotoPorSlug(slug) {
  const raw = String(slug || '').trim().toLowerCase().replace(/\.webp$/i, '');
  const clean = raw.replace(/[^a-z0-9-_]/g, '');
  if (!clean) return '';
  return `img/productos/${clean}.webp?v=${FOTOS_LOCALES_VERSION}`;
}

function fotoLocalDeProducto(nombre) {
  const k = normalizarTextoCatalogo(nombre);
  const url = FOTOS_LOCALES_PRODUCTOS[k] || '';
  if (!url) return '';
  return url.includes('?') ? url : `${url}?v=${FOTOS_LOCALES_VERSION}`;
}

function emojiYColorProducto(prod) {
  const n = normalizarTextoCatalogo(prod.rawName || prod.name || '');
  const map = [
    ['manzana verde', '🍏', '#ecfdf5'],
    ['manzana', '🍎', '#fef2f2'],
    ['banana', '🍌', '#fefce8'],
    ['pera', '🍐', '#f7fee7'],
    ['naranja', '🍊', '#fff7ed'],
    ['limon', '🍋', '#fefce8'],
    ['frutilla', '🍓', '#fef2f2'],
    ['durazno', '🍑', '#fff7ed'],
    ['ciruela', '🟣', '#faf5ff'],
    ['uva', '🍇', '#faf5ff'],
    ['cereza', '🍒', '#fef2f2'],
    ['kiwi', '🥝', '#f0fdf4'],
    ['palta', '🥑', '#ecfccb'],
    ['sandia', '🍉', '#fef2f2'],
    ['melon', '🍈', '#fefce8'],
    ['papa', '🥔', '#fef3c7'],
    ['batata', '🍠', '#fdf2f8'],
    ['cebolla', '🧅', '#fffbeb'],
    ['zanahoria', '🥕', '#fff7ed'],
    ['tomate', '🍅', '#fef2f2'],
    ['lechuga', '🥬', '#f0fdf4'],
    ['rucula', '🥬', '#ecfdf5'],
    ['espinaca', '🥬', '#ecfdf5'],
    ['zapallito', '🥒', '#f0fdf4'],
    ['zapallo', '🎃', '#fff7ed'],
    ['morron', '🫑', '#fef2f2'],
    ['pepino', '🥒', '#f0fdf4'],
    ['choclo', '🌽', '#fefce8'],
    ['ajo', '🧄', '#f8fafc'],
    ['huevo', '🥚', '#fef9c3']
  ];
  for (const [key, emoji, bg] of map) {
    if (n.includes(key)) return { emoji, bg };
  }
  if (prod.categoria === 'frutas') return { emoji: '🍎', bg: '#fef2f2' };
  if (prod.categoria === 'verduras') return { emoji: '🥬', bg: '#f0fdf4' };
  if (prod.categoria === 'huevos') return { emoji: '🥚', bg: '#fef9c3' };
  return { emoji: '🛒', bg: '#f1f5f9' };
}

function unificarProductosDuplicados(productosData) {
  if (!Array.isArray(productosData)) return [];

  const getEan = (p) => String(p?.codigo_ean || p?.ean || '').trim();
  const getPrecio = (p) => {
    const n = Number(p?.precio);
    return isNaN(n) ? 0 : n;
  };
  const getSeccionRaw = (p) => normalizarTextoCatalogo(p?.seccion || p?.categoriaPrincipal || p?.categoria || '');
  const scoreFila = (p) => {
    let s = 0;
    if (getEan(p)) s += 4;
    if (getPrecio(p) > 0) s += 2;
    if (p?.sin_stock === false) s += 1;
    return s;
  };
  const combinar = (a, b) => {
    const aWins = scoreFila(a) >= scoreFila(b);
    const ganador = aWins ? a : b;
    const otro = aWins ? b : a;
    const merged = { ...otro, ...ganador };

    // Nunca dejar precio 0 si la otra fila tiene precio > 0
    if (!(getPrecio(merged) > 0) && getPrecio(otro) > 0) {
      merged.precio = otro.precio;
    }
    // Conservar EAN si alguna fila lo tiene
    if (!getEan(merged) && getEan(otro)) {
      merged.codigo_ean = getEan(otro);
    }
    // Preferir sin_stock false si alguna fila con precio tiene stock
    if (ganador.sin_stock === true && otro.sin_stock === false) {
      merged.sin_stock = false;
    }
    // Completar metadatos faltantes desde la otra fila
    for (const k of ['seccion', 'categoriaPrincipal', 'categoria', 'unidad', 'unit', 'step', 'min', 'permite_decimales', 'precio_kg', 'peso_aprox_kg', 'precio_estimado_unidad', 'stock_kg', 'familia', 'marca', 'variedad', 'contenido', 'foto', 'foto_url', 'imagen', 'img', 'foto_slug', 'fotoSlug', 'descripcion', 'emoji', 'color_fondo']) {
      if ((merged[k] === undefined || merged[k] === null || String(merged[k]).trim() === '') &&
          otro[k] !== undefined && otro[k] !== null && String(otro[k]).trim() !== '') {
        merged[k] = otro[k];
      }
    }
    const dispA = a.disponible !== undefined && a.disponible !== null ? a.disponible : a.stock;
    const dispB = b.disponible !== undefined && b.disponible !== null ? b.disponible : b.stock;
    if ((merged.disponible === undefined || merged.disponible === null || merged.disponible === '') && dispB !== undefined && dispB !== null && dispB !== '') {
      merged.disponible = dispB;
    } else if ((merged.disponible === undefined || merged.disponible === null || merged.disponible === '') && dispA !== undefined && dispA !== null && dispA !== '') {
      merged.disponible = dispA;
    }
    if ((merged.stock_minimo_web_kg === undefined || merged.stock_minimo_web_kg === null || merged.stock_minimo_web_kg === '') &&
        otro.stock_minimo_web_kg !== undefined && otro.stock_minimo_web_kg !== null && otro.stock_minimo_web_kg !== '') {
      merged.stock_minimo_web_kg = otro.stock_minimo_web_kg;
    }
    return merged;
  };

  const resultado = [];
  const porEan = new Map();

  for (const p of productosData) {
    if (!p || p.activo === false) continue;
    const ean = getEan(p);
    const nombreNorm = normalizarTextoCatalogo(p.nombre || '');
    const secNorm = getSeccionRaw(p);

    let idx = -1;
    if (ean && porEan.has(ean)) {
      idx = porEan.get(ean);
    } else if (nombreNorm) {
      idx = resultado.findIndex(existing => {
        const exNombre = normalizarTextoCatalogo(existing.nombre || '');
        if (exNombre !== nombreNorm) return false;
        const exEan = getEan(existing);
        const exSec = getSeccionRaw(existing);
        // Mismo nombre: unificar si mismo EAN, o misma sección, o si a alguna fila le falta sección
        if (ean && exEan && ean !== exEan) return false;
        return (!secNorm || !exSec || secNorm === exSec);
      });
    }

    if (idx !== -1) {
      const merged = combinar(resultado[idx], p);
      resultado[idx] = merged;
      const mergedEan = getEan(merged);
      if (mergedEan) porEan.set(mergedEan, idx);
    } else {
      const newIdx = resultado.length;
      resultado.push({ ...p });
      if (ean) porEan.set(ean, newIdx);
    }
  }

  return resultado;
}

function calcularMaximoDisponible(prod) {
  if (!prod) return 0;
  if (prod.sin_stock === true) return 0;
  const dispRaw = prod.disponible;
  if (dispRaw === undefined || dispRaw === null || dispRaw === '' || isNaN(Number(dispRaw))) {
    return null;
  }
  const disp = Math.max(0, Number(dispRaw));
  if (esProductoPorKg(prod)) {
    return Math.floor((disp + 1e-9) * 2) / 2;
  }
  return Math.floor(disp + 1e-9);
}

function productoSinStock(prod) {
  if (!prod) return true;
  if (prod.sin_stock === true) return true;
  const max = calcularMaximoDisponible(prod);
  return max !== null && max <= 0;
}

function llegoAlTopeStock(prod, currentQty) {
  const max = calcularMaximoDisponible(prod);
  if (max === null) return false;
  const step = esProductoPorKg(prod) ? 0.5 : (prod?.step || 1);
  return currentQty >= max - 1e-9 || (currentQty + step) > max + 1e-9;
}

let silenciarAvisoReconciliacion = false;

function reconciliarCarritoConStock(mostrarMensaje = true) {
  const keys = Object.keys(cart || {});
  if (keys.length === 0) return false;

  const quitados = [];
  const ajustados = [];
  const preciosCambiados = [];
  const enCheckout = enFlujoPagoOCheckout();
  let huboCambios = false;

  keys.forEach((id) => {
    const item = cart[id];
    if (!item || item.type === 'combo') return;
    const prod = buscarProductoCatalogo(id, 'custom');
    if (!prod) return;

    const precioAnterior = Number(item.price) || 0;
    const precioNuevo = Number(prod.price) || 0;

    if (enCheckout) {
      // Nunca cambiar precios ni quitar ítems en medio del checkout/pago: solo avisar
      if (productoSinStock(prod) || !(precioNuevo > 0)) {
        quitados.push(item.name || prod.name);
      } else if (precioAnterior > 0 && precioNuevo > 0 && precioNuevo !== precioAnterior) {
        preciosCambiados.push(`El precio de ${item.name || prod.name} cambió de $${Math.floor(precioAnterior).toLocaleString('es-AR')} a $${Math.floor(precioNuevo).toLocaleString('es-AR')}`);
      }
      return;
    }

    item.disponible = prod.disponible;
    item.sin_stock = prod.sin_stock;
    item.stock_minimo_web_kg = prod.stock_minimo_web_kg;
    if (precioNuevo > 0 && precioNuevo !== precioAnterior) {
      item.price = precioNuevo;
      if (precioAnterior > 0) {
        preciosCambiados.push(`El precio de ${item.name || prod.name} cambió de $${Math.floor(precioAnterior).toLocaleString('es-AR')} a $${Math.floor(precioNuevo).toLocaleString('es-AR')}`);
      }
      huboCambios = true;
    }

    const minQty = prod.min || (esProductoPorKg(prod) ? 0.5 : 1);
    if (productoSinStock(prod) || !(precioNuevo > 0)) {
      delete cart[id];
      quitados.push(item.name || prod.name);
      huboCambios = true;
      return;
    }

    const maxDisp = calcularMaximoDisponible(prod);
    if (maxDisp !== null && item.qty > maxDisp + 1e-9) {
      if (maxDisp < minQty - 1e-9) {
        delete cart[id];
        quitados.push(item.name || prod.name);
      } else {
        item.qty = maxDisp;
        ajustados.push(`${item.name || prod.name} (${formatearCantidadConUnidad(maxDisp, prod)})`);
      }
      huboCambios = true;
    }
  });

  if (huboCambios) {
    guardarCarritoPersistente();
    if (typeof updateSummary === 'function') updateSummary();
  }
  if ((huboCambios || preciosCambiados.length > 0 || quitados.length > 0) && mostrarMensaje && !silenciarAvisoReconciliacion && typeof mostrarAviso === 'function') {
    const partes = [];
    preciosCambiados.forEach(m => partes.push(m));
    if (quitados.length > 0) {
      partes.push(enCheckout
        ? `${quitados.join(', ')} ya no tiene stock (el servidor lo validará al confirmar)`
        : `${quitados.join(', ')} ya no tiene stock, lo sacamos del carrito`);
    }
    if (ajustados.length > 0) partes.push(`Ajustamos al máximo disponible: ${ajustados.join(', ')}`);
    if (partes.length > 0) mostrarAviso(partes.join(' · '));
  }
  return huboCambios;
}

function actualizarProductos(productosData) {
  PRODUCTS.individual = { 'verduras': [], 'frutas': [], 'huevos': [], 'market': [] };
  destacadosIdsCache = [];

  const productosUnificados = unificarProductosDuplicados(productosData);

  productosUnificados.forEach((p) => {
    if (p.activo === false) return;
    const categoria = determinarCategoria(p);
    const familia = determinarFamiliaProducto(p, categoria);
    const { titulo, subtitulo } = construirTituloYSubtitulo(p, familia);

    let unit = String(p.unit || p.unidad || 'kg').trim() || 'kg';
    const uLow = unit.toLowerCase();
    const esPorKilo = uLow === 'kg' || uLow === 'kilo' || uLow.includes('kg');
    const permiteDecimales = (p.permite_decimales !== undefined && p.permite_decimales !== null && p.permite_decimales !== '')
      ? normalizarBoolConfig(p.permite_decimales)
      : esPorKilo;
    let step = (!isNaN(Number(p.step)) && Number(p.step) > 0)
      ? Number(p.step)
      : (permiteDecimales ? 0.5 : 1);
    let min = (!isNaN(Number(p.min)) && Number(p.min) > 0)
      ? Number(p.min)
      : (permiteDecimales ? 0.5 : 1);
    if (!permiteDecimales) {
      step = Math.max(1, Math.round(step));
      min = Math.max(1, Math.round(min));
    }

    const dispRaw = p.disponible !== undefined && p.disponible !== null ? p.disponible : p.stock;
    const disponible = (dispRaw !== undefined && dispRaw !== null && dispRaw !== '' && !isNaN(Number(dispRaw)))
      ? Math.max(0, Number(dispRaw))
      : null;

    const stockMinRaw = p.stock_minimo_web_kg;
    const stock_minimo_web_kg = (stockMinRaw !== undefined && stockMinRaw !== null && stockMinRaw !== '' && !isNaN(Number(stockMinRaw)))
      ? Math.max(0, Number(stockMinRaw))
      : null;

    const fotoUrlDashboard = optimizarUrlFoto(p.foto || p.foto_url || p.imagen || p.img || '', 300);
    const fotoSlugVal = String(p.foto_slug || p.fotoSlug || '').trim();
    const fotoFinal = fotoUrlDashboard || fotoPorSlug(fotoSlugVal) || fotoLocalDeProducto(p.nombre) || '';

    const precioKgRaw = Number(p.precio_kg);
    const pesoAproxRaw = Number(p.peso_aprox_kg);
    const precioEstURaw = Number(p.precio_estimado_unidad);
    const stockKgRaw = Number(p.stock_kg);
    const esUnidPeso = uLow === 'unidad_al_peso';
    const precioFinal = (esUnidPeso && precioEstURaw > 0) ? precioEstURaw : (Number(p.precio) || 0);

    PRODUCTS.individual[categoria].push({
      id: normalizarIdProducto(p.nombre),
      rawId: (p.id !== undefined && p.id !== null) ? String(p.id).trim() : '',
      rawName: p.nombre,
      codigo_ean: String(p.codigo_ean || p.ean || '').trim(),
      seccion: p.seccion || '',
      marca: String(p.marca || '').trim(),
      variedad: String(p.variedad || '').trim(),
      contenido: String(p.contenido || '').trim(),
      foto_slug: fotoSlugVal,
      descripcion: String(p.descripcion || '').trim(),
      foto: fotoFinal,
      disponible,
      stock_minimo_web_kg,
      stock_kg: (!isNaN(stockKgRaw) && stockKgRaw >= 0) ? stockKgRaw : null,
      sin_stock: Boolean(p.sin_stock),
      name: titulo,
      subtituloTipo: subtitulo,
      price: precioFinal,
      precio_kg: (!isNaN(precioKgRaw) && precioKgRaw > 0) ? precioKgRaw : null,
      peso_aprox_kg: (!isNaN(pesoAproxRaw) && pesoAproxRaw > 0) ? pesoAproxRaw : null,
      precio_estimado_unidad: (!isNaN(precioEstURaw) && precioEstURaw > 0) ? precioEstURaw : null,
      precio_anterior: Number(p.precio_anterior) || 0,
      rebaja: Boolean(p.rebaja),
      vendidos_30d: Number(p.vendidos_30d) || 0,
      unit,
      step,
      min,
      permite_decimales: permiteDecimales,
      categoria,
      familia,
      subcategoria: familia
    });
  });

  reconciliarCarritoConStock(true);
}

function formatearProductosCombo(productos) {
  if (!Array.isArray(productos) || productos.length === 0) return '';
  return productos.map(pr => {
    const qty = Number(pr?.cantidad) || 0;
    const u = String(pr?.unidad || '').trim();
    const nombre = String(pr?.nombre || '').trim();
    if (!nombre) return '';
    const qtyFmt = qty > 0 ? formatearCantidadConUnidad(qty, { unit: u, categoria: '' }) : '';
    return qtyFmt ? `${qtyFmt} ${nombre}` : nombre;
  }).filter(Boolean).join(' · ');
}

function reconciliarCombosEnCarrito() {
  const keys = Object.keys(cart || {});
  if (keys.length === 0) return;
  const quitados = [];
  const ajustados = [];
  let huboCambios = false;

  keys.forEach((id) => {
    const item = cart[id];
    if (!item || (item.type !== 'combo' && !item.es_combo)) return;
    const comboActual = PRODUCTS.combos.find(c => c.id === id || (item.combo_id && c.combo_id === item.combo_id));
    if (!comboActual || comboActual.disponible === false || !(comboActual.price > 0)) {
      delete cart[id];
      quitados.push(item.name || 'Combo');
      huboCambios = true;
    } else if (comboActual.price !== item.price) {
      item.price = comboActual.price;
      ajustados.push(`${item.name} ($${Math.floor(comboActual.price).toLocaleString('es-AR')})`);
      huboCambios = true;
    }
  });

  if (huboCambios) {
    try { sessionStorage.setItem('huerta_cart', JSON.stringify(cart)); } catch (e) {}
    if (!silenciarAvisoReconciliacion && typeof mostrarAviso === 'function') {
      const partes = [];
      if (quitados.length > 0) partes.push(`Combo sin stock (quitado del carrito): ${quitados.join(', ')}`);
      if (ajustados.length > 0) partes.push(`Se actualizó el precio del combo: ${ajustados.join(', ')}`);
      if (partes.length > 0) mostrarAviso(partes.join(' · '));
    }
    if (typeof updateSummary === 'function') updateSummary();
  }
}

function actualizarCombos(combosData) {
  if (!Array.isArray(combosData)) {
    PRODUCTS.combos = [];
    reconciliarCombosEnCarrito();
    return;
  }

  PRODUCTS.combos = combosData
    .filter(c => c && c.activo !== false && c.disponible !== false && Number(c.precio) > 0)
    .map((c, idx) => {
      const rawId = (c.id !== undefined && c.id !== null && String(c.id).trim() !== '')
        ? String(c.id).trim()
        : normalizarIdProducto(c.nombre || `combo-${idx}`);
      const nombre = String(c.nombre || 'Combo').trim();
      const foto = optimizarUrlFoto(c.foto || c.foto_url || c.img || '', 400);
      const productos = Array.isArray(c.productos) ? c.productos : [];
      const itemsTexto = productos.length > 0
        ? productos.map(pr => {
            const qtyFmt = Number(pr?.cantidad) > 0 ? formatearCantidadConUnidad(Number(pr.cantidad), { unit: pr.unidad || '', categoria: '' }) : '';
            return `${qtyFmt} ${pr?.nombre || ''}`.trim();
          }).filter(Boolean)
        : (Array.isArray(c.items) ? c.items : (c.items ? String(c.items).split(',').map(i => i.trim()).filter(Boolean) : []));
      return {
        id: `combo-${rawId}`,
        combo_id: rawId,
        es_combo: true,
        type: 'combo',
        name: nombre,
        price: Number(c.precio) || 0,
        desc: String(c.descripcion || '').trim(),
        foto,
        img: foto,
        productos,
        items: itemsTexto,
        disponible: c.disponible !== false,
        con_reemplazos: Boolean(c.con_reemplazos),
        orden: (c.orden !== undefined && c.orden !== null && !isNaN(Number(c.orden))) ? Number(c.orden) : (idx + 1),
        unit: 'combo',
        step: 1,
        min: 1,
        categoria: 'combos'
      };
    })
    .sort((a, b) => a.orden - b.orden);

  reconciliarCombosEnCarrito();
}

function sincronizarAlturaHeader() {
    try {
        const header = document.getElementById('header');
        if (!header || !document.documentElement || !document.documentElement.style) return;
        const rect = typeof header.getBoundingClientRect === 'function' ? header.getBoundingClientRect() : null;
        const h = Math.ceil((rect && rect.height) || header.offsetHeight || 118);
        if (h > 0) {
            document.documentElement.style.setProperty('--hu-header-h', `${h}px`);
        }
    } catch (e) {}
}

// Inicialización (render instantáneo desde caché + carga en segundo plano sin bloquear por Firebase/red)
document.addEventListener('DOMContentLoaded', () => {
    const qtyBtnSelector = '.market-qty-btn, .market-add-btn, .floating-cart-item-ctrl button, .upsell-mini-add, .upsell-qty-btn, .cart-full-remove-btn';
    document.addEventListener('mousedown', (e) => {
        if (e.target && typeof e.target.closest === 'function' && e.target.closest(qtyBtnSelector)) {
            e.preventDefault();
        }
    });
    document.addEventListener('dblclick', (e) => {
        if (e.target && typeof e.target.closest === 'function' && e.target.closest(qtyBtnSelector)) {
            e.preventDefault();
            try {
                if (window.getSelection) window.getSelection().removeAllRanges();
            } catch (err) {}
        }
    });
    document.querySelectorAll('.js-current-year').forEach(el => {
        el.textContent = String(new Date().getFullYear());
    });
    sincronizarAlturaHeader();
    window.addEventListener('resize', sincronizarAlturaHeader);
    if (typeof ResizeObserver !== 'undefined') {
        const headerEl = document.getElementById('header');
        if (headerEl) {
            new ResizeObserver(() => sincronizarAlturaHeader()).observe(headerEl);
        }
    }
    const tuvoCache = hidratarCatalogoDesdeCache();
    actualizarSelectorEntregas();
    loadCustomerData();

    initUI();
    actualizarVisibilidadPagoOnline();
    seleccionarMetodoPago(METODO_PAGO_AL_RECIBIR);
    manejarRetornoMercadoPago();
    if (!tuvoCache) {
        renderBanners();
        renderSidebarDynamic();
    }
    restaurarEstadoPostRecarga();
    const userProfileBtn = document.getElementById('user-profile');
    if (userProfileBtn) {
        userProfileBtn.addEventListener('click', () => {
            if (typeof window.cargarAuthModule === 'function' && !document.getElementById('huerta-auth-module')) {
                window.cargarAuthModule().then(() => {
                    setTimeout(() => userProfileBtn.click(), 60);
                }).catch(() => {});
            }
        }, { once: true });
    }
    if (tieneSesionFirebaseGuardada()) {
        const cargarAuthIdle = () => {
            if (typeof window.cargarAuthModule === 'function') {
                window.cargarAuthModule().catch(() => {});
            }
        };
        const programarAuth = () => {
            if (typeof requestIdleCallback === 'function') {
                requestIdleCallback(cargarAuthIdle, { timeout: 5000 });
            } else {
                setTimeout(cargarAuthIdle, 3000);
            }
        };
        if (document.readyState === 'complete') {
            programarAuth();
        } else {
            window.addEventListener('load', programarAuth, { once: true });
        }
    }
    actualizarTextos();
    updateSummary();

    // Actualizar catálogo en segundo plano sin bloquear el primer render
    cargarPrecios(true).catch(() => {});
    // Diferir feriados/reloj para no competir con la carga inicial del catálogo en 4G
    const deferFeriados = () => {
        sincronizarFeriadosYReloj().then(() => {
            actualizarSelectorEntregas();
        }).catch(() => {});
    };
    if (typeof requestIdleCallback === 'function') {
        requestIdleCallback(deferFeriados, { timeout: 4000 });
    } else {
        setTimeout(deferFeriados, 3500);
    }

    const deliveryDaySelect = document.getElementById('delivery-day');
    if (deliveryDaySelect) {
        deliveryDaySelect.addEventListener('change', () => {
            sincronizarHorarioEntrega();
            actualizarTextoEntregaAuto(deliveryDaySelect.value);
            saveCustomerData();
        });
    }

    // Catálogo vivo: refrescar cada 2 minutos mientras la pestaña está visible
    setInterval(() => {
        if (document.visibilityState === 'visible') {
            cargarPrecios();
            actualizarSelectorEntregas();
        }
        if ((Date.now() - APP_LOAD_TS) >= MAX_SESSION_AGE_MS && document.visibilityState === 'hidden') {
            intentarRecargaSegura();
        }
    }, CATALOGO_REFRESH_MS);

    // Chequeo de versión nueva (version.json) cada 5 minutos
    setInterval(() => {
        verificarVersionWeb();
    }, VERSION_CHECK_MS);

    // Actualización al volver a la pestaña (visibilitychange) y al enfocar (focus)
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            cargarPrecios();
            actualizarSelectorEntregas();
            verificarVersionWeb();
        } else if (document.visibilityState === 'hidden') {
            intentarRecargaSegura();
        }
    });
    window.addEventListener('focus', () => {
        cargarPrecios();
        verificarVersionWeb();
    });

    // Buscador del catálogo en vivo
    const searchInput = document.getElementById('catalog-search-input');
    const searchClear = document.getElementById('catalog-search-clear');
    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            catalogSearchTerm = e.target.value || '';
            if (searchClear) searchClear.style.display = catalogSearchTerm.trim() ? 'flex' : 'none';
            if (catalogSearchTerm.trim()) {
                mostrarVistaCategoria('Todas', false);
            } else if (activeView === 'category' && activeFamily === 'Todas') {
                volverAInicio();
                return;
            }
            renderCustomProducts();
        });
    }
    if (searchClear && searchInput) {
        searchClear.addEventListener('click', () => {
            searchInput.value = '';
            catalogSearchTerm = '';
            searchClear.style.display = 'none';
            volverAInicio();
            searchInput.focus();
        });
    }
    const searchSubmitBtn = document.getElementById('catalog-search-btn');
    if (searchSubmitBtn && searchInput) {
        searchSubmitBtn.addEventListener('click', () => {
            catalogSearchTerm = searchInput.value || '';
            if (catalogSearchTerm.trim()) {
                mostrarVistaCategoria('Todas', false);
                renderCustomProducts();
            } else {
                searchInput.focus();
            }
        });
    }

    renderBanners();
    renderSidebarDynamic();
    if (tuvoCache || preciosCargadosOk || obtenerTodosLosProductos().length > 0) {
        renderCategoryCards();
        renderOffersRow();
    }
    renderFamilyChips();

    // Corrección automática de desfasaje de scroll en carga inicial (v50.0)
    if (!estaTiendaBloqueada() && window.location.hash === '#formulario') {
        setTimeout(() => {
            const target = document.getElementById('formulario');
            if (target) {
                target.scrollIntoView({ behavior: 'auto', block: 'start' });
            }
        }, 100); // Mucho más rápido para que sea casi imperceptible
    }

    // Validar cupón o referido contra el servidor (validarCupon en Apps Script)
    async function validarCuponEnServidor(codigoRaw) {
      const codigo = String(codigoRaw || '').trim().toUpperCase();
      const mensaje = document.getElementById('cupon-mensaje');
      const btnAplicar = document.getElementById('btn-aplicar-cupon');

      if (!codigo) {
        if (mensaje) {
          mensaje.textContent = 'Ingresá un código de cupón';
          mensaje.className = 'cupon-mensaje error';
        }
        return;
      }

      const idToken = (typeof window.obtenerIdTokenWeb === 'function') ? await window.obtenerIdTokenWeb() : '';
      if (!window.userUID || !idToken) {
        if (mensaje) {
          mensaje.textContent = 'Iniciá sesión con Google para validar tu cupón o código de referido.';
          mensaje.className = 'cupon-mensaje error';
        }
        if (typeof window.solicitarLoginGoogle === 'function') {
          window.solicitarLoginGoogle('Ingresá con Google para validar y aplicar tu cupón o código de referido.');
        }
        return;
      }

      const baseTotal = Object.values(cart).reduce((acc, item) => acc + (item.price * item.qty), 0);
      if (btnAplicar) {
        btnAplicar.disabled = true;
        btnAplicar.textContent = 'Validando...';
      }

      try {
        const resp = await fetch(APPS_SCRIPT_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          body: JSON.stringify({
            accion: 'validarCupon',
            id_token: idToken,
            codigo,
            telefono: document.querySelector('[name="telefono"]')?.value?.trim() || '',
            direccion: document.querySelector('[name="direccion"]')?.value?.trim() || '',
            localidad: document.querySelector('[name="localidad"]')?.value || '',
            subtotal: baseTotal
          })
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const res = await resp.json();

        if (res && res.ok) {
          if (res.tipo === 'referido') {
            cuponAplicado = { codigo, tipo: 'monto', valor: Number(res.descuento) || 0, descripcion: res.motivo || 'Descuento por referido' };
            codigo_referido_usado = codigo;
            cupon_codigo = '';
          } else {
            cuponAplicado = { codigo, tipo: 'monto', valor: Number(res.descuento) || 0, descripcion: res.motivo || 'Cupón aplicado' };
            cupon_codigo = codigo;
            codigo_referido_usado = '';
          }
          try { sessionStorage.removeItem('huerta_ref_pendiente'); } catch (e) {}
          if (mensaje) {
            mensaje.textContent = `✅ ${cuponAplicado.descripcion} (-$${Math.round(cuponAplicado.valor).toLocaleString('es-AR')})`;
            mensaje.className = 'cupon-mensaje exito';
          }
        } else {
          cuponAplicado = null;
          cupon_codigo = '';
          codigo_referido_usado = '';
          if (mensaje) {
            mensaje.textContent = `❌ ${(res && res.motivo) || 'Cupón inválido o no aplicable'}`;
            mensaje.className = 'cupon-mensaje error';
          }
        }
      } catch (err) {
        console.error('[CUPON] Error al validar cupón:', err);
        if (mensaje) {
          mensaje.textContent = 'No pudimos validar el cupón ahora. Reintentá en unos segundos.';
          mensaje.className = 'cupon-mensaje error';
        }
      } finally {
        if (btnAplicar) {
          btnAplicar.disabled = false;
          btnAplicar.textContent = 'Aplicar';
        }
        updateSummary();
      }
    }

    window.aplicarReferidoPendiente = function() {
      try {
        const refPend = sessionStorage.getItem('huerta_ref_pendiente');
        const inputCupon = document.getElementById('cupon-input');
        if (refPend && inputCupon) {
          inputCupon.value = refPend;
          const baseTotal = Object.values(cart).reduce((acc, item) => acc + (item.price * item.qty), 0);
          if (window.userUID && baseTotal > 0 && !cuponAplicado) {
            validarCuponEnServidor(refPend);
          }
        }
      } catch (e) {}
    };

    // Precargar ?ref=CODIGO si existe en sessionStorage
    try {
      const refPend = sessionStorage.getItem('huerta_ref_pendiente');
      const inputCupon = document.getElementById('cupon-input');
      if (refPend && inputCupon && !inputCupon.value) {
        inputCupon.value = refPend;
      }
    } catch (e) {}

    // Lógica de Cupón (validado en servidor con validarCupon)
    document.getElementById('btn-aplicar-cupon')?.addEventListener('click', () => {
      const codigo = document.getElementById('cupon-input')?.value?.trim().toUpperCase() || '';
      validarCuponEnServidor(codigo);
    });

    // Lógica de Crédito Referido v5.7
    const creditConfirmModal = document.getElementById('credit-confirm-modal');
    const creditModalText = document.getElementById('credit-modal-text');
    const btnConfirmCredit = document.getElementById('btn-modal-confirm-credit');
    const btnCancelCredit = document.getElementById('btn-modal-cancel-credit');

    let pendingCreditAmount = 0;

    const formatPesos = (n) => Math.round(n).toLocaleString('es-AR').replace(/[.,]$/, '');

    const finalizeCreditApplication = (amount) => {
      const mensaje = document.getElementById('credit-mensaje');
      creditoAplicado = amount;
      credito_usado = amount;
      mensaje.textContent = `✅ Créditos aplicados: $${formatPesos(creditoAplicado)}`;
      mensaje.className = 'cupon-mensaje exito';
      document.getElementById('btn-aplicar-credito').innerText = 'Remover';
      
      updateSummary();
      updateCreditUI();
      if (creditConfirmModal) creditConfirmModal.style.display = 'none';
    };

    btnConfirmCredit?.addEventListener('click', () => {
        finalizeCreditApplication(pendingCreditAmount);
    });

    btnCancelCredit?.addEventListener('click', () => {
        if (creditConfirmModal) creditConfirmModal.style.display = 'none';
    });

    document.getElementById('btn-aplicar-credito')?.addEventListener('click', () => {
      const mensaje = document.getElementById('credit-mensaje');
      if (!window.userCredits || window.userCredits <= 0) {
        mensaje.textContent = 'No tenés créditos disponibles';
        mensaje.className = 'cupon-mensaje error';
        return;
      }

      if (creditoAplicado > 0) {
        creditoAplicado = 0;
        credito_usado = 0;
        mensaje.textContent = 'Créditos removidos';
        mensaje.className = 'cupon-mensaje';
        document.getElementById('btn-aplicar-credito').innerText = 'Aplicar';
        updateSummary();
        updateCreditUI();
        return;
      }

      // Calcular tope de crédito desde el servidor (por defecto 70% del total post-cupón)
      const subtotalBase = Object.values(cart).reduce((acc, item) => acc + (item.price * item.qty), 0);
      const { subtotalPostCupon } = calcularTotalesCarrito(subtotalBase);
      const topePct = Number(window.userTopeCreditoPct) > 0 ? Number(window.userTopeCreditoPct) : 70;
      const threshold = Math.floor(subtotalPostCupon * topePct / 100);

      if (window.userCredits <= threshold) {
        // El crédito es menor o igual al tope permitido -> se aplica todo
        finalizeCreditApplication(window.userCredits);
      } else {
        // El crédito supera el tope -> mostrar popup de confirmación personalizado
        const aplicarMax = threshold;
        const aPagar = Math.ceil(subtotalPostCupon - aplicarMax);
        const restante = Math.ceil(window.userCredits - aplicarMax);
        
        pendingCreditAmount = aplicarMax;
        if (creditModalText) {
            creditModalText.innerHTML = `Tu crédito cubre más del ${topePct}% de tu compra<br><br>Se aplicarán <strong>$${formatPesos(aplicarMax)}</strong> de crédito<br>Pagarás <strong>$${formatPesos(aPagar)}</strong><br>Te quedarán <strong>$${formatPesos(restante)}</strong> de crédito`;
        }
        if (creditConfirmModal) creditConfirmModal.style.display = 'flex';
      }
    });
});

function normalizarDigitosTel(val) {
    return String(val || '').replace(/\D/g, '');
}

function esNumeroDelNegocio(tel) {
    const d = normalizarDigitosTel(tel);
    if (!d) return false;
    const neg = normalizarDigitosTel(typeof obtenerWhatsappNegocio === 'function' ? obtenerWhatsappNegocio() : '5491178865740');
    if (!neg) return false;
    const negLocal = neg.length >= 10 ? neg.slice(-10) : neg;
    const telLocal = d.length >= 10 ? d.slice(-10) : d;
    return telLocal === negLocal;
}

function loadCustomerData() {
    try {
        const savedData = localStorage.getItem('customer_data');
        if (savedData) {
            const data = JSON.parse(savedData);
            const uidActual = (typeof window !== 'undefined' && window.userUID) ? String(window.userUID) : '';
            const mismoCliente = !data.uid || !uidActual || String(data.uid) === uidActual;
            if (mismoCliente) {
                if (data.fullname && !String(data.fullname).includes('@')) {
                    document.getElementById('fullname').value = data.fullname;
                }
                if (data.email) document.getElementById('email').value = data.email;
                if (data.address) document.getElementById('address').value = data.address;
                if (data.phone && !esNumeroDelNegocio(data.phone)) {
                    const phoneEl = document.getElementById('phone');
                    if (phoneEl) {
                        phoneEl.value = data.phone;
                        phoneEl.readOnly = false;
                        phoneEl.disabled = false;
                    }
                } else if (data.phone && esNumeroDelNegocio(data.phone)) {
                    // Limpiar si quedó guardado accidentalmente el número del negocio
                    const cleaned = { ...data };
                    delete cleaned.phone;
                    localStorage.setItem('customer_data', JSON.stringify(cleaned));
                }
            }
            if (data.deliveryDay) {
                const deliverySelect = document.getElementById('delivery-day');
                if (deliverySelect) {
                    const existe = Array.from(deliverySelect.options).some(o => o.value === data.deliveryDay);
                    if (existe) {
                        deliverySelect.value = data.deliveryDay;
                        sincronizarHorarioEntrega();
                        actualizarTextoEntregaAuto(data.deliveryDay);
                    }
                }
            }

            // Validar si el botón debe habilitarse si ya hay datos y carrito
            updateSummary();
        }
    } catch (e) {
        console.warn('No se pudieron cargar los datos del cliente (posible modo incógnito):', e);
    }
}

function saveCustomerData() {
    try {
        const deliveryDayEl = document.getElementById('delivery-day');
        const deliveryTimeEl = document.getElementById('delivery-time');
        const phoneVal = document.getElementById('phone').value;
        const uidActual = (typeof window !== 'undefined' && window.userUID) ? String(window.userUID) : '';
        const data = {
            uid: uidActual,
            fullname: document.getElementById('fullname').value,
            email: document.getElementById('email').value,
            address: document.getElementById('address').value,
            phone: esNumeroDelNegocio(phoneVal) ? '' : phoneVal,
            deliveryDay: deliveryDayEl ? deliveryDayEl.value : '',
            deliveryTime: deliveryTimeEl ? deliveryTimeEl.value : ''
        };
        localStorage.setItem('customer_data', JSON.stringify(data));
    } catch (e) {
        console.warn('No se pudieron guardar los datos del cliente (posible modo incógnito):', e);
    }
}

function initUI() {
    // Asegurar que al hacer clic en la tarjeta de pago se seleccione el radio (útil en móviles)
    document.querySelectorAll('.payment-option').forEach(option => {
        option.addEventListener('click', function() {
            const radio = this.querySelector('input[type="radio"]');
            if (radio) radio.checked = true;
        });
    });

    const form = document.getElementById('order-form');
    form.addEventListener('submit', handleOrderSubmit);

    // Cart Modal Events
    const cartBtn = document.getElementById('open-cart-btn');
    cartBtn.addEventListener('click', showCartModal);

    // Close modal when clicking background
    window.addEventListener('click', (e) => {
        const cartModal = document.getElementById('cart-modal');
        const comboModal = document.getElementById('combo-modal');
        const successModal = document.getElementById('success-modal');
        const paymentChoiceModal = document.getElementById('payment-choice-modal');

        if (e.target === cartModal) closeCartModal();
        if (e.target === comboModal) closeComboModal();
        if (e.target === successModal) closeModal();
        if (e.target === paymentChoiceModal) cerrarEleccionPago(true);
        if (e.target === document.getElementById('terms-modal')) closeTermsModal();
    });

    // Listener para checkbox obligatorio de términos
    const checkObligatorio = document.getElementById('check-terms-obligatorio');
    const btnFinal = document.getElementById('btn-confirmar-pedido-final');
    
    checkObligatorio?.addEventListener('change', function() {
        if (this.checked) {
            btnFinal.disabled = false;
            btnFinal.classList.remove('btn-disabled');
        } else {
            btnFinal.disabled = true;
            btnFinal.classList.add('btn-disabled');
        }
    });

    btnFinal?.addEventListener('click', confirmarPedidoFinal);

    // Toggle selector manual de entrega
    const btnCambiarEntrega = document.getElementById('btn-cambiar-entrega');
    const manualSelector = document.getElementById('delivery-manual-container');
    if (btnCambiarEntrega && manualSelector) {
        btnCambiarEntrega.addEventListener('click', () => {
            const isHidden = manualSelector.style.display === 'none';
            manualSelector.style.display = isHidden ? 'block' : 'none';
            btnCambiarEntrega.innerHTML = isHidden 
                ? '<ion-icon name="close-circle-outline"></ion-icon> Ocultar selector' 
                : '<ion-icon name="calendar-number-outline"></ion-icon> Programar otro día';
            if (isHidden) {
                const deliverySelect = document.getElementById('delivery-day');
                if (deliverySelect) deliverySelect.focus();
            }
        });
    }

    // Selector de método de pago y banner
    const btnPayOnline = document.getElementById('btn-pay-online');
    const btnPayDelivery = document.getElementById('btn-pay-delivery');
    btnPayOnline?.addEventListener('click', () => seleccionarMetodoPago(METODO_PAGO_ONLINE));
    btnPayDelivery?.addEventListener('click', () => seleccionarMetodoPago(METODO_PAGO_AL_RECIBIR));

    const btnChoiceOnline = document.getElementById('btn-choice-online');
    const btnChoiceDelivery = document.getElementById('btn-choice-delivery');
    btnChoiceOnline?.addEventListener('click', () => seleccionarYContinuar(METODO_PAGO_ONLINE));
    btnChoiceDelivery?.addEventListener('click', () => seleccionarYContinuar(METODO_PAGO_AL_RECIBIR));

    actualizarBannerPagoElegido();
}

function showCartModal() {
    if (estaTiendaBloqueada()) return;
    const modal = document.getElementById('cart-modal');
    updateCartModalContent();
    modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
}

function closeCartModal() {
    const modal = document.getElementById('cart-modal');
    modal.style.display = 'none';
    document.body.style.overflow = 'auto';
}

function quitarDelCarrito(id) {
    if (estaTiendaBloqueada()) return;
    if (cart[id]) {
        delete cart[id];
        renderOffersRow();
        renderCustomProducts();
        updateSummary();
        updateCartModalContent();
    }
}

function sufijoPrecioUnidad(unit) {
    const u = String(unit || '').toLowerCase().trim();
    if (!u || u === 'unidad' || u === 'un' || u === 'u' || u === 'unidad_al_peso') return ' c/u';
    if (u === 'kg' || u === 'kilo' || u.includes('kg')) return ' / kg';
    if (u.includes('atado')) return ' / atado';
    if (u.includes('maple')) return ' / maple';
    if (u.includes('bandeja')) return ' / bandeja';
    if (u.includes('cabeza')) return ' / cabeza';
    return ` / ${String(unit).trim()}`;
}

function esUnidadAlPeso(item) {
    if (!item || item.type === 'combo') return false;
    return String(item.unit || item.unidad || '').toLowerCase().trim() === 'unidad_al_peso';
}

function esProductoPorKg(item) {
    if (!item || item.type === 'combo') return false;
    const u = String(item.unit || item.unidad || 'kg').toLowerCase().trim();
    if (u === 'unidad_al_peso') return false;
    return u.includes('kg') || u.includes('kilo');
}

function formatearCantidadConUnidad(qty, item) {
    const n = Number(qty) || 0;
    const u = String(item?.unit || item?.unidad || 'kg').toLowerCase().trim();
    const cat = String(item?.categoria || item?.seccion || '').toLowerCase().trim();
    const esUnidPeso = u === 'unidad_al_peso';
    const esKg = !esUnidPeso && (u.includes('kg') || u.includes('kilo'));
    const esBandeja = u.includes('bandeja');
    const esCabeza = u.includes('cabeza');
    const esAtado = u.includes('atado');
    const esMaple = u.includes('maple');
    const esMarket = cat === 'market';
    const qtyStr = String(n).replace('.', ',');

    if (esUnidPeso) {
        const pesoU = Number(item?.peso_aprox_kg) || 0;
        if (pesoU > 0) {
            const totalKg = Math.round(n * pesoU * 100) / 100;
            return `${qtyStr} u. (aprox. ${String(totalKg).replace('.', ',')} kg)`;
        }
        return `${qtyStr} u.`;
    }
    if (esKg) {
        return `${qtyStr} kg`;
    }
    if (esBandeja) {
        return n === 1 ? '1 bandeja' : `${qtyStr} bandejas`;
    }
    if (esCabeza) {
        return n === 1 ? '1 cabeza' : `${qtyStr} cabezas`;
    }
    if (esAtado) {
        return n === 1 ? '1 atado' : `${qtyStr} atados`;
    }
    if (esMaple) {
        return n === 1 ? '1 maple' : `${qtyStr} maples`;
    }
    if (!esMarket && (u === 'unidad' || u === 'u' || u === '')) {
        return `${qtyStr} u`;
    }
    return qtyStr;
}

function carritoTienePorKg(cartObj) {
    return Object.values(cartObj || {}).some(i => esProductoPorKg(i) || esUnidadAlPeso(i));
}

function updateCartModalContent() {
    const modalItems = document.getElementById('cart-modal-items');
    const modalSubtotal = document.getElementById('cart-modal-subtotal-val');
    const modalShipping = document.getElementById('cart-modal-shipping-val');
    const modalTotal = document.getElementById('cart-modal-total-val');
    const minText = document.getElementById('cart-modal-min-text');
    const minFill = document.getElementById('cart-modal-min-fill');
    const freeText = document.getElementById('cart-modal-free-text');
    const freeFill = document.getElementById('cart-modal-free-fill');
    const checkoutBtn = document.getElementById('btn-cart-checkout');

    let total = 0;
    let html = '';

    const cartEntries = Object.values(cart);

    if (cartEntries.length === 0) {
        html = '<p class="cart-full-empty-msg">Tu carrito todavía está vacío.</p>';
    } else {
        cartEntries.forEach(item => {
            let itemPrice = item.price;
            let subtotal = 0;
            if (item.unit === 'g') {
                subtotal = (itemPrice / 1000) * item.qty;
            } else {
                subtotal = itemPrice * item.qty;
            }
            total += subtotal;

            const unitLower = (item.unit || 'kg').toLowerCase();
            const precioSuffix = sufijoPrecioUnidad(item.unit || item.unidad || 'kg');
            const qtyDisp = formatearCantidadConUnidad(item.qty, item);
            const esKgItem = esProductoPorKg(item);
            const minusLabel = esKgItem ? 'Quitar ½ kg' : 'Quitar uno';
            const plusLabel = esKgItem ? 'Sumar ½ kg' : 'Sumar uno';
            const { emoji, bg } = emojiYColorProducto(item);
            const mediaHtml = item.foto
                ? `<img src="${item.foto}" alt="${item.name}" width="72" height="72" loading="lazy" decoding="async" referrerpolicy="no-referrer" class="cart-full-item-img" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
                   <div class="cart-full-item-emoji" style="display:none; background:${bg};"><span>${emoji}</span></div>`
                : `<div class="cart-full-item-emoji" style="background:${bg};"><span>${emoji}</span></div>`;

            const onMinus = item.type === 'combo'
                ? `updateComboQty('${item.id}', -1)`
                : `updateCustomQty('${item.id}', -1, '${item.categoria || 'verduras'}')`;
            const onPlus = item.type === 'combo'
                ? `updateComboQty('${item.id}', 1)`
                : `updateCustomQty('${item.id}', 1, '${item.categoria || 'verduras'}')`;

            const prodRef = (item.type !== 'combo' ? buscarProductoCatalogo(item.id, 'custom') : null) || item;
            const enTope = item.type !== 'combo' && llegoAlTopeStock(prodRef, item.qty);
            const plusDisabledAttr = enTope ? 'disabled aria-disabled="true"' : '';
            const maxLabelHtml = enTope ? '<small class="stock-max-label">Máx. disponible</small>' : '';

            const esComboModal = item.type === 'combo' || Boolean(item.es_combo);
            const incluyeModal = esComboModal ? (formatearProductosCombo(item.productos) || (Array.isArray(item.items) ? item.items.join(' · ') : '')) : '';
            const detailsModalHtml = (esComboModal && incluyeModal) ? `<details class="cart-combo-details"><summary>Ver qué incluye</summary><p>${incluyeModal}</p></details>` : '';

            html += `
                <div class="cart-full-item-row">
                    <div class="cart-full-item-media">${mediaHtml}</div>
                    <div class="cart-full-item-main">
                        <div class="cart-full-item-info">
                            <strong class="cart-full-item-name">${item.name}</strong>
                            <span class="cart-full-item-unit">$${Math.floor(item.price).toLocaleString('es-AR')}${esComboModal ? ' c/u' : precioSuffix}</span>
                            ${detailsModalHtml}
                        </div>
                        <div class="cart-full-item-actions">
                            <div class="cart-full-item-ctrl-wrap">
                                <div class="market-qty-pill">
                                    <button type="button" class="market-qty-btn" onclick="${onMinus}" aria-label="${minusLabel}" title="${minusLabel}">−</button>
                                    <span class="market-qty-val">${esComboModal ? item.qty : qtyDisp}</span>
                                    <button type="button" class="market-qty-btn ${enTope ? 'is-disabled' : ''}" onclick="${onPlus}" ${plusDisabledAttr} aria-label="${plusLabel}" title="${plusLabel}">+</button>
                                </div>
                                ${maxLabelHtml}
                            </div>
                            <div class="cart-full-item-right">
                                <strong class="cart-full-item-sub">${(esProductoPorKg(item) || esUnidadAlPeso(item)) ? '≈ ' : ''}$${Math.floor(subtotal).toLocaleString('es-AR')}</strong>
                                <button type="button" class="cart-full-remove-btn" onclick="quitarDelCarrito('${item.id}')" aria-label="Quitar ${item.name}" title="Quitar">
                                    <ion-icon name="trash-outline"></ion-icon>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        });
    }

    const { subtotalNeto, esRetiro, envioBonificado, costoEnvio, totalFinal } = calcularTotalesCarrito(total);
    const modalShippingRow = document.getElementById('cart-modal-shipping-row');
    const modalShippingLabel = document.getElementById('cart-modal-shipping-label');
    if (modalItems) modalItems.innerHTML = html;
    if (modalSubtotal) modalSubtotal.textContent = `$${Math.floor(total).toLocaleString('es-AR')}`;
    if (modalShippingRow) modalShippingRow.style.display = esRetiro ? 'none' : '';
    if (modalShipping && !esRetiro) {
        if (envioBonificado) {
            if (modalShippingLabel) modalShippingLabel.textContent = 'Envío a domicilio — Bonificado';
            modalShipping.innerHTML = `<del class="shipping-old-price">$${costoEnvioConfig.toLocaleString('es-AR')}</del> <strong class="shipping-free-green">$0</strong>`;
            modalShipping.classList.add('shipping-free-green');
        } else {
            if (modalShippingLabel) modalShippingLabel.textContent = 'Envío a domicilio';
            modalShipping.textContent = `$${costoEnvioConfig.toLocaleString('es-AR')}`;
            modalShipping.classList.remove('shipping-free-green');
        }
    }
    if (modalTotal) modalTotal.innerText = `$${Math.floor(totalFinal).toLocaleString('es-AR')}`;
    const modalTotalLabel = document.getElementById('cart-modal-total-label');
    if (modalTotalLabel) modalTotalLabel.textContent = carritoTienePorKg(cart) ? 'Total estimado' : 'Total';

    const pctMin = Math.min(100, Math.round((total / MIN_PURCHASE) * 100));
    if (minFill) minFill.style.width = `${pctMin}%`;
    if (minText) {
        minText.textContent = total >= MIN_PURCHASE
            ? `Mínimo alcanzado ($${MIN_PURCHASE.toLocaleString('es-AR')}) ✓`
            : `Te faltan $${Math.ceil(MIN_PURCHASE - total).toLocaleString('es-AR')} para el mínimo`;
    }

    const avisoEnvioModal = evaluarAvisoEnvioBonificado(subtotalNeto, esRetiro);
    const freeWrap = (freeText && typeof freeText.closest === 'function') ? freeText.closest('.progress-line') : null;
    if (freeWrap) freeWrap.style.display = avisoEnvioModal.visible ? '' : 'none';
    if (freeFill) freeFill.style.width = `${avisoEnvioModal.pct}%`;
    if (freeText) {
        if (avisoEnvioModal.bonificado) {
            freeText.innerHTML = `<strong class="shipping-free-green">${avisoEnvioModal.texto}</strong>`;
        } else {
            freeText.textContent = avisoEnvioModal.texto;
        }
    }

    if (checkoutBtn) {
        checkoutBtn.disabled = cartEntries.length === 0 || total < MIN_PURCHASE;
    }
}

function switchCategory(cat) {
    if (cat === 'extras') cat = 'market';
    activeCategory = cat;
    // Update tabs UI
    document.querySelectorAll('.tab-btn').forEach(btn => {
        const onClick = btn.getAttribute('onclick') || '';
        btn.classList.toggle('active', onClick.includes(cat) || (cat === 'market' && onClick.includes('extras')));
    });

    // Controlar visibilidad del selector de subcategorías de Market
    const marketSubtabs = document.getElementById('market-subtabs');
    if (marketSubtabs) {
        marketSubtabs.style.display = (cat === 'market') ? 'flex' : 'none';
    }

    // Al entrar a Market, mostrar 'Todos' por defecto
    if (cat === 'market') {
        activeMarketSubcategory = 'Todos';
        document.querySelectorAll('.subtab-btn').forEach(btn => {
            btn.classList.toggle('active', btn.getAttribute('data-subcat') === 'Todos');
        });
    }

    renderCustomProducts();
}

function switchMarketSubcategory(subcat) {
    activeMarketSubcategory = subcat;
    document.querySelectorAll('.subtab-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-subcat') === subcat);
    });
    renderCustomProducts();
}

function renderCardCombo(combo) {
    const qty = cart[combo.id]?.qty || 0;
    const mediaHtml = combo.foto
        ? `<img src="${combo.foto}" alt="${combo.name}" width="400" height="300" loading="lazy" decoding="async" referrerpolicy="no-referrer" class="market-card-img combo-web-img" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
           <div class="market-card-placeholder market-card-placeholder--emoji" style="display:none; background:#eaf7ee;"><span class="product-emoji-fallback" role="img" aria-label="${combo.name}">🧺</span></div>`
        : `<div class="market-card-placeholder market-card-placeholder--emoji" style="background:#eaf7ee;"><span class="product-emoji-fallback" role="img" aria-label="${combo.name}">🧺</span></div>`;

    const incluyeTxt = formatearProductosCombo(combo.productos) || (Array.isArray(combo.items) ? combo.items.join(' · ') : '');
    const incluyeHtml = incluyeTxt
        ? `<p class="combo-web-incluye"><strong>Incluye:</strong> ${incluyeTxt}</p>`
        : (combo.desc ? `<p class="combo-web-incluye">${combo.desc}</p>` : '');
    const reemplazosHtml = combo.con_reemplazos
        ? `<p class="combo-web-reemplazos">Puede incluir reemplazos de igual o mayor valor</p>`
        : '';

    const controlHtml = qty > 0
        ? `<div class="market-qty-pill">
                <button type="button" class="market-qty-btn" onclick="updateComboQty('${combo.id}', -1)" aria-label="Quitar ${combo.name}">−</button>
                <span class="market-qty-val">${qty}</span>
                <button type="button" class="market-qty-btn" onclick="updateComboQty('${combo.id}', 1)" aria-label="Sumar ${combo.name}">+</button>
           </div>`
        : `<button type="button" class="market-add-btn" onclick="updateComboQty('${combo.id}', 1)" aria-label="Agregar ${combo.name}">+ Agregar</button>`;

    return `
        <article class="market-product-card combo-web-card" data-combo-id="${combo.combo_id}">
            <div class="market-card-media combo-web-media">
                ${mediaHtml}
                <span class="combo-web-badge">🧺 Combo</span>
            </div>
            <div class="market-card-body">
                <h4 class="market-card-title">${combo.name}</h4>
                ${incluyeHtml}
                ${reemplazosHtml}
                <div class="market-card-footer">
                    <div class="market-card-price">
                        <div class="market-card-price-main">
                            <strong class="market-card-price-new">$${Math.floor(combo.price).toLocaleString('es-AR')}</strong>
                        </div>
                    </div>
                    <div class="market-card-action">
                        ${controlHtml}
                    </div>
                </div>
            </div>
        </article>
    `;
}

function renderCombos() {
    const homeSec = document.getElementById('home-combos-section');
    const homeGrid = document.getElementById('home-combos-grid');
    const combosDisponibles = (PRODUCTS.combos || []).filter(c => c && c.disponible !== false && c.price > 0);

    if (homeSec && homeGrid) {
        if (combosDisponibles.length === 0) {
            homeSec.style.display = 'none';
            homeGrid.innerHTML = '';
        } else {
            homeSec.style.display = 'block';
            homeGrid.innerHTML = combosDisponibles.map(renderCardCombo).join('');
        }
    }

    const combosContainer = document.getElementById('combos-container');
    if (combosContainer) {
        combosContainer.innerHTML = combosDisponibles.map(renderCardCombo).join('');
    }
}

const SECCIONES_PRINCIPALES = [
    { id: 'frutas', label: 'Frutas', icon: 'nutrition-outline', foto: 'img/categorias/frutas.webp' },
    { id: 'verduras', label: 'Verduras', icon: 'leaf-outline', foto: 'img/categorias/verduras.webp' },
    { id: 'huevos', label: 'Huevos', icon: 'egg-outline', foto: 'img/categorias/huevos.webp' },
    { id: 'market', label: 'Market', icon: 'storefront-outline', foto: 'img/categorias/market.webp' }
];

function obtenerSeccionesPrincipales() {
    return SECCIONES_PRINCIPALES.map(sec => ({
        ...sec,
        items: PRODUCTS.individual[sec.id] || []
    }));
}

function obtenerTodosLosProductos() {
    return [
        ...(PRODUCTS.individual.frutas || []),
        ...(PRODUCTS.individual.verduras || []),
        ...(PRODUCTS.individual.huevos || []),
        ...(PRODUCTS.individual.market || [])
    ];
}

function obtenerFamiliasDinamicas() {
    // Las familias/subcategorías se usan SOLO dentro de Market
    const marketItems = PRODUCTS.individual.market || [];
    const mapa = new Map();

    // Respetar orden de subcategorias si viene del dashboard, y sumar dinámicamente cualquier otra con productos
    subcategoriasDashboard.forEach(sub => {
        const key = normalizarTextoCatalogo(sub);
        if (key && !mapa.has(key)) {
            mapa.set(key, { id: sub, label: sub, categoria: 'market', items: [], foto: '' });
        }
    });

    marketItems.forEach(p => {
        const fam = p.familia || 'Almacén';
        const key = normalizarTextoCatalogo(fam);
        if (!mapa.has(key)) {
            mapa.set(key, { id: fam, label: fam, categoria: 'market', items: [], foto: '' });
        }
        const entry = mapa.get(key);
        entry.items.push(p);
        if (!entry.foto && p.foto) entry.foto = p.foto;
    });

    return Array.from(mapa.values()).filter(f => f.items.some(p => !productoSinStock(p) && p.price > 0));
}

function toggleSidebarMobile() {
    const sidebar = document.getElementById('sidebar-menu');
    const overlay = document.getElementById('sidebar-overlay');
    if (!sidebar) return;
    const isOpen = sidebar.classList.toggle('open');
    if (overlay) overlay.classList.toggle('open', isOpen);
}

function closeSidebarMobile() {
    const sidebar = document.getElementById('sidebar-menu');
    const overlay = document.getElementById('sidebar-overlay');
    if (sidebar) sidebar.classList.remove('open');
    if (overlay) overlay.classList.remove('open');
}

function volverAInicio() {
    activeView = 'home';
    activeSection = 'Todas';
    activeFamily = 'Todas';
    const appShell = document.getElementById('app-shell');
    const homeView = document.getElementById('home-view');
    const catView = document.getElementById('personalizado');
    const checkoutView = document.getElementById('formulario');
    if (appShell) appShell.style.display = '';
    if (homeView) homeView.style.display = '';
    if (catView) catView.style.display = 'none';
    if (checkoutView) checkoutView.style.display = 'none';
    setCheckoutOpen(false);
    closeSidebarMobile();
    renderSidebarDynamic();
    renderCombos();
    renderCategoryCards();
    renderOffersRow();
    updateSummary();
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function mostrarVistaCategoria(fam, limpiarBusqueda = true, sec = null) {
    activeView = 'category';
    if (sec !== null) {
        activeSection = sec || 'Todas';
    } else if (!fam || fam === 'Todas') {
        activeSection = 'Todas';
    } else {
        const norm = normalizarTextoCatalogo(fam);
        if (norm === 'combos') {
            activeSection = 'combos';
            fam = 'Todas';
        } else if (norm === 'frutas' || norm === 'verduras' || norm === 'huevos' || norm === 'market') {
            activeSection = norm;
            fam = 'Todas';
        } else {
            activeSection = 'market';
        }
    }
    activeFamily = fam || 'Todas';
    if (limpiarBusqueda) {
        catalogSearchTerm = '';
        const searchInput = document.getElementById('catalog-search-input');
        const searchClear = document.getElementById('catalog-search-clear');
        if (searchInput) searchInput.value = '';
        if (searchClear) searchClear.style.display = 'none';
    }
    const appShell = document.getElementById('app-shell');
    const homeView = document.getElementById('home-view');
    const catView = document.getElementById('personalizado');
    const checkoutView = document.getElementById('formulario');
    if (appShell) appShell.style.display = '';
    if (homeView) homeView.style.display = 'none';
    if (catView) catView.style.display = '';
    if (checkoutView) checkoutView.style.display = 'none';
    setCheckoutOpen(false);
    closeSidebarMobile();
    renderSidebarDynamic();
    renderFamilyChips();
    renderOffersRow();
    renderCustomProducts();
    updateSummary();
}

function entrarSeccion(secId) {
    mostrarVistaCategoria('Todas', true, secId || 'Todas');
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function entrarCategoria(fam) {
    const norm = normalizarTextoCatalogo(fam);
    if (norm === 'combos' || norm === 'frutas' || norm === 'verduras' || norm === 'huevos' || norm === 'market') {
        entrarSeccion(norm);
        return;
    }
    mostrarVistaCategoria(fam, true, fam && fam !== 'Todas' ? 'market' : 'Todas');
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function setCheckoutOpen(activar) {
    const activo = Boolean(activar);
    if (document.body && document.body.classList) {
        document.body.classList.toggle('is-checkout-open', activo);
    }
    if (activo) {
        const pwaBanner = document.getElementById('pwa-banner');
        if (pwaBanner && pwaBanner.classList) pwaBanner.classList.remove('pwa-visible');
        const notesEl = document.getElementById('notes');
        if (notesEl && notesEl.addEventListener && !notesEl.dataset?.v2Autogrow) {
            if (notesEl.dataset) notesEl.dataset.v2Autogrow = '1';
            notesEl.addEventListener('input', () => {
                if (!document.body?.classList?.contains('is-checkout-open')) return;
                notesEl.style.height = 'auto';
                notesEl.style.height = `${Math.min(110, Math.max(28, notesEl.scrollHeight))}px`;
            });
        }
    }
}

function aplicarFaltantesEnCarrito(faltantes) {
    const lista = Array.isArray(faltantes) ? faltantes : [];
    const lineas = [];
    const quitados = [];
    const ajustados = [];

    lista.forEach((f) => {
        if (!f) return;
        const nomNorm = normalizarTextoCatalogo(f.producto || f.nombre || '');
        const eanF = String(f.codigo_ean || f.ean || '').trim();
        const idF = String(f.id || '').trim();

        const key = Object.keys(cart).find((k) => {
            const it = cart[k];
            if (!it) return false;
            if (idF && (k === idF || String(it.rawId || '') === idF || String(it.combo_id || '') === idF)) return true;
            if (eanF && String(it.codigo_ean || '') === eanF) return true;
            const n1 = normalizarTextoCatalogo(it.name || '');
            const n2 = normalizarTextoCatalogo(it.rawName || '');
            return nomNorm && (n1 === nomNorm || n2 === nomNorm);
        });
        if (!key || !cart[key]) return;

        const item = cart[key];
        const dispRaw = (f.disponible !== undefined && f.disponible !== null && !isNaN(Number(f.disponible)))
            ? Math.max(0, Number(f.disponible))
            : 0;
        const esKg = esProductoPorKg(item);
        const maxAdj = esKg ? (Math.floor((dispRaw + 1e-9) * 2) / 2) : Math.floor(dispRaw + 1e-9);
        const minQty = item.min || (esKg ? 0.5 : 1);

        if (maxAdj <= 0 || maxAdj < minQty - 1e-9) {
            lineas.push({ tipo: 'quitado', texto: `Sin stock: ${item.name} (se quitó)` });
            quitados.push(item.name);
            delete cart[key];
        } else {
            item.qty = maxAdj;
            item.disponible = dispRaw;
            const cantTxt = esUnidadAlPeso(item)
                ? `${maxAdj} u.`
                : formatearCantidadConUnidad(maxAdj, item);
            lineas.push({ tipo: 'ajustado', texto: `${item.name}: quedan ${cantTxt} (se ajustó)` });
            ajustados.push(item.name);
        }
    });

    guardarCarritoPersistente();
    if (typeof updateSummary === 'function') updateSummary();

    const subtotalNuevo = Object.values(cart).reduce((acc, it) => acc + ((Number(it.price) || 0) * (Number(it.qty) || 0)), 0);
    const { totalFinal } = calcularTotalesCarrito(subtotalNuevo);
    const carritoVacio = Object.keys(cart).length === 0;
    const bajoMinimo = !carritoVacio && subtotalNuevo < MIN_PURCHASE;
    const faltaMinimo = bajoMinimo ? Math.ceil(MIN_PURCHASE - subtotalNuevo) : 0;

    return { lineas, quitados, ajustados, subtotalNuevo, totalNuevo: totalFinal, bajoMinimo, faltaMinimo, carritoVacio };
}

function mostrarModalAjusteStock(resultado) {
    const modal = document.getElementById('stock-adjust-modal');
    if (!modal) {
        const msgFallback = (resultado?.lineas || []).map(l => l.texto).join('\n') || 'Algunos productos cambiaron su disponibilidad.';
        alert(msgFallback);
        return;
    }
    const listEl = document.getElementById('stock-adjust-list');
    const summaryEl = document.getElementById('stock-adjust-summary');
    const minWarnEl = document.getElementById('stock-adjust-min-warning');
    const btnContinuar = document.getElementById('stock-adjust-continue-btn');

    if (listEl) {
        listEl.innerHTML = (resultado.lineas || []).map(l =>
            `<li class="stock-adjust-item stock-adjust-item--${l.tipo}">${l.texto}</li>`
        ).join('');
    }
    if (summaryEl) {
        if (resultado.carritoVacio) {
            summaryEl.textContent = 'Tu carrito quedó vacío.';
        } else {
            const lbl = carritoTienePorKg(cart) ? 'Nuevo total estimado' : 'Nuevo total';
            summaryEl.textContent = `${lbl}: $${Math.round(resultado.totalNuevo).toLocaleString('es-AR')}`;
        }
    }
    if (minWarnEl) {
        if (resultado.bajoMinimo) {
            minWarnEl.textContent = `Con el ajuste tu pedido quedó por debajo del mínimo ($${MIN_PURCHASE.toLocaleString('es-AR')}). Te faltan $${resultado.faltaMinimo.toLocaleString('es-AR')}. Volvé a la tienda para sumar algo más.`;
            minWarnEl.style.display = 'block';
        } else {
            minWarnEl.style.display = 'none';
        }
    }
    if (btnContinuar) {
        const bloquear = resultado.carritoVacio || resultado.bajoMinimo;
        btnContinuar.disabled = bloquear;
        btnContinuar.style.display = bloquear ? 'none' : 'inline-flex';
    }
    modal.style.display = 'flex';
}

let _accionContinuarAjusteModal = null;

function mostrarConfirmacionTotalServidor(totalMostrado, totalServidor, onConfirm) {
    const modal = document.getElementById('stock-adjust-modal');
    if (!modal) {
        const msg = `El total confirmado por el servidor es $${Math.round(totalServidor).toLocaleString('es-AR')} (antes $${Math.round(totalMostrado).toLocaleString('es-AR')}). ¿Querés continuar con el pago?`;
        if (typeof confirm === 'function' ? confirm(msg) : true) {
            if (typeof onConfirm === 'function') onConfirm();
        }
        return;
    }
    const titleEl = document.getElementById('stock-adjust-title');
    const listEl = document.getElementById('stock-adjust-list');
    const summaryEl = document.getElementById('stock-adjust-summary');
    const minWarnEl = document.getElementById('stock-adjust-min-warning');
    const btnContinuar = document.getElementById('stock-adjust-continue-btn');

    if (titleEl) titleEl.textContent = 'Confirmá el total antes de pagar';
    if (listEl) {
        listEl.innerHTML = `<li class="stock-adjust-item stock-adjust-item--ajustado">El total calculado por el servidor es <strong>$${Math.round(totalServidor).toLocaleString('es-AR')}</strong> (antes $${Math.round(totalMostrado).toLocaleString('es-AR')}).</li>`;
    }
    if (summaryEl) summaryEl.textContent = `Total final a pagar: $${Math.round(totalServidor).toLocaleString('es-AR')}`;
    if (minWarnEl) minWarnEl.style.display = 'none';
    if (btnContinuar) {
        btnContinuar.disabled = false;
        btnContinuar.style.display = 'inline-flex';
        btnContinuar.textContent = `Confirmar y pagar $${Math.round(totalServidor).toLocaleString('es-AR')}`;
    }
    _accionContinuarAjusteModal = typeof onConfirm === 'function' ? onConfirm : null;
    modal.style.display = 'flex';
}

window.cerrarModalAjusteStock = function() {
    const modal = document.getElementById('stock-adjust-modal');
    if (modal) modal.style.display = 'none';
    const cb = _accionContinuarAjusteModal;
    _accionContinuarAjusteModal = null;
    const titleEl = document.getElementById('stock-adjust-title');
    const btnContinuar = document.getElementById('stock-adjust-continue-btn');
    if (titleEl) titleEl.textContent = 'Actualizamos tu pedido por stock';
    if (btnContinuar) btnContinuar.textContent = 'Continuar con el pedido';
    if (typeof cb === 'function') cb();
};

// ==================== MIS PEDIDOS Y REPETIR PEDIDO (v180) ====================
window.misPedidosCache = null;
let pedidoPendienteRepetir = null;

function normalizarEstadoPedidoCliente(estRaw) {
    const s = normalizarTextoCatalogo(estRaw || '');
    if (!s || s.includes('pendiente') || s.includes('nuevo') || s.includes('confirmado') || s.includes('prepar')) {
        return { label: 'Pendiente', cls: 'pendiente' };
    }
    if (s.includes('camino') || s.includes('enviad') || s.includes('reparto')) {
        return { label: 'En camino', cls: 'en-camino' };
    }
    if (s.includes('entregad') || s.includes('completad')) {
        return { label: 'Entregado', cls: 'entregado' };
    }
    if (s.includes('cancel') || s.includes('rechaz')) {
        return { label: 'Cancelado', cls: 'cancelado' };
    }
    const raw = String(estRaw || '').trim();
    return { label: raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : 'Pendiente', cls: 'pendiente' };
}

function formatearFechaPedido(isoStr) {
    try {
        const d = new Date(isoStr);
        if (isNaN(d.getTime())) return String(isoStr || '').slice(0, 10);
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const yyyy = d.getFullYear();
        return `${dd}/${mm}/${yyyy}`;
    } catch (e) {
        return String(isoStr || '').slice(0, 10);
    }
}

function renderizarMisPedidos(pedidos) {
    const cont = document.getElementById('mis-pedidos-container');
    if (!cont) return;

    if (!Array.isArray(pedidos) || pedidos.length === 0) {
        cont.innerHTML = '<p class="history-empty">Todavía no hiciste pedidos</p>';
        return;
    }

    cont.innerHTML = pedidos.slice(0, 20).map((ped, idx) => {
        const est = normalizarEstadoPedidoCliente(ped.estado);
        const fechaTxt = formatearFechaPedido(ped.fecha);
        const totalTxt = `$${Math.round(Number(ped.total) || 0).toLocaleString('es-AR')}`;
        const esRetiroPed = String(ped.modo_entrega || ped.tipo_entrega || '').toLowerCase().includes('retiro');
        const envioBonifPed = !esRetiroPed && (ped.envio_bonificado === true || (ped.costo_envio !== undefined && ped.costo_envio !== null && Number(ped.costo_envio) === 0));
        const envioBadgeHtml = envioBonifPed ? '<span class="shipping-free-green" style="font-size:0.75rem;font-weight:700;">Envío bonificado</span>' : '';
        const items = Array.isArray(ped.items) ? ped.items : [];
        const tieneItems = items.length > 0;
        const resumenTxt = String(ped.resumen_texto || '').trim();

        let detalleHtml = '';
        if (tieneItems) {
            const listaHtml = items.map(it => {
                const isCombo = Boolean(it.es_combo || it.combo_id);
                const cantTxt = isCombo ? `${it.cantidad || 1} ` : `${formatearCantidadConUnidad(it.cantidad || 1, { unit: it.unidad || 'unidad', categoria: '' })} `;
                return `<li>${cantTxt}${String(it.nombre || 'Producto')}</li>`;
            }).join('');
            detalleHtml = `<details class="pedido-hist-details"><summary>Ver productos (${items.length})</summary><ul>${listaHtml}</ul></details>`;
        } else if (resumenTxt) {
            detalleHtml = `<details class="pedido-hist-details"><summary>Ver detalle</summary><p class="pedido-hist-resumen">${resumenTxt}</p></details>`;
        }

        const btnRepetir = tieneItems
            ? `<button type="button" class="btn-repetir-pedido" onclick="window.repetirPedido(${idx})">Repetir pedido</button>`
            : '';

        return `
            <article class="pedido-hist-card">
                <div class="pedido-hist-top">
                    <strong class="pedido-hist-num">#${String(ped.numero_pedido || '')}</strong>
                    <span class="pedido-hist-estado pedido-hist-estado--${est.cls}">${est.label}</span>
                </div>
                <div class="pedido-hist-meta">
                    <span>${fechaTxt}</span>
                    <strong>${totalTxt}</strong>
                </div>
                ${envioBadgeHtml}
                ${detalleHtml}
                ${btnRepetir}
            </article>
        `;
    }).join('');
}

window.cargarMisPedidosUI = async function(force = false) {
    const cont = document.getElementById('mis-pedidos-container');
    if (!cont) return;
    if (!force && Array.isArray(window.misPedidosCache)) {
        renderizarMisPedidos(window.misPedidosCache);
        return;
    }
    cont.innerHTML = '<p class="history-empty">Cargando tus pedidos…</p>';

    const esErrSes = (t) => /(sesi[oó]n|token|autentic|expirad|inv[aá]lid)/i.test(String(t || ''));
    const mostrarPedirLogin = () => {
        cont.innerHTML = `
            <div class="mis-pedidos-error">
                <p>Tu sesión venció. Volvé a iniciar sesión para ver tus pedidos.</p>
                <button type="button" class="btn-repetir-pedido" onclick="if(window.solicitarLoginGoogle) window.solicitarLoginGoogle('Ingresá con Google para ver tus pedidos');">Iniciar sesión</button>
            </div>`;
    };

    try {
        let token = (typeof window.obtenerIdTokenWeb === 'function') ? await window.obtenerIdTokenWeb(false) : '';
        if (!token) {
            mostrarPedirLogin();
            return;
        }
        const pedir = async (tok) => {
            const resp = await fetch(APPS_SCRIPT_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain' },
                body: JSON.stringify({ accion: 'getMisPedidos', id_token: tok })
            });
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            return await resp.json();
        };

        let data = await pedir(token);
        if ((!data || !data.ok) && esErrSes(data?.error) && typeof window.obtenerIdTokenWeb === 'function') {
            const tok2 = await window.obtenerIdTokenWeb(true);
            if (tok2) data = await pedir(tok2);
        }
        if (!data || !data.ok) {
            if (esErrSes(data?.error)) {
                mostrarPedirLogin();
                return;
            }
            throw new Error((data && data.error) || 'No pudimos cargar tus pedidos');
        }
        window.misPedidosCache = Array.isArray(data.pedidos) ? data.pedidos : [];
        renderizarMisPedidos(window.misPedidosCache);
    } catch (e) {
        cont.innerHTML = `
            <div class="mis-pedidos-error">
                <p>No pudimos cargar tus pedidos en este momento.</p>
                <button type="button" class="btn-repetir-pedido" onclick="window.cargarMisPedidosUI(true)">Reintentar</button>
            </div>`;
    }
};

function buscarProductoHoyParaRepetir(it, catalogoHoy) {
    const ean = String(it.codigo_ean || '').trim();
    const idIt = String(it.id || '').trim();
    const nomNorm = normalizarTextoCatalogo(it.nombre || '');
    if (ean) {
        const porEan = catalogoHoy.find(p => String(p.codigo_ean || '').trim() === ean);
        if (porEan) return porEan;
    }
    if (idIt) {
        const porId = catalogoHoy.find(p => String(p.rawId || '').trim() === idIt || p.id === idIt);
        if (porId) return porId;
    }
    if (nomNorm) {
        return catalogoHoy.find(p => normalizarTextoCatalogo(p.rawName || p.name || '') === nomNorm) || null;
    }
    return null;
}

function procesarRepeticionPedido(items, modo = 'sumar', catalogoOverride = null) {
    const catalogoHoy = Array.isArray(catalogoOverride) ? catalogoOverride : obtenerTodosLosProductos();
    if (modo === 'reemplazar') {
        Object.keys(cart).forEach(k => delete cart[k]);
    }
    const avisos = [];
    let agregados = 0;

    (Array.isArray(items) ? items : []).forEach((it) => {
        const nomLabel = String(it?.nombre || 'Producto').trim();
        if (it?.es_combo || it?.combo_id) {
            avisos.push(`${nomLabel}: combo ya no disponible`);
            return;
        }
        const prod = buscarProductoHoyParaRepetir(it, catalogoHoy);
        if (!prod || !(Number(prod.price) > 0)) {
            avisos.push(`${nomLabel}: no disponible`);
            return;
        }
        if (productoSinStock(prod)) {
            avisos.push(`${prod.name || nomLabel}: sin stock`);
            return;
        }

        const esKg = esProductoPorKg(prod);
        const step = Number(prod.step) || (esKg ? 0.5 : 1);
        const minQ = Number(prod.min) || (esKg ? 0.5 : 1);
        const pedidaRaw = Math.max(minQ, Number(it.cantidad) || minQ);
        const pedida = esKg ? Math.max(minQ, Math.floor((pedidaRaw + 1e-9) / step) * step) : Math.max(minQ, Math.round(pedidaRaw));
        const actual = cart[prod.id]?.qty || 0;
        let deseada = modo === 'sumar' ? Math.round((actual + pedida) * 100) / 100 : pedida;
        const maxDisp = calcularMaximoDisponible(prod);
        let finalQty = deseada;
        if (maxDisp !== null && finalQty > maxDisp + 1e-9) {
            finalQty = maxDisp;
        }
        if (finalQty < minQ - 1e-9) {
            avisos.push(`${prod.name || nomLabel}: sin stock`);
            return;
        }
        const cantAgregada = modo === 'sumar' ? Math.round((finalQty - actual) * 100) / 100 : finalQty;
        if (cantAgregada <= 0) {
            avisos.push(`${prod.name || nomLabel}: ya tenés el máximo disponible`);
            return;
        }
        if (cantAgregada + 1e-9 < pedida) {
            avisos.push(`${prod.name || nomLabel}: se agregó ${formatearCantidadConUnidad(cantAgregada, prod)} de ${String(pedidaRaw).replace('.', ',')}`);
        }
        cart[prod.id] = { ...prod, qty: finalQty, type: 'custom' };
        agregados++;
    });

    guardarCarritoPersistente();
    if (typeof updateSummary === 'function') updateSummary();
    return { agregados, avisos };
}

function ejecutarRepeticionConfirmada(items, modo) {
    const res = procesarRepeticionPedido(items, modo);
    const userPanel = document.getElementById('user-panel');
    if (userPanel) userPanel.style.display = 'none';
    if (res.agregados > 0 && typeof showCartModal === 'function') {
        showCartModal();
    }
    if (typeof mostrarAviso === 'function') {
        if (res.avisos.length > 0) {
            mostrarAviso(res.avisos.join(' · '));
        } else if (res.agregados > 0) {
            mostrarAviso('Productos agregados al carrito con precios y stock de hoy');
        }
    }
}

window.repetirPedido = function(idx) {
    const ped = Array.isArray(window.misPedidosCache) ? window.misPedidosCache[idx] : null;
    if (!ped || !Array.isArray(ped.items) || ped.items.length === 0) return;

    if (Object.keys(cart).length > 0) {
        pedidoPendienteRepetir = ped.items;
        const modal = document.getElementById('repeat-order-modal');
        if (modal) {
            modal.style.display = 'flex';
            return;
        }
    }
    ejecutarRepeticionConfirmada(ped.items, 'reemplazar');
};

window.resolverRepetirPedido = function(modo) {
    const modal = document.getElementById('repeat-order-modal');
    if (modal) modal.style.display = 'none';
    const items = pedidoPendienteRepetir;
    pedidoPendienteRepetir = null;
    if (!items || modo === 'cancelar') return;
    ejecutarRepeticionConfirmada(items, modo === 'reemplazar' ? 'reemplazar' : 'sumar');
};

window.volverATiendaDesdeAjusteStock = function() {
    window.cerrarModalAjusteStock();
    volverAlCatalogo();
};

function mostrarPantallaCheckout(skipPush = false) {
    activeView = 'checkout';
    if (!skipPush && typeof history !== 'undefined' && typeof history.pushState === 'function') {
        try {
            if (!history.state || history.state.huertaView !== 'checkout') {
                history.pushState({ huertaView: 'checkout' }, '');
            }
        } catch (eHist) {}
    }
    if (typeof window !== 'undefined' && typeof window.obtenerIdTokenWeb === 'function' && window.userUID) {
        try { window.obtenerIdTokenWeb(false).catch(() => {}); } catch (eWarm) {}
    }
    const appShell = document.getElementById('app-shell');
    const checkoutView = document.getElementById('formulario');
    const mobileBubble = document.getElementById('mobile-cart-bubble');
    if (appShell) appShell.style.display = 'none';
    if (mobileBubble) mobileBubble.style.display = 'none';
    setCheckoutOpen(true);
    if (checkoutView) {
        checkoutView.style.display = 'block';
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }
}

if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('popstate', () => {
        if (document.body && document.body.classList && document.body.classList.contains('is-checkout-open')) {
            // Volver al catálogo conservando el carrito y los datos del formulario
            if (activeFamily && activeFamily !== 'Todas') {
                mostrarVistaCategoria(activeFamily, false);
            } else {
                volverAInicio();
            }
        }
    });
}

function volverAlCatalogo() {
    if (activeFamily && activeFamily !== 'Todas') {
        mostrarVistaCategoria(activeFamily, false);
    } else {
        volverAInicio();
    }
}

function toggleFloatingCart() {
    const panel = document.getElementById('floating-cart-panel');
    const icon = document.getElementById('floating-cart-toggle-icon');
    floatingCartMinimized = !floatingCartMinimized;
    if (panel) {
        panel.classList.toggle('is-minimized', floatingCartMinimized);
        panel.classList.remove('mobile-open');
    }
    if (icon) {
        icon.setAttribute('name', floatingCartMinimized ? 'chevron-up-outline' : 'chevron-down-outline');
    }
}

function abrirCarritoMobile() {
    const panel = document.getElementById('floating-cart-panel');
    if (!panel) return;
    floatingCartMinimized = false;
    panel.classList.remove('is-minimized');
    panel.classList.toggle('mobile-open');
}

function renderSidebarDynamic() {
    const nav = document.getElementById('sidebar-dynamic-nav');
    if (!nav) return;

    const secciones = obtenerSeccionesPrincipales();
    const secPrincipales = secciones.filter(s => s.id !== 'market');
    const marketSec = secciones.find(s => s.id === 'market');
    const marketFams = obtenerFamiliasDinamicas();

    let html = `
        <button type="button" class="sidebar-link ${activeView === 'home' ? 'active' : ''}" onclick="volverAInicio()">
            <ion-icon name="home-outline"></ion-icon>
            <span>Inicio</span>
        </button>
        <button type="button" class="sidebar-link ${activeView === 'category' && activeSection === 'Todas' && activeFamily === 'Todas' ? 'active' : ''}" onclick="entrarSeccion('Todas')">
            <ion-icon name="grid-outline"></ion-icon>
            <span>Todo el catálogo</span>
        </button>
    `;

    html += `<div class="sidebar-group-title">Categorías</div>`;
    if (Array.isArray(PRODUCTS.combos) && PRODUCTS.combos.length > 0) {
        html += `
        <button type="button" class="sidebar-link ${activeView === 'category' && activeSection === 'combos' ? 'active' : ''}" onclick="entrarSeccion('combos')">
            <ion-icon name="bag-handle-outline"></ion-icon>
            <span>Combos</span>
            <small class="sidebar-count">${PRODUCTS.combos.length}</small>
        </button>`;
    }
    html += secPrincipales.map(s => `
        <button type="button" class="sidebar-link ${activeView === 'category' && activeSection === s.id ? 'active' : ''}" onclick="entrarSeccion('${s.id}')">
            <ion-icon name="${s.icon}"></ion-icon>
            <span>${s.label}</span>
            <small class="sidebar-count">${s.items.length}</small>
        </button>
    `).join('');

    html += `<div class="sidebar-group-title">Market</div>`;
    html += `
        <button type="button" class="sidebar-link ${activeView === 'category' && activeSection === 'market' && activeFamily === 'Todas' ? 'active' : ''}" onclick="entrarSeccion('market')">
            <ion-icon name="storefront-outline"></ion-icon>
            <span>Todo Market</span>
            <small class="sidebar-count">${marketSec ? marketSec.items.length : 0}</small>
        </button>
    `;
    if (marketFams.length > 0) {
        html += marketFams.map(f => `
            <button type="button" class="sidebar-link ${activeView === 'category' && activeSection === 'market' && activeFamily === f.id ? 'active' : ''}" onclick="entrarCategoria('${f.id}')">
                <ion-icon name="${iconoDeFamilia(f.id)}"></ion-icon>
                <span>${f.label}</span>
                <small class="sidebar-count">${f.items.length}</small>
            </button>
        `).join('');
    }

    nav.innerHTML = html;
}

function renderCategoryCards() {
    const grid = document.getElementById('category-cards-grid');
    if (!grid) return;

    const secciones = obtenerSeccionesPrincipales();
    grid.innerHTML = secciones.map(s => `
        <button type="button" class="category-photo-card" onclick="entrarSeccion('${s.id}')">
            <div class="cat-card-media">
                <img src="${s.foto}" alt="${s.label}" width="400" height="400" loading="eager" decoding="async" class="cat-card-img">
            </div>
            <div class="cat-card-info">
                <strong>${s.label}</strong>
            </div>
        </button>
    `).join('');
}

let activeBannerIdx = 0;
let bannerAutoplayTimer = null;

function iniciarAutoplayBanners() {
    if (bannerAutoplayTimer) {
        clearInterval(bannerAutoplayTimer);
        bannerAutoplayTimer = null;
    }
    const container = document.getElementById('banners-carousel');
    if (!container) return;
    const slides = container.querySelectorAll('.market-banner-slide');
    if (slides.length <= 1) return;

    bannerAutoplayTimer = setInterval(() => {
        if (typeof estaTiendaBloqueada === 'function' && estaTiendaBloqueada()) return;
        if (typeof activeView !== 'undefined' && activeView !== 'home') return;
        moverBanner(1, true);
    }, 5000);
}

function irABanner(idx, desdeAutoplay = false) {
    const container = document.getElementById('banners-carousel');
    if (!container) return;
    const slides = container.querySelectorAll('.market-banner-slide');
    if (!slides.length) return;
    activeBannerIdx = ((idx % slides.length) + slides.length) % slides.length;
    container.scrollTo({ left: slides[activeBannerIdx].offsetLeft, behavior: 'smooth' });
    actualizarDotsBanner();
    if (!desdeAutoplay) iniciarAutoplayBanners();
}

function moverBanner(delta, desdeAutoplay = false) {
    irABanner(activeBannerIdx + delta, desdeAutoplay);
}

function actualizarDotsBanner() {
    const dots = document.querySelectorAll('#banners-dots .market-banner-dot');
    dots.forEach((d, i) => d.classList.toggle('active', i === activeBannerIdx));
}

function renderBanners() {
    const container = document.getElementById('banners-carousel');
    const dotsContainer = document.getElementById('banners-dots');
    if (!container) return;

    const fallbackBanners = [
        {
            id: 'b-tiempo',
            titulo: 'Te devolvemos tu tiempo',
            subtitulo: 'Frutas, verduras y almacén elegidos cada mañana, directo en tu casa.',
            badge: 'Huerta Urbana Market',
            imagen: 'img/banners/banner-1-1200.webp',
            imagenMobile: 'img/banners/banner-1-600.webp',
            alt: 'Frutas, verduras y almacén frescos en Huerta Urbana',
            familia: 'Verduras'
        },
        {
            id: 'b-envio',
            titulo: `Envío gratis desde $${envioGratisDesdeConfig.toLocaleString('es-AR')}`,
            subtitulo: 'Armá tu compra semanal de huerta y market sin pagar envío.',
            badge: 'Beneficio',
            imagen: 'img/banners/banner-2-1200.webp',
            imagenMobile: 'img/banners/banner-2-600.webp',
            alt: 'Frutas frescas seleccionadas para envío gratis',
            familia: 'Frutas'
        },
        {
            id: 'b-referidos',
            titulo: 'Invitá a un amigo: 10% para él y $5.000 para vos',
            subtitulo: 'Compartí tu código personal desde Mi cuenta y sumá crédito.',
            badge: 'Referidos',
            imagen: 'img/banners/banner-3-1200.webp',
            imagenMobile: 'img/banners/banner-3-600.webp',
            alt: 'Verduras frescas y productos de almacén',
            familia: 'Todas'
        },
        {
            id: 'b-entregas',
            titulo: 'Entregas en Pilar y barrios cerrados: elegí día y horario',
            subtitulo: 'Seleccioná el turno que mejor se adapte a tu rutina al finalizar.',
            badge: 'Entregas',
            imagen: 'img/banners/banner-4-1200.webp',
            imagenMobile: 'img/banners/banner-4-600.webp',
            alt: 'Cajón de frutas y verduras listo para entregar',
            familia: 'Todas'
        }
    ];

    const lista = (bannersCatalogo && bannersCatalogo.length > 0) ? bannersCatalogo : fallbackBanners;
    activeBannerIdx = 0;

    container.innerHTML = lista.map((b, idx) => {
        if (b.imagen) {
            const imgUrl = optimizarUrlFoto(b.imagen, 1200);
            const srcsetAttr = b.imagenMobile
                ? `srcset="${b.imagenMobile} 600w, ${imgUrl} 1200w" sizes="(max-width: 768px) 300px, 1200px"`
                : '';
            const tituloBanner = b.titulo || 'Te devolvemos tu tiempo';
            const subBanner = b.subtitulo || 'Frutas, verduras y almacén elegidos para vos.';
            const badgeBanner = b.badge || 'Huerta Urbana Market';
            const inner = `
                <img src="${imgUrl}" ${srcsetAttr} alt="${b.alt || tituloBanner}" width="1200" height="320" ${idx === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" referrerpolicy="no-referrer" class="market-banner-img">
                <div class="market-banner-overlay">
                    <span class="market-banner-badge">${badgeBanner}</span>
                    ${idx === 0 ? `<h1 class="market-banner-hero-title">${tituloBanner}</h1>` : `<strong class="market-banner-hero-title">${tituloBanner}</strong>`}
                    <p class="market-banner-sub">${subBanner}</p>
                </div>
            `;
            if (b.enlace) {
                return `<a href="${b.enlace}" target="_blank" rel="noopener noreferrer" class="market-banner-slide market-banner-slide--photo">${inner}</a>`;
            }
            if (b.familia) {
                return `<button type="button" class="market-banner-slide market-banner-slide--photo" onclick="entrarCategoria('${b.familia}')">${inner}</button>`;
            }
            return `<div class="market-banner-slide market-banner-slide--photo">${inner}</div>`;
        }
        return `
            <button type="button" class="market-banner-slide market-banner-slide--${b.tema || 'verde'}" onclick="entrarCategoria('${b.familia || 'Todas'}')">
                <div class="market-banner-content-left">
                    <span class="market-banner-badge">${b.badge || 'Destacado'}</span>
                    ${idx === 0 ? `<h1 class="market-banner-hero-title">${b.titulo}</h1>` : `<strong class="market-banner-hero-title">${b.titulo}</strong>`}
                    <span class="market-banner-sub">${b.subtitulo}</span>
                </div>
            </button>
        `;
    }).join('');

    if (dotsContainer) {
        dotsContainer.innerHTML = lista.length > 1
            ? lista.map((_, idx) => `<button type="button" class="market-banner-dot ${idx === 0 ? 'active' : ''}" onclick="irABanner(${idx})" aria-label="Ir al banner ${idx + 1}"></button>`).join('')
            : '';
    }

    container.onscroll = () => {
        const w = container.clientWidth || 1;
        const nuevoIdx = Math.round(container.scrollLeft / w);
        if (nuevoIdx !== activeBannerIdx) {
            activeBannerIdx = nuevoIdx;
            actualizarDotsBanner();
        }
    };

    iniciarAutoplayBanners();
}

let offersAutoplayTimer = null;
let offersAutoplayPaused = false;
let destacadosIdsCache = [];

function iniciarAutoplayOfertas() {
    if (offersAutoplayTimer) {
        clearInterval(offersAutoplayTimer);
        offersAutoplayTimer = null;
    }
    const grid = document.getElementById('home-offers-grid');
    if (!grid) return;

    if (grid.dataset && !grid.dataset.hoverBound) {
        grid.dataset.hoverBound = '1';
        grid.addEventListener?.('mouseenter', () => { offersAutoplayPaused = true; });
        grid.addEventListener?.('mouseleave', () => { offersAutoplayPaused = false; });
        grid.addEventListener?.('touchstart', () => { offersAutoplayPaused = true; }, { passive: true });
        grid.addEventListener?.('touchend', () => { offersAutoplayPaused = false; }, { passive: true });
    }

    offersAutoplayTimer = setInterval(() => {
        if (offersAutoplayPaused) return;
        if (typeof estaTiendaBloqueada === 'function' && estaTiendaBloqueada()) return;
        if (typeof activeView !== 'undefined' && activeView !== 'home') return;
        const maxScroll = (grid.scrollWidth || 0) - (grid.clientWidth || 0);
        if (maxScroll <= 10) return;
        if (grid.scrollLeft >= maxScroll - 8) {
            grid.scrollTo({ left: 0, behavior: 'smooth' });
        } else {
            grid.scrollBy({ left: 210, behavior: 'smooth' });
        }
    }, 3500);
}

function renderOffersRow() {
    const section = document.getElementById('home-offers-section');
    const grid = document.getElementById('home-offers-grid');
    const titleEl = document.getElementById('home-offers-title');
    if (!section || !grid) return;

    const conStock = obtenerTodosLosProductos().filter(p => !productoSinStock(p) && p.price > 0);
    const ofertas = conStock.filter(p => Boolean(p.rebaja) || (p.precio_anterior > p.price && p.price > 0));

    let items = ofertas;
    let esOfertas = true;

    if (items.length === 0) {
        esOfertas = false;
        if (destacadosIdsCache.length === 0 && conStock.length > 0) {
            const copia = [...conStock];
            for (let i = copia.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [copia[i], copia[j]] = [copia[j], copia[i]];
            }
            destacadosIdsCache = copia.slice(0, 10).map(p => p.id);
        }
        items = destacadosIdsCache
            .map(id => conStock.find(p => p.id === id))
            .filter(Boolean);
    }

    if (items.length === 0) {
        section.style.display = 'none';
        grid.innerHTML = '';
        return;
    }

    if (titleEl) {
        titleEl.innerHTML = esOfertas
            ? '<ion-icon name="pricetag-outline"></ion-icon> Ofertas'
            : '<ion-icon name="sparkles-outline"></ion-icon> Destacados';
    }

    section.style.display = 'block';
    const PRIMER_LOTE_OFERTAS = 6;
    grid.innerHTML = items.slice(0, PRIMER_LOTE_OFERTAS).map(renderCardProducto).join('');
    if (items.length > PRIMER_LOTE_OFERTAS) {
        const restoHtml = items.slice(PRIMER_LOTE_OFERTAS).map(renderCardProducto).join('');
        const insertarResto = () => {
            if (!grid.isConnected) return;
            grid.insertAdjacentHTML('beforeend', restoHtml);
            iniciarAutoplayOfertas();
        };
        if (typeof requestIdleCallback === 'function') {
            requestIdleCallback(insertarResto, { timeout: 1500 });
        } else {
            setTimeout(insertarResto, 250);
        }
    } else {
        iniciarAutoplayOfertas();
    }
}

const MAS_VENDIDOS_FALLBACK_EANS = [
    '2900000000018', // banana
    '2900000000643', // papa
    '2900000000728', // cebolla
    '2900000000735', // tomate perita
    '2900000000636', // huevos colorados
    '2900000000698'  // naranja
];

function obtenerFrutasDeEstacion(lista, max = 10) {
    const arr = Array.isArray(lista) ? lista : obtenerTodosLosProductos();
    return arr
        .filter(p => String(p.categoria || '').toLowerCase() === 'frutas' && !productoSinStock(p) && p.price > 0)
        .sort((a, b) => (Number(b.disponible) || 0) - (Number(a.disponible) || 0))
        .slice(0, max);
}

function obtenerLoMasVendido(lista, max = 10) {
    const arr = Array.isArray(lista) ? lista : obtenerTodosLosProductos();
    const conStock = arr.filter(p => !productoSinStock(p) && p.price > 0);
    const conVentas = conStock.filter(p => Number(p.vendidos_30d) > 0);
    if (conVentas.length > 0) {
        return conVentas
            .sort((a, b) => (Number(b.vendidos_30d) || 0) - (Number(a.vendidos_30d) || 0))
            .slice(0, max);
    }
    const porEan = [];
    for (const ean of MAS_VENDIDOS_FALLBACK_EANS) {
        const hit = conStock.find(p => String(p.codigo_ean || '').trim() === ean);
        if (hit) porEan.push(hit);
    }
    return porEan.slice(0, max);
}

function renderHomeMobileSections() {
    if (typeof window !== 'undefined' && window.innerWidth && window.innerWidth > 768) return;
    const all = obtenerTodosLosProductos();
    const frutasSec = document.getElementById('home-frutas-estacion-section');
    const frutasGrid = document.getElementById('home-frutas-estacion-grid');
    if (frutasSec && frutasGrid) {
        const frutas = obtenerFrutasDeEstacion(all, 10);
        if (frutas.length > 0) {
            frutasSec.classList.remove('is-empty');
            frutasGrid.innerHTML = frutas.map(renderCardProducto).join('');
        } else {
            frutasSec.classList.add('is-empty');
            frutasGrid.innerHTML = '';
        }
    }
    const masSec = document.getElementById('home-mas-vendidos-section');
    const masGrid = document.getElementById('home-mas-vendidos-grid');
    if (masSec && masGrid) {
        const mas = obtenerLoMasVendido(all, 10);
        if (mas.length > 0) {
            masSec.classList.remove('is-empty');
            masGrid.innerHTML = mas.map(renderCardProducto).join('');
        } else {
            masSec.classList.add('is-empty');
            masGrid.innerHTML = '';
        }
    }
}

function renderFamilyChips() {
    const container = document.getElementById('family-chips-container');
    if (!container) return;
    const stickyWrap = container.parentElement;

    if (activeSection !== 'market') {
        if (stickyWrap) stickyWrap.style.display = 'none';
        container.innerHTML = '';
        return;
    }

    if (stickyWrap) stickyWrap.style.display = '';
    const familias = obtenerFamiliasDinamicas();
    const visibles = [{ id: 'Todas', label: 'Todos' }, ...familias];
    if (activeFamily !== 'Todas' && !familias.some(f => f.id === activeFamily)) {
        activeFamily = 'Todas';
    }

    container.innerHTML = visibles.map(f => `
        <button
            type="button"
            class="family-chip ${activeFamily === f.id ? 'active' : ''}"
            data-family="${f.id}"
            onclick="switchFamily('${f.id}')"
            role="tab"
            aria-selected="${activeFamily === f.id}"
        >
            <ion-icon name="${iconoDeFamilia(f.id)}"></ion-icon>
            <span>${f.label}</span>
        </button>
    `).join('');
}

function switchFamily(fam) {
    if (fam && fam !== 'Todas' && activeSection === 'market' && activeFamily === fam) {
        mostrarVistaCategoria('Todas', true, 'market');
        return;
    }
    mostrarVistaCategoria(fam, true, 'market');
}

function renderCardProducto(prod) {
    const cartItem = cart[prod.id] || { qty: 0 };
    const qty = cartItem.qty || 0;
    const sinPrecio = !(prod.price > 0);
    const sinStock = !sinPrecio && productoSinStock(prod);
    const enTope = !sinPrecio && !sinStock && qty > 0 && llegoAlTopeStock(prod, qty);
    const unitLower = (prod.unit || 'kg').toLowerCase();
    const precioSuffix = sufijoPrecioUnidad(prod.unit || prod.unidad || 'kg');

    const { emoji, bg } = emojiYColorProducto(prod);

    const mediaHtml = prod.foto
        ? `<img src="${prod.foto}" alt="${prod.name}" width="400" height="400" loading="lazy" decoding="async" referrerpolicy="no-referrer" class="market-card-img" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
           <div class="market-card-placeholder market-card-placeholder--emoji" style="display:none; background:${bg};"><span class="product-emoji-fallback" role="img" aria-label="${prod.name}">${emoji}</span></div>`
        : `<div class="market-card-placeholder market-card-placeholder--emoji" style="background:${bg};"><span class="product-emoji-fallback" role="img" aria-label="${prod.name}">${emoji}</span></div>`;

    const qtyDisplay = formatearCantidadConUnidad(qty, prod);
    const esKgCard = esProductoPorKg(prod);
    const esUnidPesoCard = esUnidadAlPeso(prod);
    const minusCardLabel = esKgCard ? 'Quitar ½ kg' : 'Quitar uno';
    const plusCardLabel = esKgCard ? 'Sumar ½ kg' : 'Sumar uno';
    const estContent = sinStock
        ? `<span class="market-sin-stock-label">Sin stock</span>`
        : (enTope
            ? `<span class="stock-max-label">Máx. disponible</span>`
            : (esUnidPesoCard
                ? `<span class="unidad-peso-note">Se cobra según el peso real</span>`
                : (esKgCard && qty > 0 ? `≈ $${Math.floor(prod.price * qty).toLocaleString('es-AR')}` : '&nbsp;')));
    const estCardHtml = `<div class="market-card-est ${sinStock || enTope || esUnidPesoCard || (esKgCard && qty > 0) ? '' : 'is-empty'}">${estContent}</div>`;

    const qtyPillLabel = esUnidPesoCard ? `${qty} u.` : qtyDisplay;
    const controlHtml = sinPrecio
        ? `<span class="market-proximamente-pill" aria-label="Próximamente">Próximamente</span>`
        : (sinStock
            ? `<button type="button" class="market-add-btn is-disabled" disabled aria-disabled="true" aria-label="${prod.name} sin stock">+ Agregar</button>`
            : (qty > 0
                ? `<div class="market-qty-pill">
                        <button type="button" class="market-qty-btn" onclick="updateCustomQty('${prod.id}', -1, '${prod.categoria}')" aria-label="${minusCardLabel}" title="${minusCardLabel}">−</button>
                        <span class="market-qty-val" id="qty-prod-${prod.id}">${qtyPillLabel}</span>
                        <button type="button" class="market-qty-btn ${enTope ? 'is-disabled' : ''}" onclick="updateCustomQty('${prod.id}', 1, '${prod.categoria}')" ${enTope ? 'disabled aria-disabled="true"' : ''} aria-label="${plusCardLabel}" title="${plusCardLabel}">+</button>
                   </div>`
                : `<button type="button" class="market-add-btn" onclick="updateCustomQty('${prod.id}', 1, '${prod.categoria}')" aria-label="Agregar ${prod.name}">+ Agregar</button>`));

    const tieneRebaja = (prod.rebaja || prod.precio_anterior > prod.price) && prod.precio_anterior > prod.price && prod.price > 0;
    const pctRebaja = tieneRebaja ? Math.round((1 - (prod.price / prod.precio_anterior)) * 100) : 0;
    const offerBadge = (tieneRebaja && pctRebaja > 0)
        ? `<span class="offer-badge-pct">-${pctRebaja}%</span>`
        : '';
    const oldPriceHtml = tieneRebaja
        ? `<del class="offer-old-price">$${Math.floor(prod.precio_anterior).toLocaleString('es-AR')}</del>`
        : '';

    const descText = String(prod.descripcion || '').trim();
    const catLabel = String(prod.subtituloTipo || prod.familia || '').trim();
    const pesoAproxCard = esUnidPesoCard && prod.peso_aprox_kg
        ? `Unidad aprox. ${String(prod.peso_aprox_kg).replace('.', ',')} kg${prod.precio_kg ? ` · $${Math.floor(prod.precio_kg).toLocaleString('es-AR')}/kg` : ''}`
        : '';
    const metaText = pesoAproxCard || ((descText && catLabel) ? `${descText} · ${catLabel}` : (descText || catLabel));
    const metaEsc = metaText.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const precioCardHtml = esUnidPesoCard
        ? `${oldPriceHtml}<strong class="market-card-price-new">≈ $${Math.floor(prod.price).toLocaleString('es-AR')}</strong><span class="market-card-unit"> c/u</span>`
        : `${oldPriceHtml}<strong class="market-card-price-new">$${Math.floor(prod.price).toLocaleString('es-AR')}</strong>${precioSuffix ? `<span class="market-card-unit">${precioSuffix}</span>` : ''}`;

    return `
        <article class="market-product-card" data-product-id="${prod.id}">
            <div class="market-card-media" onclick="abrirDetalleProducto('${prod.id}')" style="cursor:pointer;">
                ${mediaHtml}
                ${offerBadge}
            </div>
            <div class="market-card-body">
                <h4 class="market-card-title" onclick="abrirDetalleProducto('${prod.id}')" style="cursor:pointer;">${prod.name}</h4>
                <p class="market-card-sub" title="${metaEsc}">${metaEsc}</p>
                <div class="market-card-footer">
                    <div class="market-card-price">
                        <div class="market-card-price-main">
                            ${precioCardHtml}
                        </div>
                        ${estCardHtml}
                    </div>
                    <div class="market-card-action">
                        ${controlHtml}
                    </div>
                </div>
            </div>
        </article>
    `;
}

function renderCustomProducts() {
    const container = document.getElementById('custom-products-container');
    if (!container) return;

    if (activeSection === 'combos' && !normalizarTextoCatalogo(catalogSearchTerm)) {
        const titleEl = document.getElementById('active-category-title');
        const countEl = document.getElementById('active-category-count');
        const combosDisp = (PRODUCTS.combos || []).filter(c => c && c.disponible !== false && c.price > 0);
        if (titleEl) titleEl.textContent = 'Combos';
        if (countEl) countEl.textContent = `${combosDisp.length} ${combosDisp.length === 1 ? 'combo' : 'combos'}`;
        container.innerHTML = combosDisp.length > 0
            ? `<div class="market-products-grid">${combosDisp.map(renderCardCombo).join('')}</div>`
            : '<p class="empty-msg" style="padding:36px 20px;text-align:center;">No hay combos disponibles en este momento.</p>';
        return;
    }

    const all = obtenerTodosLosProductos();
    if (all.length === 0) {
        container.innerHTML = '<p class="empty-msg" style="padding:30px 20px;text-align:center;">Cargando productos...</p>';
        return;
    }

    const q = normalizarTextoCatalogo(catalogSearchTerm);
    let filtrados = all;

    if (!q && activeSection && activeSection !== 'Todas') {
        filtrados = filtrados.filter(p => p.categoria === activeSection);
    }

    if (!q && activeSection === 'market' && activeFamily && activeFamily !== 'Todas') {
        filtrados = filtrados.filter(p => p.familia === activeFamily);
    }

    if (q) {
        filtrados = filtrados.filter(p => {
            const hay = normalizarTextoCatalogo([p.name, p.rawName, p.marca, p.variedad, p.familia, p.subtituloTipo, p.codigo_ean].join(' '));
            return hay.includes(q);
        });
    }

    const secObj = SECCIONES_PRINCIPALES.find(s => s.id === activeSection);
    const titleEl = document.getElementById('active-category-title');
    const countEl = document.getElementById('active-category-count');
    if (titleEl) {
        if (q) {
            titleEl.textContent = `Resultados para "${catalogSearchTerm.trim()}"`;
        } else if (activeSection === 'market') {
            titleEl.textContent = activeFamily === 'Todas' ? 'Market' : `Market · ${activeFamily}`;
        } else if (secObj) {
            titleEl.textContent = secObj.label;
        } else {
            titleEl.textContent = 'Todos los productos';
        }
    }
    if (countEl) {
        countEl.textContent = `${filtrados.length} ${filtrados.length === 1 ? 'producto' : 'productos'}`;
    }

    if (filtrados.length === 0) {
        container.innerHTML = `<p class="empty-msg" style="padding:36px 20px;text-align:center;">No encontramos productos${q ? ` para "<strong>${catalogSearchTerm}</strong>"` : ''}.</p>`;
        return;
    }

    if (!q && activeSection === 'market' && activeFamily === 'Todas') {
        const familiasDinamicas = obtenerFamiliasDinamicas();
        const htmlPorFamilia = familiasDinamicas.map(famObj => {
            const items = filtrados.filter(p => p.familia === famObj.id);
            if (items.length === 0) return '';
            return `
                <div class="family-section" id="familia-${normalizarIdProducto(famObj.id)}">
                    <div class="family-section-header">
                        <h3><ion-icon name="${iconoDeFamilia(famObj.id)}"></ion-icon> ${famObj.label}</h3>
                        <span class="family-section-count">${items.length}</span>
                    </div>
                    <div class="market-products-grid">
                        ${items.map(renderCardProducto).join('')}
                    </div>
                </div>
            `;
        }).join('');
        container.innerHTML = htmlPorFamilia;
    } else if (!q && activeSection === 'Todas') {
        const htmlPorSeccion = obtenerSeccionesPrincipales().map(sec => {
            const items = filtrados.filter(p => p.categoria === sec.id);
            if (items.length === 0) return '';
            return `
                <div class="family-section" id="seccion-${sec.id}">
                    <div class="family-section-header">
                        <h3><ion-icon name="${sec.icon}"></ion-icon> ${sec.label}</h3>
                        <span class="family-section-count">${items.length}</span>
                    </div>
                    <div class="market-products-grid">
                        ${items.map(renderCardProducto).join('')}
                    </div>
                </div>
            `;
        }).join('');
        container.innerHTML = htmlPorSeccion;
    } else {
        container.innerHTML = `
            <div class="market-products-grid">
                ${filtrados.map(renderCardProducto).join('')}
            </div>
        `;
    }
}

function updateComboQty(id, delta) {
    if (estaTiendaBloqueada()) return;
    const combo = (PRODUCTS.combos || []).find(c => c.id === id || c.combo_id === id);
    if (!combo) return;
    if (delta > 0 && (combo.disponible === false || !(combo.price > 0))) {
        mostrarAviso('Este combo no está disponible');
        return;
    }
    const key = combo.id;
    if (!cart[key]) {
        cart[key] = {
            ...combo,
            combo_id: combo.combo_id || combo.id,
            es_combo: true,
            type: 'combo',
            unit: 'combo',
            step: 1,
            min: 1,
            qty: 0
        };
    }

    cart[key].qty = Math.max(0, Math.round((cart[key].qty || 0) + (delta > 0 ? 1 : -1)));
    if (cart[key].qty === 0) delete cart[key];

    renderCombos();
    if (activeSection === 'combos') renderCustomProducts();
    updateSummary();
}

function updateCustomQty(id, delta, category) {
    if (estaTiendaBloqueada()) return;
    if (category === 'extras') category = 'market';
    const prod = buscarProductoCatalogo(id, 'custom');
    if (!prod) return;

    if (!(prod.price > 0) && delta > 0) {
        mostrarAviso('Este producto todavía no está disponible');
        return;
    }

    if (productoSinStock(prod) && delta > 0) {
        mostrarAviso('Sin stock');
        return;
    }

    if (!cart[id]) {
        cart[id] = { ...prod, qty: 0, type: 'custom' };
    }

    const currentQty = cart[id].qty || 0;
    const step = prod.step;
    const min = prod.min;

    if (delta > 0) {
        const maxDisp = calcularMaximoDisponible(prod);
        let nextQty = (currentQty === 0) ? min : Math.round((currentQty + step) * 100) / 100;
        if (maxDisp !== null && nextQty > maxDisp + 1e-9) {
            if (currentQty >= maxDisp - 1e-9) {
                mostrarAviso('Máx. disponible');
                return;
            }
            nextQty = maxDisp;
        }
        cart[id].qty = nextQty;
    } else {
        if (currentQty <= min) {
            cart[id].qty = 0;
        } else {
            cart[id].qty = Math.max(0, Math.round((currentQty - step) * 100) / 100);
        }
    }

    if (cart[id].qty <= 0) delete cart[id];

    renderOffersRow();
    renderCustomProducts();
    updateSummary();
}

function updateSummary() {
    if (Object.keys(cart).length === 0) {
        upsellMostradoEnCompra = false;
    }
    try {
        sessionStorage.setItem('huerta_cart', JSON.stringify(cart));
        localStorage.setItem(CART_LOCAL_KEY, JSON.stringify(cart));
    } catch (e) {}
    const summaryItems = document.getElementById('summary-items');
    const summaryTotal = document.getElementById('summary-total');
    const headerTotal = document.getElementById('cart-total-header');
    const minMsg = document.getElementById('min-purchase-msg');
    const submitBtn = document.getElementById('submit-btn');

    let total = 0;
    let itemsHtml = '';

    const cartEntries = Object.values(cart);

    if (cartEntries.length === 0) {
        itemsHtml = '<p class="empty-msg">Tu carrito está vacío</p>';
    } else {
        cartEntries.forEach(item => {
            let itemPrice = item.price;
            let subtotal = itemPrice * item.qty;

            total += subtotal;
            const unitLabel = item.unit || item.unidad || 'kg';
            const esComboItem = item.type === 'combo' || Boolean(item.es_combo);
            const esUnidPesoSum = esUnidadAlPeso(item);
            const itemText = esComboItem
                ? `${item.qty} ${item.name}`
                : (esUnidPesoSum && item.peso_aprox_kg
                    ? `${item.qty} u. ${item.name} (aprox. ${String(Math.round(item.qty * Number(item.peso_aprox_kg) * 100) / 100).replace('.', ',')} kg)`
                    : `${formatearCantidadConUnidad(item.qty, item)} ${item.name}`);
            const comboIncluyeTxt = esComboItem
                ? (formatearProductosCombo(item.productos) || (Array.isArray(item.items) ? item.items.join(' · ') : ''))
                : '';
            const comboDetailsHtml = (esComboItem && comboIncluyeTxt)
                ? `<details class="cart-combo-details"><summary>Ver qué incluye</summary><p>${comboIncluyeTxt}</p></details>`
                : '';
            const subPrefix = (esProductoPorKg(item) || esUnidPesoSum) ? '≈ ' : '';
            const subtotalText = `${subPrefix}$${Math.floor(subtotal).toLocaleString('es-AR')}`;

            const { emoji, bg } = emojiYColorProducto(item);
            const mediaHtml = item.foto
                ? `<img src="${item.foto}" alt="${item.name}" width="34" height="34" loading="lazy" decoding="async" referrerpolicy="no-referrer" class="summary-item-v2-img" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';"><span class="summary-item-v2-emoji" style="display:none; background:${bg};">${emoji}</span>`
                : `<span class="summary-item-v2-emoji" style="background:${bg};">${esComboItem ? '🧺' : emoji}</span>`;
            const unitPriceText = esComboItem
                ? `$${Math.floor(itemPrice).toLocaleString('es-AR')} c/u`
                : `$${Math.floor(itemPrice).toLocaleString('es-AR')}${sufijoPrecioUnidad(unitLabel)}`;
            itemsHtml += `
                <div class="summary-item summary-item--v2">
                    <div class="summary-item-v2-left">
                        ${mediaHtml}
                        <div class="summary-item-v2-copy">
                            <span class="summary-item-v2-name">${itemText} <small class="summary-item-v2-unit">(${unitPriceText})</small></span>
                            ${comboDetailsHtml}
                        </div>
                    </div>
                    <strong class="summary-item-v2-sub">${subtotalText}</strong>
                </div>
            `;
        });
    }

    const { descuentoCupon, actualDescuentoCredito, subtotalNeto, esRetiro, envioBonificado, costoEnvio, totalFinal } = calcularTotalesCarrito(total);

    if (descuentoCupon > 0 && cuponAplicado) {
        itemsHtml += `
            <div class="summary-item discount-item" style="color: #22c55e; font-weight: 600;">
                <span>Descuento (${cuponAplicado.codigo})</span>
                <span>-$${descuentoCupon.toLocaleString('es-AR')}</span>
            </div>
        `;
    }

    if (actualDescuentoCredito > 0) {
        itemsHtml += `
            <div class="summary-item discount-item" style="color: #22c55e; font-weight: 600;">
                <span>Créditos aplicados</span>
                <span>-$${actualDescuentoCredito.toLocaleString('es-AR')}</span>
            </div>
        `;
    }

    if (total > 0 && !esRetiro) {
        const envioResumenHtml = envioBonificado
            ? `<del class="shipping-old-price">$${costoEnvioConfig.toLocaleString('es-AR')}</del> <strong class="shipping-free-green">$0</strong>`
            : `$${costoEnvio.toLocaleString('es-AR')}`;
        itemsHtml += `
            <div class="summary-item">
                <span>${envioBonificado ? 'Envío a domicilio — Bonificado' : 'Envío a domicilio'}</span>
                <span>${envioResumenHtml}</span>
            </div>
        `;
    }

    summaryItems.innerHTML = itemsHtml;

    const tieneKg = carritoTienePorKg(cart);
    summaryTotal.innerText = `$${totalFinal.toLocaleString('es-AR')}`;
    const summaryTotalLabel = document.getElementById('summary-total-label');
    if (summaryTotalLabel) summaryTotalLabel.textContent = tieneKg ? 'Total estimado:' : 'Total:';
    const pesoBox = document.getElementById('checkout-peso-estimado-box');
    if (pesoBox) pesoBox.style.display = tieneKg ? 'flex' : 'none';
    headerTotal.innerText = `$${totalFinal.toLocaleString('es-AR')}`;

    const v2Subtotal = document.getElementById('checkout-v2-subtotal-val');
    if (v2Subtotal) v2Subtotal.textContent = `$${Math.floor(total).toLocaleString('es-AR')}`;
    const v2ShippingRow = document.getElementById('checkout-v2-shipping-row');
    const v2ShippingLabel = document.getElementById('checkout-v2-shipping-label');
    const v2Shipping = document.getElementById('checkout-v2-shipping-val');
    if (v2ShippingRow) v2ShippingRow.style.display = esRetiro ? 'none' : '';
    if (v2Shipping && !esRetiro) {
        if (envioBonificado) {
            if (v2ShippingLabel) v2ShippingLabel.textContent = 'Envío a domicilio — Bonificado';
            v2Shipping.innerHTML = `<del class="shipping-old-price">$${costoEnvioConfig.toLocaleString('es-AR')}</del> <strong class="shipping-free-green">$0</strong>`;
            if (v2Shipping.classList) v2Shipping.classList.add('shipping-free-green');
        } else {
            if (v2ShippingLabel) v2ShippingLabel.textContent = 'Envío a domicilio';
            v2Shipping.textContent = `$${costoEnvioConfig.toLocaleString('es-AR')}`;
            if (v2Shipping.classList) v2Shipping.classList.remove('shipping-free-green');
        }
    }
    const v2MobTotalLabel = document.getElementById('checkout-v2-mobile-total-label');
    if (v2MobTotalLabel) v2MobTotalLabel.textContent = tieneKg ? 'Total estimado' : 'Total';
    const v2MobTotal = document.getElementById('checkout-v2-mobile-total');
    if (v2MobTotal) v2MobTotal.textContent = `$${totalFinal.toLocaleString('es-AR')}`;
    const stickyTotalLabel = document.getElementById('checkout-sticky-total-label');
    if (stickyTotalLabel) stickyTotalLabel.textContent = tieneKg ? 'Total estimado' : 'Total';
    const stickyTotal = document.getElementById('checkout-sticky-total');
    if (stickyTotal) stickyTotal.textContent = `$${totalFinal.toLocaleString('es-AR')}`;

    // Actualizar montos en las tarjetas del selector de pago
    const payOnlineAmountEl = document.getElementById('pay-online-amount');
    const payDeliveryAmountEl = document.getElementById('pay-delivery-amount');
    const choiceOnlineAmountEl = document.getElementById('choice-online-amount');
    const choiceDeliveryAmountEl = document.getElementById('choice-delivery-amount');
    const fmtTotalFinal = `$${totalFinal.toLocaleString('es-AR')}`;
    if (payOnlineAmountEl) payOnlineAmountEl.innerText = fmtTotalFinal;
    if (payDeliveryAmountEl) payDeliveryAmountEl.innerText = fmtTotalFinal;
    if (choiceOnlineAmountEl) choiceOnlineAmountEl.innerText = fmtTotalFinal;
    if (choiceDeliveryAmountEl) choiceDeliveryAmountEl.innerText = fmtTotalFinal;

    // Sincronizar con campo de producto para el JSON de Make
    const hiddenDetails = document.getElementById('hidden-details');

    if (hiddenDetails) {
        const textSummary = Object.values(cart).map(item => {
            const unitLabel = item.unit || item.unidad || 'kg';
            const displayQty = item.qty === 0.5 ? '1/2' : item.qty;
            let itemText;
            if (unitLabel.toLowerCase() === 'unidad' || unitLabel === '') {
                itemText = `${displayQty} ${pluralizar(item.qty, item.name)}`;
            } else if (unitLabel.toLowerCase().includes('kg') || unitLabel.toLowerCase().includes('kilo')) {
                const uKilo = item.qty <= 1 ? 'kilo' : 'kilos';
                itemText = `${displayQty} ${uKilo} ${item.name}`;
            } else {
                itemText = `${displayQty} ${pluralizar(item.qty, unitLabel)} ${item.name}`;
            }
            return itemText.toUpperCase();
        }).join(', ');

        hiddenDetails.value = textSummary;

        // Sincronizar también cantidad y total en el DOM (campos ocultos)
        const cantidadInput = document.querySelector('[name="cantidad"]');
        const totalInput = document.querySelector('[name="total"]');
        const creditoUsadoInput = document.querySelector('[name="credito_usado"]'); // v5.5

        if (cantidadInput) cantidadInput.value = Object.values(cart).reduce((acc, item) => acc + (item.qty || 1), 0);
        if (totalInput) totalInput.value = totalFinal; // Sincronizar el total REAL final
        if (creditoUsadoInput) creditoUsadoInput.value = actualDescuentoCredito;
    }

    // Also update modal if visible
    if (document.getElementById('cart-modal').style.display === 'flex') {
        updateCartModalContent();
    }

    // Actualizar chip neutro de envío junto al total y franja finita entre header y buscador
    const headerShipChip = document.getElementById('header-shipping-chip');
    const promoStrip = document.getElementById('shipping-promo-strip');
    const montoStr = `$${MIN_PURCHASE.toLocaleString('es-AR')}`;
    const montoEnvioStr = `$${costoEnvioConfig.toLocaleString('es-AR')}`;
    const montoEnvioGratisStr = `$${envioGratisDesdeConfig.toLocaleString('es-AR')}`;

    if (headerShipChip) {
        if (esRetiro) {
            headerShipChip.style.display = 'none';
        } else if (envioBonificado) {
            headerShipChip.style.display = 'inline-flex';
            headerShipChip.textContent = '🚚 Envío gratis ✓';
            headerShipChip.className = 'header-shipping-chip is-free';
        } else {
            headerShipChip.style.display = 'inline-flex';
            headerShipChip.textContent = `🚚 Envío ${montoEnvioStr}`;
            headerShipChip.className = 'header-shipping-chip';
        }
    }

    if (promoStrip) {
        if (esRetiro) {
            promoStrip.textContent = 'Retiro sin cargo';
            promoStrip.className = 'shipping-promo-strip is-free';
        } else if (envioBonificado) {
            promoStrip.textContent = '🎉 ¡Tenés envío gratis!';
            promoStrip.className = 'shipping-promo-strip is-free';
        } else {
            promoStrip.textContent = `🚚 Envío a domicilio ${montoEnvioStr} · GRATIS desde ${montoEnvioGratisStr}`;
            promoStrip.className = 'shipping-promo-strip';
        }
    }

    const headerMsg = document.getElementById('shipping-header-msg');
    if (headerMsg) {
        headerMsg.style.display = 'none';
    }

    const summaryShippingInfo = document.getElementById('summary-shipping-info');
    if (summaryShippingInfo) {
        if (esRetiro) {
            summaryShippingInfo.innerHTML = '';
            summaryShippingInfo.style.display = 'none';
        } else {
            summaryShippingInfo.style.display = '';
            if (envioBonificado) {
                summaryShippingInfo.innerHTML = `<ion-icon name="bicycle-outline"></ion-icon> <strong class="shipping-free-green">Envío a domicilio — Bonificado</strong>`;
            } else {
                summaryShippingInfo.innerHTML = `<ion-icon name="bicycle-outline"></ion-icon> Envío a domicilio $${costoEnvioConfig.toLocaleString('es-AR')} (bonificado desde <span id="envio-gratis-monto">${montoEnvioGratisStr}</span>)`;
            }
        }
    }

    // Globito de carrito en barra superior + panel flotante derecho + burbuja mobile
    const headerBadge = document.getElementById('header-cart-badge');
    if (headerBadge) {
        if (cartEntries.length > 0) {
            headerBadge.textContent = String(cartEntries.length);
            headerBadge.style.display = 'inline-flex';
        } else {
            headerBadge.style.display = 'none';
        }
    }

    const floatingItemsEl = document.getElementById('floating-cart-items');
    const floatingBadge = document.getElementById('floating-cart-count-badge');
    const floatingTotalEl = document.getElementById('floating-cart-total');
    const floatingBtn = document.getElementById('floating-cart-checkout-btn');
    const progressMinText = document.getElementById('progress-min-text');
    const progressMinFill = document.getElementById('progress-min-fill');
    const progressFreeText = document.getElementById('progress-free-text');
    const progressFreeFill = document.getElementById('progress-free-fill');

    if (floatingBadge) floatingBadge.textContent = String(cartEntries.length);
    const floatingTotalLabel = document.getElementById('floating-cart-total-label');
    if (floatingTotalLabel) floatingTotalLabel.textContent = tieneKg ? 'Total estimado' : 'Total';
    if (floatingTotalEl) floatingTotalEl.textContent = `$${totalFinal.toLocaleString('es-AR')}`;
    const floatingShippingRow = document.getElementById('floating-cart-shipping-row');
    const floatingShippingLabel = document.getElementById('floating-cart-shipping-label');
    const floatingShippingEl = document.getElementById('floating-cart-shipping-val');
    if (floatingShippingRow) floatingShippingRow.style.display = esRetiro ? 'none' : '';
    if (floatingShippingEl && !esRetiro) {
        if (envioBonificado) {
            if (floatingShippingLabel) floatingShippingLabel.textContent = 'Envío a domicilio — Bonificado';
            floatingShippingEl.innerHTML = `<del class="shipping-old-price">$${costoEnvioConfig.toLocaleString('es-AR')}</del> <strong class="shipping-free-green">$0</strong>`;
            floatingShippingEl.classList.add('shipping-free-green');
        } else {
            if (floatingShippingLabel) floatingShippingLabel.textContent = 'Envío a domicilio';
            floatingShippingEl.textContent = `$${costoEnvioConfig.toLocaleString('es-AR')}`;
            floatingShippingEl.classList.remove('shipping-free-green');
        }
    }

    if (floatingItemsEl) {
        if (cartEntries.length === 0) {
            floatingItemsEl.innerHTML = '<p class="floating-cart-empty">Todavía no agregaste productos.</p>';
        } else {
            floatingItemsEl.innerHTML = cartEntries.map(item => {
                const qtyDisp = formatearCantidadConUnidad(item.qty, item);
                const esKgFloat = esProductoPorKg(item);
                const esUnidPesoFloat = esUnidadAlPeso(item);
                const minusFloatLabel = esKgFloat ? 'Quitar ½ kg' : 'Quitar';
                const plusFloatLabel = esKgFloat ? 'Sumar ½ kg' : 'Sumar';
                const sub = Math.floor(item.price * item.qty);
                const subPrefix = (esKgFloat || esUnidPesoFloat) ? '≈ ' : '';
                const unitPriceFloat = `$${Math.floor(item.price).toLocaleString('es-AR')}${sufijoPrecioUnidad(item.unit || item.unidad || 'kg')}`;
                const esComboFloat = item.type === 'combo' || Boolean(item.es_combo);
                const prodRefFloat = esComboFloat ? item : (buscarProductoCatalogo(item.id, 'custom') || item);
                const enTopeFloat = !esComboFloat && llegoAlTopeStock(prodRefFloat, item.qty);
                const maxFloatHtml = enTopeFloat ? '<small class="stock-max-label">Máx. disponible</small>' : '';
                const incluyeFloat = esComboFloat ? (formatearProductosCombo(item.productos) || (Array.isArray(item.items) ? item.items.join(' · ') : '')) : '';
                const detailsFloat = (esComboFloat && incluyeFloat) ? `<details class="cart-combo-details"><summary>Ver qué incluye</summary><p>${incluyeFloat}</p></details>` : '';
                const onMinusFloat = esComboFloat ? `updateComboQty('${item.id}', -1)` : `updateCustomQty('${item.id}', -1, '${item.categoria || 'verduras'}')`;
                const onPlusFloat = esComboFloat ? `updateComboQty('${item.id}', 1)` : `updateCustomQty('${item.id}', 1, '${item.categoria || 'verduras'}')`;
                return `
                    <div class="floating-cart-item">
                        <div class="floating-cart-item-info">
                            <strong>${item.name}</strong>
                            <span>${subPrefix}$${sub.toLocaleString('es-AR')} <small class="floating-cart-unit-price">· ${unitPriceFloat}</small></span>
                            ${detailsFloat}
                            ${maxFloatHtml}
                        </div>
                        <div class="floating-cart-item-ctrl">
                            <button type="button" onclick="${onMinusFloat}" aria-label="${minusFloatLabel}" title="${minusFloatLabel}">−</button>
                            <span>${esComboFloat ? item.qty : qtyDisp}</span>
                            <button type="button" class="${enTopeFloat ? 'is-disabled' : ''}" onclick="${onPlusFloat}" ${enTopeFloat ? 'disabled aria-disabled="true"' : ''} aria-label="${plusFloatLabel}" title="${plusFloatLabel}">+</button>
                        </div>
                    </div>
                `;
            }).join('');
        }
    }

    const btnFullCart = document.getElementById('btn-floating-full-cart');
    const fullCartLabel = document.getElementById('floating-full-cart-label');
    if (btnFullCart) {
        btnFullCart.style.display = cartEntries.length > 0 ? 'inline-flex' : 'none';
    }
    if (fullCartLabel) {
        const n = cartEntries.length;
        fullCartLabel.textContent = `Ver pedido completo (${n} ${n === 1 ? 'producto' : 'productos'})`;
    }

    const pctMin = Math.min(100, Math.round((total / MIN_PURCHASE) * 100));
    if (progressMinFill) progressMinFill.style.width = `${pctMin}%`;
    if (progressMinText) {
        progressMinText.textContent = total >= MIN_PURCHASE
            ? `Mínimo alcanzado ($${MIN_PURCHASE.toLocaleString('es-AR')}) ✓`
            : `Te faltan $${Math.ceil(MIN_PURCHASE - total).toLocaleString('es-AR')} para el mínimo`;
    }

    const avisoEnvioFloat = evaluarAvisoEnvioBonificado(subtotalNeto, esRetiro);
    const progressFreeWrap = (progressFreeText && typeof progressFreeText.closest === 'function') ? progressFreeText.closest('.progress-line') : null;
    if (progressFreeWrap) progressFreeWrap.style.display = avisoEnvioFloat.visible ? '' : 'none';
    if (progressFreeFill) progressFreeFill.style.width = `${avisoEnvioFloat.pct}%`;
    if (progressFreeText) {
        if (avisoEnvioFloat.bonificado) {
            progressFreeText.innerHTML = `<strong class="shipping-free-green">${avisoEnvioFloat.texto}</strong>`;
        } else {
            progressFreeText.textContent = avisoEnvioFloat.texto;
        }
    }

    if (floatingBtn) {
        floatingBtn.disabled = cartEntries.length === 0 || total < MIN_PURCHASE;
    }

    // Burbuja flotante en celular (390 px)
    const mobileBubble = document.getElementById('mobile-cart-bubble');
    const mobileBubbleCount = document.getElementById('mobile-bubble-count');
    const mobileBubbleEst = document.getElementById('mobile-bubble-est');
    const mobileBubbleTotal = document.getElementById('mobile-bubble-total');
    const mobileBubbleShipping = document.getElementById('mobile-bubble-shipping');
    const mobileBubbleFullBtn = document.getElementById('mobile-bubble-full-btn');
    if (mobileBubble) {
        if (estaTiendaBloqueada() || activeView === 'checkout') {
            mobileBubble.style.display = 'none';
        } else {
            mobileBubble.style.display = 'inline-flex';
            if (mobileBubbleCount) mobileBubbleCount.textContent = String(cartEntries.length);
            if (mobileBubbleEst) mobileBubbleEst.style.display = (cartEntries.length > 0 && tieneKg) ? 'inline-block' : 'none';
            if (mobileBubbleTotal) mobileBubbleTotal.textContent = `$${totalFinal.toLocaleString('es-AR')}`;
            if (mobileBubbleFullBtn) {
                if (cartEntries.length > 0) {
                    const n = cartEntries.length;
                    mobileBubbleFullBtn.style.display = 'inline-flex';
                    mobileBubbleFullBtn.textContent = `Ver pedido completo (${n} ${n === 1 ? 'producto' : 'productos'})`;
                } else {
                    mobileBubbleFullBtn.style.display = 'none';
                }
            }
            if (mobileBubbleShipping) {
                if (total === 0 || esRetiro) {
                    mobileBubbleShipping.style.display = 'none';
                    mobileBubbleShipping.textContent = '';
                    mobileBubbleShipping.classList.remove('is-free');
                } else if (envioBonificado) {
                    mobileBubbleShipping.style.display = 'inline-flex';
                    mobileBubbleShipping.textContent = 'Envío bonificado';
                    mobileBubbleShipping.classList.add('is-free');
                } else {
                    mobileBubbleShipping.style.display = 'inline-flex';
                    mobileBubbleShipping.textContent = `Envío $${costoEnvioConfig.toLocaleString('es-AR')}`;
                    mobileBubbleShipping.classList.remove('is-free');
                }
            }
        }
    }

    if (total >= MIN_PURCHASE) {
        const spanMinima = document.getElementById('compra-minima-monto');
        if (spanMinima) spanMinima.textContent = 'ALCANZADO';

        if (minMsg) {
            minMsg.style.color = '#27ae60';
            minMsg.innerHTML = 'Compra mínima: <span id="compra-minima-monto">ALCANZADO</span>';
        }
        
        // Habilitar botón de envío SOLO si los precios se cargaron exitosamente
        if (preciosCargadosOk) {
            submitBtn.disabled = false;
            submitBtn.classList.remove('btn-disabled');
        } else {
            submitBtn.disabled = true;
            submitBtn.classList.add('btn-disabled');
        }
    } else {
        const spanMinima = document.getElementById('compra-minima-monto');
        if (spanMinima) spanMinima.textContent = montoStr;

        if (minMsg) {
            minMsg.style.color = '#e74c3c';
            const faltante = Math.ceil(MIN_PURCHASE - total);
            const faltanteStr = `$${faltante.toLocaleString('es-AR')}`;
            minMsg.innerHTML = `Compra mínima: <span id="compra-minima-monto">${montoStr}</span> · <span class="min-faltante-text">Te faltan ${faltanteStr} para el pedido mínimo</span>`;
        }

        submitBtn.disabled = true;
        submitBtn.classList.add('btn-disabled');
    }

    actualizarTextoBotonFinalizar();
    const v2MobSubmit = document.getElementById('checkout-v2-mobile-submit');
    if (v2MobSubmit && submitBtn) {
        v2MobSubmit.disabled = Boolean(submitBtn.disabled);
        if (v2MobSubmit.classList) v2MobSubmit.classList.toggle('btn-disabled', Boolean(submitBtn.disabled));
    }
}

let tipoDireccionSeleccionado = 'calle';

function seleccionarTipoDireccion(tipo) {
    tipoDireccionSeleccionado = tipo === 'barrio' ? 'barrio' : 'calle';
    const btnCalle = document.getElementById('addr-type-calle');
    const btnBarrio = document.getElementById('addr-type-barrio');
    const boxCalle = document.getElementById('addr-fields-calle');
    const boxBarrio = document.getElementById('addr-fields-barrio');
    if (btnCalle && btnCalle.classList) btnCalle.classList.toggle('active', tipoDireccionSeleccionado === 'calle');
    if (btnBarrio && btnBarrio.classList) btnBarrio.classList.toggle('active', tipoDireccionSeleccionado === 'barrio');
    if (boxCalle) boxCalle.style.display = tipoDireccionSeleccionado === 'calle' ? 'grid' : 'none';
    if (boxBarrio) boxBarrio.style.display = tipoDireccionSeleccionado === 'barrio' ? 'grid' : 'none';
    ['addr-calle', 'addr-altura', 'addr-barrio', 'addr-barrio-calle', 'addr-lote'].forEach((id) => {
        limpiarErrorCampo(document.getElementById(id));
    });
    componerDireccionFormulario();
}

function mostrarErrorCampo(el, mensaje) {
    if (!el) return;
    if (el.classList) el.classList.add('campo-invalido');
    if (el.setAttribute) el.setAttribute('aria-invalid', 'true');
    const parent = el.parentElement;
    if (!parent) return;
    let msgEl = parent.querySelector ? parent.querySelector('.campo-error-msg') : null;
    if (!msgEl && typeof document !== 'undefined' && document.createElement) {
        msgEl = document.createElement('span');
        msgEl.className = 'campo-error-msg';
        msgEl.setAttribute('role', 'alert');
        if (parent.appendChild) parent.appendChild(msgEl);
    }
    if (msgEl) msgEl.textContent = mensaje;
}

function limpiarErrorCampo(el) {
    if (!el) return;
    if (el.classList) el.classList.remove('campo-invalido');
    if (el.removeAttribute) el.removeAttribute('aria-invalid');
    const parent = el.parentElement;
    const msgEl = (parent && parent.querySelector) ? parent.querySelector('.campo-error-msg') : null;
    if (msgEl && msgEl.remove) msgEl.remove();
}

function componerDireccionFormulario() {
    const hiddenDir = document.getElementById('address') || document.querySelector('[name="direccion"]');
    if (!document.getElementById('addr-calle') && !document.getElementById('addr-barrio')) {
        const legacyVal = (hiddenDir?.value || '').trim();
        return {
            ok: Boolean(legacyVal && /\d/.test(legacyVal)),
            error: 'Completá la dirección: calle y altura, o barrio y lote.',
            direccion: legacyVal,
            barrio: '',
            lote: ''
        };
    }

    let direccion = '';
    let barrio = '';
    let lote = '';
    if (tipoDireccionSeleccionado === 'barrio') {
        barrio = (document.getElementById('addr-barrio')?.value || '').trim();
        const barrioCalle = (document.getElementById('addr-barrio-calle')?.value || '').trim();
        lote = (document.getElementById('addr-lote')?.value || '').trim();
        if (!barrio || !barrioCalle || !/\d/.test(barrioCalle) || !lote) {
            if (hiddenDir) hiddenDir.value = '';
            return { ok: false, error: 'Completá el nombre del barrio cerrado, calle y número, y lote o casa.', direccion: '', barrio, lote };
        }
        direccion = `Barrio ${barrio}, ${barrioCalle}, Lote/Casa ${lote}`;
    } else {
        const calle = (document.getElementById('addr-calle')?.value || '').trim();
        const altura = (document.getElementById('addr-altura')?.value || '').trim();
        if (!calle || !altura || !/\d/.test(altura)) {
            if (hiddenDir) hiddenDir.value = '';
            return { ok: false, error: 'Completá la calle y la altura numérica.', direccion: '', barrio: '', lote: '' };
        }
        direccion = `${calle} ${altura}`;
    }
    if (hiddenDir) hiddenDir.value = direccion;
    return { ok: true, error: '', direccion, barrio, lote };
}

function validarCamposCheckout() {
    const hasStructured = Boolean(document.getElementById('addr-calle') || document.getElementById('addr-barrio'));
    let primerInvalido = null;
    const marcar = (el, msg) => {
        mostrarErrorCampo(el, msg);
        if (!primerInvalido && el) primerInvalido = el;
    };

    const elNombre = document.getElementById('fullname') || document.querySelector('[name="nombre"]');
    const elTel = document.getElementById('phone') || document.querySelector('[name="telefono"]');
    const elEmail = document.getElementById('email') || document.querySelector('[name="email"]');
    const elLoc = document.getElementById('locality') || document.querySelector('[name="localidad"]');

    const nombre = (elNombre?.value || '').trim();
    const telefono = (elTel?.value || '').trim();
    const telDigitos = telefono.replace(/\D/g, '');
    const email = (elEmail?.value || '').trim();
    const localidad = (elLoc?.value || '').trim();

    if (!nombre) marcar(elNombre, 'Falta tu nombre');
    else limpiarErrorCampo(elNombre);

    if (!telefono) marcar(elTel, 'Falta el teléfono');
    else if (telDigitos.length < 10) marcar(elTel, 'Ingresá al menos 10 dígitos');
    else limpiarErrorCampo(elTel);

    if (elEmail) {
        if (!email) marcar(elEmail, 'Falta el correo');
        else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) marcar(elEmail, 'Correo inválido');
        else limpiarErrorCampo(elEmail);
    }

    if (elLoc) {
        if (!localidad) marcar(elLoc, 'Elegí una localidad');
        else limpiarErrorCampo(elLoc);
    }

    if (hasStructured) {
        if (tipoDireccionSeleccionado === 'barrio') {
            const elBarrio = document.getElementById('addr-barrio');
            const elBarrioCalle = document.getElementById('addr-barrio-calle');
            const elLote = document.getElementById('addr-lote');
            if (!(elBarrio?.value || '').trim()) marcar(elBarrio, 'Falta el nombre del barrio');
            else limpiarErrorCampo(elBarrio);
            if (elBarrioCalle) {
                const bcVal = (elBarrioCalle.value || '').trim();
                if (!bcVal || !/\d/.test(bcVal)) marcar(elBarrioCalle, 'Falta calle y número');
                else limpiarErrorCampo(elBarrioCalle);
            }
            if (!(elLote?.value || '').trim()) marcar(elLote, 'Falta el lote o casa');
            else limpiarErrorCampo(elLote);
        } else {
            const elCalle = document.getElementById('addr-calle');
            const elAltura = document.getElementById('addr-altura');
            if (!(elCalle?.value || '').trim()) marcar(elCalle, 'Falta la calle');
            else limpiarErrorCampo(elCalle);
            const alturaVal = (elAltura?.value || '').trim();
            if (!alturaVal || !/\d/.test(alturaVal)) marcar(elAltura, 'Falta la altura');
            else limpiarErrorCampo(elAltura);
        }
    }

    const dirInfo = componerDireccionFormulario();
    if (!hasStructured && !dirInfo.ok) {
        const elAddrLegacy = document.getElementById('address') || document.querySelector('[name="direccion"]');
        marcar(elAddrLegacy, dirInfo.error);
    }

    if (primerInvalido) {
        try { primerInvalido.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
        try { primerInvalido.focus({ preventScroll: true }); } catch (e) { try { primerInvalido.focus(); } catch (e2) {} }
        return { ok: false, nombre, telefono, dirInfo };
    }
    return { ok: true, nombre, telefono, dirInfo };
}

if (typeof document !== 'undefined') {
    ['fullname', 'phone', 'email', 'locality', 'addr-calle', 'addr-altura', 'addr-barrio', 'addr-barrio-calle', 'addr-lote'].forEach((id) => {
        const el = document.getElementById(id);
        if (el && el.addEventListener) {
            const ev = id === 'locality' ? 'change' : 'input';
            el.addEventListener(ev, () => {
                limpiarErrorCampo(el);
                if (id.startsWith('addr-')) componerDireccionFormulario();
            });
            if (id === 'locality') {
                el.addEventListener('input', () => limpiarErrorCampo(el));
            }
        }
    });
}

async function handleOrderSubmit(e) {
    e.preventDefault();
    
    // Bloqueo estricto si la tienda está en modo Próximamente
    if (estaTiendaBloqueada()) {
        alert('La tienda está en modo Próximamente. No se pueden realizar pedidos por el momento.');
        return;
    }

    // Bloqueo estricto si los precios no están cargados correctamente
    if (!preciosCargadosOk) {
        deshabilitarBotonFinalizar();
        alert("No pudimos cargar los precios actualizados. Reintenta en unos minutos");
        return;
    }

    // Validación de seguridad adicional
    if (Object.keys(cart).length === 0) {
        alert('El carrito está vacío');
        return;
    }

    // Validación inline de todos los campos obligatorios (sin globitos nativos)
    const valRes = validarCamposCheckout();
    if (!valRes.ok) return;

    processOrder(e.target);
}

async function processOrder(form) {
    if (estaTiendaBloqueada()) return;
    if (orderSubmitting) return;
    orderSubmitting = true;

    const perfNow = () => (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
    const perfT0 = perfNow();
    let perfTokenMs = 0;
    let perfArmadoMs = 0;
    let perfServerMs = 0;

    const submitBtn = document.getElementById('submit-btn');
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerText = metodoPagoSeleccionado === METODO_PAGO_ONLINE ? 'Preparando tu pago…' : 'Enviando...';
    }

    // Validación de LOGIN obligatorio antes de enviar pedido
    if (!window.userUID) {
        orderSubmitting = false;
        if (submitBtn) {
            submitBtn.disabled = false;
            actualizarTextoBotonFinalizar();
        }
        window.continuarCheckoutPostLogin = true;
        const mensajeLogin = "Ingresá con Google para finalizar tu pedido: así guardamos tu cupón de bienvenida y tus créditos y te contactamos por tu pedido";
        if (typeof window.solicitarLoginGoogle === 'function') {
            window.solicitarLoginGoogle(mensajeLogin);
        } else {
            alert(mensajeLogin);
            const btnLogin = document.getElementById('btn-login-google-popup');
            if (btnLogin) btnLogin.click();
        }
        return;
    }

    // Validación de seguridad adicional
    if (Object.keys(cart).length === 0) {
        alert('El carrito está vacío');
        orderSubmitting = false;
        if (submitBtn) {
            submitBtn.disabled = false;
            actualizarTextoBotonFinalizar();
        }
        return;
    }

    // 4. Validación inline de todos los campos obligatorios (sin globitos nativos)
    const valRes = validarCamposCheckout();
    if (!valRes.ok) {
        orderSubmitting = false;
        if (submitBtn) {
            submitBtn.disabled = false;
            actualizarTextoBotonFinalizar();
        }
        return;
    }
    const { nombre, telefono, dirInfo } = valRes;
    const direccion = dirInfo.direccion;

    // Disparar obtención de id_token en paralelo mientras se valida entrega y se arma el payload
    const perfTokenT0 = perfNow();
    const tokenPromise = (typeof window.obtenerIdTokenWeb === 'function')
        ? Promise.resolve().then(() => window.obtenerIdTokenWeb()).catch(() => '').then((tok) => {
            perfTokenMs = Math.round(perfNow() - perfTokenT0);
            return tok || '';
        })
        : Promise.resolve('');

    // Revalidación de entrega en base a la hora actual del servidor
    const ahoraReval = obtenerAhoraServidor();
    const diaSeleccionado = document.querySelector('[name="dia_entrega"]').value;
    const entregaParseada = (typeof parseDiaEntrega === 'function' ? parseDiaEntrega(diaSeleccionado) : null);
    const horizonte = (typeof HORIZONTE_DIAS !== 'undefined' ? HORIZONTE_DIAS : 14);

    const esValida = entregaParseada && (typeof validarEntrega === 'function'
        ? validarEntrega(entregaParseada.ymd, entregaParseada.bloque, ahoraReval, feriadosCerrados, horizonte)
        : true);

    if (!esValida) {
        orderSubmitting = false;
        if (submitBtn) {
            submitBtn.disabled = false;
            actualizarTextoBotonFinalizar();
        }
        actualizarSelectorEntregas();
        alert("Paso el horario de corte: elegi una nueva entrega");
        const selectEntrega = document.getElementById('delivery-day');
        if (selectEntrega) {
            selectEntrega.focus();
            selectEntrega.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        return;
    }

    const perfArmadoT0 = perfNow();
    sincronizarHorarioEntrega();
    const horarioSeleccionado = document.querySelector('[name="horario_entrega"]')?.value || '';

    // 5. Construcción del objeto JSON PLANO (16 campos para Google Sheets)
    // Generar datos adicionales y sincronizar campos ocultos en el DOM
    const numeroPedido = 'HU-' + Date.now().toString().slice(-6);
    const fechaActual = new Date().toLocaleString('es-AR');

    document.querySelector('[name="numero_pedido"]').value = numeroPedido;
    document.querySelector('[name="fecha"]').value = fechaActual;
    document.querySelector('[name="fecha_entrega"]').value = diaSeleccionado + (horarioSeleccionado ? " (" + horarioSeleccionado + ")" : "");
    document.querySelector('[name="ficha_entrega"]').value = `https://www.huertaurbana.com.ar/pedido/${numeroPedido}`;

    // Captura robusta de datos del formulario usando FormData
    const formData = new FormData(form);
    const metodoPago = metodoPagoSeleccionado;

    const baseTotal = Object.values(cart).reduce((acc, item) => acc + (item.price * item.qty), 0);
    const { descuentoCupon, costoEnvio, totalFinal } = calcularTotalesCarrito(baseTotal);

    // Armar detalle_json: combos envían combo_id + es_combo; Market incluye EAN; Huerta igual que hoy
    const detalleJson = Object.values(cart).map(item => {
        if (item.type === 'combo' || item.es_combo) {
            return {
                id: item.combo_id || item.id,
                combo_id: item.combo_id || item.id,
                es_combo: true,
                producto: item.name,
                nombre: item.name,
                cantidad: item.qty,
                precio: item.price,
                unidad: 'combo'
            };
        }
        const esMarket = item.categoria === 'market' || item.seccion === 'market' || !!item.codigo_ean;
        const nombreCompleto = item.rawName || item.name;
        const esUnidPesoDet = esUnidadAlPeso(item);
        const out = {
            id: esMarket ? (item.codigo_ean || item.rawId || item.id) : (item.rawId || item.id),
            producto: nombreCompleto,
            nombre: nombreCompleto,
            cantidad: item.qty,
            precio: esUnidPesoDet ? (item.precio_estimado_unidad || item.price) : item.price,
            unidad: item.unit || 'kg'
        };
        if (esUnidPesoDet) {
            if (item.precio_kg !== null && item.precio_kg !== undefined) out.precio_kg = item.precio_kg;
            if (item.peso_aprox_kg !== null && item.peso_aprox_kg !== undefined) out.peso_aprox_kg = item.peso_aprox_kg;
        }
        if (esMarket && item.codigo_ean) {
            out.codigo_ean = item.codigo_ean;
        }
        return out;
    });
    perfArmadoMs = Math.round(perfNow() - perfArmadoT0);

    // Esperar id_token (que ya estaba en vuelo en paralelo); si vino vacío, reintentar con forceRefresh
    let idToken = await tokenPromise;
    if (typeof window.obtenerIdTokenWeb === 'function' && !idToken) {
        const perfRetryT0 = perfNow();
        try { idToken = await window.obtenerIdTokenWeb(true); } catch (eTok2) { idToken = ''; }
        perfTokenMs += Math.round(perfNow() - perfRetryT0);
        if (!idToken) {
            orderSubmitting = false;
            if (submitBtn) {
                submitBtn.disabled = false;
                actualizarTextoBotonFinalizar();
            }
            window.continuarCheckoutPostLogin = true;
            const msgSesion = "Tu sesión de Google venció. Volvé a iniciar sesión para enviar tu pedido.";
            if (typeof window.solicitarLoginGoogle === 'function') {
                window.solicitarLoginGoogle(msgSesion);
            } else {
                alert(msgSesion);
            }
            return;
        }
    }

    const orderData = {
        "accion": "crearPedidoWeb",
        "id_token": idToken,
        "numero_pedido": formData.get("numero_pedido"),
        "fecha": formData.get("fecha"),
        "nombre": nombre,
        "telefono": telefono,
        "email": formData.get("email"),
        "direccion": direccion,
        "localidad": formData.get("localidad"),
        "dia_entrega": formData.get("dia_entrega"),
        "horario_entrega": formData.get("horario_entrega"),
        "metodo_pago": metodoPago,
        "producto": formData.get("producto"),
        "cantidad": formData.get("cantidad"),
        "costo_envio": costoEnvio,
        "total": totalFinal,
        "cupon": cuponAplicado ? cuponAplicado.codigo : '',
        "cupon_codigo": cupon_codigo,
        "cupon_descuento": descuentoCupon,
        "uid": window.userUID || '',
        "credito_usado": credito_usado,
        "codigo_referido_usado": codigo_referido_usado,
        "descuento": descuentoCupon,
        "acepto_tyc": "SI",
        "acepto_publicidad": "SI",
        "observaciones": formData.get("observaciones") || 'Sin observaciones',
        "fecha_entrega": formData.get("fecha_entrega"),
        "ficha_entrega": formData.get("ficha_entrega"),
        "detalle_json": detalleJson
    };

    if (dirInfo.barrio) orderData.barrio = dirInfo.barrio;
    if (dirInfo.lote) orderData.lote = dirInfo.lote;

    if (metodoPago === METODO_PAGO_ONLINE) {
        orderData.web_url = (typeof window !== 'undefined' && window.location && window.location.origin)
            ? window.location.origin
            : '';
    }

    const errBox = document.getElementById('online-payment-error-box');
    if (errBox) errBox.style.display = 'none';

    console.log("Enviando pedido a crearPedidoWeb:", orderData);

    const timeoutMs = metodoPago === METODO_PAGO_ONLINE ? 60000 : 30000;
    const pedidoController = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    const pedidoTimer = pedidoController ? setTimeout(() => pedidoController.abort(), timeoutMs) : null;

    const esErrorSesion = (txt) => /(sesi[oó]n|token|autentic|no autorizad|unauthorized|inici[aá]\s+sesi[oó]n|expirad|invalid\s+id)/i.test(String(txt || ''));

    const enviarPedidoAlServidor = async (tokenUsado) => {
        const payload = { ...orderData, id_token: tokenUsado };
        const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        const tmr = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
        try {
            const resp = await fetch(APPS_SCRIPT_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain' },
                body: JSON.stringify(payload),
                ...(ctrl ? { signal: ctrl.signal } : {})
            });
            if (tmr) clearTimeout(tmr);
            if (!resp.ok) throw new Error(`Error en el servidor (HTTP ${resp.status})`);
            return await resp.json();
        } catch (errEnv) {
            if (tmr) clearTimeout(tmr);
            throw errEnv;
        }
    };

    const perfServerT0 = perfNow();
    try {
        let resData = await enviarPedidoAlServidor(idToken);
        perfServerMs = Math.round(perfNow() - perfServerT0);

        // Si el servidor rechaza por sesión/token vencido, renovar en silencio y reintentar UNA vez
        if ((!resData || !resData.ok) && esErrorSesion(resData?.error) && typeof window.obtenerIdTokenWeb === 'function') {
            let nuevoToken = '';
            try { nuevoToken = await window.obtenerIdTokenWeb(true); } catch (eRen) { nuevoToken = ''; }
            if (nuevoToken) {
                idToken = nuevoToken;
                resData = await enviarPedidoAlServidor(idToken);
                perfServerMs = Math.round(perfNow() - perfServerT0);
            }
            if ((!resData || !resData.ok) && esErrorSesion(resData?.error)) {
                window.continuarCheckoutPostLogin = true;
                const msgSesion = "Tu sesión de Google venció. Volvé a iniciar sesión para enviar tu pedido (no perdiste tu carrito ni tus datos).";
                if (typeof window.solicitarLoginGoogle === 'function') {
                    window.solicitarLoginGoogle(msgSesion);
                } else {
                    alert(msgSesion);
                }
                return;
            }
        }

        if (!resData || !resData.ok) {
            if (Array.isArray(resData?.faltantes) && resData.faltantes.length > 0) {
                const resAdj = aplicarFaltantesEnCarrito(resData.faltantes);
                mostrarModalAjusteStock(resAdj);
                silenciarAvisoReconciliacion = true;
                try { await cargarPrecios(true, true); } finally { silenciarAvisoReconciliacion = false; }
                return;
            }
            const errTxt = String((resData && resData.error) || 'No se pudo registrar el pedido.');
            let msgCliente = errTxt;
            if (/fuera de zona|localidad|no entregamos/i.test(errTxt)) {
                msgCliente = `${errTxt} Revisá tu localidad o escribinos por WhatsApp.`;
            } else if (/m[ií]nimo/i.test(errTxt)) {
                msgCliente = `${errTxt} El pedido mínimo es $${MIN_PURCHASE.toLocaleString('es-AR')}.`;
            } else if (/precio/i.test(errTxt)) {
                msgCliente = `Uno de los precios cambió. Actualizamos el catálogo para que revises tu pedido antes de confirmar.`;
            } else if (/(nos quedamos sin|stock|sin stock|disponible)/i.test(errTxt)) {
                msgCliente = errTxt;
            }
            if (/(nos quedamos sin|precio|stock|sin stock|disponible|minimo|mínimo)/i.test(errTxt)) {
                silenciarAvisoReconciliacion = true;
                try { await cargarPrecios(true, true); } finally { silenciarAvisoReconciliacion = false; }
            }
            throw new Error(msgCliente);
        }

        // crearPedidoWeb ya devuelve resData.total con el envío incluido (no volver a sumarlo)
        const totalConfirmado = (resData.total !== undefined && resData.total !== null) ? Number(resData.total) : totalFinal;
        const numeroConfirmado = resData.numero_pedido || numeroPedido;

        // Si es pago al recibir: muestra cartel de confirmación
        if (metodoPago === METODO_PAGO_AL_RECIBIR) {
            console.debug('[CHECKOUT PERF]', {
                metodo: metodoPago,
                tokenMs: perfTokenMs,
                armadoMs: perfArmadoMs,
                crearPedidoWebMs: perfServerMs,
                redireccionMs: 0,
                totalMs: Math.round(perfNow() - perfT0)
            });
            if (typeof window.cargarMiCuenta === 'function' && window.obtenerIdTokenWeb) {
                // Refrescar saldo/referidos en segundo plano
                window.cargarMiCuenta({ displayName: nombre, email: formData.get("email") || '' }).catch(() => {});
            }
            mostrarConfirmacionAlRecibir({
                numeroPedido: numeroConfirmado,
                totalNum: totalConfirmado,
                diaSeleccionado,
                horarioSeleccionado,
                direccion,
                localidad: formData.get("localidad") || '',
                cartSnapshot: { ...cart }
            });
            return;
        }

        // Flujo ONLINE (Mercado Pago)
        const mpUrl = resData.url || resData.init_point;
        const esMpValido = mpUrl && typeof mpUrl === 'string' && (
            mpUrl.startsWith('https://www.mercadopago.com') ||
            mpUrl.startsWith('https://mercadopago.com') ||
            mpUrl.startsWith('https://www.mercadopago.com.ar') ||
            mpUrl.startsWith('https://mercadopago.com.ar')
        );

        if (esMpValido) {
            const perfRedirectT0 = perfNow();
            try {
                localStorage.setItem(MP_RETRY_STORAGE_KEY, JSON.stringify({
                    numeroPedido: numeroConfirmado,
                    initPoint: mpUrl,
                    total: totalConfirmado,
                    tienePorKg: carritoTienePorKg(cart),
                    createdAt: Date.now()
                }));
            } catch (e) {}

            // Si el servidor devolvió un total distinto al mostrado, pedir confirmación antes de redirigir a MP
            if (Math.abs(totalConfirmado - totalFinal) > 1) {
                mostrarConfirmacionTotalServidor(totalFinal, totalConfirmado, () => {
                    window.location.assign(mpUrl);
                });
                return;
            }

            const perfRedirectMs = Math.round(perfNow() - perfRedirectT0);
            console.debug('[CHECKOUT PERF]', {
                metodo: metodoPago,
                tokenMs: perfTokenMs,
                armadoMs: perfArmadoMs,
                crearPedidoWebMs: perfServerMs,
                redireccionMs: perfRedirectMs,
                totalMs: Math.round(perfNow() - perfT0)
            });
            window.location.assign(mpUrl);
            return;
        } else {
            console.warn("crearPedidoWeb registró el pedido pero no devolvió init_point de Mercado Pago:", resData);
            mostrarErrorPagoOnline('No pudimos iniciar el pago con Mercado Pago. Podés probar de nuevo o elegir "Pagar al recibir".');
            return;
        }
    } catch (error) {
        if (pedidoTimer) clearTimeout(pedidoTimer);
        console.error('Error al enviar el pedido:', error);
        const esTimeout = error && error.name === 'AbortError';
        const msgError = esTimeout
            ? 'No pudimos confirmar si tu pedido entró. Revisá tu mail o escribinos por WhatsApp antes de volver a intentar.'
            : (error?.message || (metodoPago === METODO_PAGO_ONLINE
                ? 'Hubo un problema al conectar con Mercado Pago. Podés reintentar o elegir "Pagar al recibir".'
                : 'Hubo un error al enviar el pedido. Por favor, intenta de nuevo o contáctanos por WhatsApp.'));
        if (metodoPago === METODO_PAGO_ONLINE) {
            mostrarErrorPagoOnline(msgError);
        } else {
            alert(msgError);
        }
    } finally {
        if (pedidoTimer) clearTimeout(pedidoTimer);
        orderSubmitting = false;
        if (submitBtn) {
            submitBtn.disabled = false;
            actualizarTextoBotonFinalizar();
        }
    }
}

function mostrarConfirmacionAlRecibir(arg1, arg2, arg3, arg4) {
    let datos = {};
    if (typeof arg1 === 'object' && arg1 !== null) {
        datos = arg1;
    } else {
        datos = {
            numeroPedido: arg1,
            totalNum: arg2,
            diaSeleccionado: arg3,
            horarioSeleccionado: arg4,
            direccion: document.querySelector('[name="direccion"]')?.value || '',
            localidad: document.querySelector('[name="localidad"]')?.value || '',
            cartSnapshot: { ...cart }
        };
    }

    const { numeroPedido, totalNum, diaSeleccionado, horarioSeleccionado, direccion, localidad, cartSnapshot } = datos;

    const orderNumEl = document.getElementById('success-order-num');
    const orderTotalEl = document.getElementById('success-order-total');
    const orderDeliveryEl = document.getElementById('success-order-delivery');
    const orderAddressEl = document.getElementById('success-order-address');
    const orderProductsEl = document.getElementById('success-order-products');
    const waBtn = document.getElementById('success-whatsapp-btn');

    if (orderNumEl) orderNumEl.textContent = numeroPedido || 'HU-000000';
    const totalFormateado = `$${Math.round(totalNum || 0).toLocaleString('es-AR')}`;
    if (orderTotalEl) orderTotalEl.textContent = totalFormateado;
    const successShipBadge = document.getElementById('success-order-shipping-badge');
    if (successShipBadge) {
        const esBonifConf = Boolean(datos.envioBonificado || (!datos.esRetiro && calcularTotalesCarrito(Object.values(cartSnapshot || cart).reduce((a, i) => a + (i.price * i.qty), 0)).envioBonificado));
        successShipBadge.style.display = esBonifConf ? 'inline' : 'none';
    }

    const entregaFormateada = formatearEntregaParaResumen(diaSeleccionado, horarioSeleccionado);
    if (orderDeliveryEl) orderDeliveryEl.textContent = entregaFormateada;

    const dirTexto = [direccion, localidad].filter(Boolean).join(', ') || 'Dirección registrada en el pedido';
    if (orderAddressEl) orderAddressEl.textContent = dirTexto;

    // Detalle de productos con cantidades
    const items = Object.values(cartSnapshot && Object.keys(cartSnapshot).length > 0 ? cartSnapshot : cart);
    const qtyEl = document.getElementById('success-order-qty');
    const countEl = document.getElementById('success-products-count');
    const detailsEl = document.getElementById('success-products-details');
    if (qtyEl) qtyEl.textContent = `${items.length} ${items.length === 1 ? 'producto' : 'productos'}`;
    if (countEl) countEl.textContent = String(items.length);
    if (detailsEl && 'open' in detailsEl) detailsEl.open = false;
    const successPesoNote = document.getElementById('success-peso-note');
    if (successPesoNote) successPesoNote.style.display = items.some(esProductoPorKg) ? 'block' : 'none';
    let productsListHtml = '';
    const productosTextoList = [];

    items.forEach(item => {
        const esComboConf = item.type === 'combo' || Boolean(item.es_combo);
        const esUnidPesoConf = esUnidadAlPeso(item);
        const itemText = esComboConf
            ? `${item.qty} ${item.name}`
            : (esUnidPesoConf && item.peso_aprox_kg
                ? `${item.qty} u. ${item.name} (aprox. ${String(Math.round(item.qty * Number(item.peso_aprox_kg) * 100) / 100).replace('.', ',')} kg)`
                : `${formatearCantidadConUnidad(item.qty, item)} ${item.name}`);
        let subtotal = (item.unit === 'g') ? (item.price / 1000) * item.qty : item.price * item.qty;
        const subPrefix = (esProductoPorKg(item) || esUnidPesoConf) ? '≈ ' : '';
        const subtotalStr = `${subPrefix}$${Math.floor(subtotal).toLocaleString('es-AR')}`;

        productsListHtml += `
            <div class="success-product-row">
                <span class="success-product-name">${itemText}</span>
                <span class="success-product-subtotal">${subtotalStr}</span>
            </div>
        `;
        productosTextoList.push(`• ${itemText} (${subtotalStr})`);
    });

    if (orderProductsEl) {
        orderProductsEl.innerHTML = productsListHtml || '<div class="success-product-row"><span>Productos seleccionados</span></div>';
    }

    if (waBtn) {
        const textoProductos = productosTextoList.length > 0 ? productosTextoList.join('\n') : 'Productos del pedido';
        const mensajeWa = `¡Hola Huerta Urbana! Quiero enviar el detalle de mi pedido:
*Pedido:* ${numeroPedido}
*Estado:* Pendiente de pago (pagás al recibir)
*Productos:*
${textoProductos}
*Total estimado:* ${totalFormateado} (puede variar según el peso real)
*Dirección:* ${dirTexto}
*Entrega:* ${entregaFormateada}

Por favor confírmenme la recepción. ¡Muchas gracias!`;

        waBtn.href = `https://wa.me/${obtenerWhatsappNegocio()}?text=${encodeURIComponent(mensajeWa)}`;
    }

    const orderForm = document.getElementById('order-form');
    if (orderForm) orderForm.reset();
    cart = {};
    updateSummary();

    const successModal = document.getElementById('success-modal');
    if (successModal) {
        successModal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
    }
}

function formatearEntregaParaResumen(diaStr, horarioStr) {
    if (!diaStr) return 'A coordinar';
    const parsed = (typeof parseDiaEntrega === 'function' ? parseDiaEntrega(diaStr) : null);
    if (parsed && parsed.ymd && parsed.bloque) {
        const [y, m, d] = parsed.ymd.split('-');
        const dow = (typeof dowDeYmd === 'function' 
            ? dowDeYmd(parsed.ymd) 
            : new Date(Date.UTC(Number(y), Number(m)-1, Number(d))).getUTCDay());
        const diasNombres = (typeof DIAS !== 'undefined' 
            ? DIAS 
            : ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"]);
        const nombresConTilde = {
            "Domingo": "Domingo", "Lunes": "Lunes", "Martes": "Martes",
            "Miercoles": "Miércoles", "Miércoles": "Miércoles",
            "Jueves": "Jueves", "Viernes": "Viernes", "Sabado": "Sábado", "Sábado": "Sábado"
        };
        const rawDia = diasNombres[dow] || 'Día';
        const diaLindo = nombresConTilde[rawDia] || rawDia;
        const bloqueTexto = parsed.bloque === 'M' ? 'Mañana' : 'Tarde';
        const hor = horarioStr || (parsed.bloque === 'M' ? '8 a 12 h' : '14 a 17 h');
        const horLimpio = hor.replace(/hs$/i, 'h');
        return `${diaLindo} ${d}/${m} · ${bloqueTexto}, ${horLimpio}`;
    }
    return diaStr + (horarioStr ? ` · ${horarioStr}` : '');
}

let upsellMostradoEnCompra = false;
let pendingUpsellOrigen = 'floating';
let upsellItemsActuales = [];

let upsellPoolCandidatos = [];
const upsellFotosRotas = new Set();

function esFotoValidaUpsell(url) {
    const u = String(url || '').trim();
    if (!u || /^(null|undefined|none|false|#|-)$/i.test(u)) return false;
    return /^(https?:\/\/|img\/|\.\/img\/|data:image\/)/i.test(u);
}

function obtenerProductosUpsell() {
    const disponibles = obtenerTodosLosProductos().filter(p => !productoSinStock(p) && !cart[p.id] && p.price > 0 && esFotoValidaUpsell(p.foto) && !upsellFotosRotas.has(p.id));
    if (disponibles.length === 0) {
        upsellPoolCandidatos = [];
        return [];
    }

    const mezclar = (arr) => {
        const copy = [...arr];
        for (let i = copy.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
    };

    const rebajas = mezclar(disponibles.filter(p => Boolean(p.rebaja) || (p.precio_anterior > p.price)));
    const esImpulso = (p) => {
        const fam = normalizarTextoCatalogo(p.familia || '');
        const cat = normalizarTextoCatalogo(p.categoria || '');
        return fam === 'snacks' || fam === 'galletitas' || fam === 'bebidas' || cat === 'frutas' || fam === 'frutas';
    };

    const idsUsados = new Set(rebajas.map(p => p.id));
    const impulso = disponibles
        .filter(p => !idsUsados.has(p.id) && esImpulso(p))
        .sort((a, b) => a.price - b.price);
    const topImpulso = mezclar(impulso.slice(0, 24));
    topImpulso.forEach(p => idsUsados.add(p.id));

    const otros = mezclar(
        disponibles
            .filter(p => !idsUsados.has(p.id))
            .sort((a, b) => a.price - b.price)
            .slice(0, 20)
    );

    upsellPoolCandidatos = [...rebajas, ...topImpulso, ...otros];
    return upsellPoolCandidatos.slice(0, 12);
}

function reemplazarUpsellRoto(prodId) {
    if (prodId) upsellFotosRotas.add(prodId);
    const mostrados = new Set(upsellItemsActuales.filter(p => p.id !== prodId).map(p => p.id));
    const reemplazo = upsellPoolCandidatos.find(p => !upsellFotosRotas.has(p.id) && !mostrados.has(p.id) && !cart[p.id]);
    upsellItemsActuales = upsellItemsActuales.filter(p => p.id !== prodId);
    if (reemplazo && upsellItemsActuales.length < 12) {
        upsellItemsActuales.push(reemplazo);
    }
    if (upsellItemsActuales.length === 0) {
        continuarDesdeUpsell();
        return;
    }
    renderUpsellGrid();
}

function actualizarResumenUpsell() {
    const subtotalEl = document.getElementById('upsell-subtotal-val');
    const msgEl = document.getElementById('upsell-shipping-msg');
    const barEl = document.getElementById('upsell-progress-bar');
    const baseTotal = Object.values(cart).reduce((acc, item) => acc + (item.price * item.qty), 0);

    if (subtotalEl) subtotalEl.textContent = `$${Math.floor(baseTotal).toLocaleString('es-AR')}`;

    const subtotalNetoUpsell = calcularTotalesCarrito(baseTotal).subtotalNeto;
    const avisoUpsell = evaluarAvisoEnvioBonificado(subtotalNetoUpsell, false);
    if (barEl) barEl.style.width = `${avisoUpsell.pct}%`;
    if (msgEl) {
        if (avisoUpsell.bonificado) {
            msgEl.innerHTML = `<strong class="shipping-free-green">${avisoUpsell.texto}</strong>`;
        } else if (avisoUpsell.visible) {
            msgEl.textContent = `Envío a domicilio $${costoEnvioConfig.toLocaleString('es-AR')} · ${avisoUpsell.texto}`;
        } else {
            msgEl.textContent = `Envío a domicilio $${costoEnvioConfig.toLocaleString('es-AR')}`;
        }
    }
}

function renderUpsellGrid() {
    const grid = document.getElementById('upsell-products-grid');
    if (!grid) return;

    const vw = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1366;
    const maxVisible = vw <= 900 ? 6 : (vw <= 1100 ? 8 : 12);
    const itemsVisibles = upsellItemsActuales.slice(0, maxVisible);

    grid.innerHTML = itemsVisibles.map(prod => {
        const qty = cart[prod.id]?.qty || 0;
        const unitLower = (prod.unit || 'kg').toLowerCase();
        const suffix = sufijoPrecioUnidad(prod.unit || prod.unidad || 'kg');
        const mediaHtml = `<img src="${prod.foto}" alt="${prod.name}" width="240" height="240" decoding="async" referrerpolicy="no-referrer" class="upsell-card-img" onerror="reemplazarUpsellRoto('${prod.id}')">`;

        const tieneRebaja = (prod.rebaja || prod.precio_anterior > prod.price) && prod.precio_anterior > prod.price && prod.price > 0;
        const pctRebaja = tieneRebaja ? Math.round((1 - (prod.price / prod.precio_anterior)) * 100) : 0;
        const badgeHtml = (tieneRebaja && pctRebaja > 0) ? `<span class="offer-badge-pct">-${pctRebaja}%</span>` : '';

        const qtyDisp = formatearCantidadConUnidad(qty, prod);
        const esKgUp = esProductoPorKg(prod);
        const minusUpLabel = esKgUp ? `Quitar ½ kg de ${prod.name}` : `Quitar ${prod.name}`;
        const plusUpLabel = esKgUp ? `Sumar ½ kg de ${prod.name}` : `Sumar ${prod.name}`;
        const actionHtml = qty > 0
            ? `<div class="upsell-qty-control" role="group" aria-label="Cantidad de ${prod.name}">
                    <button type="button" class="upsell-qty-btn" onclick="actualizarCantidadUpsell('${prod.id}', -1, '${prod.categoria}')" aria-label="${minusUpLabel}" title="${minusUpLabel}">−</button>
                    <span class="upsell-qty-val">${qtyDisp}</span>
                    <button type="button" class="upsell-qty-btn" onclick="actualizarCantidadUpsell('${prod.id}', 1, '${prod.categoria}')" aria-label="${plusUpLabel}" title="${plusUpLabel}">+</button>
               </div>`
            : `<button type="button" class="upsell-mini-add" onclick="agregarDesdeUpsell('${prod.id}', '${prod.categoria}')" aria-label="Agregar ${prod.name}">+ Agregar</button>`;

        return `
            <article class="upsell-mini-card ${qty > 0 ? 'upsell-mini-card--added' : ''}">
                <div class="upsell-mini-media">
                    ${mediaHtml}
                    ${badgeHtml}
                </div>
                <div class="upsell-mini-body">
                    <h4 class="upsell-mini-title">${prod.name}</h4>
                    <div class="upsell-mini-price-row">
                        <strong class="upsell-mini-price">$${Math.floor(prod.price).toLocaleString('es-AR')}${suffix}</strong>
                    </div>
                    <div class="upsell-mini-action-row">
                        ${actionHtml}
                    </div>
                </div>
            </article>
        `;
    }).join('');
}

function abrirModalUpsell(origen) {
    const modal = document.getElementById('upsell-modal');
    if (!modal) return false;

    const candidatos = obtenerProductosUpsell();
    if (candidatos.length === 0) return false;

    upsellMostradoEnCompra = true;
    pendingUpsellOrigen = origen || 'floating';
    upsellItemsActuales = candidatos;

    const cartModal = document.getElementById('cart-modal');
    if (cartModal) cartModal.style.display = 'none';

    renderUpsellGrid();
    actualizarResumenUpsell();
    modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    return true;
}

function actualizarCantidadUpsell(id, delta, category) {
    updateCustomQty(id, delta, category);
    renderUpsellGrid();
    actualizarResumenUpsell();
}

function agregarDesdeUpsell(id, category) {
    actualizarCantidadUpsell(id, 1, category);
}

function cerrarUpsellModal() {
    const modal = document.getElementById('upsell-modal');
    if (modal) modal.style.display = 'none';
    document.body.style.overflow = 'auto';
}

function continuarDesdeUpsell() {
    const modal = document.getElementById('upsell-modal');
    if (modal) modal.style.display = 'none';
    document.body.style.overflow = 'auto';
    continuarAlCheckout(pendingUpsellOrigen);
}

function abrirEleccionPago(origen) {
    if (estaTiendaBloqueada()) return;
    const totalItems = Object.keys(cart).length;
    if (totalItems === 0) {
        alert("Tu carrito está vacío. Agregá productos para continuar con tu compra.");
        return;
    }

    const baseTotal = Object.values(cart).reduce((acc, item) => acc + (item.price * item.qty), 0);
    if (baseTotal < MIN_PURCHASE) {
        const faltante = MIN_PURCHASE - baseTotal;
        alert(`El monto mínimo de compra es de ${MIN_PURCHASE.toLocaleString('es-AR')}. Te faltan ${faltante.toLocaleString('es-AR')} para alcanzarlo.`);
        return;
    }

    // Validación de LOGIN obligatorio al finalizar
    if (!window.userUID) {
        window.continuarCheckoutPostLogin = true;
        window.checkoutOrigen = origen;
        const cartModal = document.getElementById('cart-modal');
        if (cartModal) {
            cartModal.style.display = 'none';
            document.body.style.overflow = 'auto';
        }
        const mensajeLogin = "Ingresá con Google para finalizar tu pedido: así guardamos tu cupón de bienvenida y tus créditos y te contactamos por tu pedido";
        if (typeof window.solicitarLoginGoogle === 'function') {
            window.solicitarLoginGoogle(mensajeLogin);
        } else {
            alert(mensajeLogin);
            const btnLogin = document.getElementById('btn-login-google-popup');
            if (btnLogin) btnLogin.click();
        }
        return;
    }

    if (origen !== 'form' && !upsellMostradoEnCompra) {
        if (abrirModalUpsell(origen)) {
            return;
        }
    }

    continuarAlCheckout(origen);
}

function continuarAlCheckout(origen) {
    const baseTotal = Object.values(cart).reduce((acc, item) => acc + (item.price * item.qty), 0);

    // Si pago online NO está habilitado: directo al formulario con pago al recibir
    if (!esPagoOnlineHabilitado()) {
        seleccionarMetodoPago(METODO_PAGO_AL_RECIBIR);
        const cartModal = document.getElementById('cart-modal');
        if (cartModal) {
            cartModal.style.display = 'none';
        }
        document.body.style.overflow = 'auto';
        mostrarPantallaCheckout();
        return;
    }

    // Si pago online está habilitado: abrir pantalla de elección o mostrar opciones en checkout
    const { totalFinal } = calcularTotalesCarrito(baseTotal);

    const fmtTotal = `$${totalFinal.toLocaleString('es-AR')}`;
    const choiceOnlineEl = document.getElementById('choice-online-amount');
    const choiceDeliveryEl = document.getElementById('choice-delivery-amount');
    if (choiceOnlineEl) choiceOnlineEl.textContent = fmtTotal;
    if (choiceDeliveryEl) choiceDeliveryEl.textContent = fmtTotal;

    const cartModal = document.getElementById('cart-modal');
    openedFromCart = (origen === 'cart' || (cartModal && cartModal.style.display === 'flex'));
    if (cartModal) {
        cartModal.style.display = 'none';
    }

    const choiceModal = document.getElementById('payment-choice-modal');
    if (choiceModal && origen !== 'form') {
        choiceModal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
    } else {
        mostrarPantallaCheckout();
    }
}

function actualizarVisibilidadPagoOnline() {
    const habilitado = esPagoOnlineHabilitado();
    const optionsBox = document.getElementById('checkout-payment-options');
    if (optionsBox) {
        optionsBox.style.display = habilitado ? 'grid' : 'none';
    }
    if (!habilitado && metodoPagoSeleccionado === METODO_PAGO_ONLINE) {
        metodoPagoSeleccionado = METODO_PAGO_AL_RECIBIR;
    }
    const step3Title = document.getElementById('how-step-3-title');
    if (step3Title) {
        step3Title.textContent = pagoOnlineHabilitadoServidor ? 'Pagás al recibir u online' : 'Pagás al recibir';
    }
    const step3Mob = document.getElementById('how-mobile-step-3-label');
    if (step3Mob) {
        step3Mob.textContent = pagoOnlineHabilitadoServidor ? 'Pagás al recibir u online' : 'Pagás al recibir';
    }
    actualizarBannerPagoElegido();
}

function mostrarErrorPagoOnline(msg) {
    const errBox = document.getElementById('online-payment-error-box');
    const errMsg = document.getElementById('online-payment-error-msg');
    if (errMsg) errMsg.textContent = msg;
    if (errBox) {
        errBox.style.display = 'flex';
        errBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
        alert(msg);
    }
}

function cambiarAPagarAlRecibir() {
    seleccionarMetodoPago(METODO_PAGO_AL_RECIBIR);
    const errBox = document.getElementById('online-payment-error-box');
    if (errBox) errBox.style.display = 'none';
}

function obtenerRetryMercadoPagoValido() {
    try {
        const raw = localStorage.getItem(MP_RETRY_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || !parsed.initPoint || !parsed.createdAt) return null;
        if ((Date.now() - Number(parsed.createdAt)) > MP_RETRY_TTL_MS) {
            localStorage.removeItem(MP_RETRY_STORAGE_KEY);
            return null;
        }
        return parsed;
    } catch (e) {
        return null;
    }
}

function reintentarPagoMercadoPago() {
    const retry = obtenerRetryMercadoPagoValido();
    if (retry && retry.initPoint) {
        window.location.href = retry.initPoint;
    } else {
        cerrarModalRetornoMP();
    }
}

function cerrarModalRetornoMP() {
    const modal = document.getElementById('mp-return-modal');
    if (modal) modal.style.display = 'none';
    if (document.documentElement && document.documentElement.classList) {
        document.documentElement.classList.remove('mp-return-route');
    }
    document.body.style.overflow = 'auto';
    try {
        const url = new URL(window.location.href);
        const pathLower = (url.pathname || '').toLowerCase();
        if (pathLower === '/pedido' || pathLower.indexOf('/pedido/') === 0) {
            url.pathname = '/';
        }
        ['pago', 'status', 'collection_status', 'collection_id', 'payment_id', 'preference_id', 'external_reference', 'pedido', 'numero_pedido', 'merchant_order_id', 'payment_type', 'site_id', 'processing_mode', 'merchant_account_id'].forEach(k => url.searchParams.delete(k));
        window.history.replaceState({}, '', url.toString());
    } catch (e) {}
}

function manejarRetornoMercadoPago() {
    try {
        const params = new URLSearchParams(window.location.search);
        const pathLower = (window.location.pathname || '').toLowerCase();
        let estadoPath = '';
        if (/^\/pedido\/(exito|success|aprobado)(\/|$)/.test(pathLower)) {
            estadoPath = 'exito';
        } else if (/^\/pedido\/(pendiente|pending)(\/|$)/.test(pathLower)) {
            estadoPath = 'pendiente';
        } else if (/^\/pedido\/(error|failure|rechazado|fallo)(\/|$)/.test(pathLower)) {
            estadoPath = 'error';
        }
        const estadoRaw = (params.get('pago') || params.get('status') || params.get('collection_status') || estadoPath || '').toLowerCase().trim();
        if (!estadoRaw) return;
        if (document.documentElement && document.documentElement.classList) {
            document.documentElement.classList.add('mp-return-route');
        }

        const modal = document.getElementById('mp-return-modal');
        const iconWrap = document.getElementById('mp-return-icon-wrap');
        const iconEl = document.getElementById('mp-return-icon');
        const titleEl = document.getElementById('mp-return-title');
        const msgEl = document.getElementById('mp-return-message');
        const retryBtn = document.getElementById('mp-retry-btn');
        const waBtn = document.getElementById('mp-whatsapp-btn');
        if (!modal || !titleEl || !msgEl) return;

        const retry = obtenerRetryMercadoPagoValido();
        const pedidoNum = params.get('external_reference') || params.get('pedido') || params.get('numero_pedido') || retry?.numeroPedido || '';
        const pedidoLabel = pedidoNum ? `#${pedidoNum}` : '';

        const mpPesoNote = document.getElementById('mp-return-peso-note');
        const tieneKgMp = Boolean(retry?.tienePorKg || carritoTienePorKg(cart));

        if (['approved', 'exito', 'success', 'ok'].includes(estadoRaw)) {
            cart = {};
            try { localStorage.removeItem(MP_RETRY_STORAGE_KEY); } catch (e) {}
            updateSummary();
            if (iconWrap) iconWrap.className = 'mp-return-icon-wrap is-success';
            if (iconEl) iconEl.setAttribute('name', 'checkmark-circle');
            titleEl.textContent = '¡Pago recibido!';
            msgEl.textContent = `¡Pago recibido! Tu pedido ${pedidoLabel} está confirmado (puede tardar unos minutos en figurar como pagado)`.replace(/\s+/g, ' ').trim();
            if (mpPesoNote) mpPesoNote.style.display = tieneKgMp ? 'block' : 'none';
            if (retryBtn) retryBtn.style.display = 'none';
            if (waBtn) waBtn.style.display = 'none';
        } else if (['pending', 'in_process', 'pendiente'].includes(estadoRaw)) {
            cart = {};
            updateSummary();
            if (iconWrap) iconWrap.className = 'mp-return-icon-wrap is-pending';
            if (iconEl) iconEl.setAttribute('name', 'time-outline');
            titleEl.textContent = 'Tu pago está pendiente';
            msgEl.textContent = pedidoLabel
                ? `Tu pago está pendiente para el pedido ${pedidoLabel}. Te avisamos apenas se acredite.`
                : 'Tu pago está pendiente. Te avisamos apenas se acredite.';
            if (mpPesoNote) mpPesoNote.style.display = 'none';
            if (retryBtn) retryBtn.style.display = 'none';
            if (waBtn) {
                waBtn.style.display = 'inline-flex';
                waBtn.href = `https://wa.me/${obtenerWhatsappNegocio()}?text=${encodeURIComponent(`Hola! Hice un pago con Mercado Pago y quedó pendiente (${pedidoLabel || 'sin número'}).`)}`;
            }
        } else {
            if (iconWrap) iconWrap.className = 'mp-return-icon-wrap is-error';
            if (iconEl) iconEl.setAttribute('name', 'alert-circle-outline');
            titleEl.textContent = 'El pago no se completó';
            msgEl.textContent = pedidoLabel
                ? `El pago no se completó para el pedido ${pedidoLabel}. Podés reintentarlo o escribirnos por WhatsApp.`
                : 'El pago no se completó. Podés reintentarlo o escribirnos por WhatsApp.';
            if (mpPesoNote) mpPesoNote.style.display = 'none';
            if (retryBtn) retryBtn.style.display = (retry && retry.initPoint) ? 'inline-flex' : 'none';
            if (waBtn) {
                waBtn.style.display = 'inline-flex';
                waBtn.href = `https://wa.me/${obtenerWhatsappNegocio()}?text=${encodeURIComponent(`Hola! Tuve un problema con el pago online de mi pedido ${pedidoLabel}.`)}`;
            }
        }

        modal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
    } catch (e) {}
}

function cerrarEleccionPago(volverAlCarrito = true) {
    const choiceModal = document.getElementById('payment-choice-modal');
    if (choiceModal) {
        choiceModal.style.display = 'none';
    }

    if (volverAlCarrito && openedFromCart) {
        showCartModal();
    } else {
        document.body.style.overflow = 'auto';
    }
}

function seleccionarYContinuar(metodo) {
    seleccionarMetodoPago(metodo);
    cerrarEleccionPago(false);
    mostrarPantallaCheckout();
}

function seleccionarMetodoPago(metodo) {
    if (metodo !== METODO_PAGO_ONLINE && metodo !== METODO_PAGO_AL_RECIBIR) return;
    metodoPagoSeleccionado = metodo;

    const btnChoiceOnline = document.getElementById('btn-choice-online');
    const btnChoiceDelivery = document.getElementById('btn-choice-delivery');
    if (btnChoiceOnline) btnChoiceOnline.classList.toggle('active', metodo === METODO_PAGO_ONLINE);
    if (btnChoiceDelivery) btnChoiceDelivery.classList.toggle('active', metodo === METODO_PAGO_AL_RECIBIR);

    const btnOnline = document.getElementById('btn-pay-online');
    const btnDelivery = document.getElementById('btn-pay-delivery');
    if (btnOnline) btnOnline.classList.toggle('active', metodo === METODO_PAGO_ONLINE);
    if (btnDelivery) btnDelivery.classList.toggle('active', metodo === METODO_PAGO_AL_RECIBIR);

    actualizarBannerPagoElegido();
}

function actualizarBannerPagoElegido() {
    const bannerName = document.getElementById('selected-payment-name');
    const bannerSub = document.getElementById('selected-payment-sub');
    const bannerIcon = document.getElementById('selected-payment-icon');
    const policyIcon = document.getElementById('payment-policy-icon');
    const policyText = document.getElementById('payment-policy-text');
    const btnChange = document.getElementById('btn-change-payment');
    const labelElegida = document.querySelector('.selected-payment-label');

    const inAppHint = document.getElementById('online-inapp-hint');

    if (!esPagoOnlineHabilitado()) {
        if (bannerName) bannerName.textContent = 'Pagar al recibir:';
        if (bannerSub) bannerSub.textContent = 'Pagás al recibir con QR, transferencia, débito o crédito.';
        if (bannerIcon) bannerIcon.setAttribute('name', 'wallet-outline');
        if (btnChange) btnChange.style.display = 'none';
        if (labelElegida) labelElegida.style.display = 'none';
        if (inAppHint) inAppHint.style.display = 'none';
        if (policyText) policyText.innerHTML = '<strong>Pagás al recibir con QR, transferencia, débito o crédito.</strong> El monto final se calcula con el peso real de los productos.';
        if (policyIcon) policyIcon.setAttribute('name', 'wallet-outline');
        actualizarTextoBotonFinalizar();
        return;
    }

    if (btnChange) btnChange.style.display = '';
    if (labelElegida) labelElegida.style.display = '';
    if (inAppHint) {
        inAppHint.style.display = (metodoPagoSeleccionado === METODO_PAGO_ONLINE && esNavegadorInternoMP()) ? 'flex' : 'none';
    }

    if (metodoPagoSeleccionado === METODO_PAGO_ONLINE) {
        if (bannerName) bannerName.textContent = 'Pagar online con Mercado Pago';
        if (bannerSub) bannerSub.textContent = 'Pagás ahora de forma segura con Mercado Pago';
        if (bannerIcon) bannerIcon.setAttribute('name', 'card-outline');
        if (policyText) policyText.textContent = 'Pagás ahora de forma segura con Mercado Pago';
        if (policyIcon) policyIcon.setAttribute('name', 'shield-checkmark-outline');
    } else {
        if (bannerName) bannerName.textContent = 'Pagar al recibir';
        if (bannerSub) bannerSub.textContent = 'Pagás al recibir con QR, transferencia, débito o crédito';
        if (bannerIcon) bannerIcon.setAttribute('name', 'wallet-outline');
        if (policyText) policyText.innerHTML = '<strong>Pagás al recibir con QR, transferencia, débito o crédito.</strong> El monto final puede variar levemente según el peso real de los productos.';
        if (policyIcon) policyIcon.setAttribute('name', 'wallet-outline');
        const errBox = document.getElementById('online-payment-error-box');
        if (errBox) errBox.style.display = 'none';
    }

    actualizarTextoBotonFinalizar();
}

function actualizarTextoBotonFinalizar() {
    const submitBtn = document.getElementById('submit-btn');
    if (!submitBtn) return;
    if (orderSubmitting) {
        submitBtn.innerText = metodoPagoSeleccionado === METODO_PAGO_ONLINE
            ? 'Te llevamos a Mercado Pago...'
            : 'Enviando...';
        return;
    }
    if (metodoPagoSeleccionado === METODO_PAGO_ONLINE) {
        submitBtn.innerText = 'Ir a pagar';
    } else {
        submitBtn.innerText = 'Confirmar pedido';
    }
}

function closeModal() {
    const successModal = document.getElementById('success-modal');
    if (successModal) successModal.style.display = 'none';
    cart = {};
    const orderForm = document.getElementById('order-form');
    if (orderForm) orderForm.reset();
    renderCombos();
    renderOffersRow();
    renderCustomProducts();
    updateSummary();
    window.location.hash = '';
    volverAInicio();
}

function showComboDetails(id) {
    const combo = PRODUCTS.combos.find(c => c.id === id);
    if (!combo) return;

    // Función auxiliar idéntica a la de renderCombos
    const formatItem = (item) => {
        if (typeof item === 'string') {
            return item.replace(/\b0\.5\b/g, '1/2').replace(/\bunidad\b/gi, '').replace(/\s+/g, ' ').trim();
        }
        if (item && typeof item === 'object') {
            const cant = item.cantidad || item.qty || '';
            const unit = item.unidad || item.unit || '';
            const name = item.nombre || item.name || '';
            
            const displayCant = (cant === 0.5 || cant === '0.5') ? '1/2' : cant;
            const displayUnit = (unit.toLowerCase() === 'unidad') ? '' : unit;
            
            return `${displayCant}${displayUnit} ${name}`.replace(/\s+/g, ' ').trim();
        }
        return '';
    };

    document.getElementById('modal-combo-img').src = combo.img;
    document.getElementById('modal-combo-img').alt = combo.name;
    document.getElementById('modal-combo-name').innerText = combo.name;
    document.getElementById('modal-combo-price').innerText = `$${combo.price.toLocaleString('es-AR')}`;

    const itemsList = document.getElementById('modal-combo-items');
    itemsList.innerHTML = combo.items.map(item => `<li><ion-icon name="checkmark-outline"></ion-icon> ${formatItem(item)}</li>`).join('');

    const addBtn = document.getElementById('modal-add-btn');
    addBtn.onclick = () => {
        updateComboQty(id, 1);
        closeComboModal();
    };

    document.getElementById('combo-modal').style.display = 'flex';
}

function abrirDetalleProducto(id) {
    const prod = buscarProductoCatalogo(id, 'custom');
    if (!prod) return;
    const modal = document.getElementById('product-detail-modal');
    if (!modal) return;
    const imgWrap = document.getElementById('pd-media');
    const titleEl = document.getElementById('pd-title');
    const subEl = document.getElementById('pd-sub');
    const descEl = document.getElementById('pd-desc');
    const priceEl = document.getElementById('pd-price');
    const addBtn = document.getElementById('pd-add-btn');

    const { emoji, bg } = emojiYColorProducto(prod);
    if (imgWrap) {
        imgWrap.innerHTML = prod.foto
            ? `<img src="${prod.foto}" alt="${prod.name}" width="320" height="320" referrerpolicy="no-referrer" class="pd-img" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
               <div class="pd-emoji" style="display:none; background:${bg};">${emoji}</div>`
            : `<div class="pd-emoji" style="background:${bg};">${emoji}</div>`;
    }
    if (titleEl) titleEl.textContent = prod.name;
    if (subEl) subEl.textContent = prod.subtituloTipo || prod.familia || '';
    if (descEl) {
        const d = String(prod.descripcion || '').trim();
        descEl.textContent = d;
        descEl.style.display = d ? 'block' : 'none';
    }
    const unitLower = (prod.unit || 'kg').toLowerCase();
    const suffix = sufijoPrecioUnidad(prod.unit || prod.unidad || 'kg');
    const sinPrecio = !(prod.price > 0);
    const sinStock = !sinPrecio && productoSinStock(prod);
    const enTope = !sinPrecio && !sinStock && (cart[prod.id]?.qty || 0) > 0 && llegoAlTopeStock(prod, cart[prod.id].qty);
    if (priceEl) priceEl.textContent = !sinPrecio ? `$${Math.floor(prod.price).toLocaleString('es-AR')}${suffix}` : 'Próximamente';
    if (addBtn) {
        if (sinPrecio) {
            addBtn.disabled = true;
            addBtn.textContent = 'Próximamente';
            addBtn.onclick = null;
        } else if (sinStock) {
            addBtn.disabled = true;
            addBtn.textContent = 'Sin stock';
            addBtn.onclick = null;
        } else if (enTope) {
            addBtn.disabled = true;
            addBtn.textContent = 'Máx. disponible';
            addBtn.onclick = null;
        } else {
            addBtn.disabled = false;
            addBtn.textContent = '+ Agregar al carrito';
            addBtn.onclick = () => {
                updateCustomQty(prod.id, 1, prod.categoria);
                cerrarDetalleProducto();
            };
        }
    }
    modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
}

function cerrarDetalleProducto() {
    const modal = document.getElementById('product-detail-modal');
    if (modal) modal.style.display = 'none';
    document.body.style.overflow = 'auto';
}

function closeComboModal() {
    document.getElementById('combo-modal').style.display = 'none';
}

/* ── Términos y Condiciones ────────────────────────── */
function switchTermsTab(tab) {
    document.querySelectorAll('.terms-tab-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('onclick').includes(tab));
    });
    document.getElementById('terms-text-terminos').style.display = (tab === 'terminos' ? 'block' : 'none');
    document.getElementById('terms-text-privacidad').style.display = (tab === 'privacidad' ? 'block' : 'none');
}

function closeTermsModal() {
    document.getElementById('terms-modal').style.display = 'none';
    document.body.style.overflow = 'auto';
}

function openTermsModalManual() {
    document.getElementById('terms-modal').style.display = 'flex';
    document.body.style.overflow = 'hidden';
}

async function confirmarPedidoFinal() {
    const checkObligatorio = document.getElementById('check-terms-obligatorio').checked;
    const novedades = document.getElementById('check-terms-novedades').checked;
    
    if (checkObligatorio) {
        const now = new Date();
        const fechaTyC = `${now.getDate().toString().padStart(2, '0')}/${(now.getMonth() + 1).toString().padStart(2, '0')}/${now.getFullYear()}`;
        
        try {
            localStorage.setItem('huerta_terms_accepted', 'true');
            localStorage.setItem('huerta_tyc_val', `SI ${fechaTyC}`);
            localStorage.setItem('huerta_pub_val', novedades ? 'SI' : 'NO');
        } catch (e) {
            console.warn('LocalStorage no disponible');
        }
    }

    closeTermsModal();
    // Re-ejecutar resumen para habilitar botón principal
    updateSummary();
    
    // Si veníamos de un intento de envío, procesar
    if (window.pendingOrderForm) {
        processOrder(window.pendingOrderForm);
    }
}

function copyLinkForSafari() {
    const url = 'huertaurbana.com.ar';
    navigator.clipboard.writeText(url).then(() => {
        const btn = document.getElementById('btn-copy-link');
        if (btn) {
            const originalText = btn.innerHTML;
            btn.innerHTML = '¡Copiado! ✓';
            btn.style.background = '#1cb053';
            setTimeout(() => {
                btn.innerHTML = originalText;
                btn.style.background = '#333';
            }, 2000);
        }
    }).catch(err => {
        console.error('Error al copiar:', err);
    });
}

// Sincronizar UI de créditos v6.1
function updateCreditUI() {
    const remaining = (window.userCredits || 0) - (credito_usado || 0);
    const fmtCredits = '$' + Math.round(remaining).toLocaleString('es-AR').replace(/[.,]$/, ''); 
    
    const headerCredits = document.getElementById('credito-referidos');
    const formCredits = document.getElementById('available-credit');

    if (headerCredits) {
        headerCredits.innerText = `${fmtCredits} créditos de referidos`;
    }
    if (formCredits) {
        formCredits.innerText = fmtCredits;
    }
}

// Función global expuesta para auth.js al cerrar sesión
window.resetCreditoCarrito = function() {
    creditoAplicado = 0;
    credito_usado = 0;
    const creditBtn = document.getElementById('btn-aplicar-credito');
    if (creditBtn) {
        creditBtn.innerText = 'Aplicar';
    }
    if (typeof updateSummary === 'function') {
        updateSummary();
    }
};
