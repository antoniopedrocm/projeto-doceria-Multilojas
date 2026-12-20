const express = require('express');
const {HttpsError} = require('firebase-functions/v2/https');

function createDirectoryApp({adminAuth, directory}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({limit: '32kb'}));
  const route = handler => async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const header = req.headers.authorization;
      const token = typeof header === 'string' && /^Bearer ([A-Za-z0-9._~-]+)$/.exec(header)?.[1];
      let user;
      try { if (token) user = await adminAuth.verifyIdToken(token, true); } catch {}
      if (!user?.uid) throw new HttpsError('unauthenticated', 'Sessão da equipe inválida.');
      return res.json(await handler(user.uid, req));
    } catch (error) {
      const status = error.httpStatus || ({unauthenticated: 401, 'permission-denied': 403}[error.code]) || 503;
      return res.status(status).json({message:status === 503 && !error.httpStatus ?
        'Não foi possível concluir a operação de clientes.' : error.message || 'Não foi possível carregar clientes.'});
    }
  };
  app.get('/clientes/diretorio', route((uid, req) => directory.list(uid, req.query.lojaId, true)));
  app.get('/clientes/diretorio/historico/:id', route((uid, req) => directory.history(uid, req.query.lojaId, req.params.id)));
  app.put('/clientes/diretorio/historico/:id', route((uid, req) => directory.editOperationalContact(uid, req.query.lojaId, req.params.id, req.body)));
  return app;
}
module.exports = {createDirectoryApp};
