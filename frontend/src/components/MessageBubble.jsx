import React, { useState } from 'react';
import EmojiPicker from './EmojiPicker';

// map language code → emoji flag
const langFlag = (code) => {
  const map = {
    en: '🇺🇸',
    hi: '🇮🇳',
    es: '🇪🇸',
    fr: '🇫🇷',
    de: '🇩🇪',
    ar: '🇸🇦',
    pt: '🇵🇹',
    ru: '🇷🇺',
    ja: '🇯🇵',
    ko: '🇰🇷',
  };
  return map[code] || '🏳️';
};

const fmtTime = (ts) => {
  if (!ts) return '';
  try {
    const d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
  } catch {
    return '';
  }
};

/** safe helper: extract a short language code string from various shapes */
const extractLangCode = (val) => {
  if (!val && val !== 0) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'number') return String(val);
  if (typeof val === 'object') {
    if (val.language && typeof val.language === 'string') return val.language;
    if (val.code && typeof val.code === 'string') return val.code;
    for (const k of Object.keys(val)) {
      if (typeof val[k] === 'string') return val[k];
    }
    return JSON.stringify(val).slice(0, 6);
  }
  try { return String(val); } catch { return ''; }
};

/**
 * ReactionChips — renders the row of emoji reaction counts below a message.
 *
 * Props:
 *   reactions   — { [emoji]: string[] }  map of emoji → array of reactor names
 *   currentUser — the display name of the viewing user
 *   onToggle(emoji) — called when a chip is clicked
 */
function ReactionChips({ reactions, currentUser, onToggle }) {
  if (!reactions || Object.keys(reactions).length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1 mt-2">
      {Object.entries(reactions).map(([emoji, users]) => {
        if (!users || users.length === 0) return null;
        const isMine = users.includes(currentUser);
        return (
          <button
            key={emoji}
            onClick={() => onToggle(emoji)}
            title={users.join(', ')}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border transition-all duration-150 ${
              isMine
                ? 'bg-[#1a2f52] border-[#4a7dd4] text-white'
                : 'bg-[#0a1420] border-gray-700 text-gray-300 hover:border-gray-500 hover:bg-[#0d1f3c]'
            }`}
            aria-pressed={isMine}
            aria-label={`${emoji} ${users.length} reaction${users.length !== 1 ? 's' : ''}`}
          >
            <span>{emoji}</span>
            <span className="text-[10px] opacity-80">{users.length}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function MessageBubble({ message, showOriginal = false, currentUser, onReact }) {
  const [pickerOpen, setPickerOpen] = useState(false);

  const time = fmtTime(message.timestamp);
  const fullDate = message.timestamp ? new Date(message.timestamp).toLocaleString() : '';

  const rawSource = extractLangCode(message.sourceLang || '');
  const rawTarget = extractLangCode(message.targetLang || '');
  const sourceLang = rawSource ? String(rawSource).toLowerCase() : '';
  const targetLang = rawTarget ? String(rawTarget).toLowerCase() : '';

  const langBadge = targetLang ? `${targetLang.toUpperCase()} ${langFlag(targetLang)}` : '';

  const mockMatch = String(message.translatedText).match(/\s\[(\w{1,5})\]$/);
  const isMock = !!mockMatch;
  const displayedText = isMock
    ? message.translatedText.replace(/\s\[\w{1,5}\]$/, '')
    : message.translatedText;

  const reactions = message.reactions || {};

  function handleToggle(emoji) {
    // Pass the MongoDB _id as the stable message identifier.
    // onReact guards against null _id (no-DB mode) in ChatWindow.
    if (onReact) onReact(message._id, emoji);
  }

  return (
    <div className="fade-in-up">
      {/* group/peer allows the add-reaction button to appear on row hover */}
      <div className="group relative flex gap-3 items-start hover:bg-[#081a32] p-2 rounded-xl transition-colors duration-150">
        {/* Avatar */}
        <div
          className="w-12 h-12 rounded-full bg-gradient-to-br from-[#7c3aed] to-[#06b6d4] flex items-center justify-center font-semibold text-sm text-black glow flex-shrink-0"
          aria-hidden="true"
        >
          {message.from?.[0]?.toUpperCase() || '?'}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <div className="text-sm font-semibold">{message.from}</div>

            {/* timestamp with tooltip */}
            <div className="text-xs text-muted cursor-default" title={fullDate}>
              {time}
            </div>

            {/* language badge */}
            {langBadge && (
              <div className="ml-auto text-xs px-2 py-0.5 rounded bg-[#021018] text-muted border border-gray-700">
                {langBadge}
              </div>
            )}
          </div>

          <div className="mt-2 bg-[#021625] p-3 rounded-xl border border-gray-800 shadow-sm">
            {showOriginal && (
              <div className="text-xs italic text-gray-400 mb-2">Original: {message.originalText}</div>
            )}
            <div className="text-sm leading-relaxed text-gray-100">
              {displayedText}
              {isMock && <div className="text-xs text-yellow-300 italic mt-1"> (mock translation)</div>}
            </div>

            {/* Only show "Translated from" when the text was actually changed.
                If translatedText equals originalText no translation occurred
                (same-language skip, API fallback, or mock). */}
            {sourceLang && targetLang && sourceLang !== targetLang && !isMock &&
             message.translatedText !== message.originalText && (
              <div className="text-[10px] text-gray-400 mt-2 italic">
                Translated from {sourceLang.toUpperCase()}
              </div>
            )}
          </div>

          {/* Reaction chips */}
          <ReactionChips
            reactions={reactions}
            currentUser={currentUser}
            onToggle={handleToggle}
          />
        </div>

        {/* Add-reaction button — visible on row hover */}
        <div className="relative self-center ml-1">
          <button
            onClick={(e) => {
              e.stopPropagation();
              setPickerOpen(v => !v);
            }}
            className="opacity-0 group-hover:opacity-100 focus:opacity-100 w-7 h-7 flex items-center justify-center rounded-lg text-gray-500 hover:text-gray-200 hover:bg-[#0d1f3c] transition-all duration-150 text-sm"
            aria-label="Add reaction"
            title="Add reaction"
          >
            😊
          </button>

          {/* Floating picker */}
          {pickerOpen && (
            <EmojiPicker
              onSelect={handleToggle}
              onClose={() => setPickerOpen(false)}
              position="top"
            />
          )}
        </div>
      </div>
    </div>
  );
}
