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

// ── MongoDB connection ───────────────────────────────────────────────────────
// useNewUrlParser and useUnifiedTopology were removed in Mongoose 6+.
// They are no longer accepted options — passing them triggers deprecation
// warnings. The URI is validated without logging it to avoid leaking credentials.
if (!process.env.MONGO_URI) {
  console.warn('⚠️  MONGO_URI not set in .env — running without persistence. Messages will not be saved.');
  server.listen(PORT, () => console.log(`🚀 Server listening on port ${PORT}`));
} else {
  console.log('⏳ Connecting to MongoDB Atlas…');
  mongoose
    .connect(process.env.MONGO_URI)
    .then(() => {
      console.log('✅ MongoDB Atlas connected successfully');
      // Start accepting connections only after the DB is ready
      server.listen(PORT, () => console.log(`🚀 Server listening on port ${PORT}`));
    })
    .catch(err => {
      console.error('❌ MongoDB connection failed:', err.message);
      console.error('   Check your MONGO_URI, Atlas IP allowlist, and network connectivity.');
      // Start the server anyway so the app is still usable without persistence
      server.listen(PORT, () =>
        console.log(`🚀 Server listening on port ${PORT} (running WITHOUT database — connection failed)`)
      );
    });
}
// ────────────────────────────────────────────────────────────────────────────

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
        // Serialise Mongoose Map reactions to plain objects for transmission
        const serialised = history.map(h => {
          const reactionsObj = {};
          if (h.reactions) {
            for (const [k, v] of h.reactions.entries()) {
              if (v && v.length > 0) reactionsObj[k] = v;
            }
          }
          return {
            _id: h._id,
            room: h.room,
            from: h.from,
            originalText: h.originalText,
            sourceLang: h.sourceLang,
            translations: h.translations,
            createdAt: h.createdAt,
            reactions: reactionsObj,
          };
        });
        socket.emit('history', serialised);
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

  socket.on('toggleReaction', async ({ messageId, emoji }) => {
    // ── Validation ──────────────────────────────────────────────────────────
    const { room, name } = socket.data || {};
    if (!room || !name) return;

    // messageId is a MongoDB ObjectId string
    if (!messageId || typeof messageId !== 'string' || messageId.length !== 24) return;

    // Whitelist the 7 allowed emoji to prevent arbitrary string injection
    const ALLOWED_EMOJI = ['❤️', '😂', '👍', '🔥', '😮', '😢', '🎉'];
    if (!ALLOWED_EMOJI.includes(emoji)) return;

    // Validate the socket is a member of this room
    if (!roomUsers[room]?.[socket.id]) return;
    // ────────────────────────────────────────────────────────────────────────

    const reactionKey = `reactions.${emoji}`;

    // Find the target message by _id — also verify it belongs to this room
    const msg = await Message.findOne({ _id: messageId, room }).catch(e => {
      console.error('toggleReaction findOne error:', e.message);
      return null;
    });
    if (!msg) return;

    // Determine whether the user has already reacted with this emoji
    const existing = msg.reactions?.get(emoji) || [];
    const hasReacted = existing.includes(name);

    // Toggle: $pull removes, $addToSet adds (both are atomic and idempotent)
    const update = hasReacted
      ? { $pull:     { [reactionKey]: name } }
      : { $addToSet: { [reactionKey]: name } };

    const updated = await Message.findOneAndUpdate(
      { _id: messageId, room },
      update,
      { new: true }
    ).catch(e => {
      console.error('toggleReaction update error:', e.message);
      return null;
    });
    if (!updated) return;

    // Convert Mongoose Map to a plain object for socket transmission
    const reactionsObj = {};
    if (updated.reactions) {
      for (const [k, v] of updated.reactions.entries()) {
        if (v && v.length > 0) reactionsObj[k] = v;
      }
    }

    io.to(room).emit('reactionUpdate', {
      messageId,          // ObjectId string — matches message._id on frontend
      reactions: reactionsObj,
    });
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
    let sourceLang = 'en';

    try {
      const detected = await detectLanguage(text);
      // Normalise to string — guard against the Google Translate API returning
      // an array (e.g. ["en"]) instead of a plain string when the response
      // shape varies. Array.isArray check flattens one or two nesting levels.
      if (typeof detected === 'string' && detected.trim()) {
        sourceLang = detected.trim();
      } else if (Array.isArray(detected)) {
        const inner = Array.isArray(detected[0]) ? detected[0][0] : detected[0];
        sourceLang = (typeof inner === 'string' && inner.trim()) ? inner.trim() : 'en';
      }
    } catch (e) {
      console.error('Language detection failed:', e.message);
      // sourceLang stays 'en'
    }

    const clients = await io.in(room).fetchSockets();
    const targetLangs = [...new Set(clients.map(c => c.data.preferredLang || sourceLang))];

    // Translate once per unique language.
    // Skip translation when target equals source (send original text directly).
    const translations = {};
    for (const lang of targetLangs) {
      if (!lang || lang === sourceLang) {
        translations[lang] = text;
      } else {
        try {
          translations[lang] = await translateText(text, lang);
        } catch (e) {
          console.error('Translate error:', e.message);
          translations[lang] = text;
        }
      }
    }

    const timestamp = Date.now();

    // Save original + translations to DB and capture the generated _id
    let messageId = null;
    if (process.env.MONGO_URI) {
      try {
        const saved = await Message.create({ room, from, originalText: text, sourceLang, translations, createdAt: timestamp });
        messageId = saved._id.toString(); // ObjectId → string for socket transmission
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
        _id: messageId,  // null when running without MongoDB; reactions are disabled in that case
        reactions: {},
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

// (server.listen is called inside the MongoDB connection block above)
