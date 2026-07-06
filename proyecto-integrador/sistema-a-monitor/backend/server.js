// Sistema A — Monitor de Actividad (backend)
// Rol en la arquitectura (C4 nivel 2): consume servicios expuestos por
// Sistema B y ENCRIPTA los requests antes de enviarlos, usando el KMS.

const express = require('express');
const cors = require('cors');
const { encriptar } = require('./vault');
const { validarJwt, requerirRol } = require('./seguridad');

const PORT = process.env.PORT || 4001;
const SISTEMA_B = process.env.SISTEMA_B_URL || 'http://localhost:4002';
const FRONTEND = process.env.FRONTEND_URL || 'http://localhost:5173';

const app = express();
app.use(cors({ origin: FRONTEND }));
app.use(express.json({ limit: '10kb' })); // límite: previene payloads abusivos

// Registra un click: construye el evento, lo cifra en el KMS y lo envía a B.
// La identidad sale del token, jamás del body (el cliente no decide quién es).
app.post('/api/eventos', validarJwt, async (req, res) => {
  try {
    const { elemento, pagina } = req.body || {};
    if (typeof elemento !== 'string' || !elemento.trim() || elemento.length > 60) {
      return res.status(400).json({ error: 'elemento requerido (máx. 60 caracteres).' });
    }
    if (typeof pagina !== 'string' || pagina.length > 120) {
      return res.status(400).json({ error: 'pagina inválida.' });
    }

    const evento = {
      usuario: req.auth.preferred_username,
      elemento: elemento.trim(),
      pagina: pagina || '/',
      origen: 'sistema-a',
      timestamp: new Date().toISOString(),
    };

    // 1. Cifrado en el KMS: la llave clickloker-key nunca sale de Vault.
    const ciphertext = await encriptar(evento);

    // 2. Invoca a Sistema B con el request encriptado, reenviando el token
    //    del usuario: B revalida firma y rol por su cuenta (confianza cero).
    const respuestaB = await fetch(`${SISTEMA_B}/api/eventos/recibir`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: req.headers.authorization,
      },
      body: JSON.stringify({ ciphertext }),
    });

    if (!respuestaB.ok) {
      return res.status(502).json({ error: `Sistema B respondió ${respuestaB.status}.` });
    }

    // Devuelve el ciphertext para que la UI muestre cómo viajó el dato.
    res.status(201).json({ enviado: true, ciphertext });
  } catch (error) {
    console.error('[eventos]', error.message);
    res.status(500).json({ error: error.message });
  }
});

// Mis eventos: A no tiene BD propia de eventos; consulta a B (dueño del dato)
// reenviando el token. B aplica el filtro por rol/usuario.
app.get('/api/eventos', validarJwt, async (req, res) => {
  try {
    const r = await fetch(`${SISTEMA_B}/api/eventos`, {
      headers: { Authorization: req.headers.authorization },
    });
    res.status(r.status).json(await r.json());
  } catch (error) {
    res.status(502).json({ error: 'Sistema B no disponible: ' + error.message });
  }
});

// Estadísticas: exclusivo del rol admin (verificado aquí Y en B).
app.get('/api/estadisticas', validarJwt, requerirRol('admin'), async (req, res) => {
  try {
    const r = await fetch(`${SISTEMA_B}/api/estadisticas`, {
      headers: { Authorization: req.headers.authorization },
    });
    res.status(r.status).json(await r.json());
  } catch (error) {
    res.status(502).json({ error: 'Sistema B no disponible: ' + error.message });
  }
});

// Manejo centralizado de errores de autenticación (token ausente/expirado).
app.use((err, req, res, next) => {
  if (err.name === 'UnauthorizedError') {
    return res.status(401).json({ error: 'Token inválido o ausente.' });
  }
  next(err);
});

app.listen(PORT, () => {
  console.log(`Sistema A (Monitor de Actividad) escuchando en http://localhost:${PORT}`);
});
