import React, { useEffect, useRef } from 'react';

const EMOJIS = ['❤️', '😂', '👍', '🔥', '😮', '😢', '🎉'];

/**
 * Compact floating emoji picker.
 *
 * Props:
 *   onSelect(emoji)  — called when an emoji is clicked
 *   onClose()        — called when the picker should dismiss
 *   position         — 'top' | 'bottom' (default 'top') — which side to open
 */
export default function EmojiPicker({ onSelect, onClose, position = 'top' }) {
  const ref = useRef(null);

  // Close on click outside
  useEffect(() => {
    function handleClick(e) {
      if (ref.current && !ref.current.contains(e.target)) {
        onClose();
      }
    }
    // Use capture so the click reaches this handler even if
    // the message bubble stops propagation
    document.addEventListener('mousedown', handleClick, true);
    return () => document.removeEventListener('mousedown', handleClick, true);
  }, [onClose]);

  // Close on Escape
  useEffect(() => {
    function handleKey(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const positionClass = position === 'bottom'
    ? 'top-full mt-1'
    : 'bottom-full mb-1';

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Emoji picker"
      className={`absolute left-0 z-40 ${positionClass} flex items-center gap-1 px-2 py-1.5 rounded-xl bg-[#07122a] border border-gray-700 shadow-2xl`}
    >
      {EMOJIS.map(emoji => (
        <button
          key={emoji}
          onClick={(e) => {
            e.stopPropagation();
            onSelect(emoji);
            onClose();
          }}
          className="text-lg leading-none w-8 h-8 flex items-center justify-center rounded-lg hover:bg-[#0d1f3c] transition-colors duration-100"
          aria-label={`React with ${emoji}`}
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}
