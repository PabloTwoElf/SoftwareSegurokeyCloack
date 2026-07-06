import { useEffect, useState } from 'react';
import keycloak from './keycloak';
import {
  listarAsistencias,
  registrarAsistencia,
  enviarReporteCifrado,
  listarReportesRecibidos,
  descifrarReporteRecibido,
} from './api';

export default function App({ autenticado }) {
  if (!autenticado) {
    return (
      <main className="pantalla-login">
        <div className="tarjeta-login">
          <span className="logo">A</span>
          <h1>Sistema A · Asistencia</h1>
          <p>Autenticación centralizada con Keycloak (SSO + 2FA)</p>
          <button onClick={() => keycloak.login()}>Iniciar sesión</button>
        </div>
      </main>
    );
  }
  return <Panel />;
}

function Panel() {
  const esAdmin = keycloak.hasRealmRole('administrador');
  const [asistencias, setAsistencias] = useState([]);
  const [materia, setMateria] = useState('');
  const [estado, setEstado] = useState('presente');
  const [mensaje, setMensaje] = useState(null);
  const [paquete, setPaquete] = useState(null);
  const [reportesDeB, setReportesDeB] = useState([]);
  const [descifrados, setDescifrados] = useState({}); // id -> contenido en claro

  const cargar = () => listarAsistencias().then(setAsistencias).catch((e) => setMensaje(e.message));
  const cargarReportesDeB = () =>
    listarReportesRecibidos().then(setReportesDeB).catch((e) => setMensaje(e.message));
  useEffect(() => { cargar(); cargarReportesDeB(); }, []);

  async function alDescifrarDeB(id) {
    try {
      const r = await descifrarReporteRecibido(id);
      setDescifrados((previos) => ({ ...previos, [id]: r.contenido }));
    } catch (e) {
      setMensaje(e.message);
    }
  }

  async function alRegistrar(evento) {
    evento.preventDefault();
    try {
      await registrarAsistencia(materia, estado);
      setMateria('');
      setMensaje('Asistencia registrada.');
      cargar();
    } catch (e) {
      setMensaje(e.message);
    }
  }

  async function alEnviarReporte() {
    try {
      const r = await enviarReporteCifrado();
      setPaquete(r.paqueteEnviado);
      setMensaje(r.mensaje);
    } catch (e) {
      setMensaje(e.message);
    }
  }

  const totalPorEstado = (estadoBuscado) =>
    asistencias.filter((a) => a.estado === estadoBuscado).length;

  // Reporte SOLO para administrador: agrupa por materia quién faltó o llegó
  // tarde. El docente nunca ve esto porque `asistencias` ya le llega filtrada
  // a lo suyo desde el backend (RequireRole no aplica aquí: es un cálculo en
  // el cliente sobre datos que el backend ya decidió mostrarle a cada rol).
  const reportePorMateria = Object.values(
    asistencias.reduce((acc, a) => {
      acc[a.materia] ??= { materia: a.materia, faltas: [], atrasos: [] };
      if (a.estado === 'falta') acc[a.materia].faltas.push(a.usuario);
      if (a.estado === 'atraso') acc[a.materia].atrasos.push(a.usuario);
      return acc;
    }, {})
  ).filter((m) => m.faltas.length > 0 || m.atrasos.length > 0);

  return (
    <main className="panel">
      <header className="barra">
        <div>
          <h1>Sistema A · Asistencia</h1>
          <p className="subt">
            {keycloak.tokenParsed.preferred_username}
            <span className={`badge-rol ${esAdmin ? 'administrador' : 'docente'}`}>
              {esAdmin ? 'Administrador' : 'Docente'}
            </span>
          </p>
        </div>
        <nav>
          <a href="http://localhost:5174" target="_blank" rel="noreferrer">
            Ir a Sistema B (SSO) ↗
          </a>
          <button className="secundario" onClick={() => keycloak.logout()}>Cerrar sesión</button>
        </nav>
      </header>

      <div className="contenido">
      {mensaje && <div className="aviso" onClick={() => setMensaje(null)}>{mensaje}</div>}

      <section className="stats">
        <div className="stat">
          <div className="valor">{asistencias.length}</div>
          <div className="etiqueta">{esAdmin ? 'Registros totales' : 'Mis registros'}</div>
        </div>
        <div className="stat">
          <div className="valor">{totalPorEstado('presente')}</div>
          <div className="etiqueta">Presente</div>
        </div>
        <div className="stat">
          <div className="valor">{totalPorEstado('atraso')}</div>
          <div className="etiqueta">Atraso</div>
        </div>
        <div className="stat">
          <div className="valor">{totalPorEstado('falta')}</div>
          <div className="etiqueta">Falta</div>
        </div>
      </section>

      <section className="grilla">
        <article className="tarjeta">
          <h2>Registrar asistencia</h2>
          <form onSubmit={alRegistrar}>
            <label>
              Materia
              <input
                value={materia}
                onChange={(e) => setMateria(e.target.value)}
                placeholder="Software Seguro"
                maxLength={100}
                required
              />
            </label>
            <label>
              Estado
              <select value={estado} onChange={(e) => setEstado(e.target.value)}>
                <option value="presente">Presente</option>
                <option value="atraso">Atraso</option>
                <option value="falta">Falta</option>
              </select>
            </label>
            <button type="submit">Registrar</button>
          </form>
        </article>

        <article className="tarjeta">
          <h2>{esAdmin ? 'Todas las asistencias' : 'Mis asistencias'}</h2>
          {asistencias.length === 0 ? (
            <p className="vacio">Sin registros todavía.</p>
          ) : (
            <table>
              <thead>
                <tr><th>Usuario</th><th>Materia</th><th>Estado</th><th>Fecha (UTC)</th></tr>
              </thead>
              <tbody>
                {asistencias.map((a) => (
                  <tr key={a.id}>
                    <td>{a.usuario}</td>
                    <td>{a.materia}</td>
                    <td><span className={`chip ${a.estado}`}>{a.estado}</span></td>
                    <td>{new Date(a.fechaRegistro).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </article>

        {esAdmin && (
          <article className="tarjeta">
            <h2>Reporte de ausencias por materia</h2>
            {reportePorMateria.length === 0 ? (
              <p className="vacio">Nadie tiene faltas ni atrasos registrados todavía.</p>
            ) : (
              <div style={{ display: 'grid', gap: '1rem' }}>
                {reportePorMateria.map((m) => (
                  <div key={m.materia}>
                    <p style={{ fontWeight: 600, marginBottom: '0.4rem' }}>{m.materia}</p>
                    {m.faltas.length > 0 && (
                      <p style={{ marginBottom: '0.3rem' }}>
                        <span className="chip falta">falta</span>{' '}
                        {m.faltas.join(', ')}
                      </p>
                    )}
                    {m.atrasos.length > 0 && (
                      <p>
                        <span className="chip atraso">atraso</span>{' '}
                        {m.atrasos.join(', ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </article>
        )}

        {/* Renderizado condicional por rol: solo informa la UI.
            La restricción REAL está en el backend con RequireRole("administrador"). */}
        {esAdmin && (
          <article className="tarjeta destacada">
            <h2>Enviar reporte cifrado al Sistema B</h2>
            <p>
              El reporte se cifra con AES-256-GCM y la clave viaja protegida con la
              llave pública RSA del Sistema B. Nadie en el trayecto puede leerlo.
            </p>
            <button onClick={alEnviarReporte}>Cifrar y enviar</button>
            {paquete && (
              <details open>
                <summary>Paquete cifrado enviado (así viaja por la red)</summary>
                <pre>{JSON.stringify(paquete, null, 2)}</pre>
              </details>
            )}
          </article>
        )}

        <article className="tarjeta">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2>Reportes cifrados recibidos de Sistema B</h2>
            <button className="secundario" onClick={cargarReportesDeB}>Actualizar</button>
          </div>

          {reportesDeB.length > 0 && (
            <section className="stats" style={{ marginBottom: '1.2rem' }}>
              <div className="stat">
                <div className="valor">{reportesDeB.length}</div>
                <div className="etiqueta">Reportes recibidos</div>
              </div>
              <div className="stat">
                <div className="valor">
                  {new Set(reportesDeB.map((r) => r.recibidoDe)).size}
                </div>
                <div className="etiqueta">Remitentes distintos</div>
              </div>
              <div className="stat">
                <div className="valor" style={{ fontSize: '1rem' }}>
                  {new Date(
                    Math.max(...reportesDeB.map((r) => new Date(r.fechaRecepcion)))
                  ).toLocaleDateString()}
                </div>
                <div className="etiqueta">Último recibido</div>
              </div>
            </section>
          )}

          {reportesDeB.length === 0 ? (
            <p className="vacio">
              Aún no llega ningún reporte. Envíalo desde el Sistema B (rol administrador).
            </p>
          ) : (
            reportesDeB.map((r) => (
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
                    <ContenidoDescifradoDeB contenido={descifrados[r.id]} />
                  ) : (
                    <button onClick={() => alDescifrarDeB(r.id)}>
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
      </section>
      </div>
    </main>
  );
}

// El resumen de Sistema B viene como { titulo, generadoPor, fecha, totalReportes, reportes: [...] }.
// En vez de volcar el JSON crudo, se arma una tabla legible.
function ContenidoDescifradoDeB({ contenido }) {
  const reportes = contenido?.reportes;

  return (
    <details open style={{ marginTop: '0.8rem' }}>
      <summary>Contenido descifrado (solo visible para administrador)</summary>
      <div className="tarjeta" style={{ marginTop: '0.6rem', boxShadow: 'none', border: '1px solid var(--borde)' }}>
        <p style={{ marginBottom: '0.6rem' }}>
          <strong>{contenido?.titulo ?? 'Resumen'}</strong>
          <br />
          <span className="vacio">
            Generado por {contenido?.generadoPor} ·{' '}
            {contenido?.fecha && new Date(contenido.fecha).toLocaleString()}
          </span>
        </p>

        {Array.isArray(reportes) ? (
          reportes.length === 0 ? (
            <p className="vacio">Sin reportes en este resumen.</p>
          ) : (
            <table>
              <thead>
                <tr><th>Id</th><th>Recibido de</th><th>Fecha de recepción</th></tr>
              </thead>
              <tbody>
                {reportes.map((r) => (
                  <tr key={r.Id ?? r.id}>
                    <td>{r.Id ?? r.id}</td>
                    <td>{r.RecibidoDe ?? r.recibidoDe}</td>
                    <td>{new Date(r.FechaRecepcion ?? r.fechaRecepcion).toLocaleString()}</td>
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
