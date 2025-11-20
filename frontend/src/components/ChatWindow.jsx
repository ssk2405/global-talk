import React, { useEffect, useRef, useState } from 'react';
import MessageBubble from './MessageBubble';

export default function ChatWindow({ socket, name, room, lang }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [typingUsers, setTypingUsers] = useState({});
  const [showOriginal, setShowOriginal] = useState(false);
  const messagesRef = useRef();

  useEffect(() => {
    socket.on('system', m => addSystem(m));
    socket.on('message', m => addMessage(m));
    socket.on('history', hist => {
      setMessages(
        hist.map(h => ({
          from: h.from,
          originalText: h.originalText,
          translatedText: (h.translations && h.translations[lang]) || h.originalText,
          sourceLang: h.sourceLang,
          targetLang: lang,
          timestamp: h.createdAt
        }))
      );
      // scroll after loading history
      setTimeout(() => scrollToBottom(), 120);
    });
    socket.on('typing', ({ name, isTyping }) => {
      setTypingUsers(prev => ({ ...prev, [name]: isTyping }));
      setTimeout(() => setTypingUsers(prev => ({ ...prev, [name]: false })), 2500);
    });

    return () => {
      socket.off('system'); socket.off('message'); socket.off('history'); socket.off('typing');
    };
    
  }, [lang, socket]);

  function addSystem(m) {
    setMessages(prev => [...prev, { system: true, text: m.text, timestamp: m.timestamp }]);
    scrollToBottom();
  }
  function addMessage(m) {
    setMessages(prev => [...prev, m]);
    scrollToBottom();
  }

  function send() {
    if (!input.trim()) return;
    socket.emit('sendMessage', { room, text: input });
    setInput('');
    socket.emit('typing', { room, isTyping: false });
  }

  function onInput(e) {
    setInput(e.target.value);
    socket.emit('typing', { room, isTyping: e.target.value.length > 0 });
  }

  function scrollToBottom() {
    requestAnimationFrame(() => {
      if (!messagesRef.current) return;
      messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
    });
  }

  return (
    <div className="w-full max-w-6xl h-[86vh] mx-auto grid grid-cols-1 md:grid-cols-12 gap-6">
      {/* Left column: participants + settings */}
      <aside className="col-span-1 md:col-span-3 bg-panel rounded-2xl p-4 border border-gray-800 panel-lift">

        <div className="flex items-center gap-3 mb-4">
          <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#7c3aed] to-[#06b6d4] flex items-center justify-center font-bold text-sm text-black">{name[0]?.toUpperCase()}</div>
          <div>
            <div className="text-sm font-semibold">{name}</div>
            <div className="text-xs text-muted">Room • {room}</div>
          </div>
        </div>

        <div className="mb-4">
          <label className="text-xs text-muted">Display options</label>
          <div className="mt-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={showOriginal} onChange={e => setShowOriginal(e.target.checked)} />
              <span className="text-muted">Show original text</span>
            </label>
          </div>
        </div>

        <div>
          <div className="text-xs text-muted mb-2">Participants</div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-3 py-2">
              <div className="w-9 h-9 rounded-full bg-[#041326] flex items-center justify-center text-xs font-semibold">YOU</div>
              <div className="text-sm">{name} <span className="text-xs text-muted">({lang.toUpperCase()})</span></div>
            </div>
            
          </div>
        </div>

        <div className="mt-6 text-xs text-muted">Built for Multilingual Hackathon</div>
      </aside>

      {/* Right: chat area */}
      <main className="col-span-1 md:col-span-9 flex flex-col bg-[#041426] rounded-2xl border border-gray-800 p-4">
        {/* messages area */}
        <div ref={messagesRef} className="flex-1 overflow-auto p-4 messages-container">

          {messages.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-center text-gray-400">
              <div>
                <div className="text-2xl mb-2">No messages yet</div>
                <div className="text-sm">Say hi 👋 — your translations will appear here</div>
              </div>
            </div>
          ) : (
            messages.map((m, i) =>
              m.system ? (
                <div key={i} className="text-center text-xs text-muted">{m.text}</div>
              ) : (
                <MessageBubble key={i} message={m} showOriginal={showOriginal} />
              )
            )
          )}
        </div>

        {/* typing badge */}
        <div className="mt-2">
          <div className="flex items-center justify-between">
            <div className="text-xs text-muted">
              {Object.keys(typingUsers).filter(k => typingUsers[k]).length > 0 && (
                <span>{Object.keys(typingUsers).filter(k => typingUsers[k]).join(', ')} is typing...</span>
              )}
            </div>
            <div className="text-xs text-muted">Room: <span className="font-medium">{room}</span></div>
          </div>
        </div>

        {/* input + send */}
        <div className="mt-3">
          <div className="relative">
            <input
              value={input}
              onChange={onInput}
              placeholder="Type a message..."
              className="w-full p-3 pr-24 rounded-xl bg-[#061226] border border-gray-800 outline-none"
              autoFocus
              onKeyDown={(e) => { if (e.key === 'Enter') send(); }}
            />
            <button
  onClick={send}
  className="absolute right-2 top-1/2 -translate-y-1/2 px-4 py-2 rounded-lg font-semibold btn-press"
  style={{ backgroundImage: 'linear-gradient(90deg,#16a34a,#06b6d4)', color: '#000' }}
>
  Send
</button>

          </div>
        </div>
      </main>
    </div>
  );
}
