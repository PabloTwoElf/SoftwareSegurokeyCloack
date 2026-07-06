import { useEffect, useState } from 'react';
import keycloak from './keycloak';
import { listarReportes, descifrarReporte, enviarReporteASistemaA } from './api';

export default function App({ autenticado }) {
  if (!autenticado) {
    return (
      <main className="pantalla-login">
        <div className="tarjeta-login">
          <span className="logo">B</span>
          <h1>Sistema B · Reportes</h1>
          <p>
            Si ya iniciaste sesión en el Sistema A, el botón te dejará entrar
            sin pedirte credenciales: eso es SSO.
          </p>
          <button onClick={() => keycloak.login()}>Iniciar sesión</button>
        </div>
      </main>
    );
  }
  return <Panel />;
}

function Panel() {
  const esAdmin = keycloak.hasRealmRole('administrador');
  const [reportes, setReportes] = useState([]);
  const [descifrados, setDescifrados] = useState({}); // id -> contenido en claro
  const [mensaje, setMensaje] = useState(null);
  const [paqueteEnviado, setPaqueteEnviado] = useState(null);

  const cargar = () => listarReportes().then(setReportes).catch((e) => setMensaje(e.message));
  useEffect(() => { cargar(); }, []);

  async function alDescifrar(id) {
    try {
      const r = await descifrarReporte(id);
      setDescifrados((previos) => ({ ...previos, [id]: r.contenido }));
    } catch (e) {
      setMensaje(e.message);
    }
  }

  async function alEnviarASistemaA() {
    try {
      const r = await enviarReporteASistemaA();
      setPaqueteEnviado(r.paqueteEnviado);
      setMensaje(r.mensaje);
    } catch (e) {
      setMensaje(e.message);
    }
  }

  return (
    <main className="panel">
      <header className="barra">
        <div>
          <h1>Sistema B · Reportes</h1>
          <p className="subt">
            {keycloak.tokenParsed.preferred_username}
            <span className={`badge-rol ${esAdmin ? 'administrador' : 'docente'}`}>
              {esAdmin ? 'Administrador' : 'Docente'}
            </span>
          </p>
        </div>
        <nav>
          <a href="http://localhost:5173" target="_blank" rel="noreferrer">
            Ir a Sistema A (SSO) ↗
          </a>
          <button className="secundario" onClick={() => keycloak.logout()}>Cerrar sesión</button>
        </nav>
      </header>

      <div className="contenido">
      {mensaje && <div className="aviso" onClick={() => setMensaje(null)}>{mensaje}</div>}

      {reportes.length > 0 && (
        <section className="stats">
          <div className="stat">
            <div className="valor">{reportes.length}</div>
            <div className="etiqueta">Reportes recibidos</div>
          </div>
          <div className="stat">
            <div className="valor">{new Set(reportes.map((r) => r.recibidoDe)).size}</div>
            <div className="etiqueta">Remitentes distintos</div>
          </div>
          <div className="stat">
            <div className="valor" style={{ fontSize: '1rem' }}>
              {new Date(Math.max(...reportes.map((r) => new Date(r.fechaRecepcion)))).toLocaleDateString()}
            </div>
            <div className="etiqueta">Último recibido</div>
          </div>
          <div className="stat">
            <div className="valor">{esAdmin ? Object.keys(descifrados).length : '—'}</div>
            <div className="etiqueta">Descifrados por ti</div>
          </div>
        </section>
      )}

      <section className="grilla">
        <article className="tarjeta">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2>Reportes cifrados recibidos</h2>
            <button className="secundario" onClick={cargar}>Actualizar</button>
          </div>

          {reportes.length === 0 ? (
            <p className="vacio">
              Aún no llega ningún reporte. Envíalo desde el Sistema A (rol administrador).
            </p>
          ) : (
            reportes.map((r) => (
              <div key={r.id} className="tarjeta" style={{ marginTop: '1rem' }}>
                <p>
                  <strong>Reporte #{r.id}</strong> · de {r.recibidoDe} ·{' '}
                  {new Date(r.fechaRecepcion).toLocaleString()}
                </p>
                <p className="vacio" style={{ margin: '0.4rem 0' }}>
                  Así está almacenado (cifrado en reposo):
                </p>
                <pre>{r.vistaPrevia}</pre>

                {esAdmin ? (
                  descifrados[r.id] ? (
                    <ContenidoDescifrado contenido={descifrados[r.id]} />
                  ) : (
                    <button onClick={() => alDescifrar(r.id)}>
                      Descifrar con llave privada
                    </button>
                  )
                ) : (
                  <p className="vacio">
                    Tu rol (docente) puede ver que el reporte existe, pero no descifrarlo.
                  </p>
                )}
              </div>
            ))
          )}
        </article>

        {/* Renderizado condicional por rol: solo informa la UI.
            La restricción REAL está en el backend con RequireRole("administrador"). */}
        {esAdmin && (
          <article className="tarjeta destacada">
            <h2>Enviar reporte cifrado al Sistema A</h2>
            <p>
              Cifra un resumen de los reportes almacenados en B con AES-256-GCM y la
              clave protegida con la llave pública RSA del Sistema A (flujo inverso).
            </p>
            <button onClick={alEnviarASistemaA}>Cifrar y enviar a Sistema A</button>
            {paqueteEnviado && (
              <details open>
                <summary>Paquete cifrado enviado (así viaja por la red)</summary>
                <pre>{JSON.stringify(paqueteEnviado, null, 2)}</pre>
              </details>
            )}
          </article>
        )}
      </section>
      </div>
    </main>
  );
}

// El reporte de Sistema A viene como { titulo, generadoPor, fecha, totalRegistros, asistencias: [...] }.
// En vez de volcar el JSON crudo, se arma la misma tabla que ya conoce Sistema A.
function ContenidoDescifrado({ contenido }) {
  const asistencias = contenido?.asistencias;

  return (
    <details open style={{ marginTop: '0.8rem' }}>
      <summary>Contenido descifrado (solo visible para administrador)</summary>
      <div className="tarjeta" style={{ marginTop: '0.6rem', boxShadow: 'none', border: '1px solid var(--borde)' }}>
        <p style={{ marginBottom: '0.6rem' }}>
          <strong>{contenido?.titulo ?? 'Reporte'}</strong>
          <br />
          <span className="vacio">
            Generado por {contenido?.generadoPor} ·{' '}
            {contenido?.fecha && new Date(contenido.fecha).toLocaleString()}
          </span>
        </p>

        {Array.isArray(asistencias) ? (
          asistencias.length === 0 ? (
            <p className="vacio">Sin registros de asistencia en este reporte.</p>
          ) : (
            <table>
              <thead>
                <tr><th>Usuario</th><th>Materia</th><th>Estado</th><th>Fecha (UTC)</th></tr>
              </thead>
              <tbody>
                {asistencias.map((a) => (
                  <tr key={a.Id ?? a.id}>
                    <td>{a.Usuario ?? a.usuario}</td>
                    <td>{a.Materia ?? a.materia}</td>
                    <td><span className={`chip ${a.Estado ?? a.estado}`}>{a.Estado ?? a.estado}</span></td>
                    <td>{new Date(a.FechaRegistro ?? a.fechaRegistro).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : (
          <pre style={{ color: '#b8f5c9' }}>{JSON.stringify(contenido, null, 2)}</pre>
        )}
      </div>
    </details>
  );
}
