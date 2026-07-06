import Keycloak from 'keycloak-js';

// MISMO url y MISMO realm que el Sistema A — por eso funciona el SSO.
// Solo cambia el clientId: cada aplicación se identifica distinto ante Keycloak.
const keycloak = new Keycloak({
  url: 'http://localhost:8080',
  realm: 'udla',
  clientId: 'sistema-b-web',
});

export default keycloak;
