import { bestBooks, decodePair, fileText, htmlImg, matchFromTexts, norm, seriesWithMissing } from "./match.js";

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
// pic = รูปที่จะใช้ { image: ลิงก์ https | dataURL, alt: ชื่อที่ติดมากับรูป, kind: "page"|"grid"|"paste"|"pick", useTitle: ใช้ชื่อหน้าเว็บจับคู่ได้ไหม }
let page = { title: "", url: "" };
let pic = { image: "", alt: "", kind: "page", useTitle: true };
let hit = { books: [], from: "", text: "" };
let lastSave = null;

/** (ฉีดเข้าหน้าเว็บ) ชื่อหน้า + รูปหลัก */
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

/** (ฉีดเข้าหน้าเว็บ) รูปทั้งหน้าที่น่าจะเป็นปก (แนวตั้ง · ไม่เล็กเกิน) + ชื่อที่ติดมากับรูป → เรียงใบใหญ่/เห็นบนจอก่อน */
function collectImages() {
  const og = document.querySelector('meta[property="og:image"]')?.getAttribute("content") || "";
  const seen = new Set(), out = [];
  for (const im of document.images) {
    let src = im.currentSrc || im.src || "";
    if (!/^https:/.test(src)) src = im.getAttribute("data-src") || im.getAttribute("data-original") || "";
    if (!/^https:/.test(src) || seen.has(src)) continue;
    const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
    if (w < 80 || h < 100 || h / w < 1.05 || h / w > 1.9) continue;
    seen.add(src);
    const a = im.closest("a");
    const alt = (im.alt || im.title || a?.title || a?.getAttribute("aria-label") || a?.innerText || "").replace(/\s+/g, " ").trim().slice(0, 160);
    const r = im.getBoundingClientRect();
    const onScreen = r.bottom > 0 && r.top < innerHeight && r.width > 0;
    out.push({ src, alt, score: (src === og ? 1e9 : 0) + (onScreen ? 1e7 : 0) + w * h });
  }
  return out.sort((x, y) => y.score - x.score).slice(0, 25).map(({ src, alt }) => ({ src, alt, og: src === og }));
}

function fillBooks(list) {
  const sel = $("pBook");
  sel.innerHTML = "";
  if (list.length === 0) { sel.innerHTML = `<option value="">— ไม่เจอเล่มที่ชื่อตรง ค้นเองด้านล่าง —</option>`; }
  for (const b of list) { const o = document.createElement("option"); o.value = b.id; o.textContent = label(b); sel.appendChild(o); }
  updateState();
}

/** จับคู่ใหม่จากข้อความทุกแหล่งของรูปปัจจุบัน (ฟรี) → ใส่รายการเล่ม + บอกว่าอ่านจากไหน */
function rematch() {
  const texts = [
    { from: "ชื่อที่ติดมากับรูป", text: pic.alt },
    ...(pic.useTitle ? [{ from: "ชื่อหน้าเว็บ", text: page.title }] : []),
  ];
  hit = matchFromTexts(texts, books);
  const box = $("pRead");
  box.hidden = !pic.image;
  if (hit.books.length) {
    box.innerHTML = `จับคู่จาก<b> ${esc(hit.from)}</b>: “${esc(hit.text.slice(0, 120))}”`;
  } else {
    box.innerHTML = pic.alt ? `ชื่อที่ติดมากับรูป: “${esc(pic.alt.slice(0, 120))}” — ไม่ตรงเล่มไหนในคลัง` : "รูปนี้ไม่มีชื่อติดมา — เลือกเล่มเองด้านล่าง";
  }
  fillBooks(hit.books);
}

