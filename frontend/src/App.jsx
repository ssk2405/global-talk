import React, { useEffect, useRef, useState } from 'react';
import io from 'socket.io-client';
import ChatWindow from './components/ChatWindow';

const SERVER = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';

// Socket is created once at module scope.
// autoConnect: false — we connect manually in join() so the socket doesn't
// fire before the user has entered their credentials.
// reconnection: true (default) — Socket.IO will retry automatically.
// reconnectionDelay / reconnectionDelayMax — start at 1 s, cap at 10 s.
const socket = io(SERVER, {
  autoConnect: false,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 10000,
});

export default function App() {
  const [joined, setJoined] = useState(false);
  const [name, setName] = useState('');
  const [room, setRoom] = useState('global');
  const [lang, setLang] = useState('en');
  // 'connected' | 'reconnecting' | 'disconnected'
  const [connStatus, setConnStatus] = useState('connected');
  const [reconnectAttempt, setReconnectAttempt] = useState(0);

  // Keep a ref to the latest join credentials so the reconnect handler always
  // has access to the current values without needing to re-register listeners.
  const joinRef = useRef({ name: '', room: 'global', lang: 'en' });
  // Track whether the user has actually joined (vs just connected).
  const hasJoined = useRef(false);

  useEffect(() => {
    // ── Connection lifecycle listeners ──────────────────────────────────────
    function onConnect() {
      setConnStatus('connected');
      setReconnectAttempt(0);
      // If the user has credentials stored, (re-)join the room.
      // This covers both the first connect (triggered by join()) and every
      // subsequent reconnect.
      if (hasJoined.current) {
        const { name, room, lang } = joinRef.current;
        socket.emit('joinRoom', { room, name, preferredLang: lang });
        // setJoined(true) on first connect so ChatWindow mounts after the
        // socket is confirmed connected. On reconnects joined is already true;
        // the setter is a no-op in that case (React bails out of re-render).
        setJoined(true);
      }
    }

    function onDisconnect(reason) {
      // 'io server disconnect' means the server explicitly kicked the client —
      // in that case Socket.IO won't auto-reconnect; we do it manually.
      if (reason === 'io server disconnect') {
        setConnStatus('reconnecting');
        socket.connect();
      } else {
        // For all other reasons (transport close, timeout, etc.) Socket.IO
        // auto-reconnects. Show disconnected until the first reconnect_attempt
        // fires and switches us to 'reconnecting'.
        setConnStatus('disconnected');
      }
    }

    function onConnectError() {
      setConnStatus('reconnecting');
    }

    function onReconnectAttempt(attempt) {
      setConnStatus('reconnecting');
      setReconnectAttempt(attempt);
    }

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.io.on('reconnect_attempt', onReconnectAttempt);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.io.off('reconnect_attempt', onReconnectAttempt);
      socket.close();
    };
  }, []);

  const join = () => {
    if (!name.trim()) return alert('Enter a display name');

    // Store credentials for use in reconnect handler
    joinRef.current = { name: name.trim(), room, lang };
    hasJoined.current = true;

    socket.auth = { name };
    // Connect the socket — the 'connect' event fires when ready.
    // onConnect (above) will emit joinRoom and then call setJoined(true),
    // ensuring ChatWindow mounts only after the connection is confirmed.
    socket.connect();
  };

  // Called by ChatWindow when the user confirms leaving.
  // Resets all join state so the join screen is shown cleanly.
  const handleLeave = () => {
    // Disable auto-rejoin BEFORE disconnecting so onConnect (which fires
    // during reconnect) does not emit joinRoom while we're on the join screen.
    hasJoined.current = false;

    // Disconnect the socket — it stays idle until join() is called again.
    // The 'leaveRoom' event is emitted by ChatWindow before this is called,
    // so the backend has already cleaned up the room membership.
    socket.disconnect();

    // Return to join screen. Keep name and lang so the form is pre-filled,
    // but clear joined so ChatWindow unmounts cleanly.
    setJoined(false);
    // Reset connection status so the join screen doesn't inherit a stale state
    setConnStatus('connected');
    setReconnectAttempt(0);
  };

  // Keep joinRef in sync whenever lang changes after joining
  // (language switching in-chat updates App's lang state via onLangChange)
  useEffect(() => {
    joinRef.current = { ...joinRef.current, lang };
  }, [lang]);

  return (
    <div className="min-h-screen flex items-center justify-center p-6" style={{ background: 'linear-gradient(180deg,#020617 0%, #071029 60%)' }}>
      {!joined ? (
        <div className="w-full max-w-md glass border border-gray-800 rounded-3xl p-6 shadow-2xl">
          <div className="text-center mb-4">
            <h1 className="text-3xl font-extrabold" style={{ background: 'linear-gradient(90deg,#7c3aed,#06b6d4)', WebkitBackgroundClip: 'text', color: 'transparent' }}>
              GlobalTalk
            </h1>
            <p className="text-sm text-muted">Realtime multilingual chat — built for the hackathon</p>
          </div>

          <label className="text-xs text-muted">Display name</label>
          <input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Asha" className="w-full p-3 rounded-xl mt-1 mb-3 bg-[#061226] border border-gray-800 outline-none" />

          <label className="text-xs text-muted">Room</label>
          <input value={room} onChange={e => setRoom(e.target.value)} placeholder="global" className="w-full p-3 rounded-xl mt-1 mb-3 bg-[#061226] border border-gray-800 outline-none" />

          <label className="text-xs text-muted">Preferred language</label>
          <select value={lang} onChange={e => setLang(e.target.value)} className="w-full p-3 rounded-xl mt-1 mb-4 bg-[#061226] border border-gray-800">
            <option value="en">English 🇺🇸</option>
            <option value="hi">Hindi 🇮🇳</option>
            <option value="es">Spanish 🇪🇸</option>
            <option value="fr">French 🇫🇷</option>
            <option value="de">German 🇩🇪</option>
            <option value="ar">Arabic 🇸🇦</option>
          </select>

          <button onClick={join} className="w-full p-3 rounded-2xl font-semibold btn-accent" style={{ backgroundImage: 'linear-gradient(90deg,#7c3aed,#06b6d4)', color: '#000' }}>
            Join GlobalTalk
          </button>

          <div className="mt-4 text-xs text-muted text-center">Pro tip: open two browser windows to test chat between users.</div>
        </div>
      ) : (
        <ChatWindow
          socket={socket}
          name={name}
          room={room}
          lang={lang}
          onLangChange={setLang}
          connStatus={connStatus}
          reconnectAttempt={reconnectAttempt}
          onLeave={handleLeave}
        />
      )}
    </div>
  );
}
