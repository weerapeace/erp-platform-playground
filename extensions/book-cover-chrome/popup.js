import { SHOPS, bestBooks, decodePair, norm, seriesWithMissing } from "./match.js";

const $ = (id) => document.getElementById(id);
const send = (msg) => new Promise((r) => chrome.runtime.sendMessage(msg, r));
const api = (op, body) => send({ type: "api", op, body });
const pickMode = new URLSearchParams(location.search).get("mode") === "pick";
const msg = (el, text, kind = "") => { el.textContent = text ?? ""; el.className = `msg ${kind}`; };
const label = (b) => (b.series && b.volume ? `${b.series} เล่ม ${b.volume}` : b.title) + (b.has_cover ? " (มีปกแล้ว)" : "");

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[c]);

let books = [];

// ───────── เชื่อม
async function init() {
  const { conn } = await chrome.storage.local.get("conn");
  if (!conn) { $("pair").hidden = false; return; }
  $("main").hidden = false;
  $("who").textContent = conn.user ? `ผู้ใช้: ${conn.user}` : "";
  $("connInfo").textContent = `เชื่อมกับ ${conn.base}${conn.user ? ` ในชื่อ ${conn.user}` : ""}`;
  const j = await api("books");
  if (j.error) { msg($("pState"), j.error, "err"); msg($("sMsg"), j.error, "err"); return; }
  books = j.books ?? [];
  void initPage();
  initSeries();
  initSettings();
}

$("pairBtn").onclick = async () => {
  const p = decodePair($("code").value);
  if (!p) { msg($("pairMsg"), "รหัสไม่ถูกต้อง — คัดลอกจากหน้าคลังหนังสือใหม่อีกครั้ง", "err"); return; }
  await chrome.storage.local.set({ conn: { base: p.base, token: p.token } });
  const j = await api("whoami");
  if (j.error) { await chrome.storage.local.remove("conn"); msg($("pairMsg"), j.error, "err"); return; }
  await chrome.storage.local.set({ conn: { base: p.base, token: p.token, user: j.user?.name ?? "" } });
  location.reload();
};

// ───────── แท็บ
document.querySelectorAll("nav button").forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll("nav button").forEach((x) => x.classList.toggle("on", x === b));
    document.querySelectorAll("[data-pane]").forEach((p) => { p.hidden = p.dataset.pane !== b.dataset.tab; });
  };
});

// ───────── หน้านี้ / คลิกขวาที่รูป
let page = { title: "", image: "", url: "" };
let lastSave = null;

function readPage() {
  const meta = (p) => document.querySelector(`meta[property="${p}"],meta[name="${p}"]`)?.getAttribute("content") || "";
  let image = meta("og:image") || meta("twitter:image");
  if (!image) {
    let best = null, area = 0;
    for (const im of document.images) { const a = im.naturalWidth * im.naturalHeight; if (a > area && /^https:/.test(im.currentSrc || im.src)) { area = a; best = im; } }
    image = best ? (best.currentSrc || best.src) : "";
  }
  try { image = new URL(image, location.href).href; } catch { /* ใช้ตามเดิม */ }
  return { title: meta("og:title") || document.querySelector("h1")?.innerText?.trim() || document.title, image, url: location.href };
}

function fillBooks(list) {
  const sel = $("pBook");
  sel.innerHTML = "";
  if (list.length === 0) { sel.innerHTML = `<option value="">— ไม่เจอเล่มที่ชื่อตรง ค้นเองด้านล่าง —</option>`; }
  for (const b of list) { const o = document.createElement("option"); o.value = b.id; o.textContent = label(b); sel.appendChild(o); }
  updateState();
}

function updateState() {
  const b = books.find((x) => x.id === $("pBook").value);
  $("pSave").disabled = !b || !page.image;
  if (!page.image) msg($("pState"), "หน้านี้ไม่มีรูปปก — คลิกขวาที่รูปปกแล้วเลือก \"ใช้เป็นปกหนังสือ…\"", "warn");
  else if (!b) msg($("pState"), "");
  else if (b.has_cover) msg($("pState"), "เล่มนี้มีปกแล้ว — กดแล้วจะเปลี่ยนเป็นปกนี้ (ย้อนกลับได้)", "warn");
  else msg($("pState"), "ตรงกับเล่มในคลัง · ยังไม่มีปก", "ok");
}

async function initPage() {
  if (pickMode) {
    const { pick } = await chrome.storage.session.get("pick");
    page = { title: pick?.pageTitle ?? "", image: pick?.image ?? "", url: pick?.pageUrl ?? "" };
  } else {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    try {
      const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readPage });
      page = r?.result ?? page;
    } catch { page = { title: tab?.title ?? "", image: "", url: tab?.url ?? "" }; }
  }
  $("pTitle").textContent = page.title || "(ไม่มีชื่อหน้า)";
  if (page.image) { $("pImg").src = page.image; $("pNoImg").hidden = true; } else { $("pImg").hidden = true; }
  fillBooks(bestBooks(page.title, books));
}

