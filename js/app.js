/* ==========================================================
   Muui Chat — White Glass edition
   Vanilla JS + Supabase
   ========================================================== */
const SUPABASE_URL = "https://vjsdaavlganbrnqhgyjl.supabase.co";
const SUPABASE_KEY = "sb_publishable_tmv2AHGaOZJVUJ5OGVZFjA_Hy7srN2z";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const GROUP_ID = "00000000-0000-0000-0000-000000000001";
const GROUP_NAME = "Muui Group";
const GROUP_PHOTO = "assets/group.jpg";
const OWNER_USERNAME = "muui";
const APP_VERSION = "2.5";

const $ = (id) => document.getElementById(id);
const qsa = (s, r = document) => [...r.querySelectorAll(s)];
const isMobile = () => !window.matchMedia("(min-width:900px)").matches;

const state = {
  user: null, me: null,
  people: new Map(),          // id -> profile (termasuk saya)
  dms: [],                    // [{id, peerId}]
  room: null,                 // {id, type:'group'|'direct', peerId?}
  messages: [],
  last: {}, unread: {},       // per room
  reply: null,
  view: "messages",
  freshId: null, atBottom: true, newCount: 0, pushed: false,
  authMode: "login",
  restr: new Map(),           // user_id -> {kind:'mute'|'ban'|'kick', until}
  missing: new Set(),         // profil yang tidak terbaca (RLS / belum ada)
  group: { name: GROUP_NAME, photo_url: null, banner_url: null, banner_type: null, description: "" },
};
const rt = new Map();         // roomId -> {ch, ready, typing:Map, online:Set}

/* ---------- Util ---------- */
const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const linkify = (s) => s.replace(/(https?:\/\/[^\s<]+)/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
const hash = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const cap = (n) => (n > 99 ? "99+" : n);
/* tulis innerHTML hanya kalau isinya benar-benar berubah (hindari repaint & animasi ulang) */
function setHTML(el, h) { if (el._h === h) return false; el._h = h; el.innerHTML = h; return true; }
const hhmm = (d) => new Date(d).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
function dayLabel(d) {
  const x = new Date(d), t = new Date(), y = new Date();
  y.setDate(t.getDate() - 1);
  if (sameDay(x, t)) return "Hari ini";
  if (sameDay(x, y)) return "Kemarin";
  return x.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}
let toastT;
function toast(s) {
  const t = $("toast"); t.textContent = s; t.classList.add("show");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2900);
}

/* ---------- Profil, nama, badge ---------- */
const isOwner = (p) => p?.role === "owner" || String(p?.username || "").toLowerCase() === OWNER_USERNAME;
const roleOf = (p) => (isOwner(p) ? "owner" : p?.role === "admin" ? "admin" : "member");
const isStaff = (p) => roleOf(p) !== "member";
const nameOf = (p) => (isOwner(p) ? "Muui" : String(p?.display_name || p?.username || "").trim() || "Nama belum tersedia");
const getP = (id) => state.people.get(id) || { id, username: "", display_name: "" };
const initialOf = (p) => (nameOf(p).trim().charAt(0) || "?").toUpperCase();
const NAME_COLORS = ["#2b8bd6", "#7a5cff", "#d6336c", "#0f9d84", "#e8590c", "#4c6ef5", "#ae3ec9", "#1c9ab7"];
const PALETTES = [["#37c1d6", "#2b8bd6"], ["#3ccf9b", "#1fa37a"], ["#9a8bff", "#6a5cff"], ["#ff93b0", "#ff6b8b"], ["#ffbd62", "#ff8a3d"], ["#62ccff", "#4a90ff"], ["#c996ff", "#9a5cff"], ["#ff8585", "#f5576c"]];

function avatarHTML(p, size = "", tap = false) {
  const owner = isOwner(p);
  const [a, b] = PALETTES[hash(p?.id || nameOf(p)) % PALETTES.length];
  const inner = p?.avatar && /^https?:\/\//.test(p.avatar) ? `<img src="${esc(p.avatar)}" alt="">` : esc(initialOf(p));
  return `<span class="av ${size} ${owner ? "owner" : ""} ${tap ? "tap" : ""}" ${tap && p?.id ? `data-prof="${esc(p.id)}"` : ""} style="--a:${a};--b:${b}">${inner}</span>`;
}
const isVideoUrl = (u) => /\.(mp4|webm|mov|m4v|ogv)(\?|$)/i.test(u || "");
function mediaHTML(url, type) {
  if (!url) return "";
  return type === "video" || isVideoUrl(url)
    ? `<video src="${esc(url)}" autoplay muted loop playsinline preload="metadata"></video>`
    : `<img src="${esc(url)}" alt="" draggable="false" loading="lazy" decoding="async">`;
}
const VERIFIED = `<span class="verified" title="Akun terverifikasi"><span class="vb"><svg viewBox="0 0 24 24"><use href="#i-verified"/></svg></span></span>`;
function badgesHTML(p) {
  const r = roleOf(p);
  if (r === "owner") return `${VERIFIED}<span class="tag owner"><svg viewBox="0 0 24 24"><use href="#i-crown"/></svg>Owner</span>`;
  if (r === "admin") return `<span class="tag admin"><svg viewBox="0 0 24 24"><use href="#i-shield"/></svg>Admin</span>`;
  return `<span class="tag member">Member</span>`;
}
function nameHTML(p, tap = false) {
  const t = tap && p?.id ? ` tap-name" data-prof="${esc(p.id)}` : "";
  if (isOwner(p)) return `<span class="nm owner${t}">Muui</span>`;
  return `<span class="nm base${t}" style="--wc:${NAME_COLORS[hash(p?.id || nameOf(p)) % NAME_COLORS.length]}">${esc(nameOf(p))}</span>`;
}
const twoTone = (t) => { const [a, ...r] = t.split(" "); return `<span class="tt">${r.length ? `${esc(a)} <span class="grad">${esc(r.join(" "))}</span>` : esc(a)}</span>`; };
const AURA = `<span class="aura-fx" aria-hidden="true"><b class="ring"></b><b class="ring r2"></b>${"<i></i>".repeat(8)}</span>`;
const auraFor = (p) => (isOwner(p) ? AURA : "");
const icon = (id, cls = "") => `<svg class="i ${cls}"><use href="#i-${id}"/></svg>`;

/* ==========================================================
   AUTH
   ========================================================== */
const syntheticEmail = (u) => `${u.toLowerCase()}@muui.chat`;
function setAuthMode(mode) {
  state.authMode = mode;
  $("authTabs").dataset.mode = mode;
  $("loginTab").classList.toggle("active", mode === "login");
  $("registerTab").classList.toggle("active", mode === "register");
  $("authSubmit").textContent = mode === "login" ? "Masuk ke Muui Chat" : "Buat akun Muui Chat";
  $("password").autocomplete = mode === "login" ? "current-password" : "new-password";
  $("authMessage").textContent = "";
}
$("loginTab").onclick = () => setAuthMode("login");
$("registerTab").onclick = () => setAuthMode("register");
$("togglePw").onclick = () => { const p = $("password"); p.type = p.type === "password" ? "text" : "password"; };

$("authForm").onsubmit = async (e) => {
  e.preventDefault();
  const username = $("username").value.trim().toLowerCase(), password = $("password").value;
  const msg = $("authMessage");
  if (!/^[a-z0-9_]{3,24}$/.test(username)) return (msg.textContent = "Username 3–24 karakter, gunakan huruf, angka, atau _.");
  if (password.length < 6) return (msg.textContent = "Password minimal 6 karakter.");
  $("authSubmit").disabled = true; msg.style.color = "var(--muted)"; msg.textContent = "Tunggu sebentar...";
  try {
    let result;
    if (state.authMode === "register") {
      result = await db.auth.signUp({ email: syntheticEmail(username), password, options: { data: { username } } });
      if (result.error) throw result.error;
      const u = result.data.user;
      if (u) {
        const p = await db.from("profiles").upsert({ id: u.id, username, role: username === OWNER_USERNAME ? "owner" : "member", display_name: username === OWNER_USERNAME ? "Muui" : username }, { onConflict: "id" });
        if (p.error) console.warn("Profile:", p.error.message);
      }
      if (!result.data.session) { msg.style.color = ""; msg.textContent = "Akun dibuat. Jika konfirmasi email aktif, matikan Email Confirmations di Supabase agar bisa langsung masuk."; return; }
    } else {
      result = await db.auth.signInWithPassword({ email: syntheticEmail(username), password });
      if (result.error) throw result.error;
    }
    await boot(result.data.user);
  } catch (err) { msg.style.color = ""; msg.textContent = err.message || "Gagal masuk."; }
  finally { $("authSubmit").disabled = false; }
};

/* ==========================================================
   BOOT & DATA
   ========================================================== */
async function boot(user) {
  state.user = user;
  const q = await db.from("profiles").select("*").eq("id", user.id).maybeSingle();
  const username = q.data?.username || user.user_metadata?.username || user.email.split("@")[0];
  const owner = username.toLowerCase() === OWNER_USERNAME;
  state.me = q.data
    ? { ...q.data, username: q.data.username || username, display_name: q.data.display_name || (owner ? "Muui" : username), role: owner ? "owner" : q.data.role || "member" }
    : { id: user.id, username, display_name: owner ? "Muui" : username, role: owner ? "owner" : "member" };
  try {
    if (!q.data) await db.from("profiles").upsert({ id: user.id, username, role: state.me.role, display_name: state.me.display_name });
    else if (owner && (q.data.display_name !== "Muui" || q.data.role !== "owner")) {
      await db.from("profiles").update({ display_name: "Muui", role: "owner" }).eq("id", user.id);
      state.me = { ...q.data, display_name: "Muui", role: "owner" };
    }
  } catch (e) { console.warn(e); }
  state.people.set(user.id, state.me);

  $("authScreen").classList.add("hidden");
  $("app").classList.remove("hidden");
  renderProfile();
  await loadPeople();
  await Promise.all([loadRestrictions(), loadGroup()]);
  await loadDMs();
  joinRT(GROUP_ID);
  await loadOverview();
  subscribeMessages();
  subscribeMeta();
  startPresencePing();
  switchView("messages", true);
  if (!isMobile()) openRoom({ id: GROUP_ID, type: "group" });
}

