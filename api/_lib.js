import { firebaseConfig } from "../firebase-config.js";
// Shared helpers: Firebase ID-token check, simple rate limit, LLM call.
const hits = new Map();
// best-effort in-memory limit (resets on cold start)

export async function authUser(req) {
  const h = req.headers.authorization || "";
  const idToken = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!idToken) return null;
  const r = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + (firebaseConfig.apiKey || process.env.FIREBASE_API_KEY), {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken })
  });
  if (!r.ok) throw new Error("auth " + r.status + " " + (await r.text()).slice(0, 160));
  const u = (await r.json()).users?.[0];
  return u && u.emailVerified ? u.localId : null;
}

export function limited(uid, max = 20, windowMs = 3600_000) {
  const now = Date.now();
  const arr = (hits.get(uid) || []).filter((t) => now - t < windowMs);
  if (arr.length >= max) { hits.set(uid, arr); return true; }
  arr.push(now); hits.set(uid, arr); return false;
}

export async function askLLM(system, user) {
  let text = "";
  if (process.env.GEMINI_API_KEY) {
    // Google Gemini (free tier available): set GEMINI_API_KEY in Vercel
    const model = process.env.AI_MODEL || "gemini-3.5-flash-lite";
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent", {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { responseMimeType: "application/json", maxOutputTokens: 900 }
      })
    });
    if (!r.ok) throw new Error("gemini " + r.status + " " + (await r.text()).slice(0, 200));
    text = (await r.json()).candidates?.[0]?.content?.parts?.[0]?.text || "";
  } else {
    // Anthropic: set AI_API_KEY in Vercel
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": process.env.AI_API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: process.env.AI_MODEL || "claude-haiku-5-5", max_tokens: 900, system, messages: [{ role: "user", content: user }] })
    });
    if (!r.ok) throw new Error("anthropic " + r.status + " " + (await r.text()).slice(0, 200));
    text = (await r.json()).content?.[0]?.text || "";
  }
  const m = text.match(/\{[\s\S]*\}/);
  return JSON.parse(m ? m[0] : text);
}

export const clip = (s, n) => String(s ?? "").slice(0, n);
