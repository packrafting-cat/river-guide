/**
 * Disparador de caudales: cada 3 minutos pide a la guía que lea las 8 estaciones más atrasadas.
 * Es un Worker de Cloudflare aparte (Pages no tiene horarios). No usa claves: /api/flow/refresh es pública
 * y se frena sola (como mucho una consulta por estación cada 20 min).
 * Cómo se activa: README.md de esta carpeta.
 */
const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat';

export default {
  async scheduled(event) {
    // Una vez por hora, el resumen de lo que espera revisión: la guía decide si toca. Si falla, no afecta a los caudales.
    if (new Date(event.scheduledTime).getUTCMinutes() < 3) await fetch(`${SITE}/api/push/digest`, { method: 'POST', signal: AbortSignal.timeout(30000) }).catch(() => {});
    const r = await fetch(`${SITE}/api/flow/refresh?max=8&t=${event.scheduledTime}`, {
      headers: { accept: 'application/json', 'user-agent': 'TheRiverGuide-cron/1.0' },
      signal: AbortSignal.timeout(90000),
    });
    // Si falla, la ejecución sale como error en el panel de Cloudflare; la siguiente vuelve a intentarlo.
    if (!r.ok) throw new Error(`La guía ha respondido HTTP ${r.status}`);
    const d = await r.json();
    console.log(d.skipped ? `Omitida: ${d.skipped}` : `Leídas ${d.refreshed}, pendientes ${d.pending}`);
  },
  // La dirección pública del Worker no hace nada.
  fetch: () => new Response('Not found', { status: 404 }),
};
