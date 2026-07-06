# Proyecto Integrador — Plataforma de Integración Segura

Implementación alineada al **Sprint Review 1** (ISWZ3206 — Desarrollo de Software Seguro):
SSO + 2FA + registro (Sprint 1), roles + federación LDAP (Sprint 2),
encriptación A→B vía KMS + análisis estático (Sprint 3).

| Componente | Tecnología | URL |
|---|---|---|
| Keycloak 24.0.1 (realm `plataforma-integrada`) | Docker + PostgreSQL 15 | http://localhost:8080 |
| OpenLDAP / phpLDAPadmin | Docker | :389 / http://localhost:8090 |
| Vault (KMS, motor Transit) | Docker | http://localhost:8200 |
| Sistema A — Monitor de Actividad | Node/Express :4001 + React :5173 | http://localhost:5173 |
| Sistema B — ClickLoker | Node/Express :4002 + React :5174 | http://localhost:5174 |

## Ejecución

```bash
# 1. Infraestructura central (Keycloak + Postgres + LDAP + Vault)
cd infraestructura
sh start.sh              # docker compose up + init-vault.sh (Transit + clickloker-key)
sh configurar-ldap.sh    # una sola vez: federación LDAP (HU-05)

# 2. Sistema A
cd ../sistema-a-monitor/backend  && npm install && npm start
cd ../sistema-a-monitor/frontend && npm install && npm run dev

# 3. Sistema B
cd ../sistema-b-clickloker/backend  && npm install && npm start
cd ../sistema-b-clickloker/frontend && npm install && npm run dev
```

## Usuarios

| Usuario | Contraseña | Rol | Origen |
|---|---|---|---|
| ana.admin | Admin123. | admin, user | Keycloak |
| omar.user | User123. | user | Keycloak |
| empleado1 / empleado2 | Empleado123. | user | LDAP (federados) |
| (registro nativo) | — | user (por defecto) | Formulario Register de Keycloak |

Todos pasan por configuración TOTP obligatoria en el primer login
(`CONFIGURE_TOTP` como acción requerida por defecto del realm).

## Mapa contra las Historias de Usuario

| HU | Dónde está implementada |
|---|---|
| HU-01 Registro | `registrationAllowed: true` en el realm — botón "Registrarse" en Sistema A |
| HU-02 SSO | Ambos SPAs con keycloak-js, mismo realm, `check-sso` + PKCE S256 |
| HU-03 2FA | `CONFIGURE_TOTP` defaultAction — TOTP en cada login |
| HU-04 Roles | admin/user en realm; backends: `requerirRol('admin')` + filtro por usuario |
| HU-05 Federación | OpenLDAP READ_ONLY vía `configurar-ldap.sh` |
| HU-06 Logout | `keycloak.logout()` invalida la sesión única para A y B |
| HU-07 Encriptación en A | `sistema-a-monitor/backend/vault.js` → Transit encrypt |
| HU-08 Desencriptación en B | `sistema-b-clickloker/backend/vault.js` → Transit decrypt |
| Análisis estático | `analisis-estatico/` — Semgrep, 6 reglas, 0 hallazgos |

## Nota sobre el error de las capturas del Sprint Review

`Error: no handler for route "transit/encrypt/clickloker-key"` significa que
el motor Transit no estaba habilitado o la llave no existía (RT-01: Vault dev
pierde estado al reiniciar). `init-vault.sh` lo resuelve: espera a Vault,
habilita Transit y crea `clickloker-key`. Ejecutarlo tras **cada** reinicio
del contenedor (ya está incluido en `start.sh`).

## Por qué KMS y no llaves locales

Con Vault Transit la llave **nunca sale del KMS**: los sistemas envían el dato
y reciben ciphertext (`vault:v1:...`). Beneficios frente a llaves en archivos:
rotación centralizada (`vault write -f transit/keys/clickloker-key/rotate`),
auditoría de cada operación de cifrado, revocación inmediata, y cero material
criptográfico en el repositorio. Transit usa AES-256-GCM internamente, así que
la integridad del mensaje también queda verificada al descifrar.
