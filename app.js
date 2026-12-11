import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  sendEmailVerification, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, addDoc, deleteDoc, updateDoc, collection, query, where,
  onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig, ALLOWED_SUFFIXES } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const initials = (n) => String(n || "?").trim().split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase() || "?";
const COLORS = ["", "pink", "yellow", "blue", "purple"];
const colorOf = (uid) => COLORS[[...String(uid)].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];

let me = null, profile = null, checkins = [], incomingReqs = [], outgoingReqs = [], aiReasons = {}, unsubs = [], currentView = "discover";

function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(window.__t); window.__t = setTimeout(() => t.classList.remove("show"), 3200);
}
const schoolOk = (e) => ALLOWED_SUFFIXES.some((s) => e.toLowerCase().endsWith(s));

// ---------- görünümler ----------
function showScreen(name) { // auth | verify | app
  $("authView").hidden = name !== "auth";
  $("verifyView").hidden = name !== "verify";
  $("appShell").hidden = name !== "app";
}
function setView(v) {
  currentView = v;
  ["discover", "requests", "profile"].forEach((x) => ($("view-" + x).hidden = x !== v));
  document.querySelectorAll("[data-view]").forEach((b) => b.classList.toggle("active", b.dataset.view === v));
  window.scrollTo(0, 0);
}
document.querySelectorAll("[data-view]").forEach((b) => (b.onclick = () => setView(b.dataset.view)));
$("bell").onclick = () => { setView("requests"); };

// ---------- giriş ----------
$("signup").onclick = async () => {
  const e = $("email").value.trim(), p = $("password").value;
  if (!schoolOk(e)) return toast("Lütfen okul e-postanı kullan (" + ALLOWED_SUFFIXES.join(", ") + ")");
  try { const c = await createUserWithEmailAndPassword(auth, e, p); await sendEmailVerification(c.user); toast("Doğrulama e-postası gönderildi"); }
  catch (x) { toast("Kayıt başarısız: " + (x.code || x.message)); }
};
$("login").onclick = async () => {
  try { await signInWithEmailAndPassword(auth, $("email").value.trim(), $("password").value); }
  catch (x) { toast("Giriş başarısız: " + (x.code || x.message)); }
};
const doLogout = () => signOut(auth);
$("logout").onclick = doLogout; $("logoutV").onclick = doLogout;
$("resend").onclick = async () => { try { await sendEmailVerification(auth.currentUser); toast("Tekrar gönderildi"); } catch (x) { toast("Biraz bekleyip tekrar dene"); } };
$("checkVerified").onclick = async () => { await auth.currentUser.reload(); location.reload(); };

onAuthStateChanged(auth, async (u) => {
  unsubs.forEach((f) => f()); unsubs = []; me = u; profile = null;
  if (!u) return showScreen("auth");
  if (!u.emailVerified) return showScreen("verify");
  const s = await getDoc(doc(db, "users", u.uid));
  profile = s.exists() ? s.data() : null;
  showScreen("app");
  $("campusName").textContent = campusFromEmail(u.email);
  $("today").textContent = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", weekday: "long" }).format(new Date());
  fillProfile();
  startListeners();
  if (!profile) { setView("profile"); toast("Önce profilini tamamla"); } else setView("discover");
  refreshHeader();
});

function campusFromEmail(e) {
  const d = (e.split("@")[1] || "").split(".");
  const name = d.length > 2 && d[d.length - 2] === "edu" ? d[d.length - 3] : d[0];
  return (name || "Üniversite").toUpperCase() + " kampüsü";
}
function refreshHeader() {
  $("myName").textContent = profile?.name || "";
  $("myAvatar").textContent = initials(profile?.name);
  $("hello").textContent = profile ? `Merhaba ${profile.name} 👋` : "Merhaba 👋";
}

// ---------- profil ----------
function fillProfile() {
  $("pName").value = profile?.name || ""; $("pDept").value = profile?.dept || "";
  $("pCourses").value = (profile?.courses || []).join(", ");
  getDoc(doc(db, "users", me.uid, "private", "contact")).then((c) => ($("pContact").value = c.exists() ? c.data().contact : "")).catch(() => {});
  const dl = $("courseList"); dl.innerHTML = (profile?.courses || []).map((c) => `<option value="${esc(c)}">`).join("");
}
$("saveProfile").onclick = async () => {
  const name = $("pName").value.trim(), dept = $("pDept").value.trim(), contact = $("pContact").value.trim();
  const courses = $("pCourses").value.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 12);
  if (!name || !dept || !contact) return toast("Ad, bölüm ve iletişim zorunlu");
  try {
    await setDoc(doc(db, "users", me.uid), { name: name.slice(0, 40), dept: dept.slice(0, 60), courses, ratingSum: profile?.ratingSum || 0, ratingCount: profile?.ratingCount || 0 });
    await setDoc(doc(db, "users", me.uid, "private", "contact"), { contact: contact.slice(0, 80) });
    profile = (await getDoc(doc(db, "users", me.uid))).data();
    refreshHeader(); fillProfile(); renderSessions(); toast("Profil kaydedildi"); setView("discover");
  } catch (x) { toast("Kaydedilemedi: " + (x.code || x.message)); }
};

