// Compras conjuntas de toda la guía. La pantalla es la misma que usa cada organizador en /compras/.
import { api, gate } from '/admin/session.js?v=1';
import { start } from '/js/compras-gestion.js?v=11';
import { readArrival } from '/js/mensajes.js?v=4';

readArrival(); // si viene de una notificación, queda leída en la campana
gate('compras', () => start({ request: api, base: '/api/compras/admin', all: true }));