function updateState() {
  const b = books.find((x) => x.id === $("pBook").value);
  $("pSave").disabled = !b || !pic.image;
  if (!pic.image) msg($("pState"), "หน้านี้ไม่มีรูปปก — กด \"หารูปในหน้านี้\" หรือคัดลอกรูปแล้ว \"วางรูป\"", "warn");
  else if (!b) msg($("pState"), "");
  else if (b.has_cover) msg($("pState"), "เล่มนี้มีปกแล้ว — กดแล้วจะเปลี่ยนเป็นปกนี้ (ย้อนกลับได้)", "warn");
  else if (hit.books.some((x) => x.id === b.id)) msg($("pState"), hit.from === "ชื่อหน้าเว็บ" && pic.kind === "pick" ? "ตรงจากชื่อหน้าเว็บ — เช็กเลขเล่มบนรูปให้ตรงก่อนกด" : "ชื่อ+เลขเล่มตรงกับเล่มในคลัง · ยังไม่มีปก", hit.from === "ชื่อหน้าเว็บ" && pic.kind === "pick" ? "warn" : "ok");
  else msg($("pState"), "เลือกเล่มเอง — ดูเลขเล่มบนรูปให้ตรงก่อนกด", "warn");
}

function setPic(next) {
  pic = next;
  if (pic.image) { $("pImg").src = pic.image; $("pImg").hidden = false; $("pNoImg").hidden = true; }
  else { $("pImg").hidden = true; $("pNoImg").hidden = false; }
  $("pFind").value = "";
  rematch();
}

async function activeTab() { const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); return tab; }

async function initPage() {
  if (pickMode) {
    const { pick } = await chrome.storage.session.get("pick");
    page = { title: pick?.pageTitle ?? "", url: pick?.pageUrl ?? "" };
    $("pScan").hidden = true;
    $("pTitle").textContent = page.title || "(ไม่มีชื่อหน้า)";
    setPic({ image: pick?.image ?? "", alt: pick?.alt ?? "", kind: "pick", useTitle: !pick?.alt });
    return;
  }
  const tab = await activeTab();
  let r = null;
  try { [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readPage }); } catch { /* หน้าระบบ chrome:// อ่านไม่ได้ */ }
  const p = r?.result ?? { title: tab?.title ?? "", image: "", url: tab?.url ?? "" };
  page = { title: p.title, url: p.url };
  $("pTitle").textContent = page.title || "(ไม่มีชื่อหน้า)";
  setPic({ image: p.image, alt: "", kind: "page", useTitle: true });
}

// ── หารูปในหน้านี้
$("pScan").onclick = async () => {
  const tab = await activeTab();
  let list = [];
  try { const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: collectImages }); list = r?.result ?? []; } catch { /* อ่านหน้านี้ไม่ได้ */ }
  const g = $("pGrid");
  g.hidden = false;
  if (!list.length) { g.innerHTML = `<div class="mut" style="grid-column:1/-1">ไม่เจอรูปที่น่าจะเป็นปก — เลื่อนหน้าให้รูปโหลดก่อน แล้วกดใหม่ หรือคัดลอกรูปแล้ววาง</div>`; return; }
  g.innerHTML = "";
  for (const it of list) {
    const ok = bestBooks(it.alt, books).length > 0 || (it.og && bestBooks(page.title, books).length > 0);
    const b = document.createElement("button");
    b.title = it.alt || "(ไม่มีชื่อติดมา)";
    b.innerHTML = `<img src="${esc(it.src)}" alt="" referrerpolicy="no-referrer">${ok ? `<span class="hit">ตรงคลัง</span>` : ""}`;
    b.onclick = () => {
      g.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
      setPic({ image: it.src, alt: it.alt, kind: "grid", useTitle: it.og });
    };
    g.appendChild(b);
  }
};

// ── วางรูป (Ctrl+V ในป๊อป หรือปุ่ม)
async function blobToJpeg(blob) {
  const bmp = await createImageBitmap(blob);
  const s = Math.min(1, 700 / Math.max(bmp.width, bmp.height));
  const c = new OffscreenCanvas(Math.max(1, Math.round(bmp.width * s)), Math.max(1, Math.round(bmp.height * s)));
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  const out = await c.convertToBlob({ type: "image/jpeg", quality: 0.85 });
  return await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.readAsDataURL(out); });
}

