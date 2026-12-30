// Resumen de privacidad de los formularios: quién es responsable, para qué y qué derechos hay. El detalle está en /privacidad/.
const USE = {
  aporta: 'Usamos estos datos para revisar lo que envías y publicarlo en la guía.',
  ficha: 'Usamos estos datos para revisar la propuesta y actualizar la ficha.',
  compra: 'Usamos tu nombre para organizar esta compra. Lo ven quien la organiza y las demás personas, salvo que elijas no enseñarlo.',
  calendario: 'Usamos tus votos, fotos y pedido para hacer el calendario. Solo los ve el equipo, y las fotos aceptadas, también los demás socios.',
  fotos: 'Enseñamos tus fotos en la guía con tu nombre, salvo las que marques «Solo para mí». Sube solo fotos tuyas o con permiso.',
};
/** Se abre en otra pestaña: lo que ya se ha escrito sigue ahí. */
export const dataNote = (use = 'aporta') => `<p class="data-note"><span>Responsable: Asociación Packrafting.cat.</span> <span>${USE[use]}</span> <span>Puedes pedir verlos, corregirlos o borrarlos.</span> <a href="/privacidad/" target="_blank" rel="noopener">Privacidad</a> <a href="/aviso-legal/#normas" target="_blank" rel="noopener">Al enviarlo aceptas las normas para participar</a></p>`;
