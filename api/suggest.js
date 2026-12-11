import { authUser, limited, askLLM, clip } from "./_lib.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  let uid;
  try { uid = await authUser(req); } catch (e) { console.error(e); return res.status(401).json({ error: "auth failed", detail: String(e.message).slice(0, 200) }); }
  if (!uid) return res.status(401).json({ error: "unauthorized", detail: "e-posta dogrulanmamis olabilir veya giris yok" });
  if (limited(uid)) return res.status(429).json({ error: "rate limit" });
  try {
    const { me = {}, candidates = [] } = req.body || {};
    const cands = candidates.slice(0, 20).map((c) => ({ id: clip(c.id, 60), dept: clip(c.dept, 60), course: clip(c.course, 60), place: clip(c.place, 60) }));
    const system = 'You match university students for studying together. Reply ONLY with JSON: {"suggestions":[{"id":"...","reason":"one short sentence"}]} with at most 3 best candidates. Use only the ids given. No names or contact details are provided.';
    const user = JSON.stringify({ me: { dept: clip(me.dept, 60), courses: (me.courses || []).slice(0, 12).map((x) => clip(x, 40)) }, candidates: cands });
    const out = await askLLM(system, user);
    const valid = new Set(cands.map((c) => c.id));
    const suggestions = (out.suggestions || []).filter((s) => valid.has(s.id)).slice(0, 3).map((s) => ({ id: s.id, reason: clip(s.reason, 140) }));
    res.status(200).json({ suggestions });
  } catch (e) { console.error(e); res.status(502).json({ error: "ai failed", detail: String(e.message).slice(0, 220) }); }
}
