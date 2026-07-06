# Reporte de Análisis de Código Estático — Sprint 3

Herramienta: Semgrep (OSS) · Fecha: 2026-07-04
Alcance: `sistema-a-monitor/` y `sistema-b-clickloker/` (16 archivos, 6 reglas de seguridad)

## Resultado

```
Ran 6 rules on 16 files: 0 findings
```

## Reglas aplicadas (analisis-estatico/reglas-seguridad.yml)

| Regla | Severidad | Qué detecta |
|---|---|---|
| secreto-hardcodeado | ERROR | Contraseñas/API keys en el código en lugar de entorno o Vault |
| eval-prohibido | ERROR | Uso de eval() — ejecución de código arbitrario |
| endpoint-sin-validar-jwt | WARNING | Rutas /api sin middleware de autenticación |
| cors-abierto | ERROR | cors() sin origin explícito (acepta cualquier dominio) |
| token-vault-hardcodeado-sin-env | WARNING | Token de Vault fijo sin fallback de entorno |
| http-en-produccion | INFO | URLs http:// que no sean localhost |

## Observaciones aceptadas (no son hallazgos, son decisiones de dev local)

1. `VAULT_TOKEN` con valor por defecto `root`: solo válido porque Vault corre
   en modo dev. En producción: autenticación AppRole y política mínima
   (solo `transit/encrypt` para A, solo `transit/decrypt` para B).
2. URLs `http://localhost`: el entorno es local. Producción exige TLS en
   todos los servicios (`sslRequired` ya está en `external` en el realm).

## Cómo repetir el análisis

```bash
pip install semgrep
semgrep scan --config analisis-estatico/reglas-seguridad.yml . --metrics=off

# Con internet, agregar los rulesets oficiales (recomendado para el informe final):
semgrep scan --config p/owasp-top-ten --config p/javascript .
```