/** ของที่วาง → รูป (ไฟล์/บิตแมป · หรือลิงก์รูปจาก HTML) + ชื่อที่ติดมา (alt ของรูป · ชื่อไฟล์) */
async function takePasted({ blob, html, text, name }) {
  const h = htmlImg(html);
  const alt = h.alt || fileText(name);
  let image = "";
  if (/^https:\/\//i.test(h.src)) image = h.src;                    // คัดลอกรูปจากเว็บ = ใช้ลิงก์รูปเต็ม
  else if (blob) image = await blobToJpeg(blob);
  else if (/^https:\/\/\S+\.(jpe?g|png|webp)(\?\S*)?$/i.test(String(text ?? "").trim())) image = String(text).trim();
  if (!image) { msg($("pState"), "ในคลิปบอร์ดไม่มีรูป — คลิกขวาที่รูปปก > คัดลอกรูปภาพ ก่อน", "err"); return; }
  $("pGrid").querySelectorAll("button").forEach((x) => x.classList.remove("on"));
  setPic({ image, alt, kind: "paste", useTitle: false });
}

document.addEventListener("paste", (e) => {
  if (e.target?.tagName === "INPUT" || e.target?.tagName === "TEXTAREA") return;
  const dt = e.clipboardData;
  if (!dt) return;
  const f = [...dt.files].find((x) => x.type.startsWith("image/"));
  e.preventDefault();
  void takePasted({ blob: f ?? null, name: f?.name ?? "", html: dt.getData("text/html"), text: dt.getData("text/plain") });
});
document.addEventListener("dragover", (e) => e.preventDefault());
document.addEventListener("drop", (e) => {
  e.preventDefault();
  const f = [...(e.dataTransfer?.files ?? [])].find((x) => x.type.startsWith("image/"));
  void takePasted({ blob: f ?? null, name: f?.name ?? "", html: e.dataTransfer?.getData("text/html") ?? "", text: e.dataTransfer?.getData("text/uri-list") ?? "" });
});
$("pPaste").onclick = async () => {
  try {
    const items = await navigator.clipboard.read();
    let blob = null, html = "", text = "";
    for (const it of items) {
      const img = it.types.find((t) => t.startsWith("image/"));
      if (img && !blob) blob = await it.getType(img);
      if (it.types.includes("text/html")) html = await (await it.getType("text/html")).text();
      if (it.types.includes("text/plain")) text = await (await it.getType("text/plain")).text();
    }
    await takePasted({ blob, html, text, name: "" });
  } catch {
    msg($("pState"), "อ่านคลิปบอร์ดไม่ได้ — กด Ctrl+V ในป๊อปนี้แทน", "err");
  }
};

// ── ส่งข้อมูลชุดจากหน้าสินค้า (ฟรี ไม่ใช้ AI) → เติมช่องที่ยังว่างของทุกเล่มในชุดของเล่มที่เลือก
let lastSeriesFill = null;
$("pSeries").onclick = async () => {
  const b = books.find((x) => x.id === $("pBook").value);
  const series = b?.series || "";
  if (!series) { msg($("pSeriesMsg"), "เลือกเล่มในคลังด้านบนก่อน (ต้องเป็นเล่มที่อยู่ในชุด)", "err"); return; }
  if (!/^https:/.test(page.url)) { msg($("pSeriesMsg"), "เปิดหน้าสินค้าของร้านก่อน", "err"); return; }
  $("pSeries").disabled = true; msg($("pSeriesMsg"), "กำลังอ่านข้อมูล…", "");
  const r = await api("series_fill", { url: page.url, series });
  $("pSeries").disabled = false;
  if (r.error) { msg($("pSeriesMsg"), r.error, "err"); return; }
  const i = r.info ?? {};
  const got = [i.author && `ผู้แต่ง ${i.author}`, i.total_volumes && `${i.total_volumes} เล่ม`, i.series_status === "ended" && "จบแล้ว", i.price && `ราคา ${i.price}${i.price_ebook ? " (อีบุ๊ก)" : ""}`].filter(Boolean).join(" · ");
  if (!r.changed) { msg($("pSeriesMsg"), `ชุด "${series}" มีข้อมูลครบแล้ว ไม่ได้เติมเพิ่ม${got ? ` · เจอ: ${got}` : ""}`, "ok"); return; }
  lastSeriesFill = r.before ?? [];
  msg($("pSeriesMsg"), `เติมข้อมูลชุด "${series}" ให้ ${r.changed} เล่ม${got ? ` · ${got}` : ""}`, "ok");
  $("pSeriesUndo").hidden = false;
};
$("pSeriesUndo").onclick = async () => {
  if (!lastSeriesFill) return;
  const r = await api("series_fill_undo", { items: lastSeriesFill });
  msg($("pSeriesMsg"), r.error ?? `คืนค่าเดิมแล้ว ${r.restored ?? 0} เล่ม`, r.error ? "err" : "ok");
  if (!r.error) { lastSeriesFill = null; $("pSeriesUndo").hidden = true; }
};

$("pBook").onchange = updateState;
$("pFind").oninput = () => {
  const q = norm($("pFind").value);
  if (!q) { fillBooks(hit.books); return; }
  fillBooks(books.filter((b) => norm(label(b)).includes(q)).slice(0, 30));
};

$("pSave").onclick = async () => {
  const b = books.find((x) => x.id === $("pBook").value);
  if (!b || !pic.image) return;
  let cover;
  if (/^https:\/\//i.test(pic.image)) cover = { url: pic.image };
  else if (/^data:image\/(jpeg|png|webp);base64,/i.test(pic.image)) cover = { data: pic.image };
  else { msg($("pState"), "รูปนี้ส่งไม่ได้ (ต้องเป็นรูปจากลิงก์ https) — ลองคัดลอกรูปแล้ววางแทน", "err"); return; }
  $("pSave").disabled = true;
  msg($("pState"), "กำลังใส่ปก…");
  const matched = hit.books.some((x) => x.id === b.id);
  const r = await api("save", { id: b.id, cover, matched, source_url: page.url, page_title: hit.text || pic.alt || page.title });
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
// ลำดับ + เปิด/ปิดร้าน — บันทึกลงบัญชี ERP (ชุดเดียวกับป๊อป "เติมปก" > ตั้งร้าน ใน ERP)
let shopRows = [];
function drawShops(note = "") {
  let n = 0;
  $("shopList").innerHTML = shopRows.map((s, i) => {
    const num = !s.off && s.can ? ++n : "–";
    return `<div class="shopRow${s.off || !s.can ? " off" : ""}">
      <span class="num">${num}</span>
      <button class="mv" data-u="${i}" ${i === 0 ? "disabled" : ""} aria-label="เลื่อนขึ้น">↑</button>
      <button class="mv" data-d="${i}" ${i === shopRows.length - 1 ? "disabled" : ""} aria-label="เลื่อนลง">↓</button>
      <label><input type="checkbox" data-t="${i}" ${s.off ? "" : "checked"} ${s.can ? "" : "disabled"}> ${esc(s.label)}</label>
      ${s.can ? "" : '<span class="mut small">เปิดเว็บนี้ไม่ได้</span>'}
    </div>`;
  }).join("") + (note ? `<div class="mut small">${esc(note)}</div>` : "");
}
async function saveShopRows() {
  drawShops("กำลังบันทึก…");
  const r = await send({ type: "save-shops", items: shopRows.map((s) => ({ id: s.id, off: s.off })) });
  if (r?.error) { drawShops(r.error); return; }
  shopRows = r.all; drawShops("บันทึกแล้ว — ใช้ได้ทุกเครื่อง + ป๊อปเติมปกใน ERP");
}
async function initSettings() {
  const r = await send({ type: "shops" });
  shopRows = r?.all ?? [];
  drawShops(r?.fallback ? `ยังอ่านค่าจาก ERP ไม่ได้ — ใช้ร้านในตัว${r.error ? ` (${r.error})` : ""}` : "");
  $("shopList").onclick = (e) => {
    const t = e.target, u = t.dataset?.u, d = t.dataset?.d;
    if (u === undefined && d === undefined) return;
    if (r?.fallback) return;
    const i = Number(u ?? d), j = u !== undefined ? i - 1 : i + 1;
    if (j < 0 || j >= shopRows.length) return;
    [shopRows[i], shopRows[j]] = [shopRows[j], shopRows[i]];
    void saveShopRows();
  };
  $("shopList").onchange = (e) => {
    const i = Number(e.target.dataset?.t);
    if (!Number.isInteger(i) || r?.fallback) return;
    shopRows[i] = { ...shopRows[i], off: !e.target.checked };
    void saveShopRows();
  };
}
$("unpair").onclick = async () => {
  if (!confirm("เลิกเชื่อม ERP ในเครื่องนี้?")) return;
  await chrome.storage.local.remove(["conn", "run"]);
  location.reload();
};

void init();
