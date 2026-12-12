const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzWSEDWrGAkLRPj_ugVL6ZIm9qZBxLu93VemH6eSXv0xx6RNSyakn-4q2T7Ik6TpyX7/exec';
const TIMEOUT_MS = 10000;

let ultimaCopia = null;

module.exports = async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const resp = await fetch(`${APPS_SCRIPT_URL}?accion=getPreciosWeb&t=${Date.now()}`, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' }
    });
    clearTimeout(timer);

    if (!resp.ok) {
      throw new Error(`Apps Script HTTP ${resp.status}`);
    }

    const data = await resp.json();
    if (!data || !data.success) {
      throw new Error((data && data.error) || 'Respuesta invalida de getPreciosWeb');
    }

    ultimaCopia = data;
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=600');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.status(200).json(data);
  } catch (err) {
    clearTimeout(timer);
    if (ultimaCopia) {
      res.setHeader('Cache-Control', 'public, s-maxage=15, stale-while-revalidate=600');
      res.setHeader('X-Catalogo-Fallback', 'memory-cache');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.status(200).json(ultimaCopia);
    }

    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({
      success: false,
      error: err && err.name === 'AbortError' ? 'Timeout consultando Apps Script' : (err?.message || 'Error consultando Apps Script')
    });
  }
};