async function loadPeople() {
  const { data, error } = await db.from("profiles").select("*").neq("id", state.user.id).limit(500);
  if (error) {
    console.error("Gagal membaca profiles:", error);
    toast("Tidak bisa membaca daftar profil: " + error.message);
    return;
  }
  (data || []).forEach((p) => state.people.set(p.id, p));
}
async function ensureProfiles(ids) {
  const miss = [...new Set(ids)].filter((id) => id && !state.people.has(id));
  if (!miss.length) return;
  const { data, error } = await db.from("profiles").select("*").in("id", miss);
  if (error) {
    console.error("Gagal membaca profil pengirim:", error);
    toast("Akses tabel profiles ditolak: " + error.message + ". Jalankan supabase/fix-nama-v6.sql.");
    return;
  }
  (data || []).forEach((p) => state.people.set(p.id, p));
  const still = miss.filter((id) => !state.people.has(id));
  if (still.length) {
    console.warn("Profil belum ada untuk user ID:", still);
    if (!state.gapWarned) {
      state.gapWarned = true;
      toast("Ada akun lama tanpa profil. Jalankan supabase/fix-nama-v6.sql di Supabase SQL Editor.");
    }
  }
}
async function loadDMs() {
  state.dms = [];
  try {
    const mine = await db.from("room_members").select("room_id").eq("user_id", state.user.id);
    const ids = (mine.data || []).map((x) => x.room_id).filter((id) => id !== GROUP_ID);
    if (!ids.length) return;
    const rooms = await db.from("rooms").select("id,type").in("id", ids).eq("type", "direct");
    const rids = (rooms.data || []).map((r) => r.id);
    if (!rids.length) return;
    const mem = await db.from("room_members").select("room_id,user_id").in("room_id", rids).neq("user_id", state.user.id);
    state.dms = (mem.data || []).map((m) => ({ id: m.room_id, peerId: m.user_id }));
    await ensureProfiles(state.dms.map((d) => d.peerId));
  } catch (e) { console.warn(e); }
}
const seenMs = (room) => { try { return Date.parse(localStorage.getItem("muui_seen_" + room)) || 0; } catch { return 0; } };
async function loadOverview() {
  const { data, error } = await db.from("messages").select("id,room_id,sender,content,type,name,url,created_at").order("created_at", { ascending: false }).limit(300);
  if (error) { console.warn(error.message); renderMessagesView(); return; }
  state.last = {}; state.unread = {};
  for (const m of data || []) {
    if (!m.room_id) continue;
    state.last[m.room_id] ??= m;
    if (m.sender !== state.user.id && Date.parse(m.created_at) > seenMs(m.room_id)) state.unread[m.room_id] = (state.unread[m.room_id] || 0) + 1;
  }
  await ensureProfiles(Object.values(state.last).map((m) => m.sender));
  renderMessagesView();
}
function markSeen(roomId) {
  const latest = state.messages.length ? Date.parse(state.messages[state.messages.length - 1].created_at) : 0;
  try { localStorage.setItem("muui_seen_" + roomId, new Date(Math.max(Date.now(), latest || 0)).toISOString()); } catch {}
  state.unread[roomId] = 0;
  renderMessagesView();
}

/* ==========================================================
   REALTIME: pesan baru, mengetik, online
   ========================================================== */
function subscribeMessages() {
  if (state.msgChan) db.removeChannel(state.msgChan);
  state.msgChan = db.channel("muui-messages-" + state.user.id)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (p) => onNewMessage(p.new))
    .subscribe();
}
function joinRT(roomId) {
  if (rt.has(roomId)) return rt.get(roomId);
  const r = { ch: null, ready: false, typing: new Map(), online: new Set() };
  const ch = db.channel("muui-room-" + roomId, { config: { broadcast: { self: false }, presence: { key: state.user.id } } });
  ch.on("broadcast", { event: "typing" }, ({ payload }) => onTyping(roomId, payload))
    .on("presence", { event: "sync" }, () => {
      r.online = new Set(Object.keys(ch.presenceState()));
      if (state.room?.id === roomId) paintRoomSub();
    })
    .subscribe(async (status) => {
      if (status === "SUBSCRIBED") { r.ready = true; try { await ch.track({ at: Date.now() }); } catch (e) { console.warn(e); } }
    });
  r.ch = ch; rt.set(roomId, r);
  return r;
}
function leaveRT(roomId) {
  const r = rt.get(roomId); if (!r) return;
  r.typing.forEach((t) => clearTimeout(t));
  try { db.removeChannel(r.ch); } catch {}
  rt.delete(roomId);
}
const typersOf = (roomId) => { const r = rt.get(roomId); return r ? [...r.typing.keys()].map(getP) : []; };
function typingText(list) {
  const n = list.map(nameOf);
  if (n.length === 1) return n[0];
  if (n.length === 2) return `${n[0]} dan ${n[1]}`;
  return `${n[0]}, ${n[1]} dan ${n.length - 2} lainnya`;
}
function onTyping(roomId, payload) {
  const r = rt.get(roomId), id = payload?.id;
  if (!r || !id || id === state.user.id) return;
  clearTimeout(r.typing.get(id));
  if (payload.on) r.typing.set(id, setTimeout(() => { r.typing.delete(id); refreshTyping(roomId); }, 5000));
  else r.typing.delete(id);
  ensureProfiles([id]).then(() => refreshTyping(roomId));
  refreshTyping(roomId);
}
function refreshTyping(roomId) {
  renderMessagesView();
  if (state.room?.id === roomId) { renderTypingRow(); paintRoomSub(); }
}
let lastTypingSent = 0, typingStopT;
function sendTyping(on) {
  const r = state.room && rt.get(state.room.id);
  if (!r || !r.ready) return;
  if (!on) lastTypingSent = 0;
  r.ch.send({ type: "broadcast", event: "typing", payload: { id: state.user.id, on } });
}

async function onNewMessage(m) {
  if (!m?.room_id) return;
  const mine = m.sender === state.user.id;
  if (!state.last[m.room_id] || Date.parse(m.created_at) >= Date.parse(state.last[m.room_id].created_at)) state.last[m.room_id] = m;
  const r = rt.get(m.room_id);
  if (r && r.typing.has(m.sender)) { clearTimeout(r.typing.get(m.sender)); r.typing.delete(m.sender); }
  await ensureProfiles([m.sender]);

  if (state.room?.id === m.room_id) {
    if (commitMessage(m)) {
      state.freshId = mine ? null : m.id;
      renderMessages();
      if (mine || state.atBottom) scrollBottom(); else { state.newCount++; paintToBottom(); }
    }
    renderTypingRow(); paintRoomSub();
    if (!mine) markSeen(m.room_id); else renderMessagesView();
    return;
  }
  if (!mine) {
    state.unread[m.room_id] = (state.unread[m.room_id] || 0) + 1;
    toast(`${nameOf(getP(m.sender))}: ${snippet(m)}`);
  }
  if (m.room_id !== GROUP_ID && !state.dms.some((d) => d.id === m.room_id)) { await loadDMs(); }
  renderMessagesView();
}

/* ==========================================================
   DAFTAR PESAN (tab Pesan) + NAV
   ========================================================== */
const isImg = (m) => /\.(png|jpe?g|gif|webp|avif|bmp|heic)$/i.test((m.name || (m.url || "").split("?")[0] || ""));
function snippet(m) {
  if (!m) return "";
  if (m.type === "file") return isImg(m) ? "📷 Foto" : "📎 " + (m.name || "File");
  const t = (m.content || "").replace(/\s+/g, " ");
  return t.length > 90 ? t.slice(0, 90) + "…" : t;
}
function previewOf(m, group) {
  const mine = m.sender === state.user.id;
  const who = mine ? "Kamu" : group ? nameOf(getP(m.sender)) : "";
  return (who ? who + ": " : "") + snippet(m);
}
function renderMessagesView() {
  const g = state.last[GROUP_ID], gt = typersOf(GROUP_ID), gu = state.unread[GROUP_ID] || 0;
  const gc = $("groupCard");
  gc.dataset.room = GROUP_ID;
  gc.classList.toggle("active", state.room?.id === GROUP_ID && !isMobile());
  const gHTML = `<span class="av lg photo"><img src="${esc(groupPhoto())}" alt="" decoding="async"></span>
    <span class="cc-meta"><span class="cc-top"><b>${twoTone(groupName())}</b></span>
    <span class="cc-prev ${gt.length ? "typing" : ""}">${gt.length ? esc(typingText(gt)) + " sedang mengetik…" : esc(g ? previewOf(g, true) : "Ngobrol bareng semua member")}</span></span>
    <span class="cc-side">${g ? `<time>${hhmm(g.created_at)}</time>` : ""}${gu ? `<em class="badge blue">${cap(gu)}</em>` : ""}</span>${icon("chevron", "cc-arrow")}`;
  setHTML(gc, gHTML);

  const list = [...state.dms].sort((a, b) => Date.parse(state.last[b.id]?.created_at || 0) - Date.parse(state.last[a.id]?.created_at || 0));
  setHTML($("dmList"), list.length ? list.map((d, i) => {
    const p = getP(d.peerId), last = state.last[d.id], u = state.unread[d.id] || 0, t = typersOf(d.id);
    return `<button class="chat-card ${state.room?.id === d.id && !isMobile() ? "active" : ""}" data-room="${d.id}" data-peer="${d.peerId}" style="animation-delay:${i * 50}ms">
      ${avatarHTML(p, "lg")}
      <span class="cc-meta"><span class="cc-top">${nameHTML(p)}${badgesHTML(p)}</span>
      <span class="cc-prev ${t.length ? "typing" : ""}">${t.length ? "sedang mengetik…" : esc(last ? previewOf(last, false) : "@" + (p.username || ""))}</span></span>
      <span class="cc-side">${last ? `<time>${hhmm(last.created_at)}</time>` : ""}${u ? `<em class="badge blue">${cap(u)}</em>` : ""}</span>${icon("chevron", "cc-arrow")}</button>`;
  }).join("") : `<div class="empty-dm">${icon("chat")}<p>Belum ada chat pribadi.<br>Buka tab <b data-goto="contacts">Kontak</b> untuk mulai chat dengan seseorang.</p></div>`);
  updateNavBadge();
}
$("groupCard").onclick = () => openRoom({ id: GROUP_ID, type: "group" });
$("dmList").onclick = (e) => {
  const go = e.target.closest("[data-goto]"); if (go) return switchView(go.dataset.goto);
  const c = e.target.closest("[data-room]"); if (c) openRoom({ id: c.dataset.room, type: "direct", peerId: c.dataset.peer });
};
function updateNavBadge() {
  const total = Object.values(state.unread).reduce((a, b) => a + b, 0), b = $("navBadge");
  b.textContent = cap(total); b.classList.toggle("hidden", !total);
}

