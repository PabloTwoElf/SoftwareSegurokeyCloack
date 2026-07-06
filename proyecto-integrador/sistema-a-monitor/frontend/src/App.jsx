import { useEffect, useState } from 'react';
import keycloak from './keycloak';
import { registrarClick, misEventos, estadisticas } from './api';

export default function App({ autenticado }) {
  if (!autenticado) {
    return (
      <main className="pantalla-login">
        <div className="tarjeta-login">
          <span className="logo">A</span>
          <h1>Monitor de Actividad</h1>
          <p>Sistema A · Plataforma de Integración Segura</p>
          <button onClick={() => keycloak.login()}>Iniciar sesión</button>
          <button className="secundario" onClick={() => keycloak.register()}>
            Registrarse
          </button>
        </div>
      </main>
    );
  }
  return <Panel />;
}

function Panel() {
  const esAdmin = keycloak.hasRealmRole('admin');
  const [eventos, setEventos] = useState([]);
  const [stats, setStats] = useState(null);
  const [ultimoCiphertext, setUltimoCiphertext] = useState(null);
  const [mensaje, setMensaje] = useState(null);

  const cargar = () => misEventos().then(setEventos).catch((e) => setMensaje(e.message));
  useEffect(() => { cargar(); }, []);

  // Cualquier click en un elemento con data-ck se trackea:
  // se cifra en el KMS y viaja encriptado hacia ClickLoker (Sistema B).
  async function alClick(evento) {
    const elemento = evento.currentTarget.dataset.ck;
    try {
      const r = await registrarClick(elemento);
      setUltimoCiphertext(r.ciphertext);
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
          <h1>Monitor de Actividad</h1>
          <p>
            {keycloak.tokenParsed.preferred_username} ·{' '}
            <strong>{esAdmin ? 'admin' : 'user'}</strong>
          </p>
        </div>
        <nav>
          {esAdmin && <button onClick={verEstadisticas}>Ver Estadísticas (Admin)</button>}
          <a href="http://localhost:5174" target="_blank" rel="noreferrer">
            ClickLoker (SSO) ↗
          </a>
          <button className="secundario" onClick={() => keycloak.logout()}>Cerrar sesión</button>
        </nav>
      </header>

      {mensaje && <div className="aviso" onClick={() => setMensaje(null)}>{mensaje}</div>}

      <section className="grilla">
        <article className="tarjeta">
          <h2>Zona de actividad</h2>
          <p className="vacio">
            Cada click en estos botones se cifra vía Vault Transit y se envía a ClickLoker.
          </p>
          <div style={{ display: 'flex', gap: '0.8rem', marginTop: '1rem' }}>
            <button data-ck="boton-comprar" onClick={alClick}>Comprar</button>
            <button data-ck="boton-suscribirse" onClick={alClick}>Suscribirse</button>
            <button data-ck="boton-contacto" onClick={alClick}>Contacto</button>
          </div>
          {ultimoCiphertext && (
            <details open>
              <summary>Último request enviado a Sistema B (así viaja por la red)</summary>
              <pre>{ultimoCiphertext}</pre>
            </details>
          )}
        </article>

        <article className="tarjeta">
          <h2>Mis eventos de click</h2>
          {eventos.length === 0 ? (
            <p className="vacio">Sin eventos todavía. Haz click en algún botón.</p>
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
                    <td>{e.origen}</td>
                    <td>{new Date(e.timestamp).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </article>

        {esAdmin && stats && (
          <article className="tarjeta destacada">
            <h2>Estadísticas globales (solo admin)</h2>
            <table>
              <thead>
                <tr><th>Elemento</th><th>Clicks</th></tr>
              </thead>
              <tbody>
                {Object.entries(stats.porElemento).map(([el, n]) => (
                  <tr key={el}><td>{el}</td><td>{n}</td></tr>
                ))}
              </tbody>
            </table>
            <p className="vacio" style={{ marginTop: '0.8rem' }}>
              Total: {stats.total} eventos · {Object.keys(stats.porUsuario).length} usuarios
            </p>
          </article>
        )}
      </section>
    </main>
  );
}