// ---------- oturum başlat ----------
const modal = $("modal");
$("openModal").onclick = () => { if (!profile) { toast("Önce profilini tamamla"); return setView("profile"); } modal.classList.add("open"); };
$("closeModal").onclick = () => modal.classList.remove("open");
modal.onclick = (e) => { if (e.target === modal) modal.classList.remove("open"); };
document.addEventListener("keydown", (e) => { if (e.key === "Escape") modal.classList.remove("open"); });
$("sessionForm").onsubmit = async (e) => {
  e.preventDefault();
  const course = $("myCourse").value.trim(), place = $("myPlace").value.trim(), mins = +$("myMinutes").value;
  if (!course || !place) return;
  try {
    await setDoc(doc(db, "checkins", me.uid), { uid: me.uid, name: profile.name, dept: profile.dept, course: course.slice(0, 60), place: place.slice(0, 60),
      createdAt: Date.now(), expiresAt: Date.now() + mins * 60000 });
    modal.classList.remove("open"); e.target.reset(); toast("Oturumun başladı. Yakındaki öğrenciler seni görebilir!");
  } catch (x) { toast("Başlatılamadı: " + (x.code || x.message)); }
};
$("endMine").onclick = async () => { await deleteDoc(doc(db, "checkins", me.uid)); toast("Oturumun bitti"); };

// ---------- canlı veri ----------
function startListeners() {
  unsubs.push(onSnapshot(query(collection(db, "checkins"), where("expiresAt", ">", Date.now())), (s) => { checkins = s.docs.map((d) => d.data()); renderSessions(); }, (e) => toast("Liste okunamadı: " + e.code)));
  unsubs.push(onSnapshot(query(collection(db, "requests"), where("toUid", "==", me.uid)), (s) => { incomingReqs = s.docs.map((d) => ({ id: d.id, ...d.data() })); renderIncoming(); renderSessions(); }));
  unsubs.push(onSnapshot(query(collection(db, "requests"), where("fromUid", "==", me.uid)), (s) => { outgoingReqs = s.docs.map((d) => ({ id: d.id, ...d.data() })); renderOutgoing(); renderSessions(); }));
  const t = setInterval(renderSessions, 60000); unsubs.push(() => clearInterval(t));
}
["search", "courseFilter", "placeFilter"].forEach((i) => ($(i).oninput = renderSessions));

function fillSelect(sel, values, label) {
  const keep = sel.value;
  sel.innerHTML = `<option value="">${label}</option>` + values.map((v) => `<option>${esc(v)}</option>`).join("");
  if (values.includes(keep)) sel.value = keep;
}
const uniq = (a) => [...new Set(a)].sort((x, y) => x.localeCompare(y, "tr"));
const minsAgo = (t) => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 1 ? "az önce başladı" : m < 60 ? `${m} dk önce başladı` : `${Math.floor(m / 60)} sa önce başladı`; };
const minsLeft = (t) => { const m = Math.max(0, Math.round((t - Date.now()) / 60000)); return m < 60 ? `${m} dk kaldı` : `${Math.floor(m / 60)} sa ${m % 60} dk kaldı`; };