const VIEWS = ["messages", "stories", "contacts", "profile"];
const VIEW_TITLE = { messages: "Pesan", stories: "Story", contacts: "Kontak", profile: "Profil" };
function switchView(v, silent) {
  state.view = v;
  $("nav").dataset.i = VIEWS.indexOf(v);
  qsa(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === v));
  VIEWS.forEach((x) => $("v-" + x).classList.toggle("active", x === v));
  $("topSub").textContent = VIEW_TITLE[v];
  $("views").scrollTo({ top: 0 });
  const vEl = $("v-" + v); vEl.classList.add("fresh"); clearTimeout(vEl._f); vEl._f = setTimeout(() => vEl.classList.remove("fresh"), 900);
  if (v === "stories") loadStories();
  if (v === "contacts") renderContacts();
  if (v === "profile") renderProfile();
  if (v === "messages" && !silent) renderMessagesView();
}
qsa(".nav-btn").forEach((b) => (b.onclick = () => switchView(b.dataset.view)));

/* ==========================================================
   RUANG CHAT
   ========================================================== */
function paintRoomHead() {
  const rm = state.room;
  if (rm.type === "group") {
    $("roomWho").innerHTML = `<span class="av lg photo"><img src="${esc(groupPhoto())}" alt=""></span><div class="rw-meta"><div class="rw-title">${twoTone(groupName())}</div><div class="rw-sub" id="rwSub"></div></div>`;
  } else {
    const p = getP(rm.peerId);
    $("roomWho").innerHTML = `${avatarHTML(p, "lg", true)}<div class="rw-meta"><div class="rw-title">${nameHTML(p)}${badgesHTML(p)}</div><div class="rw-sub" id="rwSub"></div></div>`;
  }
}
function paintRoomSub() {
  const el = $("rwSub"); if (!el || !state.room) return;
  const rm = state.room, r = rt.get(rm.id), t = typersOf(rm.id);
  if (t.length) {
    el.className = "rw-sub typing";
    const who = rm.type !== "group" ? "" : t.length === 1 ? nameOf(t[0]) + " " : `${t.length} orang `;
    el.innerHTML = `${esc(who)}sedang mengetik<span class="tdots"><i></i><i></i><i></i></span>`;
    return;
  }
  el.className = "rw-sub";
  if (rm.type === "group") {
    const n = r?.online.size || 0;
    el.innerHTML = n ? `<span class="dot"></span>${n} online · ketuk untuk info` : "Grup komunitas · ketuk untuk info";
  } else {
    const p = getP(rm.peerId);
    el.innerHTML = r?.online.has(rm.peerId) ? `<span class="dot"></span>Online` : `@${esc(p.username || "")}`;
  }
}
function showRoomUI() {
  $("chatPlaceholder").classList.add("hidden");
  $("room").classList.remove("hidden");
  $("app").classList.add("chat-open");
  if (isMobile() && !state.pushed) { history.pushState({ chat: 1 }, ""); state.pushed = true; }
}
function closeRoomUI() {
  state.pushed = false;
  $("app").classList.remove("chat-open");
  sendTyping(false);
  if (state.room && state.room.id !== GROUP_ID) leaveRT(state.room.id);
  state.room = null; state.reply = null;
  renderMessagesView();
}
$("roomBack").onclick = () => { if (state.pushed) history.back(); else closeRoomUI(); };
window.addEventListener("popstate", () => { if (state.room && isMobile()) closeRoomUI(); });

async function openRoom(room) {
  if (state.room && state.room.id !== room.id && state.room.id !== GROUP_ID) leaveRT(state.room.id);
  sendTyping(false);
  Object.assign(state, { room, messages: [], reply: null, newCount: 0, freshId: null, atBottom: true });
  $("replyBar").classList.add("hidden"); $("emojiPanel").classList.add("hidden");
  $("msgInput").value = ""; syncSend();
  paintRoomHead(); showRoomUI();
  $("msgList")._managed = false;
  $("msgList").innerHTML = `<div class="skel"></div><div class="skel r"></div><div class="skel"></div><div class="skel r"></div>`;
  $("typingRow").innerHTML = ""; $("typingRow").dataset.key = "";
  joinRT(room.id); paintRoomSub(); paintToBottom(); renderMessagesView(); paintBlock();
  await loadMessages();
}
async function loadMessages() {
  const rid = state.room.id;
  if (rid === GROUP_ID && cannotRead()) {
    state.messages = [];
    $("msgList").innerHTML = `<div class="state"><h2>Akses grup dibatasi</h2><p>${myBlock().kind === "ban" ? "Kamu di-banned dari grup ini." : "Kamu dikeluarkan dari grup ini. Ketuk Gabung lagi di bawah."}</p></div>`;
    return;
  }
  const { data, error } = await db.from("messages").select("*").eq("room_id", rid).order("created_at", { ascending: false }).limit(150);
  if (state.room?.id !== rid) return;
  if (error) { $("msgList").innerHTML = `<div class="state"><h2>Belum bisa memuat pesan</h2><p>${esc(error.message)}</p></div>`; return; }
  state.messages = (data || []).reverse();
  await ensureProfiles(state.messages.map((m) => m.sender));
  if (state.room?.id !== rid) return;
  if (state.messages.length) state.last[rid] = state.messages[state.messages.length - 1];
  renderMessages(true); scrollBottom(false); markSeen(rid);
}

