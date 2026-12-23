// TEMPORAL, solo en la rama ia-prueba-temporal: compara instrucciones de la IA. No unir a main.
export async function onRequestPost({ request, env }) {
  const b = await request.json().catch(() => ({}));
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(b.token || ''))))].map((x) => x.toString(16).padStart(2, '0')).join('');
  if (h !== '6a2a17ae06657f6c9f968218262ade2af6fa3cf611f505ab7a2a4cc493b9cd6d') return new Response('no', { status: 404 });
  if (!env.AI) return Response.json({ error: 'no-ai' }, { status: 501 });
  try {
    const r = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', { messages: [{ role: 'system', content: String(b.system).slice(0, 9000) }, { role: 'user', content: 'Datos del GPX: {}\nCampos ya rellenados: {}\nTexto de quien aporta la ruta:\n' + String(b.text).slice(0, 3000) }], max_tokens: 1200, temperature: 0.2, response_format: { type: 'json_object' } });
    return Response.json({ r: r.response, u: r.usage });
  } catch (e) { return Response.json({ error: String(e?.message || e).slice(0, 200) }, { status: 502 }); }
}
