// Compras conjuntas de toda la guía. La pantalla es la misma que usa cada organizador en /compras/.
import { api, gate } from '/admin/session.js?v=1';
import { start } from '/js/compras-gestion.js?v=7';

gate('compras', () => start({ request: api, base: '/api/compras/admin', all: true }));
