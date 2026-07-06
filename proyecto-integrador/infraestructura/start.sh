#!/bin/sh
# Levanta toda la infraestructura central y la deja lista para usar.

docker compose up -d
sh ./init-vault.sh

echo ""
echo "Infraestructura levantada:"
echo "  Keycloak       http://localhost:8080   (admin / admin)"
echo "  phpLDAPadmin   http://localhost:8090   (cn=admin,dc=plataforma,dc=local / admin123)"
echo "  Vault          http://localhost:8200   (token: root)"
echo ""
echo "Siguiente paso (una sola vez): sh ./configurar-ldap.sh para federar LDAP en Keycloak."
