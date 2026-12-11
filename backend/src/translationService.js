// backend/src/translationService.js
import axios from "axios";
import dotenv from "dotenv";
dotenv.config();

/**
 * Google Translate (unofficial API)
 * Endpoint: https://translate.googleapis.com/translate_a/single
 * No API key required for light use (great for demos/hackathons)
 */

async function detectLanguage(text) {
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=en&dt=t&q=${encodeURIComponent(
      text
    )}`;
    const res = await axios.get(url);

    // The gtx response is a variable-length array. Index 2 is the detected
    // language code as a plain string (e.g. "fr") and is the most reliable
    // position. The older approach of reading res.data[last][0] is fragile:
    // the last element can itself be an array, causing ["en"] to be returned
    // instead of "en", which then fails Mongoose's String schema validation.
    const fromIndex2 = res.data[2];
    if (fromIndex2 && typeof fromIndex2 === 'string') {
      return fromIndex2;
    }

    // Fallback: walk the last element (legacy behaviour) but coerce safely
    const lastEl = res.data[res.data.length - 1];
    const candidate = Array.isArray(lastEl) ? lastEl[0] : lastEl;
    // candidate might still be an array e.g. ["en"] — flatten one more level
    const code = Array.isArray(candidate) ? candidate[0] : candidate;
    if (code && typeof code === 'string') return code;

    return 'en';
  } catch (err) {
    const status = err.response?.status;
    if (status === 429) {
      console.error('❌ detectLanguage: rate limited (429). Defaulting to "en".');
    } else {
      console.error('❌ detectLanguage error:', err.message);
    }
    return 'en';
  }
}

async function translateText(text, targetLang) {
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t&q=${encodeURIComponent(
      text
    )}`;
    const res = await axios.get(url);
    // response[0] is an array of translation segments, each [translatedChunk, originalChunk, ...]
    // t[0] can be null for punctuation segments — coerce with ?? '' to avoid
    // "null" appearing literally in the joined output.
    const translated = res.data[0]
      .map((t) => t[0] ?? '')
      .join('')
      .trim();
    // If the result is empty after trimming (edge case with all-punctuation input),
    // return the original text rather than an empty string.
    return translated || text;
  } catch (err) {
    // Log the HTTP status when available so 429 rate-limit errors are visible.
    const status = err.response?.status;
    if (status === 429) {
      console.error(`❌ translateText: rate limited (429) for target "${targetLang}". Falling back to original text.`);
    } else {
      console.error('❌ translateText error:', err.message);
    }
    return `${text} [${targetLang}]`; // fallback — triggers mock badge in UI
  }
}

export { detectLanguage, translateText };
