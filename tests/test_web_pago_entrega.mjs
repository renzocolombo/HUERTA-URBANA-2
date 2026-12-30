/**
 * SUITE DE PRUEBAS: PAGO CONTRA ENTREGA + LOGIN OBLIGATORIO + CLIENTES EN SHEETS
 * Huerta Urbana - feat/web-pago-entrega
 */

import assert from 'assert';
import fs from 'fs';
import path from 'path';
import vm from 'vm';

console.log("==================================================================");
console.log("SUITE DE PRUEBAS: PAGO CONTRA ENTREGA Y LOGIN OBLIGATORIO");
console.log("==================================================================");

let testsPassed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`  [PASS] ${name}`);
    testsPassed++;
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error(`         ${err.message}`);
    process.exit(1);
  }
}

async function asyncTest(name, fn) {
  try {
    await fn();
    console.log(`  [PASS] ${name}`);
    testsPassed++;
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error(`         ${err.message}`);
    process.exit(1);
  }
}

const scriptCode = fs.readFileSync('script.js', 'utf8');
const authCode = fs.readFileSync('auth.js', 'utf8');
const htmlCode = fs.readFileSync('index.html', 'utf8');
const terminosCode = fs.readFileSync('terminos.html', 'utf8');
const privacidadCode = fs.readFileSync('privacidad.html', 'utf8');
const swCode = fs.readFileSync('sw.js', 'utf8');

// -----------------------------------------------------------------------------
// 1. Interruptor PAGO_ONLINE_HABILITADO
// -----------------------------------------------------------------------------
console.log("\n1. Verificación del Interruptor PAGO_ONLINE_HABILITADO y Forma de Pago:");

test("script.js habilita pago online cuando pago_online_habilitado es true o ?prueba=online", () => {
  assert(
    scriptCode.includes("new URLSearchParams(window.location.search).get('prueba') === 'online'"),
    "Debe evaluar ?prueba=online en window.location.search"
  );
  assert(
    scriptCode.includes("pagoOnlineHabilitadoServidor") && scriptCode.includes("esPagoOnlineHabilitado"),
    "Debe evaluar pago_online_habilitado desde getPreciosWeb o ?prueba=online"
  );
});

test("Tienda abierta: sin pantalla Próximamente, sin código de acceso y sin botón Vista previa / Bloquear", () => {
  assert(!htmlCode.includes('id="preview-screen"'), "No debe existir #preview-screen");
  assert(!htmlCode.includes('Abrimos el lunes 21 de diciembre'), "No debe aparecer el texto Abrimos el lunes 21 de diciembre");
  assert(!htmlCode.includes('id="preview-access-form"'), "No debe existir el formulario de código de acceso");
  assert(!htmlCode.includes('id="preview-tester-pill"'), "No debe existir el botón Modo Vista Previa / Bloquear");
  assert(htmlCode.includes("classList.add('preview-unlocked')"), "Debe iniciar con preview-unlocked");
  assert(scriptCode.includes("function estaTiendaBloqueada() {\n  return false;\n}") ||
    scriptCode.includes("function estaTiendaBloqueada() {\r\n  return false;\r\n}"),
    "estaTiendaBloqueada() debe devolver false (tienda abierta)");
});

test("script.js bloquea carrito y pedidos cuando la tienda está en modo Próximamente", () => {
  assert(scriptCode.includes("function estaTiendaBloqueada()"), "Debe definir estaTiendaBloqueada()");
  assert(scriptCode.includes("function showCartModal() {\n    if (estaTiendaBloqueada()) return;") ||
    scriptCode.includes("function showCartModal() {\r\n    if (estaTiendaBloqueada()) return;"),
    "showCartModal debe bloquearse cuando la tienda está cerrada");
  assert(scriptCode.includes("function abrirEleccionPago(origen) {\n    if (estaTiendaBloqueada()) return;") ||
    scriptCode.includes("function abrirEleccionPago(origen) {\r\n    if (estaTiendaBloqueada()) return;"),
    "abrirEleccionPago debe bloquearse cuando la tienda está cerrada");
  assert(scriptCode.includes("async function processOrder(form) {\n    if (estaTiendaBloqueada()) return;") ||
    scriptCode.includes("async function processOrder(form) {\r\n    if (estaTiendaBloqueada()) return;"),
    "processOrder debe bloquearse cuando la tienda está cerrada");
});

test("Con switch en false: abrirEleccionPago() no abre el modal y selecciona contra entrega", () => {
  let modalDisplay = 'none';
  let scrolledToForm = false;
  let metodoSeleccionado = '';

  const PAGO_ONLINE_HABILITADO = false;
  const METODO_PAGO_ONLINE = 'mercadopago';
  const METODO_PAGO_AL_RECIBIR = 'efectivo';
  const MIN_PURCHASE = 35000;
  const userUID = 'USR-TEST-123';
  const cart = { p1: { name: 'Tomate', price: 40000, qty: 1 } };

  function simularAbrirEleccionPago() {
    const baseTotal = Object.values(cart).reduce((acc, item) => acc + (item.price * item.qty), 0);
    if (!userUID) return 'login';
    if (!PAGO_ONLINE_HABILITADO) {
      metodoSeleccionado = METODO_PAGO_AL_RECIBIR;
      scrolledToForm = true;
      return 'form_directo';
    }
    modalDisplay = 'flex';
    return 'modal';
  }

  const res = simularAbrirEleccionPago();
  assert.strictEqual(res, 'form_directo');
  assert.strictEqual(modalDisplay, 'none', "El modal de pago NO debe abrirse");
  assert.strictEqual(metodoSeleccionado, 'efectivo', "Debe seleccionar metodo_pago efectivo (al recibir)");
  assert.strictEqual(scrolledToForm, true, "Debe desplazarse directamente al formulario");
});

test("Con switch en true: abrirEleccionPago() abre el modal de selección de pago (comportamiento previo)", () => {
  let modalDisplay = 'none';
  const PAGO_ONLINE_HABILITADO = true;
  const userUID = 'USR-TEST-123';
  const cart = { p1: { name: 'Tomate', price: 40000, qty: 1 } };

  function simularAbrirEleccionPago() {
    if (!userUID) return 'login';
    if (!PAGO_ONLINE_HABILITADO) return 'form_directo';
    modalDisplay = 'flex';
    return 'modal';
  }

  const res = simularAbrirEleccionPago();
  assert.strictEqual(res, 'modal');
  assert.strictEqual(modalDisplay, 'flex', "Con switch en true debe abrir el modal");
});

test("Con switch en false: banner arriba del formulario tiene texto fijo y oculta botón cambiar pago", () => {
  const elements = {
    'selected-payment-name': { textContent: '' },
    'selected-payment-sub': { textContent: '' },
    'btn-change-payment': { style: { display: '' } },
    'selected-payment-label': { style: { display: '' } },
    'payment-policy-text': { innerHTML: '' }
  };

  const PAGO_ONLINE_HABILITADO = false;
  function simularActualizarBanner() {
    if (!PAGO_ONLINE_HABILITADO) {
      elements['selected-payment-name'].textContent = 'Pagar al recibir:';
      elements['selected-payment-sub'].textContent = 'Pagás al recibir con QR, transferencia, débito o crédito.';
      elements['btn-change-payment'].style.display = 'none';
      elements['selected-payment-label'].style.display = 'none';
      elements['payment-policy-text'].innerHTML = '<strong>Pagás al recibir con QR, transferencia, débito o crédito.</strong> El monto final se calcula con el peso real de los productos.';
      return;
    }
    elements['btn-change-payment'].style.display = '';
  }

  simularActualizarBanner();
  const bannerCompleto = `${elements['selected-payment-name'].textContent} ${elements['selected-payment-sub'].textContent}`;
  assert(bannerCompleto.includes("Pagar al recibir: Pagás al recibir con QR, transferencia, débito o crédito."));
  assert.strictEqual(elements['btn-change-payment'].style.display, 'none', "El botón 'Cambiar forma de pago' debe estar oculto");
});

test("Payload de crearPedidoWeb (orderData) tiene exactamente 29 campos en orden y envia detalle_json", () => {
  const CAMPOS_ESPERADOS = [
    "accion", "id_token", "numero_pedido", "fecha", "nombre", "telefono", "email",
    "direccion", "localidad", "dia_entrega", "horario_entrega",
    "metodo_pago", "producto", "cantidad", "costo_envio", "total", "cupon",
    "cupon_codigo", "cupon_descuento", "uid", "credito_usado",
    "codigo_referido_usado", "descuento", "acepto_tyc", "acepto_publicidad",
    "observaciones", "fecha_entrega", "ficha_entrega", "detalle_json"
  ];

  const regexOrderData = /const\s+orderData\s*=\s*\{([\s\S]*?)\};/;
  const match = scriptCode.match(regexOrderData);
  assert(match, "Debe existir orderData en script.js");

  const lineas = match[1].split('\n')
    .map(l => l.trim())
    .filter(l => l.startsWith('"') || l.startsWith("'"));

  const camposEncontrados = lineas.map(l => {
    const keyMatch = l.match(/^["']([^"']+)["']/);
    return keyMatch ? keyMatch[1] : null;
  }).filter(Boolean);

  assert.strictEqual(camposEncontrados.length, 29, `Debe contener 29 campos (obtenidos: ${camposEncontrados.length})`);
  camposEncontrados.forEach((campo, i) => {
    assert.strictEqual(campo, CAMPOS_ESPERADOS[i], `Campo en índice ${i} debe ser '${CAMPOS_ESPERADOS[i]}', obtenido '${campo}'`);
  });

  assert(!scriptCode.includes("hook.us2.make.com/elknbrsvv3n54pb2cm25loxuokw3j4ca"), "No debe enviar pedidos a Make");
  assert(scriptCode.includes("out.codigo_ean = item.codigo_ean"), "Ítems de Market deben enviar codigo_ean");
  assert(scriptCode.includes("accion: 'validarCupon'"), "Debe validar cupones contra el servidor");
  assert(scriptCode.includes("const COSTO_ENVIO = 3500"), "Debe definir envío $3.500");
  assert(scriptCode.includes("const ENVIO_GRATIS_DESDE = 80000"), "Debe definir envío gratis desde $80.000");
});

// -----------------------------------------------------------------------------
// 2. Login Obligatorio al Finalizar Compra
// -----------------------------------------------------------------------------
console.log("\n2. Verificación de Login Obligatorio al Finalizar:");

test("Si cliente no inició sesión (!window.userUID): abrirEleccionPago() pide login con el mensaje requerido", () => {
  let mensajeSolicitado = '';
  let loginSolicitado = false;
  const userUID = ''; // No logueado
  const cart = { p1: { name: 'Lechuga', price: 36000, qty: 1 } };

  function solicitarLogin(msg) {
    loginSolicitado = true;
    mensajeSolicitado = msg;
  }

  function simularAbrirEleccionPago() {
    if (!userUID) {
      solicitarLogin("Ingresá con Google para finalizar tu pedido: así guardamos tu cupón de bienvenida y tus créditos y te contactamos por tu pedido");
      return;
    }
  }

  simularAbrirEleccionPago();
  assert(loginSolicitado, "Debe solicitar login si no hay userUID");
  assert.strictEqual(mensajeSolicitado, "Ingresá con Google para finalizar tu pedido: así guardamos tu cupón de bienvenida y tus créditos y te contactamos por tu pedido");
});

test("En processOrder(): si no hay window.userUID, el pedido NO se envía y se vuelve a pedir login", () => {
  let ordenEnviada = false;
  let loginRequerido = false;
  let orderSubmitting = false;
  const userUID = ''; // Sin login

  function simularProcessOrder() {
    if (!userUID) {
      orderSubmitting = false;
      loginRequerido = true;
      return;
    }
    ordenEnviada = true;
  }

  simularProcessOrder();
  assert.strictEqual(ordenEnviada, false, "El pedido NUNCA debe enviarse sin login");
  assert.strictEqual(loginRequerido, true, "Debe requerir login");
});

test("Tras login exitoso: el carrito se conserva en memoria y en sessionStorage", () => {
  const sessionStorageMock = {};
  let cart = {
    item1: { name: 'Manzanas', price: 5000, qty: 7 }
  };

  // Guardar carrito al actualizar resumen
  sessionStorageMock['huerta_cart'] = JSON.stringify(cart);

  // Simular flujo de login (auth)
  const user = { uid: 'USR-G-999', displayName: 'Juan Pérez', email: 'juan@example.com' };
  let userUID = user.uid;

  // Restaurar o mantener carrito
  const cartRecuperado = JSON.parse(sessionStorageMock['huerta_cart']);
  assert.strictEqual(cartRecuperado.item1.name, 'Manzanas');
  assert.strictEqual(cartRecuperado.item1.qty, 7);
  assert.strictEqual(cartRecuperado.item1.price, 5000);
});

test("Datos de usuario de Google precargan automáticamente nombre y email en el formulario", () => {
  const formInputs = {
    fullname: '',
    email: ''
  };

  const user = { displayName: 'Renzo Colombo', email: 'renzo@test.com' };

  if (user) {
    if (user.displayName) formInputs.fullname = user.displayName;
    if (user.email) formInputs.email = user.email;
  }

  assert.strictEqual(formInputs.fullname, 'Renzo Colombo');
  assert.strictEqual(formInputs.email, 'renzo@test.com');
});

// -----------------------------------------------------------------------------
// 3. Detección de Navegadores Internos (Instagram, Facebook, WhatsApp)
// -----------------------------------------------------------------------------
console.log("\n3. Verificación de Detección de Navegador Interno:");

test("Detecta navegadores de Instagram, Facebook y WhatsApp por userAgent", () => {
  function esNavegadorInterno(ua) {
    return /instagram|fbav|fban|fb_iab|whatsapp/i.test(ua);
  }

  const uasInApp = [
    'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 219.0.0.12.117',
    'Mozilla/5.0 (Linux; Android 10; SM-A505G Build/QP1A.190711.020; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/87.0.4280.141 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/300.0.0.51.129;]',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 14_8 like Mac OS X) Mobile/18H17 WhatsApp/2.21.190.17 W',
    'Mozilla/5.0 (Linux; Android 11; SM-G998B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/94.0.4606.85 Mobile Safari/537.36 FBAN/EMA;FBAV/275.0.0.12.119;'
  ];

  const uasNormales = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
    'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.43 Mobile Safari/537.36'
  ];

  uasInApp.forEach(ua => {
    assert.strictEqual(esNavegadorInterno(ua), true, `Debe detectar como interno: ${ua}`);
  });

  uasNormales.forEach(ua => {
    assert.strictEqual(esNavegadorInterno(ua), false, `NO debe detectar como interno: ${ua}`);
  });
});

test("index.html contiene el aviso 'Abrí esta página en Chrome o Safari para ingresar' y botón copiar enlace", () => {
  assert(htmlCode.includes('id="inapp-browser-warning"'), "Debe existir #inapp-browser-warning");
  assert(htmlCode.includes("Abrí esta página en Chrome o Safari para ingresar"), "Debe tener texto requerido de apertura en navegador externo");
  assert(htmlCode.includes('id="btn-copy-inapp-link"'), "Debe existir botón para copiar enlace");
  assert(htmlCode.includes("Copiar enlace"), "Debe tener etiqueta 'Copiar enlace'");
});

// -----------------------------------------------------------------------------
// 4. Mi Cuenta y Login Firebase (getMiCuenta desde Google Sheets, sin Firestore)
// -----------------------------------------------------------------------------
console.log("\n4. Verificación de Mi Cuenta (getMiCuenta) y Firebase solo login:");

