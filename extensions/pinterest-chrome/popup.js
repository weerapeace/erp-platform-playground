/** หน้าต่างประวัติ: เปิดต้นทาง · เปิดโฟลเดอร์ · ลบไฟล์ · โหลดกลับ */
const C = globalThis.PinCore;
const $ = (id) => document.getElementById(id);
let lang = "th", history = [], confirming = null;
const t = (k) => C.text(lang, k);

const el = (tag, cls, words) => { const e = document.createElement(tag); if (cls) e.className = cls; if (words != null) e.textContent = words; return e; };
const button = (words, run, cls) => { const b = el("button", cls, words); b.type = "button"; b.onclick = run; return b; };
async function send(type, key) {
  $("msg").textContent = "";
  const r = await chrome.runtime.sendMessage({ type, key }).catch(() => ({ error: "downloadError" }));
  if (r?.error) $("msg").textContent = t(r.error);
}

function row(x) {
  const item = el("div", "item");
  if (x.thumb && C.isPinimg(x.thumb)) { const i = el("img"); i.src = x.thumb; i.alt = ""; item.append(i); } else item.append(el("span", "noimg"));
  const body = el("div");
  body.append(el("div", "name", x.filename.replace(/^Pinterest\//, "")));
  const when = new Date(x.at).toLocaleString(lang === "en" ? "en-GB" : "th-TH", { dateStyle: "short", timeStyle: "short" });
  const state = { running: "running", failed: "failed", deleted: "deleted", missing: "missing" }[x.state];
  body.append(el("div", "meta", [x.owner && `${t("by")} ${x.owner}`, when, state && t(state)].filter(Boolean).join(" · ")));
  const acts = el("div", "acts");
  if (confirming === x.key) {
    acts.append(button(t("confirmRemove"), () => { confirming = null; send("remove", x.key); }, "danger"), button(t("cancel"), () => { confirming = null; draw(); }));
  } else {
    if (x.source) acts.append(button(t("source"), () => chrome.tabs.create({ url: x.source })));
    if (x.state === "done") acts.append(button(t("folder"), () => send("folder", x.key)));
    if (x.state === "done" || x.state === "running") acts.append(button(t("remove"), () => { confirming = x.key; draw(); }));
    else acts.append(button(t("redo"), () => send("redo", x.key)), button(t("forget"), () => send("forget", x.key)));
  }
  body.append(acts); item.append(body);
  return item;
}

function draw() {
  document.documentElement.lang = lang;
  $("title").textContent = t("history"); $("rights").textContent = t("rights"); $("clear").textContent = t("clear");
  $("clear").hidden = !history.some((x) => x.state !== "done" && x.state !== "running");
  for (const b of document.querySelectorAll("[data-lang]")) b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
  $("list").replaceChildren(...(history.length ? history.map(row) : [el("p", "empty", t("empty"))]));
}

for (const b of document.querySelectorAll("[data-lang]")) b.onclick = () => chrome.storage.local.set({ lang: b.dataset.lang });
$("clear").onclick = () => send("clear");
chrome.storage.onChanged.addListener((c) => { if (c.history) history = c.history.newValue ?? []; if (c.lang) lang = c.lang.newValue; draw(); });
chrome.storage.local.get(["lang", "history"]).then((s) => { lang = s.lang ?? "th"; history = s.history ?? []; draw(); });
