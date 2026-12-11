import React, { useEffect, useRef, useState } from 'react';
import MessageBubble from './MessageBubble';

// Language options — identical to the join screen for consistency
const LANGUAGES = [
  { code: 'en', label: 'English 🇺🇸' },
  { code: 'hi', label: 'Hindi 🇮🇳' },
  { code: 'es', label: 'Spanish 🇪🇸' },
  { code: 'fr', label: 'French 🇫🇷' },
  { code: 'de', label: 'German 🇩🇪' },
  { code: 'ar', label: 'Arabic 🇸🇦' },
];

// map language code → readable label
const langLabel = { en: 'English', hi: 'Hindi', es: 'Spanish', fr: 'French', de: 'German', ar: 'Arabic' };

// ─── Date separator utilities ────────────────────────────────────────────────

/**
 * Returns a stable local-timezone date key string for grouping messages by
 * calendar day: "YYYY-M-D" (not zero-padded — only used for comparison).
 * Using getFullYear/getMonth/getDate guarantees local midnight boundaries,
 * unlike toISOString() which uses UTC midnight.
 */
function toLocalDateKey(ts) {
  if (!ts) return '';
  try {
    const d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  } catch {
    return '';
  }
}

/**
 * Returns "Today", "Yesterday", or a formatted date like "Dec 7, 2025".
 * All comparisons are made in the user's local timezone.
 */
function formatDateLabel(ts) {
  if (!ts) return '';
  try {
    const msgDate = new Date(ts);
    if (isNaN(msgDate.getTime())) return '';

    const now = new Date();
    const todayKey = toLocalDateKey(now.getTime());

    // Compute yesterday by decrementing the local date by 1 day.
    // Avoids the DST pitfall of subtracting a fixed 86400000 ms.
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const yesterdayKey = toLocalDateKey(yesterday.getTime());

    const msgKey = toLocalDateKey(ts);

    if (msgKey === todayKey) return 'Today';
    if (msgKey === yesterdayKey) return 'Yesterday';

    // Older: "Dec 7, 2024" or "Dec 7" if same year
    const sameYear = msgDate.getFullYear() === now.getFullYear();
    return msgDate.toLocaleDateString([], {
      month: 'short',
      day: 'numeric',
      ...(sameYear ? {} : { year: 'numeric' }),
    });
  } catch {
    return '';
  }
}

/**
 * Date separator rendered between groups of messages from different calendar
 * days. Styled as a subtle centred rule matching the dark theme.
 */
function DateSeparator({ timestamp }) {
  const label = formatDateLabel(timestamp);
  if (!label) return null;
  return (
    <div className="flex items-center gap-3 my-3 px-2">
      <div className="flex-1 h-px bg-gray-800" />
      <span className="text-[10px] font-medium text-gray-500 px-2 py-0.5 rounded-full border border-gray-800 bg-[#040e1e] whitespace-nowrap">
        {label}
      </span>
      <div className="flex-1 h-px bg-gray-800" />
    </div>
  );
}
// ────────────────────────────────────────────────────────────────────────────

/**
 * Self-dismissing green "Connection restored" banner.
 * Renders once when connStatus transitions to 'connected' from a non-connected
 * state, then hides itself after 3 seconds.
 */
function ReconnectedBanner({ connStatus }) {
  const [visible, setVisible] = useState(false);
  // Initialise to null so we can distinguish "never seen a status yet" from
  // "was connected". This prevents the banner from showing on first load
  // while still catching every connected←reconnecting/disconnected transition.
  const prevStatus = useRef(null);

  useEffect(() => {
    // Show only on a transition FROM a non-connected state TO connected.
    // The null initial value means the banner never shows on first mount.
    if (prevStatus.current !== null &&
        prevStatus.current !== 'connected' &&
        connStatus === 'connected') {
      setVisible(true);
      const t = setTimeout(() => setVisible(false), 3000);
      return () => clearTimeout(t);
    }
    prevStatus.current = connStatus;
  }, [connStatus]);

  if (!visible) return null;
  return (
    <div className="mb-3 px-4 py-2 rounded-xl text-xs font-medium flex items-center gap-2 bg-green-900/40 border border-green-700/50 text-green-300">
      <span className="w-2 h-2 rounded-full bg-green-400 flex-shrink-0" />
      Connection restored — you're back in the room
    </div>
  );
}

