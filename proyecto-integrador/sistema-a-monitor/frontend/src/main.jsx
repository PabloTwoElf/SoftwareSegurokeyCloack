import React from 'react';
import ReactDOM from 'react-dom/client';
import keycloak from './keycloak';
import App from './App';
import './estilos.css';

// check-sso: al cargar, pregunta a Keycloak (iframe oculto) si ya hay sesión.
// Si el usuario ya hizo login en el OTRO sistema, aquí entra sin credenciales → SSO.
// pkceMethod S256: obligatorio en SPAs; evita el robo del authorization code.
keycloak
  .init({
    onLoad: 'check-sso',
    pkceMethod: 'S256',
    silentCheckSsoRedirectUri: `${window.location.origin}/silent-check-sso.html`,
  })
  .then((autenticado) => {
    ReactDOM.createRoot(document.getElementById('root')).render(
      <React.StrictMode>
        <App autenticado={autenticado} />
      </React.StrictMode>,
    );
  })
  .catch((error) => {
    document.getElementById('root').innerHTML =
      '<p style="padding:2rem;font-family:sans-serif">No se pudo conectar con Keycloak. ¿Está corriendo en http://localhost:8080?</p>';
    console.error(error);
  });
