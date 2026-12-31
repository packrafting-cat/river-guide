// SOLO PARA LA MUESTRA (no publicar): respuestas de ejemplo, porque la vista previa no tiene base de datos.
// /mi/ = con cuenta · /mi/?sin-cuenta · /mi/?riesgo (un solo dispositivo, sin email) · /mi/?nueva (cuenta recién creada)
(() => {
  const q = new URLSearchParams(location.search), out = q.has('sin-cuenta'), risk = q.has('riesgo'), fresh = q.has('nueva');
  const S = ["esera-despues-piramides-perrarua", "esera-campo-silla", "noguera-pallaresa-clasico-de-llavorsi-a-sort", "mijares-invernalia", "ara-torla-broto", "ara-broto-fiscal", "noguera-pallaresa-baro-collegats", "noguera-pallaresa-sort-collegats", "esera-campo-base-rafting-esera", "noguera-pallaresa-llavorsi-collegats"], now = Math.floor(Date.now() / 1000);
  const me = { user: null, mail: true, signup: true, passkeys: true, areas: [], site: '', account: out ? null : { name: 'Sergi Tur', staff: false, devices: risk ? 1 : 2, max: 5, email: risk || fresh ? null : 's•••@gmail.com', mailCompanion: true, mailPhotos: false, ficha: fresh ? null : 'sergi-tur', photo: null, google: risk || fresh ? null : { address: 'sergi@packrafting.cat' } } };
  const badges = [['vigia', 0, 0, 1], ['cartografo', 0, 0, 3], ['aforador', 1, 4, 10], ['explorador', 1, 2, 5], ['editor', 0, 1, 3], ['cronista', 2, 12, 25], ['fotografo', 0, 3, 5], ['mamapato', 0, 0, 3], ['patito', 0, 0, 1], ['rastreador', 0, 0, 10], ['lector', 0, 0, 25], ['habitual', 0, 1, 10]].map(([id, level, n, next]) => ({ id, level: fresh ? 0 : level, n: fresh ? 0 : n, next }));
  const mine = out ? { ratings: [], votes: [], corrections: [] } : { gotas: { total: fresh ? 0 : 128, expires: fresh ? null : '2028-12-28', month: 40, history: fresh ? [] : [{ cat: 'range', sid: S[0], at: '2026-12-20', points: 40 }, { cat: 'descent', sid: S[1], at: '2026-12-10', points: 25 }] }, badges, unlinked: 0,
    ratings: fresh ? [] : S.slice(0, 9).map((sid, i) => ({ sid, stars: 5 - (i % 3), scenery: 4, ww: 3, text: i % 3 ? '' : 'Muy bonito con buen nivel; ojo con los árboles tras una crecida.', status: 'ok', date: `2026-1${i % 3}-0${i + 1}` })),
    votes: fresh ? [] : S.slice(2, 4).map((sid) => ({ sid, total: 7, date: '2026-12-22' })), corrections: fresh ? [] : [{ sid: S[4], status: 'pending', date: '2026-12-29', text: 'El desembarque está 200 m más abajo, junto al puente.' }], descents: fresh ? [] : [{ sid: S[1], status: 'ok', day: '2026-12-10' }] };
  const api = { '/api/auth/me': me, '/api/auth/devices': { max: 5, devices: [{ id: 'a', label: 'Pixel 9 · Chrome', current: true, created: now - 7e5, synced: !risk }, ...(risk ? [] : [{ id: 'b', label: 'Windows · Chrome', created: now - 6e5, synced: true }])] },
    '/api/community/mine': mine, '/api/actividad': out ? null : { on: true, show: true, owner: false, name: 'Sergi Tur' },
    '/api/regalos': out ? null : { gotas: mine.gotas?.total, gifts: [{ id: 1, name: 'Pegatina', about: 'Pegatina de Packrafting.cat', price: 80, full: 100, left: 30, physical: true }, { id: 2, name: 'Descuento en la cuota', price: 600, full: 750 }, { id: 3, name: 'Cuota propia gratis', about: 'Un año de cuota', price: 800, full: 1000 }], orders: [] },
    '/api/regalos/rio': { total: 267, goals: [1000, 5000] }, '/api/referencias': out ? null : { sids: [], home: [] }, '/api/patos': { led: [], joined: [] }, '/api/companions/public-photos': {}, '/api/auth/logout': {}, '/api/auth/avisos': {}, '/api/auth/account': {}, '/api/preguntas': { asks: [] } };
  const real = window.fetch.bind(window);
  window.fetch = async (u, o) => {
    const path = new URL(typeof u === 'string' ? u : u.url, location.href).pathname;
    if (!path.startsWith('/api/')) return real(u, o);
    const v = api[path]; return new Response(JSON.stringify(v || { error: 'Esto es una muestra: no guarda nada.' }), { status: v ? 200 : 404, headers: { 'content-type': 'application/json' } });
  };
  if (!out && !fresh) { try { if (!localStorage.getItem('rg-muestra')) { localStorage.setItem('rg-muestra', '1'); localStorage.setItem('rg-favs', JSON.stringify(S.slice(0, 8))); localStorage.setItem('rg-go', JSON.stringify(S.slice(5, 9))); } } catch {} }
})();
