import React, { useEffect, useState } from 'react';
import io from 'socket.io-client';
import ChatWindow from './components/ChatWindow';

const SERVER = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';
const socket = io(SERVER, { autoConnect: false });

export default function App(){
  const [joined, setJoined] = useState(false);
  const [name, setName] = useState('');
  const [room, setRoom] = useState('global');
  const [lang, setLang] = useState('en');

  useEffect(()=>{
    return () => socket.close();
  }, []);

  const join = () => {
    if (!name.trim()) return alert('Enter a display name');
    socket.auth = { name };
    socket.connect();
    socket.emit('joinRoom', { room, name, preferredLang: lang });
    setJoined(true);
  };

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
          <input value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Asha" className="w-full p-3 rounded-xl mt-1 mb-3 bg-[#061226] border border-gray-800 outline-none" />

          <label className="text-xs text-muted">Room</label>
          <input value={room} onChange={e=>setRoom(e.target.value)} placeholder="global" className="w-full p-3 rounded-xl mt-1 mb-3 bg-[#061226] border border-gray-800 outline-none" />

          <label className="text-xs text-muted">Preferred language</label>
          <select value={lang} onChange={e=>setLang(e.target.value)} className="w-full p-3 rounded-xl mt-1 mb-4 bg-[#061226] border border-gray-800">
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
        <ChatWindow socket={socket} name={name} room={room} lang={lang} />
      )}
    </div>
  );
}
