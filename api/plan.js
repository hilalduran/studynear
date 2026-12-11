import { authUser, limited, askLLM, clip } from "./_lib.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  let uid;
  try { uid = await authUser(req); } catch (e) { console.error(e); return res.status(401).json({ error: "auth failed", detail: String(e.message).slice(0, 200) }); }
  if (!uid) return res.status(401).json({ error: "unauthorized", detail: "e-posta dogrulanmamis olabilir veya giris yok" });
  if (limited(uid)) return res.status(429).json({ error: "rate limit" });
  try {
    const course = clip(req.body?.course, 80);
    const minutes = Math.min(Math.max(+req.body?.minutes || 90, 30), 240);
    const system = 'You are a study coach. Reply ONLY with JSON: {"plan":["step with minutes",...up to 5],"questions":["practice question",... exactly 5]}.';
    const out = await askLLM(system, JSON.stringify({ course, minutes, format: "two students studying together" }));
    res.status(200).json({ plan: (out.plan || []).slice(0, 5).map((x) => clip(x, 200)), questions: (out.questions || []).slice(0, 5).map((x) => clip(x, 250)) });
  } catch (e) { console.error(e); res.status(502).json({ error: "ai failed", detail: String(e.message).slice(0, 220) }); }
}
