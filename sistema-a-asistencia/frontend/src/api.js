import keycloak from './keycloak';

const BASE = 'http://localhost:5001';

// Toda llamada al backend lleva el access token en el header Authorization.
// updateToken(30): si al token le quedan menos de 30 s, lo renueva con el
// refresh token antes de llamar — el usuario nunca ve un 401 por expiración.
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
    const cuerpo = await respuesta.json().catch(() => ({}));
    throw new Error(cuerpo.error ?? `Error ${respuesta.status}`);
  }
  return respuesta.json();
}

export const listarAsistencias = () => conToken('/api/asistencias');

export const registrarAsistencia = (materia, estado) =>
  conToken('/api/asistencias', {
    method: 'POST',
    body: JSON.stringify({ materia, estado }),
  });

export const enviarReporteCifrado = () =>
  conToken('/api/asistencias/enviar-reporte', { method: 'POST' });

export const listarReportesRecibidos = () => conToken('/api/reportes');

export const descifrarReporteRecibido = (id) => conToken(`/api/reportes/${id}/descifrado`);
