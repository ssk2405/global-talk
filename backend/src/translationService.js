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
    // format: [[["Hello","Bonjour",null,null,...]],...,"fr"]
    const detected = res.data[res.data.length - 1][0];
    return detected || "en";
  } catch (err) {
    console.error("❌ detectLanguage error:", err.message);
    return "en";

  }
}

async function translateText(text, targetLang) {
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t&q=${encodeURIComponent(
      text
    )}`;
    const res = await axios.get(url);
    // response[0] is an array of translation segments
    const translated = res.data[0]
      .map((t) => t[0])
      .join("")
      .trim();
    return translated;
  } catch (err) {
    console.error("❌ translateText error:", err.message);
    return `${text} [${targetLang}]`; // fallback
  }
}

export { detectLanguage, translateText };
