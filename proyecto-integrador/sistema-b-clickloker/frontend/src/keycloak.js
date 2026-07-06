import Keycloak from 'keycloak-js';

// Mismo realm que Sistema A: solo cambia el clientId.
const keycloak = new Keycloak({
  url: 'http://localhost:8080',
  realm: 'plataforma-integrada',
  clientId: 'sistema-b',
});

export default keycloak;