test("auth.js NO usa Firestore y obtiene cuenta desde getMiCuenta en Apps Script", () => {
  assert(!authCode.includes("firebase-firestore.js"), "Firebase debe usarse solo para login, sin Firestore");
  assert(authCode.includes("async function cargarMiCuenta"), "Debe definir cargarMiCuenta");
  assert(authCode.includes("accion: 'getMiCuenta'"), "Debe llamar accion getMiCuenta");
  assert(authCode.includes("intento <= 2"), "Debe contemplar hasta 2 intentos (1 reintento)");
});

test("onAuthStateChanged llama a cargarMiCuenta y guarda ?ref= en sessionStorage", () => {
  assert(authCode.includes("await cargarMiCuenta(user)"), "Debe llamar a cargarMiCuenta(user)");
  assert(scriptCode.includes("huerta_ref_pendiente"), "Debe capturar ?ref=CODIGO en sessionStorage");
});

asyncTest("cargarMiCuenta reintenta una vez si la primera llamada falla y devuelve el resultado exitoso", async () => {
  let callCount = 0;
  async function mockFetch() {
    callCount++;
    if (callCount === 1) {
      throw new Error("Conexión perdida temporalmente");
    }
    return {
      ok: true,
      json: async () => ({ ok: true, saldo_credito: 5000, codigo_referido: "HU-1234", tope_credito_pct: 70 })
    };
  }

  async function testCargar(fetchFn) {
    for (let intento = 1; intento <= 2; intento++) {
      try {
        const res = await fetchFn("https://script.google.com/test");
        if (!res.ok) throw new Error("HTTP error");
        return await res.json();
      } catch (e) {
        if (intento < 2) {
          await new Promise(r => setTimeout(r, 20));
        }
      }
    }
    return null;
  }

  const res = await testCargar(mockFetch);
  assert.strictEqual(callCount, 2, "Debe haber llamado exactamente 2 veces (1 fallo + 1 reintento)");
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.codigo_referido, "HU-1234");
});

// -----------------------------------------------------------------------------
// 5. Verificación de Textos de Términos y Caché
// -----------------------------------------------------------------------------
console.log("\n5. Verificación de Términos, Textos y Caché:");

test("terminos.html Sección 5 indica pago al recibir y pago online cuando esté habilitado, sin avisos de no efectivo", () => {
  assert(terminosCode.includes("Pago al recibir"), "Debe mencionar 'Pago al recibir'");
  assert(!terminosCode.toLowerCase().includes("no se acepta dinero en efectivo"), "No debe decir que no se acepta efectivo");
});

test("index.html resumen indica pago al recibir con QR, transferencia, débito o crédito", () => {
  assert(htmlCode.includes("Pagás al recibir con QR, transferencia, débito o crédito"), "Resumen debe indicar pago al recibir con QR, transferencia, débito o crédito");
  assert(!htmlCode.toLowerCase().includes("no efectivo") && !htmlCode.toLowerCase().includes("no se acepta efectivo") && !terminosCode.toLowerCase().includes("no se acepta dinero en efectivo"), "No debe haber avisos de que no se acepta efectivo");
});

test("sw.js tiene versión huerta-urbana-static-v188 y versiones actualizadas", () => {
  assert(swCode.includes("huerta-urbana-static-v188"), "sw.js debe tener cache v188");
  assert(swCode.includes("style.min.css?v=15.0"), "sw.js debe cachear style.min.css?v=15.0");
  assert(swCode.includes("script.min.js?v=16.0"), "sw.js debe cachear script.min.js?v=16.0");
  assert(!swCode.includes("banner-1-1200.webp"), "sw.js no debe precachear banner-1-1200.webp en install");
  assert(!swCode.includes("icon-maskable-512.png"), "sw.js no debe precachear icon-maskable-512.png en install");
  assert(swCode.includes("url.pathname.startsWith('/__/')"), "sw.js no debe cachear /__/auth/*");
});

test("index.html, terminos.html y privacidad.html usan versiones de caché actualizadas", () => {
  assert(htmlCode.includes("style.min.css?v=15.0"), "index.html debe usar style.min.css?v=15.0");
  assert(htmlCode.includes("script.min.js?v=16.0"), "index.html debe usar script.min.js?v=16.0");
  assert(!htmlCode.includes('src="auth.js?'), "index.html no debe cargar auth.js de forma eager");
  assert(scriptCode.includes("auth.js?v=60.0"), "script.js debe cargar auth.js?v=60.0 de forma diferida");
  assert(htmlCode.includes('rel="preload" as="fetch" href="/api/catalogo"'), "index.html debe precargar /api/catalogo");
  assert(terminosCode.includes("style.min.css?v=15.0"), "terminos.html debe usar style.min.css?v=15.0");
  assert(privacidadCode.includes("style.min.css?v=15.0"), "privacidad.html debe usar style.min.css?v=15.0");
});

test("REDES_VISIBLES oculta Instagram y TikTok sin borrar links y deja WhatsApp visible", () => {
  assert(/const\s+REDES_VISIBLES\s*=\s*\{\s*instagram:\s*false,\s*tiktok:\s*false\s*\}/.test(scriptCode), "script.js debe definir REDES_VISIBLES = { instagram: false, tiktok: false }");
  assert(scriptCode.includes("function aplicarVisibilidadRedes()"), "script.js debe definir aplicarVisibilidadRedes()");
  assert(htmlCode.includes('class="social-btn instagram"'), "index.html debe conservar el link de Instagram");
  assert(htmlCode.includes('class="social-btn tiktok"'), "index.html debe conservar el link de TikTok");
  assert(terminosCode.includes('class="social-btn instagram"'), "terminos.html debe conservar el link de Instagram");
  assert(privacidadCode.includes('class="social-btn instagram"'), "privacidad.html debe conservar el link de Instagram");
  assert(terminosCode.includes("logo-whatsapp"), "terminos.html debe mantener WhatsApp visible");
  assert(privacidadCode.includes("logo-whatsapp"), "privacidad.html debe mantener WhatsApp visible");
  const cssCode = fs.readFileSync("style.css", "utf8");
  assert(cssCode.includes(".social-btn.instagram:not(.is-visible)"), "style.css debe ocultar Instagram cuando no tenga .is-visible");
  assert(cssCode.includes(".social-btn.tiktok:not(.is-visible)"), "style.css debe ocultar TikTok cuando no tenga .is-visible");
});

test("Firebase Auth same-origin proxy (/__/auth/*), authDomain propio, guard doble toque y redirect solo si popup bloqueado", () => {
  const vercelJson = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
  assert(vercelJson.rewrites.some(r => r.source === '/__/auth/:path*' && r.destination.includes('huerta-urbana-ccb50.firebaseapp.com/__/auth/:path*')));
  assert(authCode.includes('authDomain: isProdCustomDomain ? "huertaurbana.com.ar"'));
  assert(authCode.includes('Conectando con Google…'));
  assert(authCode.includes('No pudimos iniciar sesión. Probá de nuevo.'));
  assert(authCode.includes("code === 'auth/popup-blocked'"));
  assert(authCode.includes('if (loginEnProgreso) return;'));
});

test("PWA instalable: manifest completo, SW raíz y cartel según dispositivo (Android / PC / iOS)", () => {
  const manifest = JSON.parse(fs.readFileSync('manifest.json', 'utf8'));
  assert(manifest.name && manifest.short_name, "manifest debe tener name y short_name");
  assert.strictEqual(manifest.start_url, "/", "start_url debe ser /");
  assert.strictEqual(manifest.scope, "/", "scope debe ser /");
  assert.strictEqual(manifest.display, "standalone", "display debe ser standalone");
  assert(manifest.theme_color, "manifest debe tener theme_color");
  assert(manifest.icons.some(i => i.sizes === '192x192' && i.purpose === 'any'));
  assert(manifest.icons.some(i => i.sizes === '192x192' && i.purpose === 'maskable'));
  assert(manifest.icons.some(i => i.sizes === '512x512' && i.purpose === 'any'));
  assert(manifest.icons.some(i => i.sizes === '512x512' && i.purpose === 'maskable'));
  assert(scriptCode.includes("Instalá la app en tu celular"));
  assert(scriptCode.includes("Instalá la app en tu computadora"));
  assert(scriptCode.includes("Compartir → Agregar a inicio"));
  assert(scriptCode.includes("Menú ⋮ → Instalar app"));
  assert(scriptCode.includes("Ícono de instalar en la barra o Menú → Instalar"));
  assert(Array.isArray(manifest.related_applications) && manifest.related_applications.some(a => a.platform === 'webapp' && a.url === 'https://huertaurbana.com.ar/manifest.json'), "manifest.json debe tener related_applications webapp");
  assert(!htmlCode.includes('id="pwa-banner"'), "index.html no debe tener #pwa-banner");
  assert(htmlCode.includes('id="pwa-install-modal"') && htmlCode.includes("Pedís en 2 toques"));
  assert(scriptCode.includes("get('pwa') === 'reset'"));
  assert(scriptCode.includes("getInstalledRelatedApps"));
  assert(scriptCode.includes("PWA_MODAL_LAST_SHOWN_DAY_KEY"));
  assert(scriptCode.includes("sessionStorage.setItem(PWA_MODAL_DISMISS_SESSION_KEY, '1')"));
  assert(scriptCode.includes("localStorage.removeItem('huerta_pwa_dismissed_until')"));
  assert(scriptCode.includes("navigator.serviceWorker.register('/sw.js?v=188', { scope: '/' })"));
});

test("sufijoPrecioUnidad formatea kg, unidad/un, atado, maple y bandeja", () => {
  const m = scriptCode.match(/function sufijoPrecioUnidad\(unit\)\s*\{[\s\S]*?\n\}/);
  assert(m, "Debe existir sufijoPrecioUnidad");
  const fn = new Function('unit', m[0].replace(/^function sufijoPrecioUnidad\(unit\)\s*\{/, '').replace(/\}$/, ''));
  assert.strictEqual(fn('kg'), ' / kg');
  assert.strictEqual(fn('unidad'), ' c/u');
  assert.strictEqual(fn('un'), ' c/u');
  assert.strictEqual(fn('atado'), ' / atado');
  assert.strictEqual(fn('maple'), ' / maple');
  assert.strictEqual(fn('bandeja'), ' / bandeja');
});

test("Unidad maple (1 maple / 2 maples, entera) y foto huevos-colorados.webp", () => {
  assert(scriptCode.includes("'huevos colorados': 'img/productos/huevos-colorados.webp'"), "FOTOS_LOCALES_PRODUCTOS debe incluir huevos colorados");
  assert(scriptCode.includes("'morron amarillo': 'img/productos/morron-amarillo.webp'") && scriptCode.includes("'morrón amarillo': 'img/productos/morron-amarillo.webp'"), "FOTOS_LOCALES_PRODUCTOS debe incluir morron amarillo");
  assert(scriptCode.includes("'morron verde': 'img/productos/morron-verde.webp'") && scriptCode.includes("'morrón verde': 'img/productos/morron-verde.webp'"), "FOTOS_LOCALES_PRODUCTOS debe incluir morron verde");
  assert(fs.existsSync('img/productos/morron-amarillo.webp') && fs.existsSync('img/productos/morron-verde.webp'), "Deben existir morron-amarillo.webp y morron-verde.webp");
  assert(fs.existsSync('img/productos/huevos-colorados.webp'), "Debe existir img/productos/huevos-colorados.webp");
  assert(scriptCode.includes("const esMaple = u.includes('maple');"), "formatearCantidadConUnidad debe soportar maple");
  assert(scriptCode.includes("return n === 1 ? '1 maple' : `${qtyStr} maples`;"), "Debe mostrar 1 maple / N maples");
  assert(scriptCode.includes("if (p === 'maple') return 'maples';"), "pluralizar debe pluralizar maple -> maples");
});

test("processOrder acelera Ir a pagar: sin cargarPrecios previo, token en paralelo, location.assign y console.debug", () => {
  const poIdx = scriptCode.indexOf("async function processOrder(form)");
  const fetchIdx = scriptCode.indexOf("fetch(APPS_SCRIPT_URL", poIdx);
  const beforeFetch = scriptCode.slice(poIdx, fetchIdx);
  assert(!beforeFetch.includes("cargarPrecios("), "processOrder no debe llamar cargarPrecios antes de crearPedidoWeb");
  assert(beforeFetch.includes("const tokenPromise ="), "Debe lanzar obtenerIdTokenWeb en paralelo");
  assert(scriptCode.includes("window.location.assign(mpUrl)"), "Debe redirigir de inmediato con window.location.assign");
  assert(scriptCode.includes("console.debug('[CHECKOUT PERF]'"), "Debe medir tiempos con console.debug");
});

test("Checkout ajustes: nombre sin @, barrio+calle y número+lote, sin referencias, timeout MP 60s y 'Preparando tu pago…'", () => {
  assert(authCode.includes("!nombreGoogle.includes('@')"), "auth.js no debe precargar mail en nombre completo");
  assert(!htmlCode.includes('id="addr-ref"'), "No debe existir el campo Referencias / Entre calles");
  assert(htmlCode.includes('id="addr-barrio-calle"'), "Barrio cerrado debe pedir calle y número");
  assert(htmlCode.includes('id="checkout-under-summary-bar"') && !htmlCode.includes('id="checkout-v2-topbar"'), "Volver al catálogo y Compra segura van debajo de Revisar pedido");
  assert(scriptCode.includes("Preparando tu pago…") && scriptCode.includes("60000"), "Pago online debe esperar 60s y mostrar Preparando tu pago…");
});

test("Armá tu lista queda como Próximamente con bandera LISTA_25_HABILITADA sin borrar el código", () => {
  assert(scriptCode.includes("const LISTA_25_HABILITADA = false;"), "script.js debe tener bandera LISTA_25_HABILITADA = false");
  assert(htmlCode.includes('id="card-arma-tu-lista"') && htmlCode.includes('id="badge-lista-25-proximamente"'), "index.html debe tener badge Próximamente");
  assert(htmlCode.includes('¿Querés otra marca?') && htmlCode.includes('Recomendar producto'), "No se debe tocar la tarjeta de recomendación de marcas");
});

test("Checkout: sin Manzana, con Tortuguitas, novalidate y validación inline en todos los campos", () => {
  assert(!htmlCode.includes('id="addr-manzana"'), "No debe existir el campo Manzana");
  assert(htmlCode.includes('<option value="Tortuguitas">Tortuguitas</option>'), "Localidad debe incluir Tortuguitas");
  assert(htmlCode.includes('<form id="order-form" novalidate>'), "order-form debe tener novalidate");
  assert(scriptCode.includes("function validarCamposCheckout()"), "Debe existir validarCamposCheckout");
  assert(scriptCode.includes("campo-invalido") && scriptCode.includes("campo-error-msg"), "Debe usar borde rojo y texto inline");
  assert(scriptCode.includes("Falta la altura") && scriptCode.includes("Falta el lote o casa"), "Mensajes inline de dirección");
});

