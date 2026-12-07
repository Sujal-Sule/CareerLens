const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');

let io = null;

function extractToken(socket) {
  const authHeader = socket.handshake.headers?.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (socket.handshake.auth?.token) {
    const t = String(socket.handshake.auth.token).trim();
    return t.startsWith('Bearer ') ? t.slice(7).trim() : t;
  }
  if (socket.handshake.query?.token) {
    const t = String(socket.handshake.query.token).trim();
    return t.startsWith('Bearer ') ? t.slice(7).trim() : t;
  }
  return null;
}

function buildAllowedOrigins() {
  const origins = [
    'http://localhost:5173',
    'http://localhost:3000',
    /^chrome-extension:\/\/.*/
  ];
  const envOrigins = [
    process.env.FRONTEND_URL,
    ...(process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(',') : [])
  ];
  for (const raw of envOrigins) {
    const cleaned = String(raw || '').trim().replace(/\/+$/, '');
    if (cleaned && !origins.includes(cleaned)) {
      origins.push(cleaned);
    }
  }
  return origins;
}

function initSocketServer(httpServer) {
  io = new Server(httpServer, {
    destroyUpgrade: false,
    cors: {
      origin: buildAllowedOrigins(),
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
      credentials: true
    },
    pingInterval: 25000,
    pingTimeout: 20000,
    transports: ['websocket', 'polling']
  });

  io.use((socket, next) => {
    try {
      const token = extractToken(socket);
      if (!token) {
        return next(new Error('AUTH_REQUIRED'));
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET || 'careerlens_jwt_secret');
      const resolvedUserId = decoded.userId || decoded.id || decoded._id;
      if (!resolvedUserId) {
        return next(new Error('INVALID_TOKEN_PAYLOAD'));
      }

      socket.userId = String(resolvedUserId);
      socket.user = decoded;
      return next();
    } catch (err) {
      return next(new Error('AUTH_FAILED: ' + err.message));
    }
  });

  io.on('connection', (socket) => {
    const userRoom = `user:${socket.userId}`;
    socket.join(userRoom);

    socket.emit('connected', {
      status: 'authenticated',
      userId: socket.userId,
      socketId: socket.id,
      timestamp: Date.now()
    });

    socket.on('ping', (data, cb) => {
      const response = { pong: true, timestamp: Date.now() };
      if (typeof cb === 'function') cb(response);
      else socket.emit('pong', response);
    });

    socket.on('join_opportunity', (oppId) => {
      if (oppId) socket.join(`opportunity:${oppId}`);
    });

    socket.on('leave_opportunity', (oppId) => {
      if (oppId) socket.leave(`opportunity:${oppId}`);
    });

    socket.on('disconnect', () => {});
  });

  return io;
}

function getIO() {
  return io;
}

function emitToUser(userId, eventName, payload) {
  if (!io || !userId) return false;
  io.to(`user:${String(userId)}`).emit(eventName, {
    ...payload,
    timestamp: Date.now()
  });
  return true;
}

function emitToOpportunity(oppId, eventName, payload) {
  if (!io || !oppId) return false;
  io.to(`opportunity:${String(oppId)}`).emit(eventName, {
    ...payload,
    timestamp: Date.now()
  });
  return true;
}

function emitBroadcast(eventName, payload) {
  if (!io) return false;
  io.emit(eventName, {
    ...payload,
    timestamp: Date.now()
  });
  return true;
}

module.exports = {
  initSocketServer,
  getIO,
  emitToUser,
  emitToOpportunity,
  emitBroadcast
};
