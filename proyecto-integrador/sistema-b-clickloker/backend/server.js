// Sistema B — ClickLoker (backend)
// Rol en la arquitectura (C4 nivel 2): expone servicios a Sistema A y
// DESENCRIPTA vía KMS los requests que recibe.

const express = require('express');
const cors = require('cors');
const { desencriptar } = require('./vault');
const { validarJwt, requerirRol, usuarioDe, esAdmin } = require('./seguridad');

const PORT = process.env.PORT || 4002;
const FRONTEND = process.env.FRONTEND_URL || 'http://localhost:5174';

const app = express();
// CORS solo para el frontend de B; las llamadas servidor-a-servidor de A
// no pasan por CORS (es un mecanismo del navegador).
app.use(cors({ origin: FRONTEND }));
app.use(express.json({ limit: '10kb' }));

// Almacén en memoria para la demo. (El Sprint Review menciona Redis como
// dependencia interna de B: para producción, sustituir este arreglo por
// Redis detrás de un módulo repositorio con la misma interfaz.)
const eventos = [];

// Recibe el request ENCRIPTADO de Sistema A y lo desencripta vía Transit.
app.post('/api/eventos/recibir', validarJwt, async (req, res) => {
  try {
    const { ciphertext } = req.body || {};
    if (typeof ciphertext !== 'string' || !ciphertext.startsWith('vault:')) {
      return res.status(400).json({ error: 'ciphertext de Vault Transit requerido.' });
    }

    // Si el ciphertext fue alterado, Vault lo rechaza: Transit usa
    // AES-256-GCM internamente y la verificación de integridad falla.
    const evento = await desencriptar(ciphertext);

    // Validación del contenido descifrado: nunca confiar en datos externos,
    // aunque vengan cifrados (cifrado ≠ validez).
    if (!evento?.usuario || !evento?.elemento || !evento?.timestamp) {
      return res.status(422).json({ error: 'Evento descifrado incompleto.' });
    }

    // Defensa anti-suplantación: el evento debe pertenecer al usuario del token.
    if (evento.usuario !== usuarioDe(req)) {
      return res.status(403).json({ error: 'El evento no corresponde al usuario autenticado.' });
    }

    eventos.push(evento);
    res.status(201).json({ recibido: true });
  } catch (error) {
    console.error('[recibir]', error.message);
    res.status(422).json({ error: 'No se pudo desencriptar: ' + error.message });
  }
});

// Clicks generados en la propia UI de ClickLoker (elementos con data-ck).
app.post('/api/eventos/local', validarJwt, (req, res) => {
  const { elemento, pagina } = req.body || {};
  if (typeof elemento !== 'string' || !elemento.trim() || elemento.length > 60) {
    return res.status(400).json({ error: 'elemento requerido (máx. 60 caracteres).' });
  }
  eventos.push({
    usuario: usuarioDe(req),
    elemento: elemento.trim(),
    pagina: typeof pagina === 'string' ? pagina.slice(0, 120) : '/',
    origen: 'sistema-b',
    timestamp: new Date().toISOString(),
  });
  res.status(201).json({ recibido: true });
});

// Autorización a nivel de DATOS: user ve solo sus eventos; admin ve todos.
app.get('/api/eventos', validarJwt, (req, res) => {
  const visibles = esAdmin(req)
    ? eventos
    : eventos.filter((e) => e.usuario === usuarioDe(req));
  res.json([...visibles].reverse());
});

// Estadísticas agregadas: exclusivo del rol admin.
app.get('/api/estadisticas', validarJwt, requerirRol('admin'), (req, res) => {
  const porElemento = {};
  const porUsuario = {};
  for (const e of eventos) {
    porElemento[e.elemento] = (porElemento[e.elemento] || 0) + 1;
    porUsuario[e.usuario] = (porUsuario[e.usuario] || 0) + 1;
  }
  res.json({ total: eventos.length, porElemento, porUsuario });
});

app.use((err, req, res, next) => {
  if (err.name === 'UnauthorizedError') {
    return res.status(401).json({ error: 'Token inválido o ausente.' });
  }
  next(err);
});

app.listen(PORT, () => {
  console.log(`Sistema B (ClickLoker) escuchando en http://localhost:${PORT}`);
});
