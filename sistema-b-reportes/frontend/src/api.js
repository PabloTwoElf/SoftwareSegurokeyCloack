import keycloak from './keycloak';

const BASE = 'http://localhost:5002';

async function conToken(ruta, opciones = {}) {
  await keycloak.updateToken(30);
  const respuesta = await fetch(`${BASE}${ruta}`, {
    ...opciones,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${keycloak.token}`,
      ...opciones.headers,
    },
  });
  if (!respuesta.ok) {
    if (respuesta.status === 403)
      throw new Error('403: tu rol no tiene permiso para esta operación.');
    const cuerpo = await respuesta.json().catch(() => ({}));
    throw new Error(cuerpo.error ?? cuerpo.detail ?? `Error ${respuesta.status}`);
  }
  return respuesta.json();
}

export const listarReportes = () => conToken('/api/reportes');

export const descifrarReporte = (id) => conToken(`/api/reportes/${id}/descifrado`);

export const enviarReporteASistemaA = () =>
  conToken('/api/reportes/enviar-a-sistema-a', { method: 'POST' });