function renderSessions() {
  if (!me) return;
  const live = checkins.filter((c) => c.expiresAt > Date.now());
  const mine = live.find((c) => c.uid === me.uid);
  $("endMine").hidden = !mine;
  const others = live.filter((c) => c.uid !== me.uid);
  fillSelect($("courseFilter"), uniq(live.map((c) => c.course)), "Tüm dersler");
  fillSelect($("placeFilter"), uniq(live.map((c) => c.place)), "Tüm yerler");
  $("placeList").innerHTML = uniq(live.map((c) => c.place)).map((p) => `<option value="${esc(p)}">`).join("");
  $("activeCount").textContent = live.length;
  $("deptCount").textContent = profile ? live.filter((c) => c.dept === profile.dept).length : 0;
  const q = $("search").value.toLocaleLowerCase("tr"), fc = $("courseFilter").value, fp = $("placeFilter").value;
  const rows = others.filter((c) => (!q || `${c.name} ${c.dept} ${c.course} ${c.place}`.toLocaleLowerCase("tr").includes(q)) && (!fc || c.course === fc) && (!fp || c.place === fp))
    .sort((a, b) => (aiReasons[b.uid] ? 1 : 0) - (aiReasons[a.uid] ? 1 : 0) || b.createdAt - a.createdAt);
  $("resultCount").textContent = `${rows.length} öğrenci şu an aktif`;
  const sent = new Map(outgoingReqs.map((r) => [r.toUid, r.status]));
  $("sessions").innerHTML = rows.length ? rows.map((c) => {
    const st = sent.get(c.uid);
    const btn = st ? `<button class="join sent" disabled>${st === "accepted" ? "Kabul edildi ✓" : st === "declined" ? "Reddedildi" : "İstek gönderildi ✓"}</button>` : `<button class="join" data-req="${esc(c.uid)}">Katılma isteği</button>`;
    return `<article class="card"><div class="person-avatar ${colorOf(c.uid)}">${esc(initials(c.name))}</div>
      <div class="card-info"><div class="name-line"><span class="name">${esc(c.name)}</span><span class="verified" title="Okul e-postası doğrulandı">✓ Doğrulanmış</span><span class="online">● Aktif</span></div>
      <div class="course">${esc(c.course)} <span style="color:#a2aaa4">·</span> ${esc(c.dept)}</div>
      <div class="meta"><span>⌖ ${esc(c.place)}</span><span>◷ ${minsAgo(c.createdAt)}</span><span>⏳ ${minsLeft(c.expiresAt)}</span></div>
      ${aiReasons[c.uid] ? `<div class="why">✨ ${esc(aiReasons[c.uid])}</div>` : ""}</div>
      <div class="actions">${btn}<button class="join" style="background:#fff;border-color:#efd3d3;color:#b23b3b" data-rep="${esc(c.uid)}">Bildir</button></div></article>`;
  }).join("") : `<div class="empty">${others.length ? "Bu filtrelerle eşleşen aktif oturum yok." : "Şu an kimse çalışmıyor."}<br>Filtreleri değiştirebilir veya yeni bir oturum başlatabilirsin.</div>`;
  $("sessions").querySelectorAll("[data-req]").forEach((b) => (b.onclick = () => sendRequest(b.dataset.req)));
  $("sessions").querySelectorAll("[data-rep]").forEach((b) => (b.onclick = () => report(b.dataset.rep)));
}

async function sendRequest(toUid) {
  const c = checkins.find((x) => x.uid === toUid); if (!c || !profile) return toast("Önce profilini tamamla");
  try {
    await setDoc(doc(db, "requests", me.uid + "_" + toUid), { fromUid: me.uid, toUid, fromName: profile.name, toName: c.name, course: c.course, place: c.place, status: "pending", createdAt: Date.now() });
    toast(`${c.name} için isteğin gönderildi.`);
  } catch (e) { toast("Gönderilemedi: " + (e.code || e.message)); }
}
async function report(uid) {
  const reason = prompt("Bu kullanıcıyı neden bildiriyorsun?"); if (!reason) return;
  try { await addDoc(collection(db, "reports"), { reporter: me.uid, target: uid, reason: reason.slice(0, 300), at: Date.now() }); toast("Bildirimin alındı, teşekkürler."); } catch { toast("Bildirim gönderilemedi"); }
}

