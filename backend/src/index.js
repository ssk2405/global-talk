import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import dotenv from 'dotenv';
import cors from 'cors';
import mongoose from 'mongoose';
import Message from './models/Message.js';
import { detectLanguage, translateText } from './translationService.js';

dotenv.config();
const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const PORT = process.env.PORT || 5000;

// Connect MongoDB if URI present
if (process.env.MONGO_URI) {
  mongoose.connect(process.env.MONGO_URI, { useNewUrlParser: true, useUnifiedTopology: true })
    .then(() => console.log('MongoDB connected'))
    .catch(err => console.error('MongoDB connection error', err));
} else {
  console.log('MONGO_URI not set — running without persistence');
}

// Health route
app.get('/', (req, res) => res.send('GlobalTalk backend is running'));

// Fetch recent messages for a room (optional)
app.get('/messages/:room', async (req, res) => {
  if (!process.env.MONGO_URI) return res.json([]);
  const { room } = req.params;
  const msgs = await Message.find({ room }).sort({ createdAt: 1 }).limit(200);
  res.json(msgs);
});

// ─── In-memory room user map ────────────────────────────────────────────────
// Structure: { [roomName]: { [socketId]: { name, lang, online, _offlineTimer } } }
// Socket IDs are keys so two users with the same display name are distinct.
// When a socket disconnects we mark it offline and start a grace-period timer
// (OFFLINE_GRACE_MS). If they reconnect before it fires, the timer is cleared
// and no removal happens. This handles page-refresh and brief network drops
// without permanently removing the user from the sidebar.
const roomUsers = {};
const OFFLINE_GRACE_MS = 8000; // 8 s grace period before hard-removing