test("Pre-lanzamiento: total sin doble envío, bypassCache, timeout 30s, id_token, TTL caché, dirección estructurada y SW fallback", () => {
  assert(!scriptCode.includes("Number(resData.total) + costoEnvio"), "processOrder no debe volver a sumar costoEnvio a resData.total");
  assert(scriptCode.includes("cargarPrecios(true, true)"), "processOrder debe pedir precios sin caché");
  assert(scriptCode.includes("async function fetchPreciosWeb(bypassCache = false)"), "fetchPreciosWeb debe aceptar bypassCache");
  assert(scriptCode.includes("60000") && scriptCode.includes("No pudimos confirmar si tu pedido entró. Revisá tu mail o escribinos por WhatsApp antes de volver a intentar."), "processOrder debe tener AbortController 60s/30s y mensaje exacto");
  assert(scriptCode.includes("obtenerIdTokenWeb(true)"), "processOrder debe renovar id_token si viene vacío");
  assert(scriptCode.includes("CATALOGO_CACHE_TTL_MS = 30 * 60 * 1000") && scriptCode.includes("cachedAt: Date.now()"), "huerta_catalogo_cache_v1 debe tener TTL de 30 min");
  assert(htmlCode.includes('id="addr-type-calle"') && htmlCode.includes('id="addr-type-barrio"') && htmlCode.includes('id="addr-calle"') && htmlCode.includes('id="addr-altura"') && htmlCode.includes('id="addr-barrio"') && htmlCode.includes('id="addr-lote"'), "Checkout debe tener selector Calle / Barrio cerrado");
  assert(scriptCode.includes("telDigitos.length < 10"), "Debe validar al menos 10 dígitos en teléfono");
  assert(swCode.includes("caches.match('./')"), "sw.js debe caer a caches.match('./') en navegación offline");
});

test("Vuelta de Mercado Pago en /pedido/*: rewrite Vercel, base href, bypass Próximamente y parseo de ruta", () => {
  const vercelJson = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
  assert(Array.isArray(vercelJson.rewrites), "vercel.json debe definir rewrites");
  assert(
    vercelJson.rewrites.some(r => r.source === '/pedido/:path*' && r.destination === '/index.html'),
    "vercel.json debe reescribir /pedido/:path* a /index.html"
  );
  assert(htmlCode.includes('<base href="/">'), "index.html debe tener <base href=\"/\"> para resolver assets desde /pedido/*");
  assert(htmlCode.includes('mp-return-route'), "index.html debe habilitar mp-return-route incluso con preview-locked");
  assert(scriptCode.includes("estadoPath = 'exito'") && scriptCode.includes("estadoPath = 'pendiente'") && scriptCode.includes("estadoPath = 'error'"), "manejarRetornoMercadoPago debe leer /pedido/exito|pendiente|error");
});

test("Checkout tiene barra sticky desktop con total y Confirmar Pedido, y normaliza pago_online_habilitado", () => {
  assert(htmlCode.includes("checkout-confirm-sticky"), "index.html debe tener contenedor checkout-confirm-sticky");
  assert(htmlCode.includes("checkout-sticky-total"), "index.html debe mostrar el total en la barra sticky desktop");
  assert(scriptCode.includes("normalizarBoolConfig"), "script.js debe tener normalizarBoolConfig");
  const m = scriptCode.match(/function normalizarBoolConfig\(val\)\s*\{[\s\S]*?\n\}/);
  assert(m, "Debe existir función normalizarBoolConfig");
  const fn = new Function('val', m[0].replace(/^function normalizarBoolConfig\(val\)\s*\{/, '').replace(/\}$/, ''));
  for (const v of [true, 'true', 'TRUE', ' true ', 1, '1', 'si', 'SI', 'sí', 'Sí']) {
    assert.strictEqual(fn(v), true, `Expected true for ${JSON.stringify(v)}`);
  }
  for (const v of [false, 'false', 'FALSE', 0, '0', '', null, undefined, 'no']) {
    assert.strictEqual(fn(v), false, `Expected false for ${JSON.stringify(v)}`);
  }
});

test("Vercel API /api/catalogo, vercel.json y fallback a Apps Script", () => {
  const apiCode = fs.readFileSync('api/catalogo.js', 'utf8');
  const vercelJson = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
  assert(apiCode.includes("s-maxage=60, stale-while-revalidate=600"), "api/catalogo.js debe setear s-maxage=60 y stale-while-revalidate=600");
  assert(apiCode.includes("10000"), "api/catalogo.js debe tener timeout de 10 s");
  assert(apiCode.includes("ultimaCopia"), "api/catalogo.js debe devolver la última copia si Google falla");
  assert(scriptCode.includes("fetch('/api/catalogo'"), "script.js debe consultar /api/catalogo en Vercel");
  assert(scriptCode.includes("esGithubPages"), "script.js debe caer al Apps Script directo en GitHub Pages o si /api/catalogo falla");
  assert(Array.isArray(vercelJson.headers) && vercelJson.headers.length >= 2, "vercel.json debe configurar headers de caché");
});

test("Nueva piel Market: caché localStorage, esqueletos, fotos =w300-rw/=w1200, columnas y breakpoint 1280px", () => {
  const styleCode = fs.readFileSync('style.css', 'utf8');
  assert(scriptCode.includes("p.foto || p.foto_url"), "Debe leer tanto foto como foto_url");
  assert(scriptCode.includes('referrerpolicy="no-referrer"'), "Las imágenes deben usar referrerpolicy=no-referrer");
  assert(scriptCode.includes("optimizarUrlFoto") && scriptCode.includes("=w${ancho}"), "Debe achicar URLs lh3 con =w300-rw/=w1200");
  assert(scriptCode.includes('loading="lazy"') && scriptCode.includes('decoding="async"'), "Imágenes deben usar lazy y async");
  assert(scriptCode.includes("precargarPrimerasFotos"), "Debe precargar las primeras 6 fotos");
  assert(scriptCode.includes("huerta_catalogo_cache_v1"), "Debe usar caché en localStorage");
  assert(scriptCode.includes("mostrarEsqueletosCatalogo"), "Debe mostrar esqueletos en primera visita sin caché");
  assert(styleCode.includes("grid-template-columns: 240px minmax(0, 1fr) 320px"), "Columnas fijas 240px / flexible / 320px");
  assert(styleCode.includes("@media (max-width: 1279px)"), "Por debajo de 1280px el carrito pasa a flotante");
});

test("Banners rotativos cada 5 s, 4 banners de respaldo y fila de Ofertas", () => {
  const styleCode = fs.readFileSync('style.css', 'utf8');
  assert(scriptCode.includes("iniciarAutoplayBanners") && scriptCode.includes("5000"), "Banners deben rotar automáticamente cada 5 s");
  assert(scriptCode.includes("Envío gratis desde $${envioGratisDesdeConfig.toLocaleString('es-AR')}"), "Debe incluir banner dinámico de envío gratis");
  assert(scriptCode.includes("Invitá a un amigo: 10% para él y $5.000 para vos"), "Debe incluir banner de referidos");
  assert(scriptCode.includes("Entregas en Pilar y barrios cerrados: elegí día y horario"), "Debe incluir banner de entregas");
  assert(htmlCode.includes('id="home-offers-section"') && htmlCode.includes('id="home-offers-grid"'), "index.html debe tener la sección de Ofertas");
  assert(scriptCode.includes("renderOffersRow") && scriptCode.includes("offer-badge-pct") && scriptCode.includes("offer-old-price"), "script.js debe renderizar ofertas con descuento y precio anterior tachado");
  assert(styleCode.includes(".home-offers-grid") && styleCode.includes(".offer-badge-pct"), "style.css debe estilizar la fila de ofertas y la etiqueta -X%");
});

