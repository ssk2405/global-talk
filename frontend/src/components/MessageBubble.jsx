import React from 'react';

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
  if (!val && val !== 0) return '';            // undefined / null / empty
  if (typeof val === 'string') return val;     // already string
  if (typeof val === 'number') return String(val);
  // If it's an object like { language: 'en' } or { code: 'en' }
  if (typeof val === 'object') {
    if (val.language && typeof val.language === 'string') return val.language;
    if (val.code && typeof val.code === 'string') return val.code;
    // try to find any string property
    for (const k of Object.keys(val)) {
      if (typeof val[k] === 'string') return val[k];
    }
    return JSON.stringify(val).slice(0, 6); // fallback short representation
  }
  // otherwise coerce to string
  try { return String(val); } catch { return ''; }
};

export default function MessageBubble({ message, showOriginal = false }) {
  const time = fmtTime(message.timestamp);
  const fullDate = message.timestamp ? new Date(message.timestamp).toLocaleString() : '';

  // safely extract sourceLang and targetLang as strings (lowercase)
  const rawSource = extractLangCode(message.sourceLang || '');
  const rawTarget = extractLangCode(message.targetLang || '');
  const sourceLang = rawSource ? String(rawSource).toLowerCase() : '';
  const targetLang = rawTarget ? String(rawTarget).toLowerCase() : '';

  const langBadge = targetLang ? `${targetLang.toUpperCase()} ${langFlag(targetLang)}` : '';

  // detect mock fallback pattern (e.g. "Hello [hi]")
  const mockMatch = String(message.translatedText).match(/\s\[(\w{1,5})\]$/);
  const isMock = !!mockMatch;
  const displayedText = isMock
    ? message.translatedText.replace(/\s\[\w{1,5}\]$/, '')
    : message.translatedText;

  return (
    <div className="fade-in-up">
      <div className="flex gap-3 items-start hover:bg-[#081a32] p-2 rounded-xl transition-colors duration-150">
        {/* Avatar circle with glow */}
        <div
          className="w-12 h-12 rounded-full bg-gradient-to-br from-[#7c3aed] to-[#06b6d4] flex items-center justify-center font-semibold text-sm text-black glow"
          aria-hidden="true"
        >
          {message.from?.[0]?.toUpperCase() || '?'}
        </div>

        <div className="flex-1">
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

            {/* small translated-from badge; safely show only when both codes present and not a mock */}
            {sourceLang && targetLang && sourceLang !== targetLang && !isMock && (
              <div className="text-[10px] text-gray-400 mt-2 italic">
                Translated from {sourceLang.toUpperCase()}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
