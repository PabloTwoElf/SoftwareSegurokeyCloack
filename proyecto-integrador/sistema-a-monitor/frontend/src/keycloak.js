import Keycloak from 'keycloak-js';

// Mismo realm que Sistema B (plataforma-integrada): esa es la base del SSO.
const keycloak = new Keycloak({
  url: 'http://localhost:8080',
  realm: 'plataforma-integrada',
  clientId: 'sistema-a',
});

export default keycloak;