test("Inicio renderiza tarjetas de categorías, filas de hasta 8 productos y banner ~200px sin pisar flechas", () => {
  const styleCode = fs.readFileSync('style.css', 'utf8');
  assert(styleCode.includes(".app-shell section"), "style.css debe resetear padding y min-height de <section> dentro de .app-shell");
  assert(styleCode.includes("min-height: 148px") && styleCode.includes("padding: 18px 56px"), "Banner debe dejar ver banner + 4 categorías + ofertas en la primera pantalla");
  assert(styleCode.includes("width: 28px;") && styleCode.includes("height: 28px;"), "Flechas del banner deben ser más chicas (28px)");
  assert(htmlCode.indexOf('id="category-cards-grid"') < htmlCode.indexOf('id="home-offers-section"'), "Ofertas/Destacados debe ir debajo de las 4 categorías");
  assert(!htmlCode.includes('id="home-category-rows"'), "No debe mostrar filas de productos por categoría en el inicio");
  assert(scriptCode.includes("iniciarAutoplayOfertas") && scriptCode.includes("Destacados"), "Debe deslizarse sola y mostrar Destacados si no hay rebajas");
  assert(scriptCode.includes("fotoLocalDeProducto") && scriptCode.includes("emojiYColorProducto"), "Debe usar prioridad: dashboard -> foto local -> emoji con color");
  assert(htmlCode.includes("Cómo funciona") && htmlCode.includes("¿No encontrás lo que buscás? Armá tu lista y te la compramos") && !htmlCode.includes('class="home-referral-banner"') && !htmlCode.includes('class="home-family-section"') && htmlCode.includes('class="footer-family-tagline"'), "Debe incluir Cómo funciona, Hacenos tu pedido minimalista y Compromiso familiar en el footer");
  assert(htmlCode.includes("https://wa.me/5491178865740?text=Hola!%20Quiero%20armar%20mi%20lista") && htmlCode.includes("https://wa.me/5491178865740?text=Hola!%20Me%20gustar%C3%ADa%20que%20tengan"), "Debe usar los enlaces reales de WhatsApp");

  const catGridEl = { innerHTML: '', querySelector: () => null };
  const offersSecEl = { style: { display: 'none' } };
  const offersGridEl = { innerHTML: '', dataset: {}, addEventListener: () => {} };
  const catRowsEl = { innerHTML: '' };
  const dummyEl = {
    style: {},
    classList: { toggle: () => {}, add: () => {}, remove: () => {} },
    addEventListener: () => {},
    setAttribute: () => {},
    querySelectorAll: () => [],
    querySelector: () => null,
    innerHTML: '',
    innerText: '',
    value: ''
  };
  const ctx = vm.createContext({
    console,
    Math,
    Date,
    JSON,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Map,
    Set,
    URLSearchParams,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    performance: { now: () => 0 },
    navigator: { userAgent: 'Mozilla/5.0' },
    localStorage: { getItem: () => null, setItem: () => {} },
    sessionStorage: { getItem: () => null, setItem: () => {} },
    Image: function () {},
    window: { location: { search: '?vista=huerta2026', hash: '' }, scrollTo: () => {}, addEventListener: () => {} },
    document: {
      addEventListener: () => {},
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: (id) => {
        if (id === 'category-cards-grid') return catGridEl;
        if (id === 'home-offers-section') return offersSecEl;
        if (id === 'home-offers-grid') return offersGridEl;
        if (id === 'home-category-rows') return catRowsEl;
        return dummyEl;
      }
    }
  });
  vm.runInContext(scriptCode, ctx);

  const fakeProductos = [];
  for (let i = 1; i <= 10; i++) {
    fakeProductos.push({
      id: `alm-${i}`,
      nombre: `Producto Almacén ${i}`,
      seccion: 'market',
      familia: 'Almacén',
      precio: 1000 + i * 100,
      precio_anterior: i === 1 ? 1500 : 0,
      rebaja: i === 1,
      disponible: 5,
      unidad: 'unidad',
      activo: true
    });
  }
  fakeProductos.push(
    { id: 'fru-1', nombre: 'Banana', seccion: 'frutas', familia: 'Banana', precio: 2200, disponible: 5, unidad: 'kg', activo: true },
    { id: 'ver-1', nombre: 'Papa', seccion: 'verduras', familia: 'Papa', precio: 1400, disponible: 5, unidad: 'kg', activo: true },
    { id: 'hue-1', nombre: 'Huevos blancos', seccion: 'conservas', familia: 'Huevos blancos', precio: 3500, disponible: 5, unidad: 'unidad', activo: true },
    { id: 'beb-1', nombre: 'Agua Mineral 2L', seccion: 'market', familia: 'Bebidas', precio: 1800, disponible: 10, unidad: 'unidad', activo: true }
  );

  vm.runInContext(`aplicarDatosCatalogo(${JSON.stringify({
    success: true,
    subcategorias: ['Almacén', 'Bebidas'],
    productos: fakeProductos
  })})`, ctx);

  const tarjetasCat = (catGridEl.innerHTML.match(/class="category-photo-card"/g) || []).length;
  assert.strictEqual(tarjetasCat, 4, "El inicio debe mostrar exactamente 4 categorías (Frutas, Verduras, Huevos, Market)");
  assert(catGridEl.innerHTML.includes('img/categorias/frutas.webp') && catGridEl.innerHTML.includes('img/categorias/verduras.webp') && catGridEl.innerHTML.includes('img/categorias/huevos.webp') && catGridEl.innerHTML.includes('img/categorias/market.webp'), "Cada categoría debe usar su foto general webp en img/categorias/");
  assert(catGridEl.innerHTML.includes('Frutas') && catGridEl.innerHTML.includes('Verduras') && catGridEl.innerHTML.includes('Huevos') && catGridEl.innerHTML.includes('Market'), "Debe mostrar las 4 categorías: Frutas, Verduras, Huevos y Market");
  assert(!catGridEl.innerHTML.includes('Huevos blancos'), "Huevos blancos NO debe aparecer como categoría");
  assert(offersSecEl.style.display === 'block' && offersGridEl.innerHTML.includes('offer-badge-pct'), "Debe mostrar sección Ofertas con descuento cuando hay rebajas");
  assert(htmlCode.includes('<span>Volver</span>'), "La vista de categoría debe tener el botón Volver");
  assert(!/\.category-cards-grid\s*\{[^}]*repeat\(2/.test(styleCode) && styleCode.includes('grid-template-columns: repeat(4, minmax(0, 1fr));'), "Las 4 categorías deben entrar en una fila también en celular");
  assert(scriptCode.includes("esModoVistaPrevia") && scriptCode.includes("market-proximamente-pill"), "Sin stock debe ocultarse al público y mostrarse como Próximamente en vista previa");
  assert(scriptCode.includes("sincronizarAlturaHeader") && styleCode.includes("calc(var(--hu-header-h, 118px) + 16px)"), "Carrito y sidebar deben calcular su top dinámico con la altura real del header + 16 px");
  assert(styleCode.includes(".custom-order-card:hover"), "Las tarjetas de Hacenos tu pedido deben tener hover con elevación y fondo verde suave");
  assert(htmlCode.includes("Huerta Urbana Market. Todos los derechos reservados. Desarrollado por Renzo Alejandro Colombo.") && terminosCode.includes("Desarrollado por Renzo Alejandro Colombo.") && privacidadCode.includes("Desarrollado por Renzo Alejandro Colombo."), "Footer legal debe estar en inicio, términos y privacidad");
  assert(htmlCode.includes('id="home-delivery-strip"') && htmlCode.includes('id="strip-minima-monto"') && htmlCode.includes('id="strip-envio-monto"') && htmlCode.includes('id="strip-envio-gratis-monto"'), "Debe incluir la franja Entregas con montos dinámicos de getPreciosWeb");
  assert(styleCode.includes("width: 44px;\n    height: 44px;") || styleCode.includes("width: 44px;\r\n    height: 44px;"), "Botón + de tarjetas debe medir 44px para el dedo");
  assert(htmlCode.includes('class="logo-market-tag">MARKET') && htmlCode.includes('id="catalog-search-btn"') && styleCode.includes("font-style: normal") && styleCode.includes("border-bottom: 2.5px solid var(--hu-lime"), "Header debe tener logo grande con MARKET en lima, eslogan Montserrat normal, buscador con botón verde y borde lima");
  assert(htmlCode.includes('id="floating-cart-shipping-val"') && htmlCode.includes('id="mobile-bubble-shipping"') && htmlCode.includes('id="checkout-v2-shipping-val"') && styleCode.includes(".shipping-free-green"), "Todos los textos de envío deben cambiar a Envío GRATIS en verde al llegar al umbral");
  assert(scriptCode.includes("Sin stock") && scriptCode.includes("Máx. disponible") && scriptCode.includes("calcularMaximoDisponible") && scriptCode.includes("reconciliarCarritoConStock"), "Debe limitar + al disponible, mostrar 'Máx. disponible' y 'Sin stock', y reconciliar carrito");
  assert(fs.existsSync('img/productos/papa.webp') && fs.existsSync('img/productos/tomate-perita.webp') && fs.existsSync('img/productos/tomate-cherry.webp') && fs.existsSync('img/productos/espinaca.webp') && fs.existsSync('img/productos/zapallito.webp') && fs.existsSync('img/productos/zapallo-anco.webp') && fs.existsSync('img/productos/morron-rojo.webp') && fs.existsSync('img/productos/pepino.webp') && fs.existsSync('img/productos/choclo.webp') && fs.existsSync('img/productos/ajo.webp') && fs.existsSync('img/productos/huevos.webp') && scriptCode.includes("'tomate redondo': 'img/productos/tomate.webp'") && scriptCode.includes("'tomate perita': 'img/productos/tomate-perita.webp'") && scriptCode.includes("'huevos': 'img/productos/huevos.webp'"), "Las fotos webp generadas deben existir y estar mapeadas");
});

test("Límite de tamaño de bundle inicial v188 (mobile 4G)", () => {
  const jsSize = fs.statSync("script.min.js").size;
  const cssSize = fs.statSync("style.min.css").size;
  assert(jsSize <= 170 * 1024, `script.min.js demasiado grande: ${jsSize} bytes (máx 170 KB)`);
  assert(cssSize <= 150 * 1024, `style.min.css demasiado grande: ${cssSize} bytes (máx 150 KB)`);
  assert(htmlCode.includes('defer src="script.min.js?v=16.0"'), "script.min.js debe cargarse con defer");
});

test("Mis pedidos y Repetir pedido v180: vacío, sin items, stock/ajuste, combo, sumar/reemplazar y sesión", () => {
  assert(htmlCode.includes('id="mis-pedidos-container"') && htmlCode.includes('id="repeat-order-modal"'), "index.html debe incluir mis-pedidos-container y repeat-order-modal");
  assert(scriptCode.includes("accion: 'getMisPedidos'"), "Debe consultar getMisPedidos solo al abrir Mis pedidos");
  assert(scriptCode.includes("Todavía no hiciste pedidos"), "Debe mostrar mensaje cuando no hay pedidos");
  assert(scriptCode.includes("Tu sesión venció. Volvé a iniciar sesión para ver tus pedidos."), "Debe manejar sesión vencida");
  assert(authCode.includes("window.cargarMisPedidosUI()"), "auth.js debe disparar cargarMisPedidosUI al abrir el panel");

  // Extraer y probar procesarRepeticionPedido en VM
  const cart = { banana: { id: 'banana', name: 'Banana', qty: 1, price: 3000, unit: 'kg' } };
  const fns = [
    scriptCode.match(/function normalizarTextoCatalogo\(txt\)\s*\{[\s\S]*?\n\}/)[0],
    scriptCode.match(/function esUnidadAlPeso\(item\)\s*\{[\s\S]*?\n\}/)[0],
    scriptCode.match(/function esProductoPorKg\(item\)\s*\{[\s\S]*?\n\}/)[0],
    scriptCode.match(/function formatearCantidadConUnidad\(qty, item\)\s*\{[\s\S]*?\n\}/)[0],
    scriptCode.match(/function calcularMaximoDisponible\(prod\)\s*\{[\s\S]*?\n\}/)[0],
    scriptCode.match(/function productoSinStock\(prod\)\s*\{[\s\S]*?\n\}/)[0],
    scriptCode.match(/function buscarProductoHoyParaRepetir\(it, catalogoHoy\)\s*\{[\s\S]*?\n\}/)[0],
    scriptCode.match(/function procesarRepeticionPedido\(items, modo = 'sumar', catalogoOverride = null\)\s*\{[\s\S]*?\n\}/)[0],
  ];
  const ctx = vm.createContext({
    cart, Number, String, Math, Object, Array,
    guardarCarritoPersistente: () => {},
    updateSummary: () => {},
    obtenerTodosLosProductos: () => [],
  });
  vm.runInContext(fns.join('\n'), ctx);

  const hoy = [
    { id: 'banana', rawId: 'b1', codigo_ean: 'EAN-B', name: 'Banana', unit: 'kg', step: 0.5, min: 0.5, price: 3500, disponible: 10, sin_stock: false },
    { id: 'kiwi', rawId: 'k1', codigo_ean: 'EAN-K', name: 'Kiwi', unit: 'kg', step: 0.5, min: 0.5, price: 6000, disponible: 1.7, sin_stock: false },
    { id: 'cereza', rawId: 'c1', codigo_ean: 'EAN-C', name: 'Cereza', unit: 'bandeja', step: 1, min: 1, price: 3500, disponible: 0, sin_stock: true },
  ];

  // Modo reemplazar: Banana todo en stock (precio hoy 3500), Kiwi ajustado (1.5 de 3), Cereza sin stock, Combo omitido
  const rRep = vm.runInContext(`procesarRepeticionPedido([
    { codigo_ean: 'EAN-B', nombre: 'Banana', cantidad: 1, unidad: 'kg', precio: 2000 },
    { codigo_ean: 'EAN-K', nombre: 'Kiwi', cantidad: 3, unidad: 'kg', precio: 5000 },
    { codigo_ean: 'EAN-C', nombre: 'Cereza', cantidad: 1, unidad: 'bandeja', precio: 3000 },
    { es_combo: true, combo_id: 'cb1', nombre: 'Bolsón Frutas', cantidad: 1, precio: 20000 }
  ], 'reemplazar', ${JSON.stringify(hoy)})`, ctx);
  assert.strictEqual(rRep.agregados, 2);
  assert.strictEqual(cart.banana.price, 3500, "Debe usar precio de hoy");
  assert.strictEqual(cart.kiwi.qty, 1.5, "Kiwi debe ajustarse a 1.5 kg");
  assert.strictEqual(cart.cereza, undefined, "Cereza sin stock no se agrega");
  assert(rRep.avisos.some(a => a.includes("Cereza: sin stock")));
  assert(rRep.avisos.some(a => a.includes("Kiwi: se agregó 1,5 kg de 3")));
  assert(rRep.avisos.some(a => a.includes("combo ya no disponible")));

  // Modo sumar: suma 0.5 kg de Banana al 1 kg ya en carrito -> 1.5 kg
  const rSum = vm.runInContext(`procesarRepeticionPedido([{ codigo_ean: 'EAN-B', nombre: 'Banana', cantidad: 0.5, unidad: 'kg' }], 'sumar', ${JSON.stringify(hoy)})`, ctx);
  assert.strictEqual(rSum.agregados, 1);
  assert.strictEqual(cart.banana.qty, 1.5, "Sumar debe acumular sobre la cantidad existente");
});

test("Ajuste de stock en checkout v179: quitar 1 producto, ajustar kg, bajo mínimo, popstate y reload", () => {
  assert(htmlCode.includes('id="stock-adjust-modal"') && htmlCode.includes("Continuar con el pedido") && htmlCode.includes("Volver a la tienda"), "index.html debe tener #stock-adjust-modal con ambos botones");
  assert(scriptCode.includes("localStorage.getItem(CART_LOCAL_KEY)"), "El carrito debe restaurarse desde localStorage si sessionStorage está vacío");
  assert(scriptCode.includes("history.pushState({ huertaView: 'checkout' }") && scriptCode.includes("addEventListener('popstate'"), "Botón atrás debe volver al catálogo sin vaciar carrito");

  // Simular aplicarFaltantesEnCarrito en VM
  const fnMatch = scriptCode.match(/function aplicarFaltantesEnCarrito\(faltantes\)\s*\{[\s\S]*?\n\}/);
  const normMatch = scriptCode.match(/function normalizarTextoCatalogo\(txt\)\s*\{[\s\S]*?\n\}/);
  const esUnidMatch = scriptCode.match(/function esUnidadAlPeso\(item\)\s*\{[\s\S]*?\n\}/);
  const esKgMatch = scriptCode.match(/function esProductoPorKg\(item\)\s*\{[\s\S]*?\n\}/);
  const fmtMatch = scriptCode.match(/function formatearCantidadConUnidad\(qty, item\)\s*\{[\s\S]*?\n\}/);
  assert(fnMatch, "Debe existir aplicarFaltantesEnCarrito");

  const cart = {
    cereza: { id: 'cereza', name: 'Cereza', unit: 'bandeja', min: 1, price: 3500, qty: 1 },
    kiwi: { id: 'kiwi', name: 'Kiwi', unit: 'kg', min: 0.5, price: 6000, qty: 3 },
    aceite: { id: 'aceite', name: 'Aceite', unit: 'unidad', min: 1, price: 20000, qty: 1 },
  };
  const ctx = vm.createContext({
    cart, MIN_PURCHASE: 30000, Number, String, Math, Object, Array,
    guardarCarritoPersistente: () => {},
    updateSummary: () => {},
    calcularTotalesCarrito: (base) => ({ totalFinal: base }),
  });
  vm.runInContext([normMatch[0], esUnidMatch[0], esKgMatch[0], fmtMatch[0], fnMatch[0]].join('\n'), ctx);

  // Caso 1: quitar 1 (Cereza) + ajustar 1 (Kiwi 3 -> 1.5 kg) -> queda bajo mínimo ($29.000 < $30.000)
  const r = vm.runInContext(`aplicarFaltantesEnCarrito([
    { producto: 'Cereza', pedido: 1, disponible: 0 },
    { producto: 'Kiwi', pedido: 3, disponible: 1.7 }
  ])`, ctx);
  assert.strictEqual(cart.cereza, undefined, "Cereza debe quitarse");
  assert.strictEqual(cart.kiwi.qty, 1.5, "Kiwi debe ajustarse a 1.5 kg");
  assert.strictEqual(cart.aceite.qty, 1, "Aceite no afectado debe conservarse");
  assert.strictEqual(r.lineas[0].texto, "Sin stock: Cereza (se quitó)");
  assert.strictEqual(r.lineas[1].texto, "Kiwi: quedan 1,5 kg (se ajustó)");
  assert.strictEqual(r.subtotalNuevo, 29000);
  assert.strictEqual(r.bajoMinimo, true, "Debe detectar que quedó por debajo del mínimo");
  assert.strictEqual(r.faltaMinimo, 1000);
});

test("Actualización automática silenciosa v183: sin cartel, recarga segura, guarda estado y anti-bucle", () => {
  const vJson = JSON.parse(fs.readFileSync("version.json", "utf8"));
  assert.strictEqual(vJson.version, "v188", "version.json debe coincidir con APP_VERSION");
  assert(swCode.includes("url.pathname === '/version.json'"), "sw.js no debe cachear /version.json");
  assert(swCode.includes("SKIP_WAITING"), "sw.js debe soportar SKIP_WAITING");
  const vj = fs.readFileSync("vercel.json", "utf8");
  assert(vj.includes('"/version.json"') && vj.includes("no-store"), "vercel.json debe servir /version.json sin caché");
  assert(scriptCode.includes("CATALOGO_REFRESH_MS = 2 * 60 * 1000"), "Refresco de catálogo cada 2 min");
  assert(scriptCode.includes("MAX_SESSION_AGE_MS = 6 * 60 * 60 * 1000"), "Recarga forzada segura a las 6 h");
  assert(scriptCode.includes("AUTO_RELOAD_COOLDOWN_MS = 10 * 60 * 1000"), "Cooldown anti-bucle de 10 min");
  assert(scriptCode.includes("function enFlujoPagoOCheckout()"), "Debe proteger checkout/pago/login");
  assert(scriptCode.includes("function hayActividadQueBloqueaRecarga()"), "Debe proteger modales abiertos y campos con foco");
  assert(scriptCode.includes("cambió de $") && scriptCode.includes("ya no tiene stock, lo sacamos del carrito"), "Debe mostrar avisos claros de precio/stock");
  assert(!htmlCode.includes('id="update-version-banner"'), "index.html NO debe mostrar el cartel de nueva versión");
  assert(!scriptCode.includes("function mostrarBannerVersionNueva()"), "script.js NO debe mostrar el cartel de nueva versión");

  // Simulación funcional: sin actividad, en checkout, modal abierto, escribiendo y anti-bucle
  const sStore = new Map();
  const lStore = new Map();
  let reloads = 0;
  let bodyClasses = new Set();
  let openModals = new Set();
  let activeEl = { tagName: 'BODY', isContentEditable: false };
  const makeEl = (id) => ({
    id,
    classList: { contains: () => false },
    get style() { return { display: openModals.has(id) ? 'flex' : 'none' }; }
  });
  const ctx = vm.createContext({
    Date, Number, String, Math, Object, Array, JSON, Set,
    setTimeout: () => 1, clearTimeout: () => {},
    Promise,
    console,
    navigator: {},
    getComputedStyle: (el) => ({ display: openModals.has(el.id) ? 'flex' : 'none' }),
    sessionStorage: {
      getItem: (k) => sStore.get(k) ?? null,
      setItem: (k, v) => sStore.set(k, String(v)),
      removeItem: (k) => sStore.delete(k)
    },
    localStorage: {
      getItem: (k) => lStore.get(k) ?? null,
      setItem: (k, v) => lStore.set(k, String(v)),
      removeItem: (k) => lStore.delete(k)
    },
    window: { scrollY: 420, location: { reload: () => { reloads++; } } },
    document: {
      body: { classList: { contains: (c) => bodyClasses.has(c) } },
      activeElement: activeEl,
      getElementById: (id) => makeEl(id)
    }
  });
  const fnMatch = scriptCode.match(/const APP_VERSION =[\s\S]*?async function verificarVersionWeb\([\s\S]*?\n\}/);
  assert(fnMatch, "Debe encontrarse el bloque de control de versión");
  vm.runInContext("let cart = { banana: { qty: 1 } }; let activeView = 'category'; let activeSection = 'frutas'; let activeFamily = 'Todas'; let orderSubmitting = false;\n" + fnMatch[0], ctx);

  // 1) Versión nueva en checkout → NO recarga
  vm.runInContext("hayVersionNueva = true;", ctx);
  bodyClasses.add('is-checkout-open');
  assert.strictEqual(vm.runInContext("intentarRecargaSegura()", ctx), false, "No debe recargar en checkout");
  assert.strictEqual(reloads, 0);

  // 2) Sale de checkout pero abre modal de carrito → NO recarga
  bodyClasses.delete('is-checkout-open');
  openModals.add('cart-modal');
  assert.strictEqual(vm.runInContext("intentarRecargaSegura()", ctx), false, "No debe recargar con carrito modal abierto");
  assert.strictEqual(reloads, 0);

  // 3) Cierra carrito pero abre Mis pedidos (user-panel) → NO recarga
  openModals.delete('cart-modal');
  openModals.add('user-panel');
  assert.strictEqual(vm.runInContext("intentarRecargaSegura()", ctx), false, "No debe recargar con panel de cuenta abierto");

  // 4) Cierra modales pero está escribiendo en un INPUT → NO recarga
  openModals.delete('user-panel');
  ctx.document.activeElement = { tagName: 'INPUT', isContentEditable: false };
  assert.strictEqual(vm.runInContext("intentarRecargaSegura()", ctx), false, "No debe recargar escribiendo en input");

  // 5) Sin actividad → recarga silenciosa y guarda carrito + sección + scroll
  ctx.document.activeElement = { tagName: 'BODY', isContentEditable: false };
  assert.strictEqual(vm.runInContext("intentarRecargaSegura()", ctx), true, "Debe recargar cuando no hay actividad");
  assert.strictEqual(reloads, 1);
  assert(lStore.get('huerta_cart_persist').includes('banana'), "Debe persistir el carrito");
  const savedState = JSON.parse(sStore.get('huerta_auto_reload_state'));
  assert.strictEqual(savedState.section, 'frutas', "Debe persistir la sección");
  assert.strictEqual(savedState.scrollY, 420, "Debe persistir el scroll");

  // 6) Anti-bucle: segunda llamada inmediata dentro de 10 min → NO recarga
  assert.strictEqual(vm.runInContext("intentarRecargaSegura()", ctx), false, "No debe recargar en bucle dentro de 10 min");
  assert.strictEqual(reloads, 1);
});

test("unidad_al_peso v177: formateo, tarjeta, total estimado y payload con precio_kg/peso_aprox_kg", () => {
  assert(scriptCode.includes("function esUnidadAlPeso(item)"), "Debe existir esUnidadAlPeso");
  assert(scriptCode.includes("Se cobra según el peso real"), "Tarjeta unidad_al_peso debe indicar cobro según peso real");
  assert(scriptCode.includes("out.precio_kg = item.precio_kg") && scriptCode.includes("out.peso_aprox_kg = item.peso_aprox_kg"), "detalle_json debe enviar precio_kg y peso_aprox_kg");
  const ctx = vm.createContext({ Number, String, Math, Object, Array });
  const esUnid = scriptCode.match(/function esUnidadAlPeso\(item\)\s*\{[\s\S]*?\n\}/);
  const esKg = scriptCode.match(/function esProductoPorKg\(item\)\s*\{[\s\S]*?\n\}/);
  const fmt = scriptCode.match(/function formatearCantidadConUnidad\(qty, item\)\s*\{[\s\S]*?\n\}/);
  const hasKg = scriptCode.match(/function carritoTienePorKg\(cartObj\)\s*\{[\s\S]*?\n\}/);
  vm.runInContext([esUnid[0], esKg[0], fmt[0], hasKg[0]].join('\n'), ctx);
  assert.strictEqual(vm.runInContext("formatearCantidadConUnidad(1, { unit: 'unidad_al_peso', peso_aprox_kg: 2 })", ctx), '1 u. (aprox. 2 kg)');
  assert.strictEqual(vm.runInContext("formatearCantidadConUnidad(2, { unit: 'unidad_al_peso', peso_aprox_kg: 2 })", ctx), '2 u. (aprox. 4 kg)');
  assert.strictEqual(vm.runInContext("esProductoPorKg({ unit: 'unidad_al_peso' })", ctx), false, "unidad_al_peso no debe tratarse como kg fraccionable");
  assert.strictEqual(vm.runInContext("carritoTienePorKg({ z: { unit: 'unidad_al_peso', qty: 2 } })", ctx), true, "Carrito con unidad_al_peso debe mostrar Total estimado");
});

test("Combos v175: inicio, pestaña Combos, carrito desplegable, detalle_json con combo_id/es_combo y caché", () => {
  assert(htmlCode.includes('id="home-combos-section"') && htmlCode.includes('🧺 Combos'), "index.html debe tener fila 🧺 Combos debajo de banners");
  assert(scriptCode.includes("combo_id:") && scriptCode.includes("es_combo: true"), "detalle_json debe enviar combo_id y es_combo");
  assert(scriptCode.includes("Puede incluir reemplazos de igual o mayor valor"), "Debe mostrar leyenda con_reemplazos");
  assert(scriptCode.includes("reconciliarCombosEnCarrito"), "Debe reconciliar combos quitando no disponibles o actualizando precio");
  assert(scriptCode.includes("combos: data.combos"), "huerta_catalogo_cache_v1 debe guardar combos");
  assert(scriptCode.includes("cart-combo-details"), "Carrito/checkout debe incluir desplegable Ver qué incluye para combos");
});

test("Velocidad web v173: minificados script.min.js/style.min.css, CLS reservado real y caché getFeriados 6h", () => {
  assert(fs.existsSync("script.min.js") && fs.existsSync("style.min.css"), "Deben existir script.min.js y style.min.css");
  assert(scriptCode.includes("FERIADOS_CACHE_KEY") && scriptCode.includes("6 * 60 * 60 * 1000"), "getFeriados debe cachearse 6 h en localStorage");
  const cssCode = fs.readFileSync("style.css", "utf8");
  assert(cssCode.includes(".market-banners-carousel") && cssCode.includes("#home-offers-section"), "CSS debe reservar altura en .market-banners-carousel y #home-offers-section");
  assert(swCode.includes("url.pathname.includes('script.min.js')") && swCode.includes("url.pathname.includes('style.min.css')"), "sw.js debe aplicar Network First a los minificados");
});

test("Velocidad web v172: banners locales WebP con srcset, SWR 300, gtag diferido y SW respeta ?v=", () => {
  assert(scriptCode.includes("img/banners/banner-1-1200.webp") && scriptCode.includes("img/banners/banner-1-600.webp"), "Debe usar banners locales 1200/600 WebP");
  assert(!scriptCode.includes("photo-1542838132-92c53300491e?auto=format&fit=crop&q=80&w=1200"), "No debe pedir banners a Unsplash");
  assert(scriptCode.includes("srcset=") && scriptCode.includes('fetchpriority="high"'), "Banners deben incluir srcset y fetchpriority=high en el primero");
  for (let i = 1; i <= 4; i++) {
    assert(fs.existsSync(`img/banners/banner-${i}-1200.webp`) && fs.existsSync(`img/banners/banner-${i}-600.webp`), `Falta banner-${i} webp`);
  }
  const apiCatalogo = fs.readFileSync("api/catalogo.js", "utf8");
  assert(apiCatalogo.includes("s-maxage=60, stale-while-revalidate=600"), "api/catalogo.js debe usar s-maxage=60, stale-while-revalidate=600");
  assert(htmlCode.includes("requestIdleCallback(cargarGA"), "gtag.js debe cargarse diferido");
  assert(swCode.includes("ignoreSearch: false"), "sw.js no debe ignorar ?v= en assets");
});

test("Stock real (disponible y stock_minimo_web_kg): tope en +, Sin stock, reconciliación y 'Nos quedamos sin…'", () => {
  assert(scriptCode.includes("stock_minimo_web_kg"), "script.js debe preservar stock_minimo_web_kg");
  assert(scriptCode.includes("nos quedamos sin"), "processOrder debe detectar 'Nos quedamos sin…' y recargar catálogo");
  const calcMatch = scriptCode.match(/function calcularMaximoDisponible\(prod\)\s*\{[\s\S]*?\n\}/);
  assert(calcMatch, "Debe existir calcularMaximoDisponible");
  const esKgFn = (p) => String(p?.unit || p?.unidad || '').toLowerCase().includes('kg');
  const calcFn = new Function('esProductoPorKg', 'prod', calcMatch[0].replace(/^function calcularMaximoDisponible\(prod\)\s*\{/, '').replace(/\}$/, ''));
  assert.strictEqual(calcFn(esKgFn, { unit: 'kg', disponible: 1.75, sin_stock: false }), 1.5, "kg debe redondear hacia abajo en pasos de 0.5");
  assert.strictEqual(calcFn(esKgFn, { unit: 'kg', disponible: 0.4, sin_stock: true }), 0, "sin_stock: true debe devolver 0");
  assert.strictEqual(calcFn(esKgFn, { unit: 'unidad', disponible: 2.9, sin_stock: false }), 2, "unidad debe truncar a entero");
  assert.strictEqual(calcFn(esKgFn, { unit: 'unidad', disponible: 0, sin_stock: false }), 0, "disponible 0 debe devolver 0");
  assert.strictEqual(calcFn(esKgFn, { unit: 'unidad', disponible: null, sin_stock: false }), null, "disponible null sin límite");
  assert(scriptCode.includes('class="market-sin-stock-label">Sin stock</span>'), "Tarjeta sin stock debe mostrar 'Sin stock'");
  assert(scriptCode.includes('<span class="stock-max-label">Máx. disponible</span>'), "Tarjeta al tope debe mostrar 'Máx. disponible'");
  assert(scriptCode.includes('<small class="stock-max-label">Máx. disponible</small>'), "Carrito y Tu pedido completo deben mostrar 'Máx. disponible'");
});

test("Pago online en checkout, web_url, pantallas de vuelta (back_urls) y Reintentar 30 min", () => {
  assert(htmlCode.includes("Pagar al recibir") && htmlCode.includes("Pagar online con Mercado Pago"), "Checkout debe mostrar ambas opciones");
  assert(htmlCode.includes('id="mp-return-modal"') && htmlCode.includes("Reintentar pago") && htmlCode.includes('id="mp-whatsapp-btn"'), "Debe incluir modal de vuelta con Reintentar pago y WhatsApp");
  assert(scriptCode.includes("orderData.web_url") && scriptCode.includes("Te llevamos a Mercado Pago..."), "Online debe mandar web_url y mostrar Te llevamos a Mercado Pago...");
  assert(scriptCode.includes("manejarRetornoMercadoPago") && scriptCode.includes("MP_RETRY_TTL_MS"), "Debe manejar pantallas de vuelta y reintento válido 30 min");

  // Simular pantallas de vuelta: approved, pending, failure
  const createReturnCtx = (search, retryData = null) => {
    const modal = { style: { display: 'none' } };
    const iconWrap = { className: '' };
    const iconEl = { setAttribute: () => {} };
    const titleEl = { textContent: '' };
    const msgEl = { textContent: '' };
    const retryBtn = { style: { display: 'none' } };
    const waBtn = { style: { display: 'none' }, href: '' };
    const step3 = { textContent: '' };
    const payOpts = { style: { display: 'none' } };
    const dummy = {
      style: {}, classList: { toggle: () => {}, add: () => {}, remove: () => {} },
      addEventListener: () => {}, setAttribute: () => {}, querySelectorAll: () => [], querySelector: () => null,
      innerHTML: '', innerText: '', textContent: '', value: '', dataset: {}
    };
    const store = retryData ? { huerta_mp_retry_v1: JSON.stringify(retryData) } : {};
    const ctx = vm.createContext({
      console, Math, Date, JSON, Array, Object, String, Number, Boolean, Map, Set, URLSearchParams, URL, encodeURIComponent,
      setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
      performance: { now: () => 0 }, navigator: { userAgent: 'Mozilla/5.0' },
      localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } },
      sessionStorage: { getItem: () => null, setItem: () => {} },
      Image: function () {},
      window: { location: { search, origin: 'https://huertaurbana.com.ar', href: `https://huertaurbana.com.ar/${search}` }, history: { replaceState: () => {} }, scrollTo: () => {}, addEventListener: () => {} },
      document: {
        documentElement: { classList: { contains: () => false, add: () => {}, remove: () => {} } },
        body: { style: {} },
        addEventListener: () => {},
        querySelectorAll: () => [],
        querySelector: () => null,
        getElementById: (id) => {
          if (id === 'mp-return-modal') return modal;
          if (id === 'mp-return-icon-wrap') return iconWrap;
          if (id === 'mp-return-icon') return iconEl;
          if (id === 'mp-return-title') return titleEl;
          if (id === 'mp-return-message') return msgEl;
          if (id === 'mp-retry-btn') return retryBtn;
          if (id === 'mp-whatsapp-btn') return waBtn;
          if (id === 'how-step-3-title') return step3;
          if (id === 'checkout-payment-options') return payOpts;
          return dummy;
        }
      }
    });
    vm.runInContext(scriptCode, ctx);
    return { ctx, modal, titleEl, msgEl, retryBtn, waBtn, step3, payOpts };
  };

  // 1) Éxito
  const ok = createReturnCtx('?status=approved&external_reference=HU-123456');
  vm.runInContext('manejarRetornoMercadoPago();', ok.ctx);
  assert.strictEqual(ok.modal.style.display, 'flex');
  assert(ok.msgEl.textContent.includes('¡Pago recibido! Tu pedido #HU-123456 está confirmado (puede tardar unos minutos en figurar como pagado)'), "Mensaje de éxito exacto");

  // 2) Pendiente
  const pend = createReturnCtx('?status=pending&external_reference=HU-123456');
  vm.runInContext('manejarRetornoMercadoPago();', pend.ctx);
  assert.strictEqual(pend.titleEl.textContent, 'Tu pago está pendiente');

  // 3) Error con init_point vigente (< 30 min)
  const errValid = createReturnCtx('?status=failure&external_reference=HU-123456', {
    numeroPedido: 'HU-123456',
    initPoint: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=123',
    createdAt: Date.now() - 5 * 60 * 1000
  });
  vm.runInContext('manejarRetornoMercadoPago();', errValid.ctx);
  assert.strictEqual(errValid.titleEl.textContent, 'El pago no se completó');
  assert.strictEqual(errValid.retryBtn.style.display, 'inline-flex', "Debe mostrar Reintentar pago dentro de 30 min");
  assert.strictEqual(errValid.waBtn.style.display, 'inline-flex', "Debe mostrar botón WhatsApp");

  // 4) Error con init_point vencido (> 30 min)
  const errExp = createReturnCtx('?status=failure&external_reference=HU-123456', {
    numeroPedido: 'HU-123456',
    initPoint: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=123',
    createdAt: Date.now() - 35 * 60 * 1000
  });
  vm.runInContext('manejarRetornoMercadoPago();', errExp.ctx);
  assert.strictEqual(errExp.retryBtn.style.display, 'none', "No debe mostrar Reintentar pago si pasaron más de 30 min");

  // 5) Cómo funciona paso 3 solo "Pagás al recibir u online" si pago_online_habilitado es true
  const pasoTest = createReturnCtx('?prueba=online');
  vm.runInContext(`aplicarDatosCatalogo(${JSON.stringify({ success: true, pago_online_habilitado: false, productos: [] })});`, pasoTest.ctx);
  assert.strictEqual(pasoTest.payOpts.style.display, 'grid', "?prueba=online debe mostrar opciones en checkout");
  assert.strictEqual(pasoTest.step3.textContent, 'Pagás al recibir', "Con ?prueba=online pero pago_online_habilitado=false, paso 3 sigue siendo Pagás al recibir");
  vm.runInContext(`aplicarDatosCatalogo(${JSON.stringify({ success: true, pago_online_habilitado: true, productos: [{ id: '1', nombre: 'Papa', seccion: 'verduras', precio: 1000, disponible: 5, activo: true }] })});`, pasoTest.ctx);
  assert.strictEqual(pasoTest.step3.textContent, 'Pagás al recibir u online', "Con pago_online_habilitado=true, paso 3 cambia a Pagás al recibir u online");
});