// ---------- istekler ----------
const rateHtml = (r, other) => `<div class="reqline"><select data-rate="${esc(other)}" data-rid="${esc(r.id)}" class="filter"><option value="">Çalıştıktan sonra puanla…</option><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select></div>`;
function renderIncoming() {
  const pend = incomingReqs.filter((r) => r.status === "pending").length;
  $("bellDot").hidden = !pend;
  const rows = [...incomingReqs].sort((a, b) => b.createdAt - a.createdAt);
  $("incoming").innerHTML = rows.length ? rows.map((r) => `<div class="card col" style="margin-bottom:10px"><div><b>${esc(r.fromName)}</b> seninle çalışmak istiyor<div class="meta" style="margin-top:6px"><span>${esc(r.course)}</span><span>⌖ ${esc(r.place)}</span></div></div>
    ${r.status === "pending" ? `<div class="row"><button class="btn ok sm" data-acc="${esc(r.id)}">Kabul et</button><button class="btn bad sm" data-dec="${esc(r.id)}">Reddet</button></div>` : `<span class="tag ${esc(r.status)}">${r.status === "accepted" ? "Kabul edildi" : "Reddedildi"}</span>`}
    ${r.status === "accepted" ? `<div class="contactbox" data-c="${esc(r.fromUid)}">…</div>${rateHtml(r, r.fromUid)}` : ""}</div>`).join("") : '<div class="empty">Henüz gelen istek yok.</div>';
  bindRequests($("incoming"));
}
function renderOutgoing() {
  const rows = [...outgoingReqs].sort((a, b) => b.createdAt - a.createdAt);
  $("outgoing").innerHTML = rows.length ? rows.map((r) => `<div class="card col" style="margin-bottom:10px"><div><b>${esc(r.toName)}</b><div class="meta" style="margin-top:6px"><span>${esc(r.course)}</span><span>⌖ ${esc(r.place)}</span></div></div>
    <span class="tag ${esc(r.status)}">${r.status === "pending" ? "Bekliyor" : r.status === "accepted" ? "Kabul edildi" : "Reddedildi"}</span>
    ${r.status === "accepted" ? `<div class="contactbox" data-c="${esc(r.toUid)}">…</div>${rateHtml(r, r.toUid)}` : ""}</div>`).join("") : '<div class="empty">Henüz istek göndermedin.</div>';
  bindRequests($("outgoing"));
}
function bindRequests(root) {
  root.querySelectorAll("[data-acc]").forEach((b) => (b.onclick = () => updateDoc(doc(db, "requests", b.dataset.acc), { status: "accepted" }).catch(() => toast("İşlem başarısız"))));
  root.querySelectorAll("[data-dec]").forEach((b) => (b.onclick = () => updateDoc(doc(db, "requests", b.dataset.dec), { status: "declined" }).catch(() => toast("İşlem başarısız"))));
  root.querySelectorAll(".contactbox").forEach(async (el) => {
    try { const c = await getDoc(doc(db, "users", el.dataset.c, "private", "contact")); el.innerHTML = c.exists() ? "📞 İletişim: <b>" + esc(c.data().contact) + "</b>" : ""; }
    catch { el.textContent = "İletişim bilgisi alınamadı."; }
  });
  root.querySelectorAll("[data-rate]").forEach((s) => (s.onchange = async () => {
    if (!s.value) return;
    try { await setDoc(doc(db, "ratings", me.uid + "_" + s.dataset.rate + "_" + s.dataset.rid), { from: me.uid, to: s.dataset.rate, value: +s.value, at: Date.now() }); toast("Puanın için teşekkürler"); }
    catch { toast("Zaten puanladın veya izin yok"); }
  }));
}

// ---------- yapay zekâ ----------
async function callAI(path, body) {
  const token = await auth.currentUser.getIdToken();
  const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify(body) });
  if (!r.ok) { let d = ""; try { d = (await r.json()).detail || ""; } catch {} throw new Error(r.status + " " + d); }
  return r.json();
}
$("aiSuggest").onclick = async () => {
  const cands = checkins.filter((c) => c.uid !== me.uid && c.expiresAt > Date.now()).slice(0, 20);
  if (!cands.length) return toast("Şu an önerilecek kimse yok");
  $("aiSuggest").disabled = true;
  try {
    const out = await callAI("/api/suggest", { me: { dept: profile.dept, courses: profile.courses }, candidates: cands.map((c) => ({ id: c.uid, dept: c.dept, course: c.course, place: c.place })) });
    aiReasons = {}; (out.suggestions || []).forEach((s) => (aiReasons[s.id] = s.reason));
    renderSessions(); toast("Öneriler listenin en üstünde");
  } catch (e) { toast("AI hatası: " + e.message); }
  $("aiSuggest").disabled = false;
};
$("planBtn").onclick = async () => {
  const course = $("planCourse").value.trim(); if (!course) return toast("Ders veya konu yaz");
  $("planBtn").disabled = true; $("planOut").textContent = "Hazırlanıyor…";
  try {
    const o = await callAI("/api/plan", { course, minutes: +$("planMin").value });
    $("planOut").textContent = "PLAN\n" + (o.plan || []).map((p, i) => `${i + 1}. ${p}`).join("\n") + "\n\nALIŞTIRMA SORULARI\n" + (o.questions || []).map((q, i) => `${i + 1}. ${q}`).join("\n");
  } catch (e) { $("planOut").textContent = ""; toast("AI hatası: " + e.message); }
  $("planBtn").disabled = false;
};
