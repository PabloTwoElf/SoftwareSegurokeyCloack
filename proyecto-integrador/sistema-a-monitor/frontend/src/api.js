import keycloak from './keycloak';

const BASE = 'http://localhost:4001';

// Guarda contra RT-03 del Sprint Review ("Token JWT llega como null antes
// de inicializar Keycloak"): nunca llamamos al backend sin token válido.
async function conToken(ruta, opciones = {}) {
  if (!keycloak.token) throw new Error('Sesión no inicializada todavía.');
  await keycloak.updateToken(30);
  const respuesta = await fetch(`${BASE}${ruta}`, {
    ...opciones,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${keycloak.token}`,
      ...opciones.headers,
    },
  });
  const cuerpo = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) throw new Error(cuerpo.error ?? `Error ${respuesta.status}`);
  return cuerpo;
}

export const registrarClick = (elemento) =>
  conToken('/api/eventos', {
    method: 'POST',
    body: JSON.stringify({ elemento, pagina: window.location.pathname }),
  });

export const misEventos = () => conToken('/api/eventos');

export const estadisticas = () => conToken('/api/estadisticas');