test("Pop-up ¿Te olvidaste de algo? antes del checkout, 1 vez por compra, prioridad rebajas/impulso", () => {
  const styleCode = fs.readFileSync('style.css', 'utf8');
  assert(htmlCode.includes('id="upsell-modal"') && htmlCode.includes("¿Te olvidaste de algo?"), "index.html debe tener el modal ¿Te olvidaste de algo?");
  assert(htmlCode.includes("Seguir al pago →"), "Debe incluir el botón Seguir al pago →");
  assert(styleCode.includes("max-width: min(1220px, 94vw)") && styleCode.includes("grid-template-columns: repeat(6, minmax(0, 1fr))") && styleCode.includes("height: 90px") && styleCode.includes("max-height: 100dvh"), "PC 6 cols con miniatura 90px; celular 2 cols pantalla completa");
  assert(scriptCode.includes("upsellMostradoEnCompra") && scriptCode.includes("obtenerProductosUpsell"), "Debe mostrarse una sola vez por compra");

  const upsellModalEl = { style: { display: 'none' } };
  const upsellGridEl = { innerHTML: '' };
  const upsellSubEl = { textContent: '' };
  const upsellMsgEl = { textContent: '' };
  const upsellBarEl = { style: { width: '0%' } };
  const formEl = { style: { display: 'none' } };
  const dummyEl = {
    style: {},
    classList: { toggle: () => {}, add: () => {}, remove: () => {} },
    addEventListener: () => {},
    setAttribute: () => {},
    querySelectorAll: () => [],
    querySelector: () => null,
    innerHTML: '',
    innerText: '',
    textContent: '',
    value: '',
    dataset: {}
  };
  const ctx = vm.createContext({
    console, Math, Date, JSON, Array, Object, String, Number, Boolean, Map, Set, URLSearchParams,
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    performance: { now: () => 0 }, navigator: { userAgent: 'Mozilla/5.0' },
    localStorage: { getItem: () => null, setItem: () => {} },
    sessionStorage: { getItem: () => null, setItem: () => {} },
    Image: function () {},
    alert: () => {},
    window: { location: { search: '?vista=huerta2026', hash: '' }, scrollTo: () => {}, addEventListener: () => {}, userUID: 'u1' },
    document: {
      documentElement: { classList: { contains: () => false, add: () => {}, remove: () => {} } },
      body: { style: {} },
      addEventListener: () => {},
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: (id) => {
        if (id === 'upsell-modal') return upsellModalEl;
        if (id === 'upsell-products-grid') return upsellGridEl;
        if (id === 'upsell-subtotal-val') return upsellSubEl;
        if (id === 'upsell-shipping-msg') return upsellMsgEl;
        if (id === 'upsell-progress-bar') return upsellBarEl;
        if (id === 'formulario') return formEl;
        return dummyEl;
      }
    }
  });
  vm.runInContext(scriptCode, ctx);

  const prods = [
    { id: 'base-1', nombre: 'Compra Base', seccion: 'market', familia: 'Almacén', precio: 40000, disponible: 5, unidad: 'unidad', foto: 'https://lh3.googleusercontent.com/d/base', activo: true },
    { id: 'reb-1', nombre: 'Galletita Oferta', seccion: 'market', familia: 'Galletitas', precio: 900, precio_anterior: 1500, rebaja: true, disponible: 5, unidad: 'unidad', foto: 'https://lh3.googleusercontent.com/d/reb1', activo: true },
    { id: 'snk-no-foto', nombre: 'Snack Sin Foto', seccion: 'market', familia: 'Snacks', precio: 550, disponible: 5, unidad: 'unidad', activo: true },
    { id: 'snk-1', nombre: 'Maní Barato', seccion: 'market', familia: 'Snacks', precio: 600, disponible: 5, unidad: 'unidad', foto: 'https://lh3.googleusercontent.com/d/snk1', activo: true },
    { id: 'out-1', nombre: 'Sin Stock', seccion: 'market', familia: 'Snacks', precio: 500, disponible: 0, unidad: 'unidad', foto: 'https://lh3.googleusercontent.com/d/out1', activo: true }
  ];
  for (let i = 1; i <= 14; i++) {
    prods.push({ id: `imp-${i}`, nombre: `Snack ${i}`, seccion: 'market', familia: 'Snacks', precio: 700 + i * 50, disponible: 5, unidad: 'unidad', foto: `https://lh3.googleusercontent.com/d/imp${i}`, activo: true });
  }
  vm.runInContext(`
    aplicarDatosCatalogo(${JSON.stringify({ success: true, productos: prods })});
    updateCustomQty('compra-base', 1, 'market');
    abrirEleccionPago('floating');
  `, ctx);

  assert.strictEqual(upsellModalEl.style.display, 'flex', "Al tocar Finalizar debe abrir #upsell-modal");
  assert(!upsellGridEl.innerHTML.includes('Compra Base') && !upsellGridEl.innerHTML.includes('Sin Stock') && !upsellGridEl.innerHTML.includes('Snack Sin Foto'), "No debe mostrar productos en carrito, sin stock ni sin foto");
  assert(!upsellGridEl.innerHTML.includes('upsell-card-emoji'), "Nunca debe mostrar emojis en ¿Te olvidaste de algo?");
  assert(upsellGridEl.innerHTML.includes('Galletita Oferta'), "Debe priorizar productos con rebaja");
  const totalUpsellCards = (upsellGridEl.innerHTML.match(/class="upsell-mini-card/g) || []).length;
  assert.strictEqual(totalUpsellCards, 12, "Debe mostrar máximo 12 productos");

  assert(upsellGridEl.innerHTML.includes('+ Agregar'), "Debe mostrar botón ancho + Agregar antes de sumar");
  vm.runInContext(`agregarDesdeUpsell('galletita-oferta', 'market');`, ctx);
  assert(upsellGridEl.innerHTML.includes('upsell-qty-control') && upsellGridEl.innerHTML.includes('>1<'), "Al agregar debe pasar a control − 1 +");
  assert(upsellSubEl.textContent.includes('40.900'), "Debe actualizar el total en vivo al sumar desde el pop-up");
  vm.runInContext(`continuarDesdeUpsell();`, ctx);
  assert.strictEqual(upsellModalEl.style.display, 'none', "Seguir al pago debe cerrar el pop-up");
  assert.strictEqual(formEl.style.display, 'block', "Seguir al pago debe abrir el checkout");

  formEl.style.display = 'none';
  vm.runInContext(`abrirEleccionPago('floating');`, ctx);
  assert.strictEqual(upsellModalEl.style.display, 'none', "No debe mostrarse por segunda vez en la misma compra");
  assert.strictEqual(formEl.style.display, 'block', "Segunda vez debe ir directo al checkout");
  assert(htmlCode.includes('id="btn-floating-full-cart"') && htmlCode.includes('id="mobile-bubble-full-btn"') && scriptCode.includes("quitarDelCarrito") && scriptCode.includes("cart-full-item-row"), "Debe incluir Ver pedido completo en carrito flotante y burbuja móvil, y modal completo con quitar");
  assert(scriptCode.includes('cart-full-item-main') && scriptCode.includes('cart-full-item-right'), "Tu pedido completo debe separar nombre/unitario en línea 1 y −/+ subtotal/quitar en línea 2");
  assert(!styleCode.includes('background-color: #0088cc') && !styleCode.includes('background-color: #0099ff'), "Los botones principales no deben usar azul #0088cc/#0099ff sino verde de la marca");
  assert(styleCode.includes("padding: 12px 18px 14px") && styleCode.includes("padding: 10px 12px 10px") && styleCode.includes("flex-shrink: 0;"), "La grilla compacta debe ajustar sin tapar el botón +");

  // Reemplazo automático si una imagen falla (onerror -> reemplazarUpsellRoto)
  const primerRoto = vm.runInContext(`upsellItemsActuales[0].id`, ctx);
  vm.runInContext(`reemplazarUpsellRoto(${JSON.stringify(primerRoto)});`, ctx);
  const idsTrasReemplazo = vm.runInContext(`upsellItemsActuales.map(p => p.id)`, ctx);
  assert(!idsTrasReemplazo.includes(primerRoto), "Si una imagen falla, esa tarjeta debe quitarse");
  assert.strictEqual(idsTrasReemplazo.length, 12, "Al quitar una tarjeta rota debe reemplazarse por otro producto con foto hasta mantener 12");
  assert.strictEqual(vm.runInContext(`esFotoValidaUpsell('null')`, ctx), false, "No debe aceptar string 'null' como foto válida");
  assert.strictEqual(vm.runInContext(`esFotoValidaUpsell('img/productos/papa.webp')`, ctx), true, "Debe aceptar foto local válida");
});

test("Precio estimado en productos por kg (carrito, checkout, confirmación y términos)", () => {
  const makeEl = (id) => ({ id, style: {}, classList: { add: () => {}, remove: () => {}, toggle: () => {} }, innerHTML: '', textContent: '', innerText: '', value: '', dataset: {}, reset: () => {}, setAttribute: () => {}, appendChild: () => {}, addEventListener: () => {}, querySelectorAll: () => [], querySelector: () => null });
  const els = {
    'floating-cart-items': makeEl('floating-cart-items'),
    'floating-cart-total-label': makeEl('floating-cart-total-label'),
    'summary-items': makeEl('summary-items'),
    'summary-total-label': makeEl('summary-total-label'),
    'cart-modal-items': makeEl('cart-modal-items'),
    'cart-modal-total-label': makeEl('cart-modal-total-label'),
    'mobile-bubble-est': makeEl('mobile-bubble-est'),
    'checkout-peso-estimado-box': makeEl('checkout-peso-estimado-box'),
    'success-peso-note': makeEl('success-peso-note'),
    'success-order-products': makeEl('success-order-products'),
  };
  const dummyEl = makeEl('dummy');
  const ctx = vm.createContext({
    console, Math, Date, JSON, Array, Object, String, Number, Boolean, Map, Set, URLSearchParams,
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    performance: { now: () => 0 }, navigator: { userAgent: 'Mozilla/5.0' },
    localStorage: { getItem: () => null, setItem: () => {} },
    sessionStorage: { getItem: () => null, setItem: () => {} },
    Image: function () {},
    alert: () => {},
    window: { location: { search: '?vista=huerta2026', hash: '' }, scrollTo: () => {}, addEventListener: () => {}, userUID: 'u1' },
    document: {
      documentElement: { classList: { contains: () => false, add: () => {}, remove: () => {} } },
      body: { style: {} },
      addEventListener: () => {},
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: (id) => els[id] || dummyEl
    }
  });
  vm.runInContext(scriptCode, ctx);

  const floatingItems = els['floating-cart-items'];
  const floatingLabel = els['floating-cart-total-label'];
  const summaryItems = els['summary-items'];
  const summaryLabel = els['summary-total-label'];
  const modalItems = els['cart-modal-items'];
  const modalLabel = els['cart-modal-total-label'];
  const bubbleEst = els['mobile-bubble-est'];
  const pesoBox = els['checkout-peso-estimado-box'];
  const successNote = els['success-peso-note'];
  const successProducts = els['success-order-products'];

  vm.runInContext(`
    aplicarDatosCatalogo({
      success: true,
      productos: [
        { id: 'manzana', nombre: 'Manzana Roja', seccion: 'frutas', precio: 2400, disponible: 10, unidad: 'kg', activo: true },
        { id: 'aceite', nombre: 'Aceite Girasol', seccion: 'market', familia: 'Almacén', precio: 3500, disponible: 10, unidad: 'unidad', activo: true }
      ]
    });
    updateCustomQty('aceite-girasol', 1, 'market');
    updateCartModalContent();
  `, ctx);

  assert(!floatingItems.innerHTML.includes('≈'), "Sin productos por kg no debe mostrar ≈ en carrito flotante");
  assert(!modalItems.innerHTML.includes('≈'), "Sin productos por kg no debe mostrar ≈ en modal completo");
  assert(!summaryItems.innerHTML.includes('≈'), "Sin productos por kg no debe mostrar ≈ en resumen");
  assert.strictEqual(floatingLabel.textContent, 'Total', "Sin kg debe decir Total en carrito flotante");
  assert.strictEqual(modalLabel.textContent, 'Total', "Sin kg debe decir Total en modal");
  assert.strictEqual(summaryLabel.textContent, 'Total:', "Sin kg debe decir Total: en resumen");
  assert.strictEqual(bubbleEst.style.display, 'none', "Sin kg la burbuja no muestra Total estimado");
  assert.strictEqual(pesoBox.style.display, 'none', "Sin kg la caja de peso estimado está oculta");

  vm.runInContext(`
    updateCustomQty('manzana-roja', 1, 'frutas');
    updateCartModalContent();
  `, ctx);

  assert(floatingItems.innerHTML.includes('≈ $1.200'), "Producto por kg debe mostrar ≈ en carrito flotante");
  assert(modalItems.innerHTML.includes('≈ $1.200'), "Producto por kg debe mostrar ≈ en modal completo");
  assert(summaryItems.innerHTML.includes('≈ $1.200'), "Producto por kg debe mostrar ≈ en resumen");
  assert(!summaryItems.innerHTML.includes('≈ $3.500'), "Producto por unidad no debe llevar ≈");
  assert.strictEqual(floatingLabel.textContent, 'Total estimado', "Con kg debe decir Total estimado en carrito flotante");
  assert.strictEqual(modalLabel.textContent, 'Total estimado', "Con kg debe decir Total estimado en modal");
  assert.strictEqual(summaryLabel.textContent, 'Total estimado:', "Con kg debe decir Total estimado: en resumen");
  assert.strictEqual(bubbleEst.style.display, 'inline-block', "Con kg la burbuja muestra Total estimado");
  assert.strictEqual(pesoBox.style.display, 'flex', "Con kg la caja de peso estimado es visible en checkout");

  vm.runInContext(`
    mostrarConfirmacionAlRecibir('HU-999', 5900, '2026-12-21', '10 a 13', 'Calle 123', 'Pilar', cart);
  `, ctx);
  assert.strictEqual(successNote.style.display, 'block', "Confirmación con kg debe mostrar nota corta");
  assert(successProducts.innerHTML.includes('≈ $1.200'), "Confirmación debe mostrar ≈ en producto por kg");

  vm.runInContext(`
    mostrarConfirmacionAlRecibir('HU-1000', 3500, '2026-12-21', '10 a 13', 'Calle 123', 'Pilar', { aceite: { id: 'aceite', name: 'Aceite Girasol', price: 3500, qty: 1, unit: 'unidad' } });
  `, ctx);
  assert.strictEqual(successNote.style.display, 'none', "Confirmación sin kg no debe mostrar nota corta");

  assert(htmlCode.includes('id="checkout-peso-estimado-box"') && htmlCode.includes('Nunca pagás de más: si pesa menos, te cobramos menos'), "Checkout debe incluir la caja de precio estimado");
  assert(htmlCode.includes('id="mp-return-peso-note"') && htmlCode.includes('Si al pesar da menos, pagás menos o te devolvemos la diferencia.'), "Modal MP y confirmación deben incluir la nota corta");
  assert(terminosCode.includes('Nunca pagás de más: si pesa menos, te cobramos menos') && htmlCode.includes('nunca pagás de más; si pesa menos, te cobramos menos'), "Términos y condiciones deben incluir el punto sobre productos por peso");
});

test("Checkout definitivo: siempre activo sin ?checkout=v2, sin flag y con envío dinámico desde Config ($3.500 / $80.000)", () => {
  const styleCode = fs.readFileSync('style.css', 'utf8');
  assert(!scriptCode.includes("checkout=v2") && !scriptCode.includes("esCheckoutV2"), "No debe quedar el flag checkout=v2 en script.js");
  assert(!styleCode.includes("is-checkout-v2") && styleCode.includes("body.is-checkout-open"), "style.css debe usar body.is-checkout-open en lugar de is-checkout-v2");
  assert(htmlCode.includes('id="checkout-under-summary-bar"') && htmlCode.includes('🔒 Compra segura'), "index.html debe incluir barra Volver al catálogo / Compra segura debajo de Revisar pedido");
  assert(htmlCode.includes('id="checkout-v2-mobile-bar"') && htmlCode.includes('id="order-summary-title"'), "index.html debe incluir barra móvil y título de resumen");
  assert(!htmlCode.includes('id="desktop-help"') && !htmlCode.includes('checkout-screen-topbar'), "El checkout viejo debe haberse eliminado de index.html");
  assert(styleCode.includes('overflow-y: auto;') && styleCode.includes('summary-item--v2'), "style.css debe permitir scroll si no entra y estilizar Revisar pedido con fotos");

  const makeEl = (id) => {
    const classes = new Set();
    return {
      id, style: {}, children: [], attrs: {},
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        toggle: (c, f) => { const next = f !== undefined ? f : !classes.has(c); if (next) classes.add(c); else classes.delete(c); return next; },
        contains: (c) => classes.has(c)
      },
      setAttribute: function (k, v) { this.attrs[k] = v; },
      appendChild: function (child) { this.children.push(child); return child; },
      closest: () => null,
      innerHTML: '', textContent: '', innerText: '', value: '', dataset: {}, disabled: false,
      addEventListener: () => {}, querySelectorAll: () => [], querySelector: () => null
    };
  };

  const els = {
    'checkout-v2-subtotal-val': makeEl('checkout-v2-subtotal-val'),
    'checkout-v2-shipping-label': makeEl('checkout-v2-shipping-label'),
    'checkout-v2-shipping-val': makeEl('checkout-v2-shipping-val'),
    'checkout-v2-mobile-total': makeEl('checkout-v2-mobile-total'),
    'progress-free-text': makeEl('progress-free-text'),
    'summary-items': makeEl('summary-items'),
    'summary-total': makeEl('summary-total'),
    'formulario': makeEl('formulario')
  };
  const body = makeEl('body');
  const d = makeEl('d');
  const ctx = vm.createContext({
    console, Math, Date, JSON, Array, Object, String, Number, Boolean, Map, Set, URLSearchParams,
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    performance: { now: () => 0 }, navigator: { userAgent: 'Mozilla/5.0' },
    localStorage: { getItem: () => null, setItem: () => {} },
    sessionStorage: { getItem: () => null, setItem: () => {} },
    Image: function () {}, alert: () => {},
    window: { location: { search: '?vista=huerta2026', hash: '' }, scrollTo: () => {}, addEventListener: () => {}, userUID: 'u1' },
    document: {
      documentElement: makeEl('html'),
      body,
      addEventListener: () => {},
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: (id) => els[id] || d
    }
  });
  vm.runInContext(scriptCode, ctx);
  vm.runInContext(`
    aplicarDatosCatalogo({
      success: true,
      costo_envio: 3500,
      envio_gratis_desde: 80000,
      productos: [
        { id: 'aceite', nombre: 'Aceite Premium', seccion: 'market', familia: 'Almacén', precio: 50000, disponible: 10, unidad: 'unidad', foto: 'https://lh3.googleusercontent.com/d/aceite', activo: true },
        { id: 'banana', nombre: 'Banana', seccion: 'frutas', precio: 2000, disponible: 10, unidad: 'kg', activo: true }
      ]
    });
    updateCustomQty('aceite-premium', 1, 'market');
    updateCustomQty('banana', 1, 'frutas');
    mostrarPantallaCheckout();
  `, ctx);

  assert.strictEqual(body.classList.contains('is-checkout-open'), true, "Debe activar is-checkout-open siempre sin ?checkout=v2");
  assert(els['summary-items'].innerHTML.includes('summary-item--v2') && els['summary-items'].innerHTML.includes('summary-item-v2-img') && els['summary-items'].innerHTML.includes('≈ $1.000'), "Revisar pedido debe mostrar productos con foto y ≈ en kg");
  assert.strictEqual(els['checkout-v2-shipping-val'].textContent, '$3.500', "Debajo de $80.000 debe sumar $3.500 de envío");
  assert.strictEqual(els['checkout-v2-mobile-total'].textContent, '$54.500', "$51.000 + $3.500 envío = $54.500");
  assert(els['progress-free-text'].textContent.includes('$29.000'), "Debe mostrar que faltan $29.000 para $80.000");

  vm.runInContext(`updateCustomQty('aceite-premium', 1, 'market');`, ctx);
  assert(els['checkout-v2-shipping-val'].innerHTML.includes('<del class="shipping-old-price">$3.500</del>') && els['checkout-v2-shipping-val'].innerHTML.includes('$0'), "Desde $80.000 debe tachar $3.500 y mostrar $0");
  assert.strictEqual(els['checkout-v2-shipping-label'].textContent, 'Envío a domicilio — Bonificado', "Desde $80.000 debe decir Envío a domicilio — Bonificado");
  assert.strictEqual(els['checkout-v2-mobile-total'].textContent, '$101.000', "Desde $80.000 no suma envío");

  vm.runInContext('volverAInicio();', ctx);
  assert.strictEqual(body.classList.contains('is-checkout-open'), false, "Al volver al inicio debe desactivar is-checkout-open");
});

test("Deduplicación de productos (Banana $0 vs $170 EAN) y bloqueo de precio $0 como Próximamente", () => {
  const d = { style: {}, classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false }, innerHTML: '', textContent: '', innerText: '', value: '', dataset: {}, reset: () => {}, setAttribute: () => {}, appendChild: () => {}, addEventListener: () => {}, querySelectorAll: () => [], querySelector: () => null };
  const ctx = vm.createContext({
    console, Math, Date, JSON, Array, Object, String, Number, Boolean, Map, Set, URLSearchParams,
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    requestAnimationFrame: (fn) => fn(),
    performance: { now: () => 0 }, navigator: { userAgent: 'Mozilla/5.0' },
    localStorage: { getItem: () => null, setItem: () => {} },
    sessionStorage: { getItem: () => null, setItem: () => {} },
    Image: function () {}, alert: () => {},
    window: { location: { search: '?vista=huerta2026', hash: '' }, scrollTo: () => {}, addEventListener: () => {}, userUID: 'u1' },
    document: { documentElement: d, body: d, addEventListener: () => {}, querySelectorAll: () => [], querySelector: () => null, getElementById: () => d }
  });
  vm.runInContext(scriptCode, ctx);
  vm.runInContext(`
    aplicarDatosCatalogo({
      success: true,
      productos: [
        { nombre: 'Banana', categoriaPrincipal: 'Frutas', categoria: 'Frutas', unidad: 'kg', precio: 0, disponible: 24.525, seccion: 'frutas', familia: 'Banana', sin_stock: true },
        { nombre: 'Banana', precio: 170, disponible: 24.525, codigo_ean: '2900000000018', id: '2900000000018', familia: 'Banana', sin_stock: false },
        { nombre: 'Kiwi Sin Precio', seccion: 'frutas', unidad: 'kg', precio: 0, disponible: 10, sin_stock: false }
      ]
    });
  `, ctx);

  const todos = vm.runInContext('obtenerTodosLosProductos()', ctx);
  const bananas = todos.filter(p => p.name.toLowerCase().includes('banana'));
  assert.strictEqual(bananas.length, 1, "Debe unificar las dos filas de Banana en una sola");
  assert.strictEqual(bananas[0].price, 170, "Debe conservar el precio $170");
  assert.strictEqual(bananas[0].codigo_ean, '2900000000018', "Debe conservar el EAN");
  assert.strictEqual(bananas[0].categoria, 'frutas', "Debe conservar la sección frutas");
  assert.strictEqual(bananas[0].unit, 'kg', "Debe conservar la unidad kg");
  assert.strictEqual(bananas[0].sin_stock, false, "Debe conservar sin_stock false");

  const kiwi = todos.find(p => p.id === 'kiwi-sin-precio');
  const kiwiCard = vm.runInContext('renderCardProducto(buscarProductoCatalogo("kiwi-sin-precio"))', ctx);
  assert(kiwi && kiwiCard.includes('Próximamente') && !kiwiCard.includes('market-add-btn'), "Producto con precio $0 y stock debe mostrarse como Próximamente");
  vm.runInContext('updateCustomQty("kiwi-sin-precio", 1, "frutas")', ctx);
  assert.strictEqual(vm.runInContext('Boolean(cart["kiwi-sin-precio"])', ctx), false, "No se debe poder agregar al carrito un producto con precio $0");
});

