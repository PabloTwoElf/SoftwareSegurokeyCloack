#!/bin/sh
# Crea la federación de usuarios LDAP en Keycloak (HU-05) vía Admin REST API.
# Modo READ_ONLY: los usuarios preexistentes viven en LDAP; el registro de
# usuarios nuevos queda delegado a Keycloak (mitigación RT-05).
# Ejecutar UNA sola vez, con la infraestructura ya levantada.

KEYCLOAK="http://localhost:8080"
REALM="plataforma-integrada"

echo "Obteniendo token de administrador..."
TOKEN=$(curl -s -X POST "$KEYCLOAK/realms/master/protocol/openid-connect/token" \
  -d "client_id=admin-cli" -d "username=admin" -d "password=admin" -d "grant_type=password" \
  | sed 's/.*"access_token":"\([^"]*\)".*/\1/')

if [ -z "$TOKEN" ]; then
  echo "ERROR: no se pudo obtener el token. ¿Keycloak está corriendo?"
  exit 1
fi

REALM_ID=$(curl -s -H "Authorization: Bearer $TOKEN" "$KEYCLOAK/admin/realms/$REALM" \
  | sed 's/.*"id":"\([^"]*\)".*/\1/')

echo "Creando componente de federación LDAP..."
curl -s -o /tmp/ldap-resp.txt -w "%{http_code}" -X POST \
  "$KEYCLOAK/admin/realms/$REALM/components" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "repo-federacion-ldap",
    "providerId": "ldap",
    "providerType": "org.keycloak.storage.UserStorageProvider",
    "parentId": "'"$REALM_ID"'",
    "config": {
      "enabled": ["true"],
      "editMode": ["READ_ONLY"],
      "vendor": ["other"],
      "connectionUrl": ["ldap://openldap:389"],
      "usersDn": ["ou=usuarios,dc=plataforma,dc=local"],
      "bindDn": ["cn=admin,dc=plataforma,dc=local"],
      "bindCredential": ["admin123"],
      "authType": ["simple"],
      "usernameLDAPAttribute": ["uid"],
      "rdnLDAPAttribute": ["uid"],
      "uuidLDAPAttribute": ["entryUUID"],
      "userObjectClasses": ["inetOrgPerson, organizationalPerson"],
      "searchScope": ["1"],
      "importEnabled": ["true"],
      "syncRegistrations": ["false"],
      "trustEmail": ["true"],
      "pagination": ["true"]
    }
  }' > /dev/null

COMPONENT_ID=$(curl -s -H "Authorization: Bearer $TOKEN" \
  "$KEYCLOAK/admin/realms/$REALM/components?name=repo-federacion-ldap&type=org.keycloak.storage.UserStorageProvider" \
  | sed 's/.*"id":"\([^"]*\)".*/\1/')

echo "Sincronizando usuarios desde LDAP..."
curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  "$KEYCLOAK/admin/realms/$REALM/user-storage/$COMPONENT_ID/sync?action=triggerFullSync" > /dev/null

echo "Federación LDAP configurada. Usuarios empleado1/empleado2 (Empleado123.) disponibles vía SSO."