function messageHTML(m, o) {
  const mine = m.sender === state.user.id, p = getP(m.sender), owner = isOwner(p), group = state.room.type === "group";
  const showWho = group && o.first;
  const cls = ["row", mine ? "mine" : "other", o.first && "first", o.last && "last", owner && "owner-msg", state.freshId === m.id && "pop", o.stagger && "stagger", m.pending && "pending"].filter(Boolean).join(" ");
  let body = "";
  if (m.reply_to != null && m.reply_to !== "") {
    const q = state.messages.find((x) => String(x.id) === String(m.reply_to));
    body += `<button type="button" class="quote" data-jump="${esc(m.reply_to)}"><b>${q ? esc(nameOf(getP(q.sender))) : "Pesan"}</b><span>${q ? esc(snippet(q)) : "Pesan sebelumnya"}</span></button>`;
  }
  if (m.type === "file" && m.url) {
    body += isImg(m)
      ? `<button type="button" class="img-btn" data-img="${esc(m.url)}"><img loading="lazy" decoding="async" src="${esc(m.url)}" alt="${esc(m.name || "gambar")}"></button>`
      : `<a class="file-chip" href="${esc(m.url)}" target="_blank" rel="noopener noreferrer">${icon("file")}<span>${esc(m.name || "File")}</span></a>`;
    if (m.content && m.content !== m.name) body += `<p class="text">${linkify(esc(m.content))}</p>`;
  } else {
    const c = m.content || "";
    const big = /^(?:\p{Extended_Pictographic}|\u200d|\uFE0F|\s){1,8}$/u.test(c) && /\p{Extended_Pictographic}/u.test(c) && [...c.trim()].length <= 6;
    body += `<p class="text ${big ? "big" : ""}">${linkify(esc(c))}</p>`;
  }
  const acts = m.pending ? "" : `<div class="acts"><button type="button" data-act="reply" aria-label="Balas">${icon("reply")}</button><button type="button" data-act="copy" aria-label="Salin">${icon("copy")}</button></div>`;
  return `<div class="${cls}" data-id="${esc(m.id)}"${o.stagger ? ` style="--d:${o.d}"` : ""}>
    <span class="swipe-ico">${icon("reply")}</span>
    ${group && !mine ? `<span class="slot">${o.last ? avatarHTML(p, "sm", true) : ""}</span>` : ""}
    <article class="bubble">${acts}
      ${showWho ? `<div class="who">${nameHTML(p, true)}${badgesHTML(p)}</div>` : ""}
      ${body}
      <div class="meta-line"><time>${hhmm(m.created_at)}</time>${mine ? icon(m.pending ? "clock" : "check") : ""}</div>
    </article></div>`;
}
/* Render incremental: hanya baris yang berubah yang disentuh (tidak bongkar ulang 150 bubble) */
const sigOf = (h) => h.replace(/ (?:pop|stagger)(?=[ "])/g, "").replace(/ style="--d:[^"]*"/, "");
function patchList(host, items) {
  if (!host._managed) { host.innerHTML = ""; host._managed = true; }
  const have = new Map();
  for (const el of host.children) have.set(el.dataset.k, el);
  const tpl = document.createElement("template"), els = [];
  for (const it of items) {
    const old = have.get(it.k);
    if (old && old._sig === it.sig) { els.push(old); continue; }
    tpl.innerHTML = it.html;
    const n = tpl.content.firstElementChild;
    n.dataset.k = it.k; n._sig = it.sig;
    if (old && old.classList.contains("open")) n.classList.add("open");
    els.push(n);
  }
  let ref = host.firstElementChild;
  for (const el of els) { if (el === ref) ref = ref.nextElementSibling; else host.insertBefore(el, ref); }
  while (ref) { const nx = ref.nextElementSibling; ref.remove(); ref = nx; }
}
function renderMessages(initial) {
  const list = state.messages, host = $("msgList");
  if (!list.length) {
    host._managed = false;
    host.innerHTML = `<div class="state"><div class="logo"><span>M</span></div><h2>${state.room.type === "group" ? esc(groupName()) : esc(nameOf(getP(state.room.peerId)))}</h2><p>Belum ada pesan. Mulai obrolan sekarang.</p></div>`;
    return;
  }
  const near = (a, b) => a && b && a.sender === b.sender && sameDay(a.created_at, b.created_at) && Math.abs(Date.parse(b.created_at) - Date.parse(a.created_at)) < 5 * 60000;
  const items = [];
  let prevDay = "";
  const tail = list.length - 14;
  list.forEach((m, i) => {
    const day = new Date(m.created_at).toDateString();
    if (day !== prevDay) { const h = `<div class="day"><span>${dayLabel(m.created_at)}</span></div>`; items.push({ k: "d" + day, html: h, sig: h }); prevDay = day; }
    const first = !near(list[i - 1], m), last = !near(m, list[i + 1]), stg = !!initial && i >= tail, pr = getP(m.sender);
    const key = `${first}${last}${stg}${state.freshId === m.id}${m.pending ? 1 : 0}|${nameOf(pr)}|${pr.avatar || ""}|${roleOf(pr)}`;
    let c = m._c;   // cache HTML per bubble: hanya dibangun ulang kalau tampilannya memang berubah
    if (!c || c.key !== key) { const html = messageHTML(m, { first, last, stagger: stg, d: i - tail }); c = m._c = { key, html, sig: sigOf(html) }; }
    items.push({ k: "m" + m.id, html: c.html, sig: c.sig });
  });
  patchList(host, items);
}
function commitMessage(m, tempId) {
  const idx = state.messages.findIndex((x) => (tempId && x.id === tempId) || (x.pending && x.sender === m.sender && x.content === m.content && x.type === m.type));
  const exists = state.messages.some((x) => String(x.id) === String(m.id));
  if (exists) { if (idx >= 0) state.messages.splice(idx, 1); return false; }
  if (idx >= 0) state.messages[idx] = m; else state.messages.push(m);
  return true;
}

/* Indikator mengetik di dalam chat */
function renderTypingRow() {
  if (!state.room) return;
  const list = typersOf(state.room.id), host = $("typingRow"), key = list.map((p) => p.id).join(",");
  if (host.dataset.key === key) return;
  host.dataset.key = key;
  const group = state.room.type === "group";
  host.innerHTML = list.map((p) => `<div class="row other typing-row first last">${group ? `<span class="slot">${avatarHTML(p, "sm")}</span>` : ""}
    <article class="bubble typing">${group ? `<div class="who">${nameHTML(p)}${badgesHTML(p)}</div>` : ""}<span class="dots"><i></i><i></i><i></i></span></article></div>`).join("");
  if (state.atBottom) scrollBottom();
}

/* Scroll */
const msgsEl = $("msgs");
function scrollBottom(smooth = true) { msgsEl.scrollTo({ top: msgsEl.scrollHeight + 999, behavior: smooth ? "smooth" : "auto" }); }
function paintToBottom() {
  $("toBottom").classList.toggle("hidden", state.atBottom);
  const n = $("toBottomN"); n.textContent = cap(state.newCount); n.classList.toggle("hidden", !state.newCount);
}
let scrollRaf = 0;
msgsEl.addEventListener("scroll", () => {
  if (scrollRaf) return;
  scrollRaf = requestAnimationFrame(() => {
    scrollRaf = 0;
    const at = msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 90;
    if (at !== state.atBottom || (at && state.newCount)) { state.atBottom = at; if (at) state.newCount = 0; paintToBottom(); }
  });
}, { passive: true });

/* Scroll halus untuk mouse wheel (PC). Trackpad & layar sentuh tetap native. */
function smoothWheel(el) {
  if (!el || el._sw) return; el._sw = true;
  let target = 0, last = 0, raf = 0, on = false;
  const stop = () => { on = false; cancelAnimationFrame(raf); };
  const tick = () => {
    if (!on) return;
    if (Math.abs(el.scrollTop - last) > 2) return stop();   // ada yang menggeser dari luar (drag, keyboard, kode)
    const diff = target - el.scrollTop;
    if (Math.abs(diff) < 0.6) { el.scrollTop = target; return stop(); }
    el.scrollTop += diff * 0.17; last = el.scrollTop;
    raf = requestAnimationFrame(tick);
  };
  el.addEventListener("wheel", (e) => {
    if (e.ctrlKey || e.shiftKey || e.defaultPrevented || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    if (!(e.deltaMode === 1 || Math.abs(e.deltaY) >= 50)) return;   // gerakan halus (trackpad) dibiarkan native
    const max = el.scrollHeight - el.clientHeight; if (max <= 0) return;
    const dy = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY;
    if (!on) { target = el.scrollTop; last = target; }
    if ((dy < 0 && el.scrollTop <= 0 && !on) || (dy > 0 && el.scrollTop >= max - 1 && !on)) return;
    e.preventDefault();
    target = Math.max(0, Math.min(max, target + dy));
    if (!on) { on = true; raf = requestAnimationFrame(tick); }
  }, { passive: false });
  ["pointerdown", "touchstart", "keydown"].forEach((ev) => el.addEventListener(ev, stop, { passive: true }));
}
if (window.matchMedia("(pointer:fine)").matches) { smoothWheel($("views")); smoothWheel(msgsEl); document.querySelectorAll(".dlg-card").forEach(smoothWheel); }
msgsEl.addEventListener("load", (e) => { if (e.target.tagName === "IMG" && state.atBottom) scrollBottom(false); }, true);
$("toBottom").onclick = () => { scrollBottom(); };

/* Interaksi pesan: balas, salin, lompat, gambar */
msgsEl.addEventListener("click", (e) => {
  const row = e.target.closest(".row[data-id]"), act = e.target.closest("[data-act]");
  if (act && row) { act.dataset.act === "reply" ? setReply(row.dataset.id) : copyMsg(row.dataset.id); row.classList.remove("open"); return; }
  const jump = e.target.closest("[data-jump]"); if (jump) return jumpTo(jump.dataset.jump);
  const img = e.target.closest("[data-img]"); if (img) { $("lightboxImg").src = img.dataset.img; $("lightbox").showModal(); return; }
  if (e.target.closest("a")) return;
  const was = row?.classList.contains("open");
  qsa(".row.open", msgsEl).forEach((r) => r.classList.remove("open"));
  if (row && !was && !row.classList.contains("pending")) row.classList.add("open");
});
function jumpTo(id) {
  const el = msgsEl.querySelector(`.row[data-id="${CSS.escape(String(id))}"]`);
  if (!el) return toast("Pesan asli tidak ditemukan");
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash");
  setTimeout(() => el.classList.remove("flash"), 1300);
}
async function copyMsg(id) {
  const m = state.messages.find((x) => String(x.id) === String(id)); if (!m) return;
  try { await navigator.clipboard.writeText(m.content || m.url || ""); toast("Pesan disalin"); } catch { toast("Gagal menyalin"); }
}
function setReply(id) {
  const m = state.messages.find((x) => String(x.id) === String(id));
  if (!m || m.pending) return;
  state.reply = { id: m.id, name: nameOf(getP(m.sender)), text: snippet(m) };
  const bar = $("replyBar");
  bar.innerHTML = `<div class="rb"><b>Membalas ${esc(state.reply.name)}</b><span>${esc(state.reply.text)}</span></div><button type="button" class="round-btn sm" id="replyClose" aria-label="Batal balas">${icon("x")}</button>`;
  bar.classList.remove("hidden");
  $("replyClose").onclick = cancelReply;
  $("msgInput").focus();
}
function cancelReply() { state.reply = null; $("replyBar").classList.add("hidden"); }

/* Geser kanan untuk membalas (HP) */
let sw = null;
msgsEl.addEventListener("touchstart", (e) => {
  const row = e.target.closest(".row[data-id]");
  if (!row || e.touches.length > 1) { sw = null; return; }
  sw = { row, x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, lock: false };
}, { passive: true });
msgsEl.addEventListener("touchmove", (e) => {
  if (!sw) return;
  const dx = e.touches[0].clientX - sw.x, dy = e.touches[0].clientY - sw.y;
  if (!sw.lock) {
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { sw = null; return; }
    if (dx > 14 && dx > Math.abs(dy) * 1.4) sw.lock = true; else return;
  }
  sw.dx = Math.max(0, Math.min(dx, 96));
  sw.row.style.transition = "none"; sw.row.style.transform = `translateX(${sw.dx * 0.7}px)`;
  const ic = sw.row.querySelector(".swipe-ico"), on = sw.dx > 60;
  ic.style.opacity = Math.min(1, sw.dx / 50); ic.style.transform = `scale(${on ? 1.15 : 0.7 + sw.dx / 200})`;
}, { passive: true });
msgsEl.addEventListener("touchend", () => {
  if (!sw) return;
  const { row, dx, lock } = sw;
  row.style.transition = "transform .35s var(--spring)"; row.style.transform = "";
  const ic = row.querySelector(".swipe-ico"); ic.style.opacity = ""; ic.style.transform = "";
  setTimeout(() => (row.style.transition = ""), 380);
  if (lock && dx > 60) setReply(row.dataset.id);
  sw = null;
});

/* ---------- Composer ---------- */
const input = $("msgInput");
function syncSend() { $("sendBtn").classList.toggle("idle", !input.value.trim()); }
input.addEventListener("input", () => {
  syncSend();
  if (!input.value.trim()) { clearTimeout(typingStopT); sendTyping(false); return; }
  const now = Date.now();
  if (now - lastTypingSent > 2500) { sendTyping(true); lastTypingSent = now; }
  clearTimeout(typingStopT); typingStopT = setTimeout(() => sendTyping(false), 3500);
});
input.addEventListener("blur", () => { clearTimeout(typingStopT); sendTyping(false); });
input.addEventListener("focus", () => setTimeout(() => { if (state.atBottom) scrollBottom(false); }, 320));

$("composer").onsubmit = async (e) => {
  e.preventDefault();
  const content = input.value.trim();
  if (!content || !state.room) return;
  if (cannotWrite()) return toast("Kamu tidak bisa mengirim pesan di grup ini");
  const uid = state.user.id, tempId = "tmp-" + Date.now();
  const payload = { sender: uid, recipient: null, content, type: "text", room_id: state.room.id };
  if (state.reply) payload.reply_to = String(state.reply.id);
  state.messages.push({ ...payload, id: tempId, created_at: new Date().toISOString(), pending: true });
  state.freshId = tempId;
  input.value = ""; syncSend(); clearTimeout(typingStopT); sendTyping(false); cancelReply();
  $("sendBtn").classList.remove("fly"); void $("sendBtn").offsetWidth; $("sendBtn").classList.add("fly");
  renderMessages(); scrollBottom();

  let res = await db.from("messages").insert(payload).select().single();
  if (res.error && payload.reply_to && /reply_to/i.test(res.error.message || "")) {
    delete payload.reply_to;
    toast("Fitur balas butuh kolom reply_to — jalankan supabase/setup.sql");
    res = await db.from("messages").insert(payload).select().single();
  }
  if (res.error) {
    state.messages = state.messages.filter((x) => x.id !== tempId);
    renderMessages(); input.value = content; syncSend();
    return toast("Pesan gagal dikirim: " + res.error.message);
  }
  state.freshId = null;
  if (commitMessage(res.data, tempId)) renderMessages();
  else { renderMessages(); }
  state.last[state.room.id] = res.data; renderMessagesView();
};

/* Emoji */
const EMOJIS = "😀 😂 🥹 😍 🥰 😘 😎 🤩 😭 😅 🤣 😉 😊 🙏 👍 👏 🔥 ✨ 💙 💜 🤍 💯 🎉 🙌 😴 🤔 😤 🥳 😇 🤝 👀 🚀 ☕ 🌙 🌸 ⭐ 🍕 🎶 😢 😡 🤗 🙈 💪 👋 ✌️ 🤞 💫".split(" ");
$("emojiPanel").innerHTML = EMOJIS.map((e) => `<button type="button">${e}</button>`).join("");
$("emojiBtn").onclick = () => { $("emojiPanel").classList.toggle("hidden"); $("emojiBtn").classList.toggle("on"); };
$("emojiPanel").onclick = (e) => {
  const b = e.target.closest("button"); if (!b) return;
  const s = input.selectionStart ?? input.value.length, t = input.selectionEnd ?? s;
  input.value = input.value.slice(0, s) + b.textContent + input.value.slice(t);
  input.focus(); input.setSelectionRange(s + b.textContent.length, s + b.textContent.length); input.dispatchEvent(new Event("input"));
};

/* Kirim gambar / file */
async function uploadAndSend(file) {
  if (!file || !state.room) return;
  if (cannotWrite()) return toast("Kamu tidak bisa mengirim pesan di grup ini");
  if (file.size > 25 * 1024 * 1024) return toast("Ukuran file maksimal 25 MB");
  toast("Mengunggah " + file.name + "…");
  const path = `${state.user.id}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  const up = await db.storage.from("chat-files").upload(path, file);
  if (up.error) return toast(uploadErrMsg(up.error));
  const { data: pub } = db.storage.from("chat-files").getPublicUrl(path);
  const payload = { sender: state.user.id, recipient: null, content: file.name, url: pub.publicUrl, name: file.name, type: "file", room_id: state.room.id };
  const { data, error } = await db.from("messages").insert(payload).select().single();
  if (error) return toast(error.message);
  if (commitMessage(data)) { state.freshId = data.id; renderMessages(); scrollBottom(); state.freshId = null; }
  state.last[state.room.id] = data; renderMessagesView();
  toast("Terkirim");
}
$("imageInput").onchange = (e) => { uploadAndSend(e.target.files[0]); e.target.value = ""; };
$("fileInput").onchange = (e) => { uploadAndSend(e.target.files[0]); e.target.value = ""; };

/* ---------- Info ruang: lihat modul v2 di bawah ---------- */
$("roomInfo").onclick = showInfo;
$("roomWho").onclick = showInfo;

/* ==========================================================
   KONTAK, STORY, PROFIL
   ========================================================== */
function renderContacts() {
  const q = $("contactSearch").value.trim().toLowerCase();
  const list = [...state.people.values()].filter((p) => p.id !== state.user.id && (!q || nameOf(p).toLowerCase().includes(q) || (p.username || "").toLowerCase().includes(q)))
    .sort((a, b) => (isOwner(b) - isOwner(a)) || nameOf(a).localeCompare(nameOf(b)));
  $("contactsList").innerHTML = list.length ? list.map((p, i) => `<div class="person" style="animation-delay:${i * 40}ms">${avatarHTML(p, "lg", true)}<div class="meta" data-prof="${esc(p.id)}" style="cursor:pointer"><div class="top">${nameHTML(p)}${badgesHTML(p)}</div><small>@${esc(p.username || "")}</small></div><button class="btn primary sm" data-open="${p.id}">Chat</button></div>`).join("")
    : `<div class="empty-box">${q ? "Tidak ada yang cocok." : "Belum ada pengguna lain."}</div>`;
}
$("contactSearch").oninput = renderContacts;
$("contactsList").onclick = (e) => { const b = e.target.closest("[data-open]"); if (b) openDM(b.dataset.open); };

async function openDM(id) {
  const other = state.people.get(id); if (!other) return;
  let d = state.dms.find((x) => x.peerId === id);
  if (!d) {
    const { data: r, error } = await db.from("rooms").insert({ type: "direct" }).select().single();
    if (error) return toast("Gagal buat chat: " + error.message);
    const ins = await db.from("room_members").insert([{ room_id: r.id, user_id: state.user.id }, { room_id: r.id, user_id: id }]);
    if (ins.error) return toast("Gagal menambahkan anggota: " + ins.error.message);
    d = { id: r.id, peerId: id }; state.dms.push(d);
  }
  openRoom({ id: d.id, type: "direct", peerId: id });
}

const STORY_BG = [["#dfe8ff", "#f1e4ff"], ["#ffe3ef", "#fff0e0"], ["#d9f6ff", "#e6e8ff"], ["#e2fbe9", "#d9f1ff"], ["#fff1cf", "#ffe0ec"]];
async function loadStories() {
  const host = $("storiesList");
  const { data, error } = await db.from("stories").select("*").order("created_at", { ascending: false }).limit(60);
  if (error) { host.innerHTML = `<div class="empty-box">${esc(error.message)}</div>`; return; }
  const live = (data || []).filter((s) => Date.now() - Date.parse(s.created_at) < 86400000);
  await ensureProfiles(live.map((s) => s.user_id));
  host.innerHTML = live.length ? live.map((s, i) => {
    const p = getP(s.user_id), [c1, c2] = STORY_BG[hash(s.id || i) % STORY_BG.length], left = Math.max(1, Math.ceil(24 - (Date.now() - Date.parse(s.created_at)) / 3600000));
    return `<div class="story-card" style="--s1:${c1};--s2:${c2};animation-delay:${i * 50}ms"><div class="story-top">${avatarHTML(p, "sm", true)}<div class="who">${nameHTML(p)}${isOwner(p) ? VERIFIED : ""}</div></div><p>${linkify(esc(s.caption || "Story"))}</p><small>${hhmm(s.created_at)} · ${left} jam lagi</small></div>`;
  }).join("") : `<div class="empty-box">Belum ada story. Jadi yang pertama!</div>`;
}
$("addStoryBtn").onclick = () => openDialog("Buat story", '<label>Ceritamu</label><textarea id="storyText" placeholder="Apa yang ingin kamu bagikan?"></textarea>', async () => {
  const caption = $("storyText").value.trim();
  if (!caption) return toast("Story masih kosong");
  const { error } = await db.from("stories").insert({ user_id: state.user.id, kind: "text", caption, url: null });
  if (error) toast(error.message); else { toast("Story berhasil dibuat"); loadStories(); }
}, { okText: "Bagikan" });

$("addContactBtn").onclick = () => openDialog("Cari pengguna", '<label>Username teman</label><input id="findUser" placeholder="contoh: temanmu" autocapitalize="none">', async () => {
  const username = $("findUser").value.trim().toLowerCase();
  const p = [...state.people.values()].find((x) => (x.username || "").toLowerCase() === username);
  if (!p) return toast("Username tidak ditemukan");
  const { error } = await db.from("contacts").upsert({ user_id: state.user.id, contact_id: p.id }, { onConflict: "user_id,contact_id" });
  toast(error ? error.message : "Kontak ditambahkan");
  renderContacts();
}, { okText: "Tambah" });

function renderProfile() {
  const p = state.me; if (!p) return;
  const card = $("profileCard");
  card.className = "profile-card glass" + (isOwner(p) ? " owner" : "");
  card.innerHTML = `<div class="profile-banner ${p.banner_url ? "has-media" : ""}">${mediaHTML(p.banner_url, p.banner_type)}</div><div class="profile-av">${auraFor(p)}${avatarHTML(p, "xl")}</div>
    <h2>${nameHTML(p)}${badgesHTML(p)}</h2><p class="handle">@${esc(p.username)}</p><p class="bio">${esc(p.bio || "Belum ada bio.")}</p>
    <div class="profile-actions"><button class="btn primary shine" id="editProfile">${icon("edit")}Edit profil</button><button class="btn ghost" id="logout2">${icon("logout")}Keluar</button></div>`;
  $("editProfile").onclick = editProfile; $("logout2").onclick = logout;
  card.insertAdjacentHTML("beforeend", `<p class="ver-line">Muui Chat v${APP_VERSION}</p>`);
}
async function logout() { await db.auth.signOut(); location.reload(); }
$("logoutBtn").onclick = logout;

/* ---------- Dialog ---------- */
function openDialog(title, html, onOk, opt = {}) {
  const dlg = $("simpleDialog"), btn = $("dialogConfirm");
  $("dialogTitle").textContent = title; $("dialogBody").innerHTML = html; $("dialogBody").onclick = null;
  dlg.dataset.kind = opt.kind || "";
  dlg.classList.toggle("full", !!opt.full);
  dlg.querySelector(".dlg-card").className = "dlg-card glass " + (opt.cls || "");
  btn.textContent = opt.okText || "Simpan"; btn.disabled = false;
  $("dialogActions").classList.toggle("hidden", !!opt.hideActions);
  btn.onclick = async (e) => {
    e.preventDefault();
    btn.disabled = true;
    try { if (onOk && (await onOk()) === false) { btn.disabled = false; return; } }
    catch (err) { toast(err.message || "Terjadi kesalahan"); btn.disabled = false; return; }
    dlg.close();
  };
  if (!dlg.open) dlg.showModal();
  if (opt.onOpen) opt.onOpen();
}
$("lightbox").addEventListener("click", (e) => { if (e.target.id === "lightbox" || e.target.id === "lightboxImg") $("lightbox").close(); });

/* ---------- Viewport (keyboard HP) ---------- */
function fitViewport() {
  const vv = window.visualViewport;
  document.documentElement.style.setProperty("--app-h", (vv ? vv.height : innerHeight) + "px");
  if (vv && isMobile()) window.scrollTo(0, 0);
  if (state.atBottom && state.room) scrollBottom(false);
}
if (window.visualViewport) { visualViewport.addEventListener("resize", fitViewport); visualViewport.addEventListener("scroll", () => window.scrollTo(0, 0)); }
window.addEventListener("resize", fitViewport); fitViewport();

/* ==========================================================
   v2 — NAMA ASLI, PROFIL LENGKAP, BANNER 16:9, MODERASI GRUP
   ========================================================== */
const MB = 1024 * 1024;
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const groupName = () => state.group.name || GROUP_NAME;
const groupPhoto = () => state.group.photo_url || GROUP_PHOTO;

/* ---------- Data grup & pembatasan (mute / banned / kick) ---------- */
function applyGroup(r) {
  state.group = { ...state.group, name: r.name || GROUP_NAME, photo_url: r.photo_url || null, banner_url: r.banner_url || null, banner_type: r.banner_type || null, description: r.description || "" };
}
async function loadGroup() {
  const { data, error } = await db.from("rooms").select("*").eq("id", GROUP_ID).maybeSingle();
  if (error) return console.warn(error.message);
  if (data) applyGroup(data);
}
async function loadRestrictions() {
  const { data, error } = await db.from("group_restrictions").select("*");
  if (error) return console.warn("group_restrictions:", error.message);
  state.restr = new Map((data || []).map((r) => [r.user_id, r]));
}
const activeRestr = (id) => {
  const r = state.restr.get(id);
  if (!r || (r.until && Date.parse(r.until) <= Date.now())) return null;
  return r;
};
const myBlock = () => activeRestr(state.user?.id);
const cannotWrite = () => state.room?.id === GROUP_ID && !!myBlock();
const cannotRead = () => { const r = myBlock(); return !!r && (r.kind === "ban" || r.kind === "kick"); };
const untilText = (r) => (r.until ? "sampai " + new Date(r.until).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "tanpa batas waktu");
const restrToast = (r) => (r.kind === "mute" ? `Kamu di-mute ${untilText(r)}` : r.kind === "ban" ? "Kamu di-banned dari grup" : "Kamu dikeluarkan dari grup");

/* Owner boleh memoderasi siapa saja (selain dirinya). Admin hanya member biasa. */
function canMod(target) {
  if (!target || !state.me || target.id === state.user.id || isOwner(target)) return false;
  if (isOwner(state.me)) return true;
  return roleOf(state.me) === "admin" && roleOf(target) === "member";
}

/* Bar di atas kolom ketik saat kena mute / banned / kick */
let blockT;
function paintBlock() {
  clearTimeout(blockT);
  const bar = $("blockBar"), comp = $("composer"), r = state.room?.id === GROUP_ID ? myBlock() : null;
  if (!r) { bar.classList.add("hidden"); comp.classList.remove("hidden"); return; }
  const msg = r.kind === "mute" ? `Kamu di-mute ${untilText(r)}. Kamu masih bisa membaca pesan.` : r.kind === "ban" ? "Kamu di-banned dari grup ini." : "Kamu dikeluarkan dari grup ini.";
  bar.innerHTML = `${icon(r.kind === "mute" ? "mute" : "ban")}<span>${esc(msg)}</span>${r.kind === "kick" ? '<button type="button" class="btn primary sm" id="rejoinBtn">Gabung lagi</button>' : ""}`;
  bar.classList.remove("hidden"); comp.classList.add("hidden");
  $("emojiPanel").classList.add("hidden"); cancelReply();
  const rj = $("rejoinBtn"); if (rj) rj.onclick = rejoinGroup;
  if (r.until) {
    const ms = Date.parse(r.until) - Date.now();
    if (ms > 0 && ms < 2 ** 31 - 1) blockT = setTimeout(() => { paintBlock(); toast("Mute kamu sudah berakhir"); }, ms + 300);
  }
}
async function rejoinGroup() {
  const { error } = await db.from("group_restrictions").delete().eq("user_id", state.user.id).eq("kind", "kick");
  if (error) return toast("Gagal bergabung: " + error.message);
  state.restr.delete(state.user.id);
  paintBlock(); await loadMessages(); toast("Kamu kembali ke grup");
}

/* ---------- Realtime: profil, grup, pembatasan ---------- */
function subscribeMeta() {
  if (state.metaChan) db.removeChannel(state.metaChan);
  state.metaChan = db.channel("muui-meta-" + state.user.id)
    .on("postgres_changes", { event: "*", schema: "public", table: "group_restrictions" }, onRestrChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, (p) => { if (p.eventType !== "DELETE") applyProfile(p.new); })
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "rooms", filter: "id=eq." + GROUP_ID }, (p) => { applyGroup(p.new); paintGroup(); })
    .subscribe();
}
function applyProfile(p) {
  if (!p?.id) return;
  state.missing.delete(p.id);
  const prev = state.people.get(p.id) || {};
  const changed = Object.keys(p).some((k) => k !== "last_seen" && prev[k] !== p[k]);
  const merged = { ...prev, ...p };
  state.people.set(p.id, merged);
  if (p.id === state.user.id) { state.me = merged; if (changed) renderProfile(); }
  if (changed) schedulePaint();
}
let paintT;
function schedulePaint() {
  clearTimeout(paintT);
  paintT = setTimeout(() => {
    renderMessagesView();
    if (state.room) { paintRoomHead(); paintRoomSub(); if (state.messages.length) renderMessages(); }
    if (state.view === "contacts") renderContacts();
  }, 250);
}
function paintGroup() {
  renderMessagesView();
  if (state.room?.id === GROUP_ID) { paintRoomHead(); paintRoomSub(); }
  const d = $("simpleDialog"); if (d.open && d.dataset.kind === "group-info") showInfo();
}
function onRestrChange(p) {
  const row = p.eventType === "DELETE" ? p.old : p.new, id = row?.user_id;
  if (!id) return;
  const mineNow = id === state.user.id, before = mineNow ? cannotRead() : false;
  if (p.eventType === "DELETE") state.restr.delete(id); else state.restr.set(id, p.new);
  if (mineNow) {
    if (state.room?.id === GROUP_ID && (cannotRead() || before)) loadMessages();
    paintBlock();
    if (p.eventType !== "DELETE") toast(restrToast(p.new));
  }
  const d = $("simpleDialog"); if (d.open && d.dataset.kind === "group-info") showInfo();
}

/* ---------- Foto & banner: pilih, atur posisi, potong, unggah ---------- */
async function cropImage(img, ratio, maxW, fx = 0.5, fy = 0.5) {
  if (img.decode) { try { await img.decode(); } catch {} }
  const w = img.naturalWidth, h = img.naturalHeight;
  let sw = w, sh = w / ratio;
  if (sh > h) { sh = h; sw = h * ratio; }
  const sx = (w - sw) * fx, sy = (h - sh) * fy;
  const ow = Math.min(maxW, Math.round(sw)), oh = Math.round(ow / ratio);
  const c = document.createElement("canvas"); c.width = ow; c.height = oh;
  c.getContext("2d").drawImage(img, sx, sy, sw, sh, 0, 0, ow, oh);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Gagal memproses gambar"))), "image/jpeg", 0.88));
}
function pickerHTML(kind, url, type) {
  const has = url ? "has-media" : "";
  if (kind === "banner") {
    return `<div class="pk banner169 ${has}" data-pk-kind="banner"><div class="pk-media">${mediaHTML(url, type)}</div>
      <span class="pk-ph">${icon("image")}Banner 16:9</span><span class="pk-hint">Geser untuk atur posisi</span>
      <div class="pk-btns"><button type="button" class="pk-btn" data-pk="pick">${icon("camera")}Ganti</button><button type="button" class="pk-btn" data-pk="rm" aria-label="Hapus banner">${icon("x")}</button></div>
      <input type="file" accept="image/*,video/*" hidden></div>`;
  }
  return `<div class="pk-avwrap" data-pk-kind="avatar"><div class="pk pk-av ${has}"><div class="pk-media">${mediaHTML(url)}</div>
      <span class="pk-ph">${icon("user")}</span><span class="pk-hint">Geser</span></div>
      <div class="pk-av-btns"><button type="button" class="btn ghost sm" data-pk="pick">${icon("camera")}Ganti foto</button><button type="button" class="btn ghost sm" data-pk="rm">Hapus</button></div>
      <input type="file" accept="image/*" hidden></div>`;
}
function wirePicker(kind) {
  const root = document.querySelector(`#dialogBody [data-pk-kind="${kind}"]`);
  const box = root.classList.contains("pk") ? root : root.querySelector(".pk");
  const media = box.querySelector(".pk-media"), input = root.querySelector('input[type="file"]');
  const ctl = { file: null, video: false, fx: 0.5, fy: 0.5, removed: false, img: null };
  root.addEventListener("click", (e) => {
    const b = e.target.closest("[data-pk]"); if (!b) return;
    if (b.dataset.pk === "pick") return input.click();
    Object.assign(ctl, { file: null, img: null, video: false, removed: true });
    media.innerHTML = ""; box.classList.remove("has-media", "can-drag");
  });
  input.addEventListener("change", () => {
    const f = input.files[0]; input.value = ""; if (!f) return;
    if (f.type.startsWith("video/")) {
      if (kind !== "banner") return toast("Foto profil harus berupa gambar");
      if (f.size > 20 * MB) return toast("Video banner maksimal 20 MB");
      Object.assign(ctl, { file: f, video: true, removed: false, img: null });
      media.innerHTML = `<video src="${URL.createObjectURL(f)}" autoplay muted loop playsinline></video>`;
      box.classList.add("has-media"); box.classList.remove("can-drag");
      return;
    }
    if (!f.type.startsWith("image/")) return toast("Pilih foto atau video");
    if (f.size > 25 * MB) return toast("Ukuran file maksimal 25 MB");
    const img = new Image(); img.alt = ""; img.draggable = false;
    img.onerror = () => { toast("Format gambar ini tidak didukung"); };
    img.onload = () => {
      Object.assign(ctl, { file: f, video: false, removed: false, img, fx: 0.5, fy: 0.5 });
      img.style.objectPosition = "50% 50%";
      media.innerHTML = ""; media.appendChild(img);
      box.classList.add("has-media", "can-drag");
    };
    img.src = URL.createObjectURL(f);
  });
  let drag = null;
  box.addEventListener("pointerdown", (e) => {
    if (!ctl.img || !box.classList.contains("can-drag") || e.target.closest("[data-pk]")) return;
    drag = { x: e.clientX, y: e.clientY, fx: ctl.fx, fy: ctl.fy };
    try { box.setPointerCapture(e.pointerId); } catch {}
  });
  box.addEventListener("pointermove", (e) => {
    if (!drag || !ctl.img) return;
    const bw = box.clientWidth, bh = box.clientHeight, sc = Math.max(bw / ctl.img.naturalWidth, bh / ctl.img.naturalHeight);
    const ox = ctl.img.naturalWidth * sc - bw, oy = ctl.img.naturalHeight * sc - bh;
    if (ox > 1) ctl.fx = clamp(drag.fx - (e.clientX - drag.x) / ox, 0, 1);
    if (oy > 1) ctl.fy = clamp(drag.fy - (e.clientY - drag.y) / oy, 0, 1);
    ctl.img.style.objectPosition = `${ctl.fx * 100}% ${ctl.fy * 100}%`;
  });
  const end = () => { drag = null; };
  box.addEventListener("pointerup", end); box.addEventListener("pointercancel", end);
  return ctl;
}
async function preparePicked(ctl, kind) {
  if (!ctl.file) return null;
  if (ctl.video) {
    const ext = (ctl.file.name.split(".").pop() || "mp4").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
    return { blob: ctl.file, type: "video", ext, contentType: ctl.file.type || "video/mp4" };
  }
  const blob = await cropImage(ctl.img, kind === "banner" ? 16 / 9 : 1, kind === "banner" ? 1280 : 512, ctl.fx, ctl.fy);
  return { blob, type: "image", ext: "jpg", contentType: "image/jpeg" };
}
async function uploadMedia(item, prefix) {
  const path = `${state.user.id}/${prefix}-${Date.now()}.${item.ext}`;
  const up = await db.storage.from("chat-files").upload(path, item.blob, { contentType: item.contentType });
  if (up.error) throw new Error(uploadErrMsg(up.error));
  return db.storage.from("chat-files").getPublicUrl(path).data.publicUrl;
}
function uploadErrMsg(e) {
  const m = e?.message || "";
  if (/bucket/i.test(m) && /not found/i.test(m)) return "Bucket chat-files belum ada. Jalankan supabase/update-v3.sql di Supabase.";
  if (/row-level security|policy|unauthori[sz]ed|forbidden|403/i.test(m + " " + (e?.statusCode || ""))) return "Upload ditolak. Jalankan supabase/update-v3.sql di Supabase (izin Storage).";
  if (/payload too large|size|413/i.test(m + " " + (e?.statusCode || ""))) return "File terlalu besar untuk Storage Supabase kamu.";
  return "Upload gagal: " + m;
}
const needsSql = (m) => /banner_|photo_url|description|group_restrictions|column|schema cache|does not exist/i.test(m || "");

/* ---------- Edit profil sendiri ---------- */
function editProfile() {
  const me = state.me, owner = isOwner(me);
  const avUrl = me.avatar && /^https?:\/\//.test(me.avatar) ? me.avatar : "";
  let av, bn;
  openDialog("Edit profil",
    `<label>Banner (16:9, foto atau video)</label>${pickerHTML("banner", me.banner_url, me.banner_type)}
     <label>Foto profil</label>${pickerHTML("avatar", avUrl)}
     ${owner ? "" : `<label>Nama tampilan</label><input id="editName" value="${esc(me.display_name || me.username)}" maxlength="30">`}
     <label>Bio</label><textarea id="editBio" maxlength="160">${esc(me.bio || "")}</textarea>`,
    async () => {
      const display_name = owner ? "Muui" : ($("editName").value.trim() || me.username), bio = $("editBio").value.trim();
      const patch = { display_name, bio };
      toast("Menyimpan profil…");
      const a = await preparePicked(av, "avatar");
      if (a) patch.avatar = await uploadMedia(a, "avatar"); else if (av.removed) patch.avatar = null;
      const b = await preparePicked(bn, "banner");
      if (b) { patch.banner_url = await uploadMedia(b, "banner"); patch.banner_type = b.type; }
      else if (bn.removed) { patch.banner_url = null; patch.banner_type = null; }
      const { data, error } = await db.from("profiles").update(patch).eq("id", state.user.id).select().maybeSingle();
      if (error) { toast(needsSql(error.message) ? "Jalankan supabase/update-v2.sql dulu (kolom banner belum ada)" : error.message); return false; }
      state.me = { ...state.me, ...patch, ...(data || {}) }; state.people.set(state.user.id, state.me);
      renderProfile(); schedulePaint(); toast("Profil diperbarui");
    },
    { okText: "Simpan", onOpen: () => { bn = wirePicker("banner"); av = wirePicker("avatar"); } });
}

/* ---------- Edit profil grup (Owner & Admin) ---------- */
function editGroup() {
  if (!isStaff(state.me)) return toast("Hanya Owner dan Admin yang bisa mengubah profil grup");
  const g = state.group;
  let av, bn;
  openDialog("Edit profil grup",
    `<label>Banner grup (16:9, foto atau video)</label>${pickerHTML("banner", g.banner_url, g.banner_type)}
     <label>Foto grup</label>${pickerHTML("avatar", groupPhoto())}
     <label>Nama grup</label><input id="egName" value="${esc(groupName())}" maxlength="40">
     <label>Deskripsi</label><textarea id="egDesc" maxlength="200" placeholder="Tentang grup ini">${esc(g.description || "")}</textarea>`,
    async () => {
      const name = $("egName").value.trim();
      if (!name) { toast("Nama grup tidak boleh kosong"); return false; }
      const patch = { name, description: $("egDesc").value.trim() };
      toast("Menyimpan profil grup…");
      const a = await preparePicked(av, "avatar");
      if (a) patch.photo_url = await uploadMedia(a, "group"); else if (av.removed) patch.photo_url = null;
      const b = await preparePicked(bn, "banner");
      if (b) { patch.banner_url = await uploadMedia(b, "group-banner"); patch.banner_type = b.type; }
      else if (bn.removed) { patch.banner_url = null; patch.banner_type = null; }
      const { data, error } = await db.from("rooms").update(patch).eq("id", GROUP_ID).select();
      if (error) { toast(needsSql(error.message) ? "Jalankan supabase/update-v2.sql dulu" : error.message); return false; }
      if (!data?.length) { toast("Tidak punya izin. Pastikan supabase/update-v2.sql sudah dijalankan."); return false; }
      applyGroup(data[0]); paintGroup(); toast("Profil grup diperbarui");
    },
    { okText: "Simpan", onOpen: () => { bn = wirePicker("banner"); av = wirePicker("avatar"); } });
}

/* ---------- Info grup (daftar anggota bisa diketuk) ---------- */
function showInfo() {
  if (!state.room) return;
  if (state.room.type !== "group") return viewProfile(state.room.peerId);
  const g = state.group, r = rt.get(GROUP_ID), online = r?.online || new Set(), staff = isStaff(state.me);
  const ORDER = ["owner", "admin", "member"];
  const list = [...state.people.values()]
    .filter((p) => { const a = activeRestr(p.id); return !a || a.kind === "mute" || (a.kind === "ban" && staff); })
    .sort((a, b) => (ORDER.indexOf(roleOf(a)) - ORDER.indexOf(roleOf(b))) || (online.has(b.id) - online.has(a.id)) || nameOf(a).localeCompare(nameOf(b)));
  const rows = list.map((p) => {
    const a = activeRestr(p.id);
    return `<div class="member-row" data-prof="${esc(p.id)}">${avatarHTML(p)}<div class="meta"><div class="top">${nameHTML(p)}${badgesHTML(p)}</div><small>@${esc(p.username || "")}</small></div>
      ${a && staff ? `<span class="chip">${icon(a.kind === "mute" ? "mute" : "ban")}${a.kind === "mute" ? "Mute" : "Banned"}</span>` : ""}${online.has(p.id) ? '<i class="on-dot" title="Online"></i>' : ""}</div>`;
  }).join("");
  openDialog("Info grup", `<div class="pv">
      <div class="banner169 ${g.banner_url ? "has-media" : ""}">${mediaHTML(g.banner_url, g.banner_type)}</div>
      <div class="pv-body">
        <div class="pv-av"><button type="button" class="pv-avbtn" data-zoom="${esc(groupPhoto())}"><span class="av xl photo"><img src="${esc(groupPhoto())}" alt=""></span></button></div>
        <h4 class="pv-name">${twoTone(groupName())}</h4>
        <span class="muted">Grup komunitas · ${list.length} anggota</span>
        ${g.description ? `<p class="bio">${esc(g.description)}</p>` : ""}
        ${staff ? `<div class="pv-actions"><button type="button" class="btn primary sm shine" data-gi="edit">${icon("edit")}Edit profil grup</button></div>` : ""}
        <div class="sec-mini">Anggota</div>
        <div class="member-list">${rows}</div>
      </div></div>`, null,
    {
      hideActions: true, cls: "pv-mode", kind: "group-info", full: true,
      onOpen: () => {
        $("dialogBody").onclick = (e) => {
          const z = e.target.closest("[data-zoom]"); if (z) { $("lightboxImg").src = z.dataset.zoom; $("lightbox").showModal(); return; }
          if (e.target.closest('[data-gi="edit"]')) editGroup();
        };
      },
    });
}

/* ---------- Profil orang lain / siapa saja (ketuk foto) ---------- */
async function viewProfile(id, opt = {}) {
  if (!id) return;
  /* Akun Owner: animasi intro langsung jalan saat diketuk (menutupi waktu memuat profil) */
  const known = state.people.get(id);
  let fx = known && isOwner(known) && window.OwnerFX ? OwnerFX.play({ name: nameOf(known) }) : null;
  try {
    const { data } = await db.from("profiles").select("*").eq("id", id).maybeSingle();
    if (data) { state.missing.delete(id); state.people.set(id, { ...(state.people.get(id) || {}), ...data }); }
    paintProfileDialog(id, opt);
    if (!fx && window.OwnerFX && isOwner(getP(id))) fx = OwnerFX.play({ name: nameOf(getP(id)) });
  } finally {
    if (fx) { fx.promote(); fx.ready(); }   // naikkan di atas dialog profil, lalu lanjut ke ledakan & reveal
  }
}
function paintProfileDialog(id, opt = {}) {
  const p = getP(id), me = id === state.user.id, r = activeRestr(id), mod = canMod(p), staff = isStaff(state.me);
  const avUrl = p.avatar && /^https?:\/\//.test(p.avatar) ? p.avatar : "";
  const av = avatarHTML(p, "xl");
  const chip = staff && r ? `<div class="pv-state"><span class="chip">${icon(r.kind === "mute" ? "mute" : "ban")}${r.kind === "mute" ? "Di-mute " + untilText(r) : r.kind === "ban" ? "Di-banned dari grup" : "Dikeluarkan dari grup"}</span></div>` : "";
  let modHTML = "";
  if (mod) {
    modHTML = `<div class="mod"><div class="mod-title">${icon("shield")}Moderasi grup</div>${r
      ? `<div class="mod-btns"><button type="button" class="mbtn wide" data-pv="unrestrict">${icon("check")}${r.kind === "mute" ? "Buka mute" : r.kind === "ban" ? "Buka banned" : "Izinkan kembali"}</button></div>`
      : `<div class="mod-btns">
          <button type="button" class="mbtn" data-pv="mute">${icon("mute")}Mute</button>
          <button type="button" class="mbtn danger" data-pv="kick">${icon("logout")}Kick</button>
          <button type="button" class="mbtn danger" data-pv="ban">${icon("ban")}Banned</button></div>
         <div class="mute-opts hidden" id="muteOpts">
          <button type="button" data-pv="mutefor" data-min="10">10 menit</button><button type="button" data-pv="mutefor" data-min="60">1 jam</button>
          <button type="button" data-pv="mutefor" data-min="1440">1 hari</button><button type="button" data-pv="mutefor" data-min="0">Permanen</button></div>`}
      ${isOwner(state.me) ? `<div class="mod-role"><button type="button" class="mbtn wide" data-pv="role">${icon("shield")}${roleOf(p) === "admin" ? "Copot Admin" : "Jadikan Admin"}</button></div>` : ""}</div>`;
  }
  const isOnline = me || !!rt.get(GROUP_ID)?.online?.has(id);
  const joined = p.created_at ? new Date(p.created_at).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }) : "";
  const facts = `<div class="pv-facts"><div><small>Status</small><b>${isOnline ? '<i class="on-dot"></i>Online' : p.last_seen ? esc(agoText(p.last_seen)) : "Offline"}</b></div><div><small>Role</small><b>${{ owner: "Owner", admin: "Admin", member: "Member" }[roleOf(p)]}</b></div>${joined ? `<div><small>Bergabung</small><b>${joined}</b></div>` : ""}</div>`;
  const canChat = !me && !(state.room?.type === "direct" && state.room.peerId === id) && state.people.has(id);
  openDialog("Profil", `<div class="pv">
      ${opt.back ? `<button type="button" class="dlg-back round-btn sm" id="pvBack" aria-label="Kembali">${icon("back")}</button>` : ""}
      <div class="banner169 ${isOwner(p) ? "owner" : ""} ${p.banner_url ? "has-media" : ""}">${mediaHTML(p.banner_url, p.banner_type)}</div>
      <div class="pv-body">
        <div class="pv-av">${auraFor(p)}${avUrl ? `<button type="button" class="pv-avbtn" data-zoom="${esc(avUrl)}">${av}</button>` : av}</div>
        <h4 class="pv-name">${nameHTML(p)}${badgesHTML(p)}</h4>
        <p class="handle">@${esc(p.username || "")}</p>
        <p class="bio">${esc(p.bio || "Belum ada bio.")}</p>
        ${facts}
        ${chip}
        <div class="pv-actions">${canChat ? `<button type="button" class="btn primary shine" data-pv="chat">${icon("chat")}Kirim pesan</button>` : ""}${me ? `<button type="button" class="btn primary" data-pv="edit">${icon("edit")}Edit profil</button>` : ""}</div>
        ${modHTML}
        <div id="pvExtra" data-id="${esc(id)}"></div>
      </div></div>`, null,
    {
      hideActions: true, cls: "pv-mode", kind: "profile", full: true,
      onOpen: () => {
        loadProfileExtras(id);
        $("dialogBody").onclick = async (e) => {
          const z = e.target.closest("[data-zoom]"); if (z) { $("lightboxImg").src = z.dataset.zoom; $("lightbox").showModal(); return; }
          if (e.target.closest("#pvBack")) return showInfo();
          const b = e.target.closest("[data-pv]"); if (!b) return;
          const act = b.dataset.pv;
          if (act === "chat") { $("simpleDialog").close(); return openDM(id); }
          if (act === "edit") return editProfile();
          if (act === "mute") return $("muteOpts").classList.toggle("hidden");
          if (act === "mutefor") return doMod("mute", p, opt, +b.dataset.min);
          if (act === "kick" || act === "ban") {
            if (!b.dataset.arm) {
              const old = b.innerHTML; b.dataset.arm = "1"; b.classList.add("arm"); b.textContent = "Ketuk lagi";
              setTimeout(() => { if (b.isConnected) { delete b.dataset.arm; b.classList.remove("arm"); b.innerHTML = old; } }, 3500);
              return;
            }
            return doMod(act, p, opt);
          }
          if (act === "unrestrict") return undoMod(p, opt);
          if (act === "role") return toggleAdmin(p, opt);
        };
      },
    });
}

/* ---------- Aksi moderasi ---------- */
async function doMod(kind, target, opt, minutes = 0) {
  if (!canMod(target)) return toast("Kamu tidak punya izin");
  const until = kind === "mute" && minutes ? new Date(Date.now() + minutes * 60000).toISOString() : null;
  const row = { user_id: target.id, room_id: GROUP_ID, kind, until, created_by: state.user.id, created_at: new Date().toISOString() };
  const { error } = await db.from("group_restrictions").upsert(row, { onConflict: "user_id" });
  if (error) return toast(needsSql(error.message) ? "Jalankan supabase/update-v2.sql dulu" : "Gagal: " + error.message);
  state.restr.set(target.id, row);
  const nm = nameOf(target);
  toast(kind === "mute" ? `${nm} di-mute ${untilText(row)}` : kind === "ban" ? `${nm} di-banned dari grup` : `${nm} dikeluarkan dari grup`);
  paintProfileDialog(target.id, opt);
}
async function undoMod(target, opt) {
  if (!canMod(target)) return toast("Kamu tidak punya izin");
  const { data, error } = await db.from("group_restrictions").delete().eq("user_id", target.id).select();
  if (error) return toast("Gagal: " + error.message);
  if (!data?.length) return toast("Tidak ada yang diubah. Pastikan update-v2.sql sudah dijalankan.");
  state.restr.delete(target.id);
  toast(`${nameOf(target)} dipulihkan`);
  paintProfileDialog(target.id, opt);
}
async function toggleAdmin(target, opt) {
  if (!isOwner(state.me) || isOwner(target)) return toast("Hanya Owner yang bisa mengatur Admin");
  const next = roleOf(target) === "admin" ? "member" : "admin";
  const { data, error } = await db.from("profiles").update({ role: next }).eq("id", target.id).select();
  if (error) return toast("Gagal: " + error.message);
  if (!data?.length) return toast("Tidak ada yang diubah. Pastikan update-v2.sql sudah dijalankan.");
  state.people.set(target.id, { ...target, ...data[0] });
  toast(next === "admin" ? `${nameOf(target)} sekarang Admin` : `${nameOf(target)} bukan Admin lagi`);
  paintProfileDialog(target.id, opt);
  schedulePaint();
}


/* ---------- Stalk profil: story, media, jumlah pesan, terakhir online ---------- */
function agoText(ts) {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(ts)) / 60000));
  if (m < 2) return "Aktif baru saja";
  if (m < 60) return `Aktif ${m} mnt lalu`;
  if (m < 1440) return `Aktif ${Math.floor(m / 60)} jam lalu`;
  return `Aktif ${Math.floor(m / 1440)} hari lalu`;
}
async function loadProfileExtras(id) {
  const host = $("pvExtra"); if (!host || host.dataset.id !== id) return;
  host.innerHTML = `<div class="pv-loading">Memuat…</div>`;
  const [cnt, files, st] = await Promise.all([
    db.from("messages").select("id", { count: "exact", head: true }).eq("sender", id).eq("room_id", GROUP_ID),
    db.from("messages").select("url,name,type,created_at", { count: "exact" }).eq("sender", id).eq("room_id", GROUP_ID).eq("type", "file").order("created_at", { ascending: false }).limit(60),
    db.from("stories").select("*").eq("user_id", id).order("created_at", { ascending: false }).limit(10),
  ]);
  const now = $("pvExtra"); if (!now || now.dataset.id !== id) return;
  const imgs = (files.data || []).filter(isImg).slice(0, 9);
  const live = (st.data || []).filter((x) => Date.now() - Date.parse(x.created_at) < 86400000);
  const stories = live.map((x) => `<div class="pv-story"><p>${linkify(esc(x.caption || "Story"))}</p><small>${hhmm(x.created_at)} · ${Math.max(1, Math.ceil(24 - (Date.now() - Date.parse(x.created_at)) / 3600000))} jam lagi</small></div>`).join("");
  now.innerHTML = `<div class="pv-stats"><div><b>${cnt.count ?? 0}</b><small>Pesan</small></div><div><b>${files.count ?? 0}</b><small>Media/File</small></div><div><b>${live.length}</b><small>Story</small></div></div>
    ${live.length ? `<div class="sec-mini">Story aktif</div>${stories}` : ""}
    ${imgs.length ? `<div class="sec-mini">Media di grup</div><div class="pv-gal">${imgs.map((m) => `<button type="button" data-zoom="${esc(m.url)}"><img loading="lazy" decoding="async" src="${esc(m.url)}" alt=""></button>`).join("")}</div>` : ""}`;
}

/* Catat "terakhir online" */
let pingT;
function startPresencePing() {
  const ping = () => { if (state.user) db.from("profiles").update({ last_seen: new Date().toISOString() }).eq("id", state.user.id).then(() => {}, () => {}); };
  clearInterval(pingT); ping(); pingT = setInterval(() => { if (document.visibilityState === "visible") ping(); }, 120000);
  document.addEventListener("visibilitychange", ping);
}

/* ---------- Ketuk foto di mana saja -> buka profil ---------- */
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-prof]"); if (!t) return;
  e.preventDefault(); e.stopPropagation();
  const dlg = $("simpleDialog");
  viewProfile(t.dataset.prof, { back: dlg.open && dlg.dataset.kind === "group-info" });
}, true);

/* ---------- Start ---------- */
document.body.insertAdjacentHTML("beforeend", `<div class="ver-tag">Muui Chat v${APP_VERSION}</div>`);
(async () => {
  const { data } = await db.auth.getSession();
  if (data.session) await boot(data.session.user);
})();