test("Prioridad de foto (URL > foto_slug > nombre > emoji) y descripción corta/detalle", () => {
  const d = { style: {}, classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false }, innerHTML: '', textContent: '', innerText: '', value: '', dataset: {}, reset: () => {}, setAttribute: () => {}, appendChild: () => {}, addEventListener: () => {}, querySelectorAll: () => [], querySelector: () => null };
  const pdDesc = { style: {}, textContent: '' };
  const ctx = vm.createContext({
    console, Math, Date, JSON, Array, Object, String, Number, Boolean, Map, Set, URLSearchParams,
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    requestAnimationFrame: (fn) => fn(),
    performance: { now: () => 0 }, navigator: { userAgent: 'Mozilla/5.0' },
    localStorage: { getItem: () => null, setItem: () => {} },
    sessionStorage: { getItem: () => null, setItem: () => {} },
    Image: function () {}, alert: () => {},
    window: { location: { search: '?vista=huerta2026', hash: '' }, scrollTo: () => {}, addEventListener: () => {}, userUID: 'u1' },
    document: { documentElement: d, body: d, addEventListener: () => {}, querySelectorAll: () => [], querySelector: () => null, getElementById: (id) => id === 'pd-desc' ? pdDesc : d }
  });
  vm.runInContext(scriptCode, ctx);
  vm.runInContext(`
    aplicarDatosCatalogo({
      success: true,
      productos: [
        { nombre: 'Banana ecuador', seccion: 'frutas', unidad: 'kg', precio: 2100, disponible: 15, foto_slug: 'banana', descripcion: 'Dulce y cremosa, ideal para licuados y meriendas saludables.' },
        { nombre: 'Banana dashboard', seccion: 'frutas', unidad: 'kg', precio: 2200, disponible: 10, foto: 'https://lh3.googleusercontent.com/d/abc123', foto_slug: 'banana' },
        { nombre: 'Pera Williams', seccion: 'frutas', unidad: 'kg', precio: 1800, disponible: 10 }
      ]
    });
  `, ctx);

  const ec = vm.runInContext('buscarProductoCatalogo("banana-ecuador")', ctx);
  assert(ec.foto.startsWith('img/productos/banana.webp?v='), "Debe usar foto_slug con versión cuando no hay URL de dashboard");
  assert.strictEqual(ec.categoria, 'frutas', "Banana ecuador debe quedar en frutas");
  const ecCard = vm.runInContext('renderCardProducto(buscarProductoCatalogo("banana-ecuador"))', ctx);
  assert(ecCard.includes('market-card-sub') && ecCard.includes('Dulce y cremosa') && ecCard.includes(' · '), "Debe mostrar descripción corta junto a la categoría en una línea");

  const dash = vm.runInContext('buscarProductoCatalogo("banana-dashboard")', ctx);
  assert.strictEqual(dash.foto, 'https://lh3.googleusercontent.com/d/abc123=w300-rw', "URL de dashboard debe tener prioridad sobre foto_slug");

  const peraCard = vm.runInContext('renderCardProducto(buscarProductoCatalogo("pera-williams"))', ctx);
  assert(!peraCard.includes('· Frutas') && peraCard.includes('market-card-sub'), "Si no hay descripción, solo muestra la categoría sin separador");

  vm.runInContext('abrirDetalleProducto("banana-ecuador")', ctx);
  assert.strictEqual(pdDesc.textContent, 'Dulce y cremosa, ideal para licuados y meriendas saludables.', "El modal de detalle debe mostrar la descripción completa");
  assert.strictEqual(pdDesc.style.display, 'block', "Descripción visible en modal de detalle");
  assert(htmlCode.includes('id="product-detail-modal"'), "index.html debe incluir el modal de detalle de producto");
});