$("pBook").onchange = updateState;
$("pFind").oninput = () => {
  const q = norm($("pFind").value);
  if (!q) { fillBooks(bestBooks(page.title, books)); return; }
  fillBooks(books.filter((b) => norm(label(b)).includes(q)).slice(0, 30));
};

$("pSave").onclick = async () => {
  const b = books.find((x) => x.id === $("pBook").value);
  if (!b || !page.image) return;
  let cover;
  if (/^https:\/\//i.test(page.image)) cover = { url: page.image };
  else if (/^data:image\/(jpeg|png|webp);base64,/i.test(page.image)) cover = { data: page.image };
  else { msg($("pState"), "รูปนี้ส่งไม่ได้ (ต้องเป็นรูปจากลิงก์ https) — ลองรูปอื่น หรือใช้ \"เติมปกเอง\" ใน ERP", "err"); return; }
  $("pSave").disabled = true;
  msg($("pState"), "กำลังใส่ปก…");
  const r = await api("save", { id: b.id, cover, source_url: page.url, page_title: page.title });
  if (r.error) { msg($("pState"), r.error, "err"); $("pSave").disabled = false; return; }
  lastSave = { id: b.id, before: r.before };
  b.has_cover = true;
  msg($("pState"), `ใส่ปก "${label({ ...b, has_cover: false })}" แล้ว ✓`, "ok");
  $("pUndo").hidden = false;
};

$("pUndo").onclick = async () => {
  if (!lastSave) return;
  const r = await api("undo", lastSave);
  if (r.error) { msg($("pState"), r.error, "err"); return; }
  const b = books.find((x) => x.id === lastSave.id);
  if (b) b.has_cover = !!lastSave.before?.cover_r2_key;
  msg($("pState"), "คืนปกเดิมแล้ว", "ok");
  $("pUndo").hidden = true; $("pSave").disabled = false; lastSave = null;
};

// ───────── หาทั้งชุด
function initSeries() {
  const list = seriesWithMissing(books);
  $("sSel").innerHTML = list.length ? list.map((s) => `<option value="${esc(s.series)}">${esc(s.series)} — ไม่มีปก ${s.missing} เล่ม</option>`).join("") : `<option value="">ทุกชุดมีปกครบแล้ว</option>`;
  $("sRun").disabled = list.length === 0;
  void renderRun();
}

const STATUS = { wait: "รอ", searching: "กำลังค้น…", done: "ใส่แล้ว", miss: "ไม่เจอ/ชื่อไม่ตรง — ข้าม", error: "ผิดพลาด", undone: "ย้อนกลับแล้ว" };
async function renderRun() {
  const { run } = await chrome.storage.local.get("run");
  if (!run?.items) return;
  $("sProg").hidden = false;
  const fin = run.items.filter((x) => x.status !== "wait" && x.status !== "searching").length;
  const got = run.items.filter((x) => x.status === "done").length;
  $("sBar").style.width = `${Math.round((fin / Math.max(1, run.items.length)) * 100)}%`;
  $("sSum").textContent = `${run.series} · ${fin}/${run.items.length} · เจอ ${got}${run.running ? "" : run.stopped ? " · หยุดแล้ว" : " · เสร็จแล้ว"}`;
  $("sList").innerHTML = run.items.map((it) =>
    `<div><span>${esc(it.label)}</span><span class="chip ${esc(it.status)}" title="${esc(it.note)}">${esc(STATUS[it.status] ?? it.status)}${it.source ? ` · ${esc(it.source)}` : ""}</span></div>`).join("");
  $("sStop").disabled = !run.running;
  $("sUndo").disabled = run.running || got === 0;
  $("sRun").disabled = !!run.running;
}
chrome.storage.onChanged.addListener((ch) => { if (ch.run) void renderRun(); });

$("sRun").onclick = async () => {
  const series = $("sSel").value;
  if (!series) return;
  msg($("sMsg"), "เริ่มแล้ว — ปิดป๊อปนี้ได้ งานเดินต่อเบื้องหลัง", "ok");
  await send({ type: "run", series });
};
$("sStop").onclick = () => send({ type: "stop" });
$("sUndo").onclick = async () => {
  if (!confirm("ย้อนกลับปกทุกเล่มที่ใส่ในรอบนี้?")) return;
  const r = await send({ type: "undo-run" });
  msg($("sMsg"), r?.error ?? `ย้อนกลับแล้ว ${r?.undone ?? 0} เล่ม`, r?.error ? "err" : "ok");
};

// ───────── ตั้งค่า
async function initSettings() {
  const { shops } = await chrome.storage.local.get("shops");
  const on = new Set(shops ?? SHOPS.map((s) => s.id));
  $("shopList").innerHTML = SHOPS.map((s) => `<label><input type="checkbox" value="${s.id}" ${on.has(s.id) ? "checked" : ""}> ${s.label}</label>`).join("");
  $("shopList").onchange = () => {
    const ids = [...$("shopList").querySelectorAll("input:checked")].map((i) => i.value);
    void chrome.storage.local.set({ shops: ids });
  };
}
$("unpair").onclick = async () => {
  if (!confirm("เลิกเชื่อม ERP ในเครื่องนี้?")) return;
  await chrome.storage.local.remove(["conn", "run"]);
  location.reload();
};

void init();
