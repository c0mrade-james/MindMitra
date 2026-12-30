const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const env = require('../config/env');
const logger = require('../utils/logger');
const User = require('../models/User.model');

let io;
const userSocketMap = new Map(); // userId -> socketId
const sessionParticipants = new Map(); // sessionId -> Set of userIds
const joinedSockets = new Map(); // socketId -> Set of sessionId (prevents duplicate joins)

const DEFAULT_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  {
    urls: 'turns:openrelay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:openrelay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];

const getIceServers = () => {
  if (!env.iceServers) return DEFAULT_ICE_SERVERS;
  try {
    const parsed = JSON.parse(env.iceServers);
    return Array.isArray(parsed) && parsed.length ? parsed : DEFAULT_ICE_SERVERS;
  } catch {
    logger.warn('Failed to parse ICE_SERVERS env var, falling back to default ICE servers');
    return DEFAULT_ICE_SERVERS;
  }
};

const initSocket = (httpServer) => {
  io = new Server(httpServer, {
    cors: { origin: env.clientUrl, credentials: true },
    maxHttpBufferSize: 5e6,
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error('Authentication required'));
      const decoded = jwt.verify(token, env.accessTokenSecret);
      const user = await User.findById(decoded.id).select('isBanned isActive');
      if (!user) return next(new Error('User no longer exists'));
      if (user.isBanned || !user.isActive) return next(new Error('Account suspended'));
      socket.userId = decoded.id;
      next();
    } catch {
      next(new Error('Invalid socket token'));
    }
  });

  io.on('connection', (socket) => {
    userSocketMap.set(socket.userId, socket.id);
    logger.info(`Socket connected: user ${socket.userId}`);

    // Join a session room when client requests — validate session ownership
    socket.on('session:join', async ({ sessionId }) => {
      try {
        const Appointment = require('../models/Appointment.model');
        const appt = await Appointment.findOne({ sessionId });
        if (!appt) return socket.emit('session:error', { message: 'Session not found' });
        const uid = String(socket.userId);
        const studentId = String(appt.student);
        const counselorId = String(appt.counselor);
        if (uid !== studentId && uid !== counselorId) return socket.emit('session:error', { message: 'Not a participant' });

        // Prevent duplicate session:join from the same socket
        if (!joinedSockets.has(socket.id)) joinedSockets.set(socket.id, new Set());
        if (joinedSockets.get(socket.id).has(sessionId)) {
          socket.emit('session:joined', { sessionId, iceServers: getIceServers() });
          const participants = sessionParticipants.get(sessionId);
          if (participants && participants.has(studentId) && participants.has(counselorId)) {
            io.in(`session:${sessionId}`).emit('session:ready', { sessionId });
          }
          return;
        }

        socket.join(`session:${sessionId}`);
        joinedSockets.get(socket.id).add(sessionId);

        // Track which sessions this socket has joined (for cleanup on disconnect)
        if (!socket.joinedSessionIds) socket.joinedSessionIds = new Set();
        socket.joinedSessionIds.add(sessionId);

        // Track participants per session
        if (!sessionParticipants.has(sessionId)) sessionParticipants.set(sessionId, new Set());
        sessionParticipants.get(sessionId).add(uid);

        logger.info(`Session joined: user ${uid} joined room session:${sessionId}`);
        socket.emit('session:joined', { sessionId, iceServers: getIceServers() });

        // Always emit session:ready when both participants are present (allows re-emission on reconnect)
        const participants = sessionParticipants.get(sessionId);
        if (participants.has(studentId) && participants.has(counselorId)) {
          logger.info(`Session ready: session:${sessionId}`);
          io.in(`session:${sessionId}`).emit('session:ready', { sessionId });
        }
      } catch (err) {
        logger.error('session:join error', err);
        socket.emit('session:error', { message: 'Failed to join session' });
      }
    });

    socket.on('disconnect', () => {
      // Only delete if this socket is the current one for this user (handles tab duplication)
      if (userSocketMap.get(String(socket.userId)) === socket.id) {
        userSocketMap.delete(socket.userId);
      }

      // Clean up joined sessions tracking
      joinedSockets.delete(socket.id);

      // Notify peers in all sessions this socket had joined
      if (socket.joinedSessionIds) {
        for (const sid of socket.joinedSessionIds) {
          const participants = sessionParticipants.get(sid);
          if (participants) {
            participants.delete(String(socket.userId));
            if (participants.size === 0) {
              sessionParticipants.delete(sid);
            }
          }
          socket.to(`session:${sid}`).emit('session:peer-left', {
            sessionId: sid,
            userId: socket.userId,
          });
        }
      }
    });

    // Explicitly leave a session (e.g. navigating away without disconnecting the socket)
    socket.on('session:leave', ({ sessionId } = {}) => {
      if (!sessionId) return;
      const uid = String(socket.userId);
      socket.leave(`session:${sessionId}`);
      if (joinedSockets.has(socket.id)) joinedSockets.get(socket.id).delete(sessionId);
      if (socket.joinedSessionIds) socket.joinedSessionIds.delete(sessionId);
      const participants = sessionParticipants.get(sessionId);
      if (participants) {
        participants.delete(uid);
        if (participants.size === 0) sessionParticipants.delete(sessionId);
      }
      socket.to(`session:${sessionId}`).emit('session:peer-left', {
        sessionId,
        userId: socket.userId,
      });
    });

    // WebRTC signaling relay: clients send messages with { targetUserId, payload }
    socket.on('webrtc:offer', ({ targetUserId, offer }) => {
      const to = userSocketMap.get(String(targetUserId));
      if (to) {
        logger.info(`Offer relayed from ${socket.userId} to ${targetUserId}`);
        io.to(to).emit('webrtc:offer', { fromUserId: socket.userId, offer });
      }
    });

    socket.on('webrtc:answer', ({ targetUserId, answer }) => {
      const to = userSocketMap.get(String(targetUserId));
      if (to) {
        logger.info(`Answer relayed from ${socket.userId} to ${targetUserId}`);
        io.to(to).emit('webrtc:answer', { fromUserId: socket.userId, answer });
      }
    });

    socket.on('webrtc:ice', ({ targetUserId, candidate }) => {
      const to = userSocketMap.get(String(targetUserId));
      if (to) {
        logger.info(`ICE relayed from ${socket.userId} to ${targetUserId}`);
        io.to(to).emit('webrtc:ice', { fromUserId: socket.userId, candidate });
      }
    });

    // Media relay — forwards binary chunks to the other peer in the session
    socket.on('session:media', ({ sessionId, data }) => {
      socket.to(`session:${sessionId}`).emit('session:media', {
        fromUserId: socket.userId,
        data,
      });
    });
  });

  return io;
};

// Push a realtime notification to a specific user if they're online
const emitToUser = (userId, event, payload) => {
  const socketId = userSocketMap.get(String(userId));
  if (socketId && io) {
    io.to(socketId).emit(event, payload);
  }
};

// Broadcast to every connected client — used for things like "a new forum
// post was created" where any listening dashboard (volunteer/admin) should
// pick it up live rather than needing a per-user notification.
const broadcastEvent = (event, payload) => {
  if (io) io.emit(event, payload);
};

module.exports = { initSocket, emitToUser, broadcastEvent };