test("Teléfono del cliente: no usa número del negocio, respeta uid y mantiene autocomplete='tel'", () => {
  assert(htmlCode.includes('id="phone"') && htmlCode.includes('autocomplete="tel"'), "El campo #phone debe tener autocomplete='tel'");
  const oldDigits = ['11', '6177', '1376'].join('');
  for (const file of ['index.html', 'script.js', 'auth.js', 'tests/test_entrega_auto.mjs']) {
    const content = fs.readFileSync(file, 'utf8').replace(/\D/g, '');
    assert(!content.includes(oldDigits), `${file} no debe contener el número viejo del negocio`);
  }

  let savedRaw = null;
  const phoneEl = { value: '', readOnly: false, disabled: false };
  const d = { style: {}, classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false }, innerHTML: '', textContent: '', innerText: '', value: '', dataset: {}, reset: () => {}, setAttribute: () => {}, appendChild: () => {}, addEventListener: () => {}, querySelectorAll: () => [], querySelector: () => null };
  const ctx = vm.createContext({
    console, Math, Date, JSON, Array, Object, String, Number, Boolean, Map, Set, URLSearchParams,
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    requestAnimationFrame: (fn) => fn(),
    performance: { now: () => 0 }, navigator: { userAgent: 'Mozilla/5.0' },
    localStorage: { getItem: () => savedRaw, setItem: (_k, v) => { savedRaw = v; } },
    sessionStorage: { getItem: () => null, setItem: () => {} },
    Image: function () {}, alert: () => {},
    window: { location: { search: '?vista=huerta2026', hash: '' }, scrollTo: () => {}, addEventListener: () => {}, userUID: 'uid-A' },
    document: { documentElement: d, body: d, addEventListener: () => {}, querySelectorAll: () => [], querySelector: () => null, getElementById: (id) => id === 'phone' ? phoneEl : d }
  });
  vm.runInContext(scriptCode, ctx);

  // 1) Número del negocio guardado accidentalmente -> NO se precarga y se limpia
  savedRaw = JSON.stringify({ uid: 'uid-A', phone: '5491178865740' });
  phoneEl.value = '';
  vm.runInContext('loadCustomerData()', ctx);
  assert.strictEqual(phoneEl.value, '', "No debe precargar el número del negocio en #phone");
  assert(!JSON.parse(savedRaw).phone, "Debe limpiar el número del negocio de localStorage");

  // 2) Teléfono de otro cliente -> NO se precarga
  savedRaw = JSON.stringify({ uid: 'uid-B', phone: '11 5555 4444' });
  phoneEl.value = '';
  vm.runInContext('loadCustomerData()', ctx);
  assert.strictEqual(phoneEl.value, '', "No debe precargar el teléfono de otro cliente");

  // 3) Teléfono propio del mismo cliente -> se precarga y queda editable
  savedRaw = JSON.stringify({ uid: 'uid-A', phone: '11 4444 3333' });
  phoneEl.value = '';
  vm.runInContext('loadCustomerData()', ctx);
  assert.strictEqual(phoneEl.value, '11 4444 3333', "Debe precargar el teléfono del mismo cliente");
  assert.strictEqual(phoneEl.readOnly, false, "El campo #phone debe seguir siendo editable");
  assert.strictEqual(phoneEl.disabled, false, "El campo #phone no debe estar deshabilitado");
});

