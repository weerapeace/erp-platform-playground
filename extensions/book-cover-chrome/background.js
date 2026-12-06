/**
 * ERP ปกหนังสือ — ตัวทำงานเบื้องหลัง
 * - เรียก ERP (/api/book-library/ext) ด้วยกุญแจที่จับคู่ไว้ (ทุกการเรียกผ่านที่นี่ที่เดียว)
 * - เมนูคลิกขวาที่รูป "ใช้เป็นปกหนังสือ…"
 * - หาปกทั้งชุด: เปิดหน้าค้นร้านในแท็บเบื้องหลังทีละเล่ม → อ่านผล → ตรวจชื่อ+เลขเล่ม → ใส่ปก · ย้อนกลับทั้งรอบได้
 */
import { SHOPS, missingInSeries, pickResult, searchText, shopUrl, titleAccepts, baseName } from "./match.js";

const ERP_TABS = ["https://isgtrading.com/*", "https://*.isgtrading.com/*", "https://erp-platform-playground.vercel.app/*", "http://localhost/*"];

async function conn() { return (await chrome.storage.local.get("conn")).conn ?? null; }

async function api(op, body = {}) {
  const c = await conn();
  if (!c) return { error: "ยังไม่ได้เชื่อม ERP — เปิดส่วนเสริมแล้ววางรหัสจับคู่" };
  try {
    const res = await fetch(`${c.base}/api/book-library/ext`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${c.token}` },
      body: JSON.stringify({ op, ...body }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok && !j.error) return { error: `ERP ตอบ ${res.status}` };
    return j;
  } catch (e) {
    return { error: `ต่อ ERP ไม่ได้ (${e?.message ?? e})` };
  }
}

// ───────── คลิกขวาที่รูป
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: "use-cover", title: "ใช้เป็นปกหนังสือ…", contexts: ["image"] });
});
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== "use-cover") return;
  // ชื่อที่ติดมากับรูป (alt / ชื่อลิงก์รอบรูป) — ไว้จับคู่เล่มแบบฟรี
  let alt = "";
  if (tab?.id && info.srcUrl) {
    try {
      const [r] = await chrome.scripting.executeScript({
        target: { tabId: tab.id, frameIds: [info.frameId ?? 0] },
        args: [info.srcUrl],
        func: (src) => {
          const im = [...document.images].find((x) => (x.currentSrc || x.src) === src);
          const a = im?.closest("a");
          return (im?.alt || im?.title || a?.title || a?.getAttribute("aria-label") || a?.innerText || "").replace(/s+/g, " ").trim().slice(0, 160);
        },
      });
      alt = r?.result ?? "";
    } catch { /* หน้าที่ฉีดสคริปต์ไม่ได้ */ }
  }
  await chrome.storage.session.set({ pick: { image: info.srcUrl ?? "", alt, pageTitle: tab?.title ?? "", pageUrl: tab?.url ?? "", at: Date.now() } });
  await chrome.windows.create({ url: "popup.html?mode=pick", type: "popup", width: 420, height: 640 });
});

// ───────── หาทั้งชุด
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let stopFlag = false;

function waitComplete(tabId, ms = 20000) {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (done) return; done = true; chrome.tabs.onUpdated.removeListener(on); resolve(); };
    const on = (id, ch) => { if (id === tabId && ch.status === "complete") finish(); };
    chrome.tabs.onUpdated.addListener(on);
    setTimeout(finish, ms);
  });
}

/** (ฉีดเข้าหน้าร้าน) ลิงก์สินค้าทั้งหน้า → [{href,title,img}] */
function collectResults() {
  const m = new Map();
  for (const a of document.querySelectorAll("a[href]")) {
    const href = a.href;
    if (!/^https:/.test(href)) continue;
    const img = a.querySelector("img");
    const t = (a.innerText || a.getAttribute("title") || img?.alt || "").replace(/\s+/g, " ").trim();
    let src = img ? (img.currentSrc || img.src || "") : "";
    if (img && !/^https:/.test(src)) src = img.getAttribute("data-src") || img.getAttribute("data-original") || "";
    const e = m.get(href) ?? { href, title: "", img: "" };
    if (t.length > e.title.length && t.length < 200) e.title = t;
    if (!e.img && /^https:/.test(src)) e.img = src;
    m.set(href, e);
  }
  return [...m.values()].filter((x) => x.title);
}
/** (ฉีดเข้าหน้าสินค้า) ชื่อ + รูปหลัก */
function readProductPage() {
  const meta = (p) => document.querySelector(`meta[property="${p}"],meta[name="${p}"]`)?.getAttribute("content") || "";
  return { title: meta("og:title") || document.querySelector("h1")?.innerText?.trim() || document.title, image: meta("og:image") || meta("twitter:image") };
}

async function inject(tabId, func) {
  try { const [r] = await chrome.scripting.executeScript({ target: { tabId }, func }); return r?.result ?? null; }
  catch { return null; }
}

async function findOnShop(tabId, shop, book) {
  await chrome.tabs.update(tabId, { url: shopUrl(shop, searchText(book)) });
  await waitComplete(tabId);
  // ผลค้นหลายร้านโหลดทีหลัง → ลองอ่านซ้ำได้ ~8 วินาที
  for (let i = 0; i < 8 && !stopFlag; i++) {
    const results = (await inject(tabId, collectResults)) ?? [];
    const hit = pickResult(results, book);
    if (hit?.img) return { image: hit.img, title: hit.title, href: hit.href };
    if (hit) {
      await chrome.tabs.update(tabId, { url: hit.href });
      await waitComplete(tabId);
      const p = await inject(tabId, readProductPage);
      if (p?.image && /^https:/.test(p.image) && titleAccepts(p.title, [baseName(book), book.title], book.volume)) return { image: p.image, title: p.title, href: hit.href };
      return null;
    }
    await sleep(1000);
  }
  return null;
}

async function setRun(patch) {
  const cur = (await chrome.storage.local.get("run")).run ?? {};
  const run = { ...cur, ...patch };
  await chrome.storage.local.set({ run });
  const n = run.items?.filter((x) => x.status !== "wait").length ?? 0;
  chrome.action.setBadgeText({ text: run.running ? `${n}/${run.items?.length ?? 0}` : "" });
  chrome.action.setBadgeBackgroundColor({ color: "#2563eb" });
  return run;
}

async function tellErp(msg) {
  const tabs = await chrome.tabs.query({ url: ERP_TABS });
  for (const t of tabs) chrome.tabs.sendMessage(t.id, msg).catch(() => undefined);
}

/**
 * ร้าน = ที่ตั้งในบัญชี ERP (ลำดับ + เปิด/ปิด · op "shops" — ตั้งได้ทั้งแท็บตั้งค่านี้และป๊อปเติมปกใน ERP) · ต่อ ERP ไม่ได้ = ร้านในตัว
 * can = ส่วนเสริมมีสิทธิ์เปิดอ่านเว็บนั้น (อยู่ใน host_permissions) · ไม่มี (รูปภาพ Google / ร้านที่เพิ่มเอง) = ข้ามตอนหาทั้งชุด
 * คืน { all: [{id,label,url,off,can}], shops: ที่ใช้หาจริง }
 */
async function canOpen(url) {
  try { return await chrome.permissions.contains({ origins: [new URL(String(url).replace("{q}", "x")).origin + "/*"] }); } catch { return false; }
}
async function withCan(list) { return Promise.all(list.map(async (s) => ({ ...s, off: !!s.off, can: await canOpen(s.url) }))); }
async function loadShops() {
  const r = await api("shops");
  const fallback = !(Array.isArray(r.shops) && !r.error);
  const all = await withCan(fallback ? SHOPS : r.shops);
  return { all, shops: all.filter((s) => !s.off && s.can), fallback, error: fallback ? r.error ?? null : null };
}
async function saveShops(items) {
  const r = await api("set_shops", { items });
  if (r.error) return { error: r.error };
  const all = await withCan(r.shops ?? []);
  return { all, shops: all.filter((s) => !s.off && s.can), fallback: false };
}

async function runSeries(series) {
  const cur = (await chrome.storage.local.get("run")).run;
  if (cur?.running) return { error: "กำลังหาชุดอื่นอยู่ — รอให้เสร็จหรือกดหยุดก่อน" };
  const j = await api("books");
  if (j.error) return { error: j.error };
  const targets = missingInSeries(j.books ?? [], series);
  if (targets.length === 0) return { error: "ชุดนี้มีปกครบแล้ว" };
  const { shops } = await loadShops();
  if (shops.length === 0) return { error: "ไม่มีร้านที่เปิดไว้ — ไปเปิดร้านที่ ERP (ป๊อปเติมปก > ตั้งร้าน)" };
  stopFlag = false;
  let run = await setRun({ series, running: true, startedAt: Date.now(), items: targets.map((b) => ({ id: b.id, label: b.volume ? `เล่ม ${b.volume}` : b.title, status: "wait" })) });
  void tellErp({ type: "run-start", series, total: targets.length });
  const tab = await chrome.tabs.create({ url: "about:blank", active: false });
  try {
    for (let i = 0; i < targets.length && !stopFlag; i++) {
      const b = targets[i];
      run.items[i].status = "searching"; run = await setRun({ items: run.items });
      let found = null, shopLabel = "";
      for (const s of shops) {
        if (stopFlag) break;
        found = await findOnShop(tab.id, s, b);
        if (found) { shopLabel = s.label; break; }
      }
      if (!found) { run.items[i].status = "miss"; }
      else {
        const r = await api("save", { id: b.id, cover: { url: found.image }, matched: true, source_url: found.href, page_title: found.title });
        if (r.error) { run.items[i].status = "error"; run.items[i].note = r.error; }
        else { run.items[i].status = "done"; run.items[i].source = shopLabel; run.items[i].before = r.before; }
      }
      run = await setRun({ items: run.items });
      void tellErp({ type: "run-progress", series, done: i + 1, total: targets.length });
    }
  } finally {
    chrome.tabs.remove(tab.id).catch(() => undefined);
    run = await setRun({ running: false, stopped: stopFlag, finishedAt: Date.now() });
    const got = run.items.filter((x) => x.status === "done").length;
    void tellErp({ type: "run-done", series, found: got, total: run.items.length });
  }
  return { ok: true };
}

async function undoRun() {
  const run = (await chrome.storage.local.get("run")).run;
  if (!run || run.running) return { error: run?.running ? "รอให้หาเสร็จก่อน" : "ไม่มีรอบให้ย้อน" };
  let n = 0;
  for (const it of run.items) {
    if (it.status !== "done") continue;
    const r = await api("undo", { id: it.id, before: it.before });
    if (!r.error) { it.status = "undone"; n++; }
  }
  await setRun({ items: run.items });
  void tellErp({ type: "run-done", series: run.series, found: 0, total: run.items.length, undone: n });
  return { ok: true, undone: n };
}

// ───────── รับคำสั่งจากป๊อป / หน้า ERP
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  (async () => {
    switch (msg?.type) {
      case "api": return api(msg.op, msg.body);
      case "run": {
        void runSeries(msg.series).then((r) => { if (r?.error) void tellErp({ type: "run-error", series: msg.series, error: r.error }); });
        return { ok: true };
      }
      case "shops": return loadShops();
      case "save-shops": return saveShops(msg.items);
      case "stop": stopFlag = true; return { ok: true };
      case "undo-run": return undoRun();
      case "connected": return { ok: !!(await conn()) };
      default: return { error: "unknown" };
    }
  })().then(reply, (e) => reply({ error: String(e?.message ?? e) }));
  return true;
});
