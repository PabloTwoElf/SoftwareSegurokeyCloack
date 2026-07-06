#!/bin/sh
# Inicializa Vault tras cada arranque (mitigación RT-01 del Sprint Review:
# el modo dev pierde estado al reiniciar el contenedor).
# Habilita el motor Transit y crea la llave clickloker-key que usan A y B.

echo "Esperando a que Vault esté listo..."
INTENTOS=0
until docker exec -e VAULT_ADDR=http://127.0.0.1:8200 vault vault status > /dev/null 2>&1; do
  INTENTOS=$((INTENTOS + 1))
  if [ "$INTENTOS" -ge 30 ]; then
    echo "ERROR: Vault no respondió después de 60 segundos."
    exit 1
  fi
  sleep 2
done

echo "Habilitando motor Transit..."
docker exec -e VAULT_ADDR=http://127.0.0.1:8200 -e VAULT_TOKEN=root vault \
  vault secrets enable transit 2>/dev/null || echo "  (transit ya estaba habilitado)"

echo "Creando llave clickloker-key..."
docker exec -e VAULT_ADDR=http://127.0.0.1:8200 -e VAULT_TOKEN=root vault \
  vault write -f transit/keys/clickloker-key

echo "Vault listo: motor Transit activo con la llave clickloker-key."
