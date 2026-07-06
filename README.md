# Práctica Software Seguro — SSO + Keycloak + 2FA + Cifrado entre sistemas

Dos sistemas independientes que comparten autenticación (SSO), roles centralizados,
doble factor (TOTP) y un canal de intercambio de datos cifrado de extremo a extremo.

| Componente | Tecnología | URL |
|---|---|---|
| Keycloak (IdP) | Docker, realm `udla` | http://localhost:8080 |
| Sistema A — Asistencia (API) | .NET 8 | http://localhost:5001 |
| Sistema A — Asistencia (web) | React + Vite | http://localhost:5173 |
| Sistema B — Reportes (API) | .NET 8 | http://localhost:5002 |
| Sistema B — Reportes (web) | React + Vite | http://localhost:5174 |

## Requisitos

- Docker Desktop
- .NET 8 SDK
- Node.js 18+

## Ejecución (5 terminales)

```bash
# 1. Keycloak (importa el realm automáticamente la primera vez)
docker compose up

# 2. API Sistema A
cd sistema-a-asistencia/backend && dotnet run

# 3. API Sistema B
cd sistema-b-reportes/backend && dotnet run

# 4. Web Sistema A
cd sistema-a-asistencia/frontend && npm install && npm run dev

# 5. Web Sistema B
cd sistema-b-reportes/frontend && npm install && npm run dev
```

## Usuarios de prueba

| Usuario | Contraseña | Roles |
|---|---|---|
| `admin.udla` | `Admin123.` | administrador, docente |
| `docente.udla` | `Docente123.` | docente |

Consola de administración de Keycloak: `admin` / `admin`.

En el **primer login** Keycloak obliga a configurar el segundo factor:
escanea el código QR con Google Authenticator o Microsoft Authenticator.
Desde entonces, cada login pide contraseña + código de 6 dígitos.

## Guion de demostración

1. Abre http://localhost:5173 (Sistema A) → Iniciar sesión → `admin.udla` →
   configura TOTP (primer login) → entras con contraseña + código. **[2FA]**
2. Abre http://localhost:5174 (Sistema B) → Iniciar sesión → entras
   **sin que te pida credenciales**. **[SSO]**
3. En Sistema A registra asistencias. Con `docente.udla` (otra ventana de
   incógnito) solo ve las suyas; `admin.udla` las ve todas. **[Roles]**
4. Como admin, pulsa "Cifrar y enviar": verás el paquete Base64 tal como viaja. **[Cifrado]**
5. En Sistema B aparece el reporte cifrado. "Descifrar con llave privada"
   muestra el contenido. Con `docente.udla`, el botón no existe y el endpoint
   devuelve 403. **[Autorización real en backend]**
6. Cierra sesión en cualquiera de los dos: Keycloak invalida la sesión única.

## Estructura

```
docker-compose.yml            Keycloak con import automático del realm
keycloak/realm-udla.json      Realm: 2 clientes, 2 roles, 2 usuarios, política TOTP
llaves/                       Par RSA 2048 del Sistema B (regenerar: ver abajo)
sistema-a-asistencia/         API .NET 8 + SPA React (cifra y envía)
sistema-b-reportes/           API .NET 8 + SPA React (recibe y descifra)
docs/EXPLICACION.md           Teoría: cómo y por qué funciona cada pieza
```

## Regenerar llaves (recomendado antes de exponer el proyecto)

```bash
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out llaves/sistema-b-privada.pem
openssl rsa -in llaves/sistema-b-privada.pem -pubout -out llaves/sistema-b-publica.pem
```

Las llaves incluidas son de demostración. En un entorno real la privada jamás
se versiona en Git: vive en un gestor de secretos (Azure Key Vault, AWS KMS, Vault).
