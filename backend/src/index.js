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

io.on('connection', (socket) => {
  console.log('socket connected', socket.id);

  socket.on('joinRoom', async ({ room, name, preferredLang }) => {
    socket.join(room);
    socket.data = { name, preferredLang, room };
    io.to(room).emit('system', { text: `${name} joined`, timestamp: Date.now() });

    // send history
    if (process.env.MONGO_URI) {
      const history = await Message.find({ room }).sort({ createdAt: 1 }).limit(200);
      socket.emit('history', history);
    }
  });

  socket.on('typing', ({ room, isTyping }) => {
    socket.to(room).emit('typing', { name: socket.data?.name || 'Anon', isTyping });
  });

  socket.on('sendMessage', async ({ room, text }) => {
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
  });
});

server.listen(PORT, () => console.log(`Server listening on ${PORT}`));
