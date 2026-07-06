import { useEffect, useState } from 'react';
import keycloak from './keycloak';
import { clickLocal, listarEventos, estadisticas } from './api';

export default function App({ autenticado }) {
  if (!autenticado) {
    return (
      <main className="pantalla-login">
        <div className="tarjeta-login">
          <span className="logo">B</span>
          <h1>ClickLoker</h1>
          <p>
            Si ya iniciaste sesión en Monitor de Actividad, entrarás sin
            credenciales: SSO.
          </p>
          <button onClick={() => keycloak.login()}>Iniciar sesión</button>
        </div>
      </main>
    );
  }
  return <Panel />;
}

function Panel() {
  const esAdmin = keycloak.hasRealmRole('admin');
  const usuario = keycloak.tokenParsed.preferred_username;
  const [eventos, setEventos] = useState([]);
  const [stats, setStats] = useState(null);
  const [mensaje, setMensaje] = useState(null);

  const cargar = () => listarEventos().then(setEventos).catch((e) => setMensaje(e.message));
  useEffect(() => { cargar(); }, []);

  async function alClick(evento) {
    try {
      await clickLocal(evento.currentTarget.dataset.ck);
      cargar();
    } catch (e) {
      setMensaje(e.message);
    }
  }

  async function verEstadisticas() {
    try {
      setStats(await estadisticas());
    } catch (e) {
      setMensaje(e.message);
    }
  }

  return (
    <main className="panel">
      <header>
        <div>
          <h1>ClickLoker</h1>
          <p>
            {usuario} · <strong>{esAdmin ? 'admin' : 'user'}</strong>
          </p>
        </div>
        <nav>
          {esAdmin && <button onClick={verEstadisticas}>Estadísticas (Admin)</button>}
          <a href="http://localhost:5173" target="_blank" rel="noreferrer">
            Monitor de Actividad (SSO) ↗
          </a>
          <button className="secundario" onClick={() => keycloak.logout()}>Salir</button>
        </nav>
      </header>

      {mensaje && <div className="aviso" onClick={() => setMensaje(null)}>{mensaje}</div>}

      <section className="grilla">
        <article className="tarjeta">
          <h2>Inicio</h2>
          <p className="vacio">
            Hola <strong>{usuario}</strong>. Estás autenticado vía Keycloak.
            Cualquier click en un elemento con <code>data-ck</code> se trackea.
          </p>
          <div style={{ display: 'flex', gap: '0.8rem', marginTop: '1rem' }}>
            <button data-ck="boton-a" onClick={alClick}>Botón A</button>
            <button className="secundario" data-ck="boton-b" onClick={alClick}>Botón B</button>
          </div>
        </article>

        <article className="tarjeta">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2>{esAdmin ? 'Todos los eventos' : 'Mis eventos'}</h2>
            <button className="secundario" onClick={cargar}>Actualizar</button>
          </div>
          {eventos.length === 0 ? (
            <p className="vacio">Sin eventos. Genera clicks aquí o en Monitor de Actividad.</p>
          ) : (
            <table>
              <thead>
                <tr><th>Usuario</th><th>Elemento</th><th>Origen</th><th>Fecha</th></tr>
              </thead>
              <tbody>
                {eventos.map((e, i) => (
                  <tr key={i}>
                    <td>{e.usuario}</td>
                    <td>{e.elemento}</td>
                    <td>
                      <span className={`chip ${e.origen === 'sistema-a' ? 'presente' : 'atraso'}`}>
                        {e.origen === 'sistema-a' ? 'A (cifrado)' : 'B (local)'}
                      </span>
                    </td>
                    <td>{new Date(e.timestamp).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </article>

        {esAdmin && stats && (
          <article className="tarjeta destacada">
            <h2>Estadísticas globales</h2>
            <table>
              <thead>
                <tr><th>Usuario</th><th>Clicks</th></tr>
              </thead>
              <tbody>
                {Object.entries(stats.porUsuario).map(([u, n]) => (
                  <tr key={u}><td>{u}</td><td>{n}</td></tr>
                ))}
              </tbody>
            </table>
            <p className="vacio" style={{ marginTop: '0.8rem' }}>
              Total: {stats.total} eventos
            </p>
          </article>
        )}
      </section>
    </main>
  );
}