/** Returns the participant array for a room, sorted by name. */
function getRoomParticipants(room) {
  if (!roomUsers[room]) return [];
  return Object.entries(roomUsers[room])
    .map(([sid, { name, lang, online }]) => ({ id: sid, name, lang, online }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Broadcasts the current participant list to everyone in a room. */
function emitParticipants(room) {
  io.to(room).emit('roomUsers', getRoomParticipants(room));
}

/**
 * Marks a socket's user as offline and schedules hard removal.
 * If the same socket reconnects (joinRoom) before the timer fires, the timer
 * is cancelled in joinRoom.
 */
function markOffline(socketId, room) {
  if (!roomUsers[room]?.[socketId]) return;

  // Clear any existing timer for this socket (safety)
  const existing = roomUsers[room][socketId]._offlineTimer;
  if (existing) clearTimeout(existing);

  roomUsers[room][socketId].online = false;
  emitParticipants(room); // push grey dot to everyone immediately

  // Schedule hard removal after grace period
  roomUsers[room][socketId]._offlineTimer = setTimeout(() => {
    if (!roomUsers[room]) return;
    delete roomUsers[room][socketId];
    if (Object.keys(roomUsers[room]).length === 0) {
      delete roomUsers[room];
    } else {
      emitParticipants(room); // push removal to everyone
    }
  }, OFFLINE_GRACE_MS);
}
// ────────────────────────────────────────────────────────────────────────────

io.on('connection', (socket) => {
  console.log('socket connected', socket.id);

  socket.on('joinRoom', async ({ room, name, preferredLang }) => {
    // Basic validation
    if (!room || typeof room !== 'string') return;
    if (!name || typeof name !== 'string') return;
    const safeName = name.trim().slice(0, 32) || 'Anon';
    const safeLang = (typeof preferredLang === 'string' && preferredLang.trim()) ? preferredLang.trim() : 'en';

    socket.join(room);
    socket.data = { name: safeName, preferredLang: safeLang, room };

    // ── Reconnect handling ──────────────────────────────────────────────────
    // If a previous socket for the same display name is sitting in the offline
    // grace period, cancel its removal timer so the sidebar doesn't flicker.
    if (roomUsers[room]) {
      for (const [sid, user] of Object.entries(roomUsers[room])) {
        if (user.name === safeName && !user.online && sid !== socket.id) {
          clearTimeout(user._offlineTimer);
          delete roomUsers[room][sid];
          break; // names should be unique per room in normal use
        }
      }
    }
    // ───────────────────────────────────────────────────────────────────────

    // Register (or re-register) this socket as online
    if (!roomUsers[room]) roomUsers[room] = {};
    roomUsers[room][socket.id] = { name: safeName, lang: safeLang, online: true };

    io.to(room).emit('system', { text: `${safeName} joined`, timestamp: Date.now() });

    // Broadcast updated participant list to everyone in the room
    emitParticipants(room);

    // Send history to the joining socket only
    if (process.env.MONGO_URI) {
      try {
        const history = await Message.find({ room }).sort({ createdAt: 1 }).limit(200);
        socket.emit('history', history);
      } catch (e) {
        console.error('History fetch failed:', e.message);
      }
    }
  });

  socket.on('typing', ({ room, isTyping }) => {
    if (!room || typeof room !== 'string') return;
    socket.to(room).emit('typing', { name: socket.data?.name || 'Anon', isTyping });
  });

  socket.on('changeLanguage', ({ lang }) => {
    // Validate: must be a non-empty string, max 10 chars (BCP-47 codes are short)
    if (!lang || typeof lang !== 'string' || lang.trim().length > 10) return;
    const safeLang = lang.trim();
    const { room, name } = socket.data || {};
    if (!room) return;

    // Update the socket's preferred language
    socket.data.preferredLang = safeLang;

    // Update the in-memory room map so the sidebar shows the new language
    if (roomUsers[room]?.[socket.id]) {
      roomUsers[room][socket.id].lang = safeLang;
    }

    // Push the updated participant list to everyone in the room
    emitParticipants(room);
  });

  socket.on('leaveRoom', () => {
    const { room, name } = socket.data || {};
    if (!room) return;

    // Validate the socket is actually in this room before doing anything
    if (!roomUsers[room]?.[socket.id]) return;

    // Cancel any pending offline grace-period timer for this socket
    const existing = roomUsers[room][socket.id]._offlineTimer;
    if (existing) clearTimeout(existing);

    // Hard-remove immediately — this is an intentional leave, not a disconnect
    delete roomUsers[room][socket.id];
    if (Object.keys(roomUsers[room]).length === 0) {
      delete roomUsers[room];
    }

    // Clear any active typing indicator for this user
    socket.to(room).emit('typing', { name, isTyping: false });

    // Notify remaining participants
    io.to(room).emit('system', { text: `${name} left the room`, timestamp: Date.now() });

    // Push updated participant list to everyone still in the room
    if (roomUsers[room]) emitParticipants(room);

    // Leave the Socket.IO room so this socket no longer receives room events
    socket.leave(room);

    // Clear the room from socket.data so disconnect handler is a no-op
    socket.data.room = null;
  });

  socket.on('sendMessage', async ({ room, text }) => {
    if (!room || typeof room !== 'string') return;
    if (!text || typeof text !== 'string' || !text.trim()) return;

    const from = socket.data?.name || 'Anon';
    let sourceLang = 'auto';

    try {
      sourceLang = await detectLanguage(text);
    } catch (e) {
      console.error('Language detection failed:', e.message);
    }

    const clients = await io.in(room).fetchSockets();
    const targetLangs = [...new Set(clients.map(c => c.data.preferredLang || sourceLang))];

    // Translate once per unique language
    const translations = {};
    for (const lang of targetLangs) {
      if (!lang || lang === sourceLang) translations[lang] = text;
      else {
        try {
          translations[lang] = await translateText(text, lang);
        } catch (e) {
          console.error('Translate error:', e.message);
          translations[lang] = text;
        }
      }
    }

    const timestamp = Date.now();

    // Save original + translations to DB
    if (process.env.MONGO_URI) {
      try {
        await Message.create({ room, from, originalText: text, sourceLang, translations, createdAt: timestamp });
      } catch (e) { console.error('Save message failed:', e.message); }
    }

    // Emit per-client translation
    for (const client of clients) {
      const lang = client.data.preferredLang || sourceLang;
      client.emit('message', {
        from,
        originalText: text,
        translatedText: translations[lang] || text,
        sourceLang,
        targetLang: lang,
        timestamp,
      });
    }
  });

  socket.on('disconnect', () => {
    console.log('socket disconnected', socket.id);
    const { room, name } = socket.data || {};
    if (!room) return;

    // Clear any active typing indicator for this user immediately so other
    // clients don't wait for their 2500 ms auto-clear timeout.
    if (name) {
      socket.to(room).emit('typing', { name, isTyping: false });
    }

    // Mark offline (with grace period) instead of hard-deleting immediately.
    // This handles page-refresh and brief network drops gracefully.
    markOffline(socket.id, room);

    if (name) {
      io.to(room).emit('system', { text: `${name} left`, timestamp: Date.now() });
    }
  });
});

server.listen(PORT, () => console.log(`Server listening on ${PORT}`));
