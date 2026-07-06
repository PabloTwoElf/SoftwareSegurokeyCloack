import Keycloak from 'keycloak-js';

// Un solo Keycloak, un solo realm. Ambos sistemas apuntan al MISMO realm 'udla':
// esa es la base del SSO. Lo único que cambia entre sistemas es el clientId.
const keycloak = new Keycloak({
  url: 'http://localhost:8080',
  realm: 'udla',
  clientId: 'sistema-a-web',
});

export default keycloak;