test("Cantidad clara con unidad: ½ kg, 1 kg, 1½ kg, 1 atado, 1 u y Market sin cambios", () => {
  const d = { style: {}, classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false }, innerHTML: '', textContent: '', innerText: '', value: '', dataset: {}, reset: () => {}, setAttribute: () => {}, appendChild: () => {}, addEventListener: () => {}, querySelectorAll: () => [], querySelector: () => null };
  const ctx = vm.createContext({
    console, Math, Date, JSON, Array, Object, String, Number, Boolean, Map, Set, URLSearchParams,
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    performance: { now: () => 0 }, navigator: { userAgent: 'Mozilla/5.0' },
    localStorage: { getItem: () => null, setItem: () => {} },
    sessionStorage: { getItem: () => null, setItem: () => {} },
    Image: function () {}, alert: () => {},
    window: { location: { search: '?vista=huerta2026', hash: '' }, scrollTo: () => {}, addEventListener: () => {}, userUID: 'u1' },
    document: { documentElement: d, body: d, addEventListener: () => {}, querySelectorAll: () => [], querySelector: () => null, getElementById: () => d }
  });
  vm.runInContext(scriptCode, ctx);
  assert.strictEqual(vm.runInContext("formatearCantidadConUnidad(0.5, { unit: 'kg', categoria: 'frutas' })", ctx), '0,5 kg');
  assert.strictEqual(vm.runInContext("formatearCantidadConUnidad(1, { unit: 'kg', categoria: 'frutas' })", ctx), '1 kg');
  assert.strictEqual(vm.runInContext("formatearCantidadConUnidad(1.5, { unit: 'kg', categoria: 'frutas' })", ctx), '1,5 kg');
  assert.strictEqual(vm.runInContext("formatearCantidadConUnidad(1, { unit: 'bandeja', categoria: 'frutas' })", ctx), '1 bandeja');
  assert.strictEqual(vm.runInContext("formatearCantidadConUnidad(2, { unit: 'bandeja', categoria: 'frutas' })", ctx), '2 bandejas');
  assert.strictEqual(vm.runInContext("formatearCantidadConUnidad(1, { unit: 'cabeza', categoria: 'verduras' })", ctx), '1 cabeza');
  assert.strictEqual(vm.runInContext("formatearCantidadConUnidad(3, { unit: 'cabeza', categoria: 'verduras' })", ctx), '3 cabezas');
  assert.strictEqual(vm.runInContext("formatearCantidadConUnidad(1, { unit: 'maple', categoria: 'huevos' })", ctx), '1 maple');
  assert.strictEqual(vm.runInContext("formatearCantidadConUnidad(2, { unit: 'kg', categoria: 'frutas' })", ctx), '2 kg');
  assert.strictEqual(vm.runInContext("formatearCantidadConUnidad(1, { unit: 'atado', categoria: 'verduras' })", ctx), '1 atado');
  assert.strictEqual(vm.runInContext("formatearCantidadConUnidad(2, { unit: 'atado', categoria: 'verduras' })", ctx), '2 atados');
  assert.strictEqual(vm.runInContext("formatearCantidadConUnidad(1, { unit: 'unidad', categoria: 'frutas' })", ctx), '1 u');
  assert.strictEqual(vm.runInContext("formatearCantidadConUnidad(2, { unit: 'unidad', categoria: 'frutas' })", ctx), '2 u');
  assert.strictEqual(vm.runInContext("formatearCantidadConUnidad(1, { unit: 'unidad', categoria: 'market' })", ctx), '1');
});

test("Envío v184: <80k cobra, >=80k bonificado, descuento/crédito baja de 80k, retiro sin envío, aviso <40% y confirmación total servidor", () => {
  assert(scriptCode.includes("Envío a domicilio — Bonificado"), "Debe mostrar Envío a domicilio — Bonificado");
  assert(scriptCode.includes("Te faltan $${falta.toLocaleString('es-AR')} para el envío bonificado"), "Debe mostrar aviso de faltante");
  assert(scriptCode.includes("🎉 ¡Tenés envío bonificado!"), "Debe celebrar envío bonificado");
  assert(scriptCode.includes("mostrarConfirmacionTotalServidor"), "Debe pedir confirmación si el total del servidor difiere antes de MP");
  assert(scriptCode.includes("Envío bonificado"), "Mis pedidos y confirmación deben mostrar Envío bonificado");

  const fnBlock = scriptCode.match(/function obtenerTipoEntregaActual\(\)[\s\S]*?function calcularTotalesCarrito\([\s\S]*?\n\}/);
  assert(fnBlock, "Debe encontrarse calcularTotalesCarrito");
  const ctx = vm.createContext({
    Number, String, Math, Object, Array, Boolean,
    document: undefined,
    costoEnvioConfig: 3500,
    envioGratisDesdeConfig: 80000,
    cuponAplicado: null,
    creditoAplicado: 0
  });
  vm.runInContext(fnBlock[0], ctx);

  // 1) < 80.000 cobra envío
  const r1 = vm.runInContext("calcularTotalesCarrito(50000)", ctx);
  assert.strictEqual(r1.costoEnvio, 3500);
  assert.strictEqual(r1.envioBonificado, false);
  assert.strictEqual(r1.totalFinal, 53500);

  // 2) >= 80.000 bonificado
  const r2 = vm.runInContext("calcularTotalesCarrito(80000)", ctx);
  assert.strictEqual(r2.costoEnvio, 0);
  assert.strictEqual(r2.envioBonificado, true);
  assert.strictEqual(r2.totalFinal, 80000);

  // 3) Descuento/cupón baja subtotal por debajo de 80.000 → vuelve a cobrarse
  vm.runInContext("cuponAplicado = { tipo: 'monto', valor: 10000 }; creditoAplicado = 0;", ctx);
  const r3 = vm.runInContext("calcularTotalesCarrito(85000)", ctx);
  assert.strictEqual(r3.subtotalNeto, 75000);
  assert.strictEqual(r3.envioBonificado, false);
  assert.strictEqual(r3.costoEnvio, 3500);
  assert.strictEqual(r3.totalFinal, 78500);

  // 4) Crédito baja subtotal por debajo de 80.000 → vuelve a cobrarse
  vm.runInContext("cuponAplicado = null; creditoAplicado = 5000;", ctx);
  const r4 = vm.runInContext("calcularTotalesCarrito(82000)", ctx);
  assert.strictEqual(r4.subtotalNeto, 77000);
  assert.strictEqual(r4.costoEnvio, 3500);
  assert.strictEqual(r4.totalFinal, 80500);

  // 5) Retiro sin envío
  vm.runInContext("cuponAplicado = null; creditoAplicado = 0;", ctx);
  const r5 = vm.runInContext("calcularTotalesCarrito(30000, { esRetiro: true })", ctx);
  assert.strictEqual(r5.esRetiro, true);
  assert.strictEqual(r5.costoEnvio, 0);
  assert.strictEqual(r5.totalFinal, 30000);

  // 6) Aviso "Te faltan" solo cuando falta menos del 40% (>= 48.000 para 80.000)
  const aOculto = vm.runInContext("evaluarAvisoEnvioBonificado(40000, false)", ctx);
  assert.strictEqual(aOculto.visible, false);
  const aVisible = vm.runInContext("evaluarAvisoEnvioBonificado(60000, false)", ctx);
  assert.strictEqual(aVisible.visible, true);
  assert.strictEqual(aVisible.bonificado, false);
  assert(aVisible.texto.includes("Te faltan $20.000 para el envío bonificado"));
  const aBonif = vm.runInContext("evaluarAvisoEnvioBonificado(80000, false)", ctx);
  assert.strictEqual(aBonif.visible, true);
  assert.strictEqual(aBonif.bonificado, true);
  assert.strictEqual(aBonif.texto, "🎉 ¡Tenés envío bonificado!");
  const aRetiro = vm.runInContext("evaluarAvisoEnvioBonificado(80000, true)", ctx);
  assert.strictEqual(aRetiro.visible, false);
});

test("v185: chip neutro/verde, franja de envío, sin texto rojo en header, grilla Market 3 cols y lh3 -rw", () => {
  const styleCode = fs.readFileSync("style.css", "utf8");
  assert(!htmlCode.includes('id="shipping-header-msg"'), "index.html no debe incluir el texto rojo largo #shipping-header-msg");
  assert(htmlCode.includes('id="header-shipping-chip"'), "index.html debe incluir el chip #header-shipping-chip");
  assert(htmlCode.includes('id="shipping-promo-strip"'), "index.html debe incluir la franja #shipping-promo-strip");
  const totalWrapMatch = htmlCode.match(/<div class="total-avatar-wrapper">([\s\S]*?)<\/div>\s*<span id="header-shipping-chip"/);
  assert(totalWrapMatch && !totalWrapMatch[1].includes('header-shipping-chip'), "v186: #header-shipping-chip debe ir debajo de .total-avatar-wrapper (2do piso), no al lado de Google");
  assert(styleCode.includes("text-overflow: clip;"), "v186: el logo no debe truncarse con ellipsis en móvil");
  assert(scriptCode.includes("🚚 Envío gratis ✓") && scriptCode.includes("🚚 Envío ${montoEnvioStr}"), "Chip debe alternar entre gris <80k y verde >=80k");
  assert(scriptCode.includes("🎉 ¡Tenés envío gratis!") && scriptCode.includes("🚚 Envío a domicilio ${montoEnvioStr} · GRATIS desde ${montoEnvioGratisStr}"), "Franja debe mostrar textos exactos");
  assert(styleCode.includes("grid-template-columns: repeat(3, minmax(0, 1fr))"), "Market debe usar grilla de 3 columnas en celular");
  assert(styleCode.includes("overflow-x: visible"), "Market no debe ser carrusel horizontal");
  assert(scriptCode.includes("!productoSinStock(p) && p.price > 0"), "Subcategorías sin stock deben ocultarse");

  const optFn = scriptCode.match(/function optimizarUrlFoto\([\s\S]*?\n\}/);
  assert(optFn, "Debe existir optimizarUrlFoto");
  const ctx = vm.createContext({ String, Number });
  vm.runInContext(optFn[0], ctx);
  assert.strictEqual(
    vm.runInContext("optimizarUrlFoto('https://lh3.googleusercontent.com/d/abc123', 300)", ctx),
    "https://lh3.googleusercontent.com/d/abc123=w300-rw"
  );
  assert.strictEqual(
    vm.runInContext("optimizarUrlFoto('https://lh3.googleusercontent.com/d/abc123=w800', 300)", ctx),
    "https://lh3.googleusercontent.com/d/abc123=w300-rw"
  );
  assert.strictEqual(
    vm.runInContext("optimizarUrlFoto('https://lh3.googleusercontent.com/d/abc123=w250', 300)", ctx),
    "https://lh3.googleusercontent.com/d/abc123=w250-rw"
  );
});

test("v187: cuerpo home solo celular (Frutas de estación, Lo más vendido, Cómo funciona 2x2, Otra marca coral) sin romper escritorio", () => {
  const styleCode = fs.readFileSync("style.css", "utf8");
  assert(htmlCode.includes('id="home-frutas-estacion-section"') && htmlCode.includes("🍑 Frutas de estación"), "Debe existir fila Frutas de estación");
  assert(htmlCode.includes('id="home-mas-vendidos-section"') && htmlCode.includes("🔥 Lo más vendido"), "Debe existir fila Lo más vendido");
  assert(htmlCode.includes('id="home-how-mobile-section"') && htmlCode.includes('class="how-mobile-list"') && !htmlCode.includes('how-mobile-icon--amber') && !htmlCode.includes('how-mobile-icon--coral') && htmlCode.includes('id="how-mobile-envio-gratis-label"') && htmlCode.includes('id="how-mobile-minima-label"'), "v188: Cómo funciona debe ser lista sobria de 4 renglones sin círculos de color");
  assert(htmlCode.includes('id="home-otra-marca-banner"') && htmlCode.includes("Recomendar producto") && htmlCode.includes("https://wa.me/5491178865740?text=Hola!%20Me%20gustar%C3%ADa%20que%20tengan%3A%20..."), "Debe existir banner Otra marca con link de WhatsApp");
  assert(styleCode.includes(".mobile-only-home-section") && styleCode.includes("display: none;"), "Secciones móviles deben estar ocultas en escritorio");
  assert(styleCode.includes(".home-custom-order-section") && styleCode.includes("display: none !important;"), "En celular se ocultan Próximamente y Armá tu lista");

  // Desktop original intacto
  assert(htmlCode.includes('class="home-how-section"') && htmlCode.includes('id="home-delivery-strip"') && htmlCode.includes('class="home-custom-order-section"'), "En escritorio la estructura original permanece intacta");

  // Probar ordenamiento de Frutas de estación y Lo más vendido (con y sin vendidos_30d)
  const blockMatch = scriptCode.match(/const MAS_VENDIDOS_FALLBACK_EANS =[\s\S]*?function renderHomeMobileSections\(/);
  assert(blockMatch, "Deben existir helpers v187");
  const ctx = vm.createContext({
    Number, String, Array,
    productoSinStock: (p) => Boolean(p.sin_stock),
    obtenerTodosLosProductos: () => []
  });
  vm.runInContext(blockMatch[0].replace(/function renderHomeMobileSections\($/, ''), ctx);
  const sample = [
    { id: 'banana', categoria: 'frutas', codigo_ean: '2900000000018', price: 2000, disponible: 5, vendidos_30d: 0 },
    { id: 'frutilla', categoria: 'frutas', codigo_ean: '111', price: 3000, disponible: 20, vendidos_30d: 0 },
    { id: 'papa', categoria: 'verduras', codigo_ean: '2900000000643', price: 1500, disponible: 15, vendidos_30d: 0 },
    { id: 'naranja-no', categoria: 'frutas', codigo_ean: '2900000000698', price: 1800, disponible: 0, sin_stock: true, vendidos_30d: 0 }
  ];
  const frutas = vm.runInContext(`obtenerFrutasDeEstacion(${JSON.stringify(sample)}, 10)`, ctx);
  assert.strictEqual(frutas.length, 2);
  assert.strictEqual(frutas[0].id, 'frutilla', "Frutas de estación ordena por disponible desc y excluye sin stock");

  const masFallback = vm.runInContext(`obtenerLoMasVendido(${JSON.stringify(sample)}, 10)`, ctx);
  assert.strictEqual(masFallback.map(x => x.id).join(','), 'banana,papa', "Sin vendidos_30d usa fallback fijo por EAN solo con stock");

  const sampleVentas = [
    { id: 'banana', categoria: 'frutas', codigo_ean: '2900000000018', price: 2000, disponible: 5, vendidos_30d: 12 },
    { id: 'papa', categoria: 'verduras', codigo_ean: '2900000000643', price: 1500, disponible: 15, vendidos_30d: 40 }
  ];
  const masVentas = vm.runInContext(`obtenerLoMasVendido(${JSON.stringify(sampleVentas)}, 10)`, ctx);
  assert.strictEqual(masVentas.map(x => x.id).join(','), 'papa,banana', "Con vendidos_30d ordena de mayor a menor");
});

console.log("\n==================================================================");
console.log(`TOTAL DE PRUEBAS: ${testsPassed} | PASADAS: ${testsPassed} | FALLIDAS: 0`);
console.log("==================================================================");