export default function ChatWindow({ socket, name, room, lang, onLangChange, connStatus, reconnectAttempt, onLeave }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [typingUsers, setTypingUsers] = useState({});   // { [name]: boolean }
  const [showOriginal, setShowOriginal] = useState(false);
  const [participants, setParticipants] = useState([]);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const messagesRef = useRef();
  // Per-user auto-clear timers — keyed by name so each user has exactly one
  // pending timer at a time. Avoids stacking multiple setTimeout calls on
  // rapid keystrokes from the same user.
  const typingTimers = useRef({});
  // Raw history from the server (DB format with translations map).
  // Stored so we can re-map to the new lang without a second server round-trip.
  const rawHistory = useRef([]);

  useEffect(() => {
    socket.on('system', m => addSystem(m));
    socket.on('message', m => addMessage(m));
    socket.on('history', hist => {
      // Store raw DB format so we can re-map when the user switches language
      rawHistory.current = hist;
      setMessages(
        hist.map(h => ({
          _id: h._id ? h._id.toString() : null,  // MongoDB ObjectId as string
          from: h.from,
          originalText: h.originalText,
          translatedText: (h.translations && h.translations[lang]) || h.originalText,
          sourceLang: h.sourceLang,
          targetLang: lang,
          timestamp: h.createdAt,
          reactions: h.reactions || {},
        }))
      );
      setTimeout(() => scrollToBottom(), 120);
    });
    socket.on('typing', ({ name: typerName, isTyping }) => {
      // Cancel any existing auto-clear timer for this user
      if (typingTimers.current[typerName]) {
        clearTimeout(typingTimers.current[typerName]);
        delete typingTimers.current[typerName];
      }

      setTypingUsers(prev => ({ ...prev, [typerName]: isTyping }));

      // Start a fresh auto-clear timer only when the user is typing.
      // If isTyping is already false (server sent explicit stop), no timer needed.
      if (isTyping) {
        typingTimers.current[typerName] = setTimeout(() => {
          setTypingUsers(prev => ({ ...prev, [typerName]: false }));
          delete typingTimers.current[typerName];
        }, 3000);
      }
    });
    // Live participants list from server
    socket.on('roomUsers', (users) => {
      setParticipants(users);
    });

    // Real-time reaction updates — match by MongoDB _id (string)
    socket.on('reactionUpdate', ({ messageId, reactions }) => {
      setMessages(prev =>
        prev.map(m =>
          m._id === messageId
            ? { ...m, reactions: reactions || {} }
            : m
        )
      );
    });

    return () => {
      socket.off('system');
      socket.off('message');
      socket.off('history');
      socket.off('typing');
      socket.off('roomUsers');
      socket.off('reactionUpdate');
      // Clear all pending typing timers on unmount / effect re-run
      Object.values(typingTimers.current).forEach(clearTimeout);
      typingTimers.current = {};
    };
  }, [lang, socket]);

  // ── Language change effect ───────────────────────────────────────────────
  // Runs whenever `lang` changes (after the initial mount).
  // 1. Re-maps raw history to the new language (no extra server round-trip).
  // 2. Tells the backend to update socket.data.preferredLang so future
  //    incoming messages are translated into the new language.
  // The `useRef` flag skips the backend emit on the very first render
  // (the initial lang is already sent via joinRoom).
  const langInitialized = useRef(false);
  useEffect(() => {
    if (!langInitialized.current) {
      langInitialized.current = true;
      return; // skip on mount — joinRoom already handled the initial lang
    }

    // Notify backend
    socket.emit('changeLanguage', { lang });

    // Re-map existing history messages to the new language
    if (rawHistory.current.length > 0) {
      setMessages(prev => {
        // Split messages into history (those that have a raw counterpart)
        // and live messages sent after joining. We re-map history in place
        // and leave live messages untouched — they already arrived translated.
        const historyIds = new Set(rawHistory.current.map(h => h.createdAt));
        return prev.map(m => {
          if (m.system) return m;                          // system msgs unchanged
          if (!historyIds.has(m.timestamp)) return m;     // live msg — keep as-is
          // Find the matching raw history entry and re-translate
          const raw = rawHistory.current.find(h => h.createdAt === m.timestamp);
          if (!raw) return m;
          return {
            ...m,                 // preserves _id, timestamp, reactions, from, etc.
            translatedText: (raw.translations && raw.translations[lang]) || raw.originalText,
            targetLang: lang,
          };
        });
      });
    }
  }, [lang]); // eslint-disable-line react-hooks/exhaustive-deps
  // (socket is stable — created once at module scope in App.jsx)
  // ────────────────────────────────────────────────────────────────────────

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

  // ── Emoji reactions ──────────────────────────────────────────────────────
  function handleReact(messageId, emoji) {
    // messageId is the MongoDB _id string.
    // Guard: reactions are unavailable when running without MongoDB (_id is null).
    if (!messageId) return;
    socket.emit('toggleReaction', { messageId, emoji });
  }
  // ────────────────────────────────────────────────────────────────────────

  // ── Leave room ───────────────────────────────────────────────────────────
  function confirmLeave() {
    // 1. Stop any active typing indicator so other users' sidebars clear cleanly
    socket.emit('typing', { room, isTyping: false });

    // 2. Tell the backend to remove this user from the room immediately
    //    (bypasses the grace-period — this is an intentional leave)
    socket.emit('leaveRoom');

    // 3. Clear all local typing timers to prevent stale state carrying over
    //    if the user later rejoins the same room in this session
    Object.values(typingTimers.current).forEach(clearTimeout);
    typingTimers.current = {};

    // 4. Hand control back to App.jsx (disconnects socket, shows join screen)
    onLeave();
  }
  // ────────────────────────────────────────────────────────────────────────

  return (
    <div className="w-full max-w-6xl h-[86vh] mx-auto grid grid-cols-1 md:grid-cols-12 gap-6">
      {/* Left column: participants + settings */}
      <aside className="col-span-1 md:col-span-3 bg-panel rounded-2xl p-4 border border-gray-800 panel-lift">

        <div className="flex items-center gap-3 mb-4">
          <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#7c3aed] to-[#06b6d4] flex items-center justify-center font-bold text-sm text-black">{name[0]?.toUpperCase()}</div>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold truncate">{name}</div>
            <div className="text-xs text-muted">Room • {room}</div>
          </div>
          {/* Connection status dot in sidebar header */}
          <div
            title={connStatus === 'connected' ? 'Connected' : connStatus === 'reconnecting' ? 'Reconnecting…' : 'Disconnected'}
            className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
              connStatus === 'connected'
                ? 'bg-green-400'
                : connStatus === 'reconnecting'
                ? 'bg-yellow-400 animate-pulse'
                : 'bg-red-500'
            }`}
          />
        </div>

        <div className="mb-4">
          <label className="text-xs text-muted">Display options</label>
          <div className="mt-2 flex flex-col gap-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={showOriginal} onChange={e => setShowOriginal(e.target.checked)} />
              <span className="text-muted">Show original text</span>
            </label>
            {/* In-chat language selector */}
            <div>
              <label className="text-[10px] text-muted block mb-1">Your language</label>
              <select
                value={lang}
                onChange={e => onLangChange(e.target.value)}
                className="w-full p-2 rounded-lg bg-[#061226] border border-gray-700 text-xs text-white outline-none focus:border-[#7c3aed] transition-colors"
              >
                {LANGUAGES.map(l => (
                  <option key={l.code} value={l.code}>{l.label}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div>
          <div className="text-xs text-muted mb-2">
            Participants{' '}
            <span className="ml-1 px-1.5 py-0.5 rounded bg-[#0a1a30] text-[10px] font-semibold">
              {participants.filter(p => p.online !== false).length}/{participants.length}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            {participants.length === 0 ? (
              // Fallback while the server hasn't sent the list yet
              <div className="flex items-center gap-3 py-2">
                <div className="w-9 h-9 rounded-full bg-[#041326] flex items-center justify-center text-xs font-semibold">YOU</div>
                <div className="text-sm">{name} <span className="text-xs text-muted">({lang.toUpperCase()})</span></div>
              </div>
            ) : (
              participants.map((p) => {
                const isMe = p.name === name;
                const initials = p.name[0]?.toUpperCase() || '?';
                const displayLang = langLabel[p.lang] || p.lang?.toUpperCase() || '—';
                const isOnline = p.online !== false;
                return (
                  <div key={p.id} className="flex items-center gap-3 py-1.5 px-1 rounded-lg hover:bg-[#0a1a30] transition-colors">
                    {/* Avatar with online/offline dot */}
                    <div className="relative flex-shrink-0">
                      <div className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-semibold ${isMe ? 'bg-gradient-to-br from-[#7c3aed] to-[#06b6d4] text-black' : 'bg-[#041326] text-white'} ${!isOnline ? 'opacity-50' : ''}`}>
                        {initials}
                      </div>
                      {/* Status dot — bottom-right corner of avatar */}
                      <span
                        className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-[#041426] ${isOnline ? 'bg-green-400' : 'bg-gray-500'}`}
                        title={isOnline ? 'Online' : 'Offline'}
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className={`text-sm font-medium truncate ${!isOnline ? 'text-gray-500' : ''}`}>
                        {p.name}{isMe && <span className="ml-1 text-[10px] text-muted">(you)</span>}
                      </div>
                      <div className="text-[10px] truncate">
                        <span className={isOnline ? 'text-green-400' : 'text-gray-500'}>
                          {isOnline ? '● Online' : '○ Offline'}
                        </span>
                        <span className="text-muted"> · {displayLang}</span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="mt-6 text-xs text-muted">Built for Multilingual Hackathon</div>

        {/* Leave Room button — bottom of sidebar */}
        <div className="mt-4">
          <button
            onClick={() => setShowLeaveModal(true)}
            className="w-full py-2 px-3 rounded-xl text-xs font-semibold border border-red-900/60 text-red-400 hover:bg-red-900/20 hover:border-red-700 transition-colors duration-150"
          >
            ← Leave Room
          </button>
        </div>
      </aside>

      {/* ── Leave Room confirmation modal ─────────────────────────────────── */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(2,6,23,0.80)', backdropFilter: 'blur(4px)' }}>
          <div className="w-full max-w-sm bg-[#07122a] border border-gray-700 rounded-2xl p-6 shadow-2xl">
            <h2 className="text-base font-bold mb-1">Leave room?</h2>
            <p className="text-sm text-muted mb-5">
              You will be removed from <span className="font-semibold text-white">#{room}</span> and
              returned to the join screen. You can rejoin at any time.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowLeaveModal(false)}
                className="flex-1 py-2 rounded-xl text-sm font-medium border border-gray-700 text-gray-300 hover:bg-[#0d1f3c] transition-colors"
              >
                Stay
              </button>
              <button
                onClick={confirmLeave}
                className="flex-1 py-2 rounded-xl text-sm font-semibold bg-red-700 hover:bg-red-600 text-white transition-colors"
              >
                Leave
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ───────────────────────────────────────────────────────────────────── */}

      {/* Right: chat area */}
      <main className="col-span-1 md:col-span-9 flex flex-col bg-[#041426] rounded-2xl border border-gray-800 p-4">

        {/* ── Connection status banner ──────────────────────────────────── */}
        {connStatus !== 'connected' && (
          <div className={`mb-3 px-4 py-2 rounded-xl text-xs font-medium flex items-center gap-2 ${
            connStatus === 'reconnecting'
              ? 'bg-yellow-900/40 border border-yellow-700/50 text-yellow-300'
              : 'bg-red-900/40 border border-red-700/50 text-red-300'
          }`}>
            {/* Animated pulse dot */}
            <span className={`w-2 h-2 rounded-full flex-shrink-0 ${
              connStatus === 'reconnecting' ? 'bg-yellow-400 animate-pulse' : 'bg-red-500'
            }`} />
            {connStatus === 'reconnecting'
              ? `Reconnecting${reconnectAttempt > 1 ? ` (attempt ${reconnectAttempt})` : ''}… your messages are paused`
              : 'Connection lost — check your network'
            }
          </div>
        )}

        {/* ── Restored banner (shown briefly after reconnect) ───────────── */}
        <ReconnectedBanner connStatus={connStatus} />
        {/* ───────────────────────────────────────────────────────────────── */}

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
            messages.map((m, i) => {
              // Determine whether to show a date separator before this message.
              // Compare the local calendar date of this message against the previous one.
              // System messages count for grouping — they also carry timestamps.
              const thisKey = toLocalDateKey(m.timestamp);
              const prevKey = i > 0 ? toLocalDateKey(messages[i - 1].timestamp) : null;
              const showSeparator = thisKey && thisKey !== prevKey;

              return (
                <React.Fragment key={i}>
                  {showSeparator && <DateSeparator timestamp={m.timestamp} />}
                  {m.system ? (
                    <div className="text-center text-xs text-muted py-0.5">{m.text}</div>
                  ) : (
                    <MessageBubble
                      message={m}
                      showOriginal={showOriginal}
                      currentUser={name}
                      onReact={handleReact}
                    />
                  )}
                </React.Fragment>
              );
            })
          )}
        </div>

        {/* Typing indicators */}
        <div className="mt-2 min-h-[22px]">
          <div className="flex items-center justify-between">
            <div className="flex flex-col gap-0.5">
              {Object.entries(typingUsers)
                .filter(([, isTyping]) => isTyping)
                .map(([typerName]) => (
                  <div key={typerName} className="flex items-center gap-1.5">
                    <span className="typing-dots" aria-hidden="true">
                      <span /><span /><span />
                    </span>
                    <span className="text-xs text-muted">
                      <span className="font-medium text-gray-300">{typerName}</span> is typing
                    </span>
                  </div>
                ))
              }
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
              placeholder={connStatus === 'connected' ? 'Type a message...' : 'Waiting for connection…'}
              disabled={connStatus !== 'connected'}
              className="w-full p-3 pr-24 rounded-xl bg-[#061226] border border-gray-800 outline-none disabled:opacity-50 disabled:cursor-not-allowed"
              autoFocus
              onKeyDown={(e) => { if (e.key === 'Enter') send(); }}
            />
            <button
              onClick={send}
              disabled={connStatus !== 'connected'}
              className="absolute right-2 top-1/2 -translate-y-1/2 px-4 py-2 rounded-lg font-semibold btn-press disabled:opacity-40 disabled:cursor-not-allowed"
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
