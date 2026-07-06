// Cliente del KMS (HashiCorp Vault, motor Transit).
//
// Diferencia clave con manejar llaves propias: la llave clickloker-key
// NUNCA sale de Vault. Los sistemas le envían el dato y reciben el
// ciphertext (o viceversa). Ventajas: rotación centralizada de llaves,
// auditoría de cada operación y cero material criptográfico en el código.

const VAULT_ADDR = process.env.VAULT_ADDR || 'http://localhost:8200';
const VAULT_TOKEN = process.env.VAULT_TOKEN || 'root'; // solo dev; en prod: AppRole/K8s auth
const TRANSIT_KEY = process.env.TRANSIT_KEY || 'clickloker-key';

async function llamarVault(operacion, cuerpo) {
  const respuesta = await fetch(`${VAULT_ADDR}/v1/transit/${operacion}/${TRANSIT_KEY}`, {
    method: 'POST',
    headers: {
      'X-Vault-Token': VAULT_TOKEN,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(cuerpo),
  });
  const datos = await respuesta.json();
  if (!respuesta.ok) {
    // Este era el error de las capturas del Sprint Review:
    // "no handler for route transit/encrypt/clickloker-key" = motor Transit
    // sin habilitar o llave inexistente. Se corrige con init-vault.sh.
    const detalle = (datos.errors || []).join('; ');
    throw new Error(`Vault ${operacion} falló: ${detalle || respuesta.status}`);
  }
  return datos;
}

// Cifra un objeto: Vault espera el plaintext en Base64.
async function encriptar(objeto) {
  const plaintext = Buffer.from(JSON.stringify(objeto), 'utf8').toString('base64');
  const r = await llamarVault('encrypt', { plaintext });
  return r.data.ciphertext; // formato "vault:v1:...."
}

// Descifra un ciphertext de Transit y devuelve el objeto original.
async function desencriptar(ciphertext) {
  const r = await llamarVault('decrypt', { ciphertext });
  return JSON.parse(Buffer.from(r.data.plaintext, 'base64').toString('utf8'));
}

module.exports = { encriptar, desencriptar };
