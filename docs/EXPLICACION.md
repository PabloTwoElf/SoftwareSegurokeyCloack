# Explicación técnica de la práctica

## 1. SSO con Keycloak (OpenID Connect)

### El problema
Con N sistemas y autenticación propia en cada uno tienes N bases de contraseñas,
N pantallas de login, N lugares donde revocar a un usuario despedido. Cada
duplicado es superficie de ataque.

### La solución: delegar la identidad
Ninguno de los dos sistemas conoce contraseñas. Ambos delegan en un
**Identity Provider (IdP)** — Keycloak — usando **OpenID Connect (OIDC)**,
una capa de identidad sobre OAuth 2.0.

Flujo (Authorization Code + PKCE):

```
Usuario → Sistema A → redirección a Keycloak
Keycloak: formulario de login + código TOTP
Keycloak → guarda cookie de sesión EN SU DOMINIO (localhost:8080)
Keycloak → devuelve authorization code → el SPA lo canjea por tokens
Sistema A recibe: access_token (JWT firmado) + refresh_token + id_token
```

El "login automático" en el Sistema B no es magia ni comunicación A→B:

```
Usuario → Sistema B → redirección a Keycloak
Keycloak ve SU cookie de sesión → ya sabe quién es el usuario
Keycloak → emite tokens para el Sistema B SIN pedir credenciales
```

Una sesión en el IdP, N aplicaciones que confían en él. Por eso ambos
`keycloak.js` apuntan al **mismo realm** y solo cambia el `clientId`.

### PKCE
Los SPA son clientes públicos: no pueden guardar un secreto. PKCE
(Proof Key for Code Exchange) hace que el authorization code robado no sirva:
solo quien generó el `code_verifier` puede canjearlo. Configurado con
`pkce.code.challenge.method: S256` en el realm y `pkceMethod: 'S256'` en el frontend.

### Cómo valida el backend
Cada API descarga las llaves públicas del realm (endpoint JWKS) y verifica la
**firma** del JWT en cada petición. No llama a Keycloak por request: la
criptografía asimétrica permite validación local. Eso es `options.Authority`
en `Program.cs`.

## 2. Roles centralizados

Los roles (`administrador`, `docente`) se definen una sola vez en el realm y
viajan dentro del token:

```json
"realm_access": { "roles": ["administrador", "docente"] }
```

`OnTokenValidated` los convierte en claims de rol de .NET para usar
`RequireRole("administrador")`.

Dos niveles de autorización en la práctica:
- **Por endpoint**: descifrar reportes exige rol administrador (403 si no).
- **Por datos**: `GET /api/asistencias` filtra según rol — el docente solo ve lo suyo.

Regla de oro: la UI oculta botones por usabilidad; la **seguridad** vive en el
backend. Un atacante puede fabricar cualquier request, pero no puede fabricar
un JWT firmado por Keycloak ni inyectarle roles.

## 3. Doble factor (TOTP, RFC 6238)

`requiredActions: ["CONFIGURE_TOTP"]` obliga a cada usuario a enrolar una app
autenticadora en su primer login. TOTP funciona así:

```
código = truncar(HMAC-SHA1(secreto_compartido, piso(hora_unix / 30)))
```

El secreto se comparte una sola vez (el QR). Después, servidor y teléfono
calculan el mismo código de 6 dígitos cada 30 segundos, sin red. Roba la
contraseña y sigues sin poder entrar: necesitas el segundo factor
("algo que sabes" + "algo que tienes").

Nada de esto está en el código de los sistemas: lo aporta el IdP. Centralizar
la autenticación te da 2FA, política de contraseñas y bloqueo por fuerza bruta
(`bruteForceProtected: true`) gratis para todos los sistemas presentes y futuros.

## 4. Cifrado híbrido entre sistemas

### Por qué no solo RSA o solo AES
- **RSA** (asimétrico): resuelve la distribución de claves (la pública puede ser
  pública), pero es lento y solo cifra ~190 bytes con OAEP-SHA256 a 2048 bits.
- **AES** (simétrico): rápido y sin límite de tamaño, pero ambas partes
  necesitan la misma clave — ¿y cómo se la pasas de forma segura?

**Híbrido**: lo mejor de ambos. Es el esquema de TLS, PGP y Signal.

### El flujo implementado (`CifradoHibrido.cs`)

Emisor (Sistema A):
1. Genera clave AES-256 **efímera** (nueva por mensaje) y nonce de 12 bytes.
2. Cifra el reporte con **AES-256-GCM** → ciphertext + **tag** de autenticación.
3. Cifra la clave AES con **RSA-OAEP-SHA256** usando la llave **pública** del Sistema B.
4. Envía `{claveCifrada, nonce, tag, datosCifrados}` — todo Base64, nada legible.
5. Borra la clave AES de memoria (`ZeroMemory`).

Receptor (Sistema B):
1. Descifra la clave AES con su llave **privada** (solo él la tiene).
2. `AesGcm.Decrypt` verifica el **tag antes** de entregar un byte: si alguien
   alteró el paquete, lanza `CryptographicException` → el sistema responde
   422 "Integridad comprometida" en lugar de procesar datos manipulados.

### Por qué GCM y no CBC
GCM es cifrado **autenticado** (AEAD): confidencialidad + integridad +
autenticidad en una operación. CBC solo da confidencialidad y históricamente
ha sufrido padding-oracle attacks cuando se combina mal con la verificación
de integridad.

### Decisiones de diseño defendibles
- **Clave efímera por mensaje**: comprometer un mensaje no compromete los demás.
- **Cifrado en reposo en B**: el reporte se almacena cifrado; se descifra bajo
  demanda y solo para el rol autorizado (minimiza exposición del dato en claro).
- **Confianza cero entre servicios**: B revalida firma y rol del token aunque
  la petición venga de A.

## 5. Cómo escalar esto

- **Agregar un Sistema C**: crear un cliente más en el realm. Cero cambios en
  A y B; los usuarios y roles ya existen. Esa es la prueba de que centralizar escala.
- **Secretos**: sacar las llaves PEM del repositorio → Azure Key Vault / AWS KMS /
  HashiCorp Vault, con rotación periódica.
- **Persistencia**: reemplazar los diccionarios en memoria por un repositorio
  (Repository Pattern) sobre PostgreSQL/SQL Server; la interfaz ya está implícita
  en los endpoints.
- **Comunicación asíncrona**: si B puede estar caído, poner una cola (RabbitMQ)
  entre A y B; el paquete ya es autocontenido y cifrado, ideal para mensajería.
- **HTTPS en todo**: en producción `RequireHttpsMetadata = true` y TLS en cada
  servicio. El cifrado de aplicación complementa, no reemplaza, a TLS.
- **Auditoría**: registrar quién descifró qué y cuándo (Keycloak ya audita logins).
- **mTLS o client credentials** para la llamada servidor-a-servidor A→B en lugar
  de reutilizar el token del usuario, si el envío debe funcionar sin usuario presente.

## 6. Amenazas que esta arquitectura mitiga

| Amenaza | Mitigación |
|---|---|
| Robo de contraseña | 2FA TOTP |
| Fuerza bruta | `bruteForceProtected` (bloqueo tras 5 fallos) |
| Robo del authorization code | PKCE S256 |
| Token falsificado | Firma RS256 verificada contra JWKS |
| Escalada de privilegios desde la UI | Autorización en backend por rol |
| Intercepción del reporte A→B | AES-256-GCM (confidencialidad) |
| Alteración del reporte en tránsito | Tag GCM (integridad, respuesta 422) |
| Lectura de datos en reposo en B | Almacenamiento cifrado, descifrado bajo demanda |
