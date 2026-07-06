import keycloak from './keycloak';

const BASE = 'http://localhost:4002';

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

export const clickLocal = (elemento) =>
  conToken('/api/eventos/local', {
    method: 'POST',
    body: JSON.stringify({ elemento, pagina: window.location.pathname }),
  });

export const listarEventos = () => conToken('/api/eventos');

export const estadisticas = () => conToken('/api/estadisticas');
