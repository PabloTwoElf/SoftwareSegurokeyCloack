// Middleware de seguridad compartido: validación de JWT de Keycloak + roles.
//
// El backend NO llama a Keycloak en cada request: descarga las llaves
// públicas del realm (JWKS) y verifica la firma RS256 localmente.
// (Mitigación "Interceptación de tokens" del Sprint Review, sección 7.)

const { expressjwt } = require('express-jwt');
const jwksRsa = require('jwks-rsa');

const KEYCLOAK_ISSUER =
  process.env.KEYCLOAK_ISSUER || 'http://localhost:8080/realms/plataforma-integrada';

const validarJwt = expressjwt({
  secret: jwksRsa.expressJwtSecret({
    cache: true,
    rateLimit: true,
    jwksRequestsPerMinute: 10,
    jwksUri: `${KEYCLOAK_ISSUER}/protocol/openid-connect/certs`,
  }),
  issuer: KEYCLOAK_ISSUER,
  algorithms: ['RS256'],
});

// Autorización por rol leída del claim realm_access.roles del token.
// (Mitigación "Acceso no autorizado por rol": verificado en backend, no en UI.)
function requerirRol(rol) {
  return (req, res, next) => {
    const roles = req.auth?.realm_access?.roles || [];
    if (!roles.includes(rol)) {
      return res.status(403).json({ error: `Requiere rol '${rol}'.` });
    }
    next();
  };
}

function usuarioDe(req) {
  return req.auth?.preferred_username || 'desconocido';
}

function esAdmin(req) {
  return (req.auth?.realm_access?.roles || []).includes('admin');
}

module.exports = { validarJwt, requerirRol, usuarioDe, esAdmin };
