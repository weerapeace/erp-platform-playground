/** ตัวโหลดไฟล์ + สมุดประวัติ (เก็บในเครื่องนี้เท่านั้น ไม่ส่งข้อมูลไปที่อื่น) */
importScripts("core.js");
const C = globalThis.PinCore;
const MAX_HISTORY = 300;

// แก้ประวัติทีละงาน กันสองไฟล์ที่เสร็จพร้อมกันเขียนทับกัน
let queue = Promise.resolve();
const editHistory = (fn) => {
  const run = queue.then(async () => {
    const { history = [] } = await chrome.storage.local.get("history");
    const next = fn(history);
    if (next) await chrome.storage.local.set({ history: next.slice(0, MAX_HISTORY) });
  });
  queue = run.catch(() => {});
  return run;
};
const patch = (match, change) => editHistory((h) => h.map((x) => (match(x) ? { ...x, ...change } : x)));

async function firstReal(urls) {
  for (const url of urls) {
    if (!C.isPinimg(url)) continue;
    try { if ((await fetch(url, { method: "HEAD", credentials: "omit" })).ok) return url; } catch { /* ลองลิงก์ถัดไป */ }
  }
  return null;
}

const startDownload = (url, filename) =>
  chrome.downloads.download({ url, filename, conflictAction: "uniquify", saveAs: false });

async function save(pin) {
  const files = [];
  for (const m of pin.media) {
    const url = await firstReal(m.urls);
    if (url) files.push({ ...m, url });
  }
  if (!files.length) return { error: pin.media.some((m) => m.kind === "video") ? "streamOnly" : "notFound" };
  const base = C.safeName(pin.title, `pinterest-${pin.pinId || Date.now()}`);
  const ids = [];
  for (const [i, f] of files.entries()) {
    const filename = `Pinterest/${base}${files.length > 1 ? ` ${i + 1}` : ""}.${C.extOf(f.url)}`;
    const downloadId = await startDownload(f.url, filename);
    const entry = {
      key: crypto.randomUUID(), downloadId, url: f.url, filename, kind: f.kind, state: "running",
      thumb: C.isPinimg(f.thumb) ? f.thumb : null, owner: String(pin.owner ?? ""), source: pinterestUrl(pin.source), at: Date.now(),
    };
    await editHistory((h) => [entry, ...h]);
    await settle(downloadId); // ไฟล์เล็กอาจเสร็จก่อนจดประวัติ
    ids.push(downloadId);
  }
  return { ids };
}

function pinterestUrl(u) {
  try { const x = new URL(u); return x.protocol === "https:" && /(^|\.)pinterest\.com$/.test(x.hostname) ? x.href : null; } catch { return null; }
}

/** จดผลจริงของไฟล์จาก Chrome ลงประวัติ */
async function settle(downloadId) {
  const [d] = await chrome.downloads.search({ id: downloadId });
  if (!d || d.state === "in_progress") return;
  await patch((x) => x.downloadId === downloadId && x.state === "running", {
    state: d.state === "complete" ? "done" : "failed",
    filename: d.filename ? `Pinterest/${d.filename.split(/[\\/]/).pop()}` : undefined,
  });
}
chrome.downloads.onChanged.addListener((c) => { if (c.state) settle(c.id); });

const actions = {
  async save(msg) { return save(msg.pin); },
  async progress({ ids }) {
    const list = (await Promise.all(ids.map((id) => chrome.downloads.search({ id })))).flat();
    if (list.length < ids.length || list.some((d) => d.state === "interrupted")) return { state: "failed" };
    if (list.every((d) => d.state === "complete")) return { state: "done" };
    const total = list.reduce((s, d) => s + Math.max(0, d.totalBytes), 0);
    return { state: "running", percent: total ? Math.round((list.reduce((s, d) => s + d.bytesReceived, 0) / total) * 100) : null };
  },
  async remove({ key }) {
    const item = await find(key);
    const [d] = await chrome.downloads.search({ id: item.downloadId });
    if (d?.state === "in_progress") await chrome.downloads.cancel(item.downloadId);
    else if (d?.exists) await chrome.downloads.removeFile(item.downloadId);
    await patch((x) => x.key === key, { state: d && (d.state === "in_progress" || d.exists) ? "deleted" : "missing" });
    return {};
  },
  async redo({ key }) {
    const item = await find(key);
    const downloadId = await startDownload(item.url, item.filename);
    await patch((x) => x.key === key, { downloadId, state: "running" });
    await settle(downloadId);
    return {};
  },
  async folder({ key }) {
    const item = await find(key);
    const [d] = await chrome.downloads.search({ id: item.downloadId });
    if (!d?.exists) { await patch((x) => x.key === key, { state: "missing" }); return { error: "missing" }; }
    chrome.downloads.show(item.downloadId);
    return {};
  },
  async forget({ key }) { await editHistory((h) => h.filter((x) => x.key !== key)); return {}; },
  async clear() { await editHistory((h) => h.filter((x) => x.state === "running" || x.state === "done")); return {}; },
};
async function find(key) {
  const { history = [] } = await chrome.storage.local.get("history");
  const item = history.find((x) => x.key === key);
  if (!item) throw new Error("no such item");
  return item;
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !Object.hasOwn(actions, msg?.type)) return;
  // หน้าเว็บสั่งได้แค่โหลดและดูความคืบหน้า · ลบ/เปิดโฟลเดอร์ทำได้จากหน้าต่างส่วนเสริมเท่านั้น
  if (sender.tab && sender.url?.startsWith("http") && !["save", "progress"].includes(msg.type)) return;
  actions[msg.type](msg).then(reply, (e) => { console.error(e); reply({ error: "downloadError" }); });
  return true;
});
