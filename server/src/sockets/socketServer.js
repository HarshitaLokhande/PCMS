const { Server } = require('socket.io');
const { z } = require('zod');
const config = require('../config/env');
const { authenticateToken } = require('../services/authTokenService');
const { canJoinRoom, parseJoinableRoom } = require('./roomAccess');
const logger = require('../utils/logger');

const FORBIDDEN_ACK = Object.freeze({ ok: false, code: 'FORBIDDEN' });
const MAX_TOKEN_LENGTH = 4096;
const MAX_JOINED_ROOMS = 30;
const FLOOD_WINDOW_MS = 10_000;
const FLOOD_MAX_CALLS = 20;
const MAX_DISCONNECT_DELAY_MS = 24 * 60 * 60 * 1000;
const MAX_TIMEOUT_MS = 2_147_483_647;

const joinLeaveSchema = z.strictObject({
  room: z.string().min(1).max(60),
});

function isNonEmptyToken(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_TOKEN_LENGTH;
}

function joinedRoomCount(socket) {
  const userRoom = `user:${socket.data.user.id}`.toLowerCase();
  let count = 0;
  for (const room of socket.rooms) {
    if (room === socket.id) continue;
    if (room.toLowerCase() === userRoom) continue;
    count += 1;
  }
  return count;
}

function recordFlood(socket) {
  const now = Date.now();
  const stamps = (socket.data.joinLeaveStamps || []).filter((t) => now - t < FLOOD_WINDOW_MS);
  stamps.push(now);
  socket.data.joinLeaveStamps = stamps;
  return stamps.length > FLOOD_MAX_CALLS;
}

function scheduleExpiryDisconnect(socket, exp) {
  if (typeof exp !== 'number' || !Number.isFinite(exp)) {
    socket.disconnect(true);
    return;
  }

  const msUntilExpiry = exp * 1000 - Date.now();
  if (msUntilExpiry <= 0) {
    socket.disconnect(true);
    return;
  }

  const delay = Math.min(msUntilExpiry, MAX_DISCONNECT_DELAY_MS, MAX_TIMEOUT_MS);
  const timer = setTimeout(() => {
    socket.disconnect(true);
  }, delay);
  if (typeof timer.unref === 'function') timer.unref();
  socket.data.expiryTimer = timer;
}

function clearExpiryTimer(socket) {
  if (socket.data.expiryTimer) {
    clearTimeout(socket.data.expiryTimer);
    socket.data.expiryTimer = null;
  }
}

function initSocket(httpServer) {
  const io = new Server(httpServer, {
    serveClient: false,
    maxHttpBufferSize: 10_000,
    cors: {
      origin: config.clientUrl,
      methods: ['GET', 'POST'],
    },
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth && socket.handshake.auth.token;
      if (!isNonEmptyToken(token)) {
        return next(new Error('Unauthorized'));
      }
      const { exp, ...user } = await authenticateToken(token);
      socket.data.user = user;
      socket.data.tokenExp = exp;
      return next();
    } catch {
      return next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    const userRoom = `user:${user.id}`;
    socket.join(userRoom);
    scheduleExpiryDisconnect(socket, socket.data.tokenExp);

    socket.on('disconnect', () => {
      clearExpiryTimer(socket);
    });

    socket.on('join', async (payload, ack) => {
      if (typeof ack !== 'function') return;
      try {
        if (recordFlood(socket)) {
          ack(FORBIDDEN_ACK);
          return;
        }
        const parsed = joinLeaveSchema.safeParse(payload);
        if (!parsed.success) {
          ack(FORBIDDEN_ACK);
          return;
        }
        const room = parsed.data.room.toLowerCase();
        if (!parseJoinableRoom(room)) {
          ack(FORBIDDEN_ACK);
          return;
        }
        if (joinedRoomCount(socket) >= MAX_JOINED_ROOMS) {
          ack(FORBIDDEN_ACK);
          return;
        }
        const allowed = await canJoinRoom(user, room);
        if (!allowed) {
          ack(FORBIDDEN_ACK);
          return;
        }
        await socket.join(room);
        ack({ ok: true });
      } catch (err) {
        logger.error((err && err.name) || 'Error');
        ack(FORBIDDEN_ACK);
      }
    });

    socket.on('leave', async (payload, ack) => {
      if (typeof ack !== 'function') return;
      try {
        if (recordFlood(socket)) {
          ack(FORBIDDEN_ACK);
          return;
        }
        const parsed = joinLeaveSchema.safeParse(payload);
        if (!parsed.success) {
          ack(FORBIDDEN_ACK);
          return;
        }
        const room = parsed.data.room.toLowerCase();
        if (!parseJoinableRoom(room)) {
          ack(FORBIDDEN_ACK);
          return;
        }
        await socket.leave(room);
        ack({ ok: true });
      } catch (err) {
        logger.error((err && err.name) || 'Error');
        ack(FORBIDDEN_ACK);
      }
    });
  });

  return io;
}

module.exports = { initSocket };
