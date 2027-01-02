/**
 * ปุ่ม "โหลด" บนพิน
 * จับจากรูป/วิดีโอของ pinimg.com ไม่ผูกกับชื่อ class ของ Pinterest (เปลี่ยนบ่อย)
 */
(() => {
  const C = globalThis.PinCore;
  const HOST = "isg-pin-download";
  const MIN_SIZE = 120; // เล็กกว่านี้ = รูปโปรไฟล์/ไอคอน
  const CLOSEUP = '[data-test-id="closeup-body-landscape"],[data-test-id="closeup-container"],[data-test-id="CloseupMainPin"]';
  let lang = "th";
  const t = (k) => C.text(lang, k);
  const labels = new Set();

  const CSS = `:host{position:absolute;z-index:5;pointer-events:auto}
    button{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:5px;min-height:32px;padding:0 11px;border-radius:16px;
      background:#fff;color:#111;font:500 13px/1.2 system-ui,"Segoe UI",Tahoma,sans-serif;cursor:pointer;border:1px solid rgba(0,0,0,.16);max-width:210px}
    button:hover{background:#f1f1f1} button:focus-visible{outline:3px solid #2563eb;outline-offset:1px}
    button[data-s=done]{background:#e7f6ec;color:#0b5a2b} button[data-s=failed]{background:#fdecec;color:#8f1d1d;border-radius:10px;padding:6px 10px}
    svg{width:15px;height:15px;flex:none}`;
  const ICON = "M12 4v11m0 0l-5-5m5 5l5-5M5 20h14";

  function pinIdOf(box, closeup) {
    if (closeup) return C.pinIdFrom(location.pathname);
    for (const a of box.querySelectorAll('a[href*="/pin/"]')) { const id = C.pinIdFrom(a.getAttribute("href")); if (id) return id; }
    const own = box.querySelector("[data-test-pin-id]")?.getAttribute("data-test-pin-id");
    return /^\d{5,}$/.test(own ?? "") ? own : null;
  }

  async function readPin(id) {
    const q = new URLSearchParams({ source_url: `/pin/${id}/`, data: JSON.stringify({ options: { id, field_set_key: "detailed" }, context: {} }) });
    const r = await fetch(`/resource/PinResource/get/?${q}`, {
      headers: { "X-Requested-With": "XMLHttpRequest", "X-Pinterest-AppState": "active", "X-Pinterest-PWS-Handler": "www/pin/[id].js" },
    });
    if (!r.ok) throw new Error(`pin ${r.status}`);
    return (await r.json())?.resource_response?.data;
  }

  /** อ่านจากรูป/วิดีโอบนหน้า ใช้เมื่อ Pinterest ไม่ให้ข้อมูลพิน (เช่น ยังไม่ได้ล็อกอิน) */
  function fromPage(media, id) {
    const box = media.closest("[data-grid-item]");
    const alt = [media.alt, ...[...(box?.querySelectorAll("img[alt]") ?? [])].map((i) => i.alt)].map(C.cleanAlt).find(Boolean);
    const title = alt || (box ? "" : document.title);
    const base = { pinId: id ?? "", title, owner: "" };
    const poster = media.poster || "";
    const urls = media.tagName === "VIDEO" ? C.mp4Guesses(poster) : C.imageGuesses(media.currentSrc || media.src);
    return { ...base, media: urls.length ? [{ kind: media.tagName === "VIDEO" ? "video" : "image", urls, thumb: poster || media.currentSrc || media.src }] : [] };
  }

  async function resolve(media, box, closeup) {
    const id = pinIdOf(box, closeup);
    let pin = null;
    if (id) { try { const d = await readPin(id); if (d?.id) pin = C.mediaFromPin(d); } catch { /* ใช้ข้อมูลบนหน้าแทน */ } }
    if (pin?.error === "embedded") return pin;
    if (!pin?.media.length) pin = fromPage(media, id);
    pin.source = id ? `${location.origin}/pin/${id}/` : location.href;
    return pin.media.length ? pin : { ...pin, error: "notFound" };
  }

  const ask = async (msg) => {
    if (!chrome.runtime?.id) return { error: "reload" };
    try { return (await chrome.runtime.sendMessage(msg)) ?? { error: "downloadError" }; } catch { return { error: chrome.runtime?.id ? "downloadError" : "reload" }; }
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  function addButton(anchor, box, closeup, findMedia) {
    const host = document.createElement(HOST);
    const root = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style"); style.textContent = CSS;
    const btn = document.createElement("button"); btn.type = "button";
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(svg.namespaceURI, "path");
    for (const [k, v] of Object.entries({ d: ICON, fill: "none", stroke: "currentColor", "stroke-width": "2.2", "stroke-linecap": "round", "stroke-linejoin": "round" })) path.setAttribute(k, v);
    svg.append(path);
    const label = document.createElement("span"); label.setAttribute("aria-live", "polite");
    btn.append(svg, label); root.append(style, btn);

    let busy = false, timer = 0;
    const show = (state, words) => { btn.dataset.s = state; label.textContent = words; };
    const idle = () => show("idle", t("download"));
    labels.add({ host, refresh: () => { if (!busy && btn.dataset.s === "idle") idle(); } });
    idle();

    // กันไม่ให้ Pinterest เปิดพินหรือเริ่มลากตอนกดปุ่ม
    for (const e of ["pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend", "keydown", "keyup", "dragstart"]) host.addEventListener(e, (ev) => ev.stopPropagation());
    host.addEventListener("click", async (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      if (busy || !ev.isTrusted) return;
      busy = true; clearTimeout(timer);
      let error = null;
      try {
        show("working", t("working"));
        const media = findMedia();
        const pin = media ? await resolve(media, box, closeup) : { error: "notFound" };
        const res = pin.error ? pin : await ask({ type: "save", pin });
        error = res.error ?? null;
        while (!error) {
          const p = await ask({ type: "progress", ids: res.ids });
          if (p.error || p.state === "failed") error = p.error ?? "downloadError";
          else if (p.state === "done") break;
          else { show("working", p.percent == null ? "…" : `${p.percent}%`); await wait(500); }
        }
      } catch (e) { console.error("[ISG Pinterest]", e); error = "downloadError"; }
      busy = false;
      show(error ? "failed" : "done", t(error ?? "done"));
      timer = setTimeout(idle, error ? 6000 : 2500);
    });
    anchor.append(host);
    return host;
  }

  const bigEnough = (m) => { const r = m.getBoundingClientRect(); return r.width >= MIN_SIZE && r.height >= MIN_SIZE; };
  const mediaIn = (box) => {
    const all = [...box.querySelectorAll("video,img")].filter((m) => (m.tagName === "VIDEO" || C.isPinimg(m.currentSrc || m.src)) && bigEnough(m));
    return all.find((m) => m.tagName === "VIDEO") ?? all[0] ?? null;
  };

  const placed = new Map();
  function place(box, closeup) {
    const media = mediaIn(box);
    let host = placed.get(box);
    if (!media) { host?.remove(); placed.delete(box); return; }
    if (!host?.isConnected) {
      if (getComputedStyle(box).position === "static") box.style.position = "relative";
      host = addButton(box, box, closeup, () => mediaIn(box));
      placed.set(box, host);
    }
    // ในกริด: ขวาล่าง ยกขึ้นเหนือแถวปุ่มแชร์ของ Pinterest · หน้าพินเดี่ยว: ขวาบน เพราะวิดีโอแนวตั้งสูงเกินจอ
    const b = box.getBoundingClientRect(), m = media.getBoundingClientRect();
    const pos = { right: Math.max(0, b.right - m.right + 8) };
    if (closeup) pos.top = m.top - b.top + 12;
    else pos.bottom = b.bottom - m.bottom + (m.height >= 200 ? 56 : 8);
    for (const [k, v] of Object.entries(pos)) { const px = `${Math.round(v)}px`; if (host.style[k] !== px) host.style[k] = px; }
  }

  function scan() {
    // หน้าพินเดี่ยว: พินหลักอยู่ในช่องกริดด้วย จึงข้ามช่องนั้น ไม่ให้มีปุ่มซ้อนหรืออ่านรหัสพินผิดตัว
    const main = C.pinIdFrom(location.pathname) ? [...document.querySelectorAll(CLOSEUP)].find(mediaIn) : null;
    for (const box of document.querySelectorAll("[data-grid-item]")) {
      if (main && box.contains(main)) { placed.get(box)?.remove(); placed.delete(box); } else place(box, false);
    }
    if (main) place(main, true);
    for (const [box, host] of placed) if (!box.isConnected) { host.remove(); placed.delete(box); }
    for (const l of labels) if (!l.host.isConnected) labels.delete(l);
  }

  let pending = 0;
  const schedule = () => { if (!pending) pending = setTimeout(() => { pending = 0; scan(); }, 300); };

  chrome.storage.local.get("lang").then(({ lang: saved }) => {
    lang = saved ?? "th";
    scan();
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
    addEventListener("resize", schedule);
    document.addEventListener("load", schedule, true); // รูปโหลดเสร็จแล้วขนาดเปลี่ยน
  });
  chrome.storage.onChanged.addListener((c) => { if (c.lang) { lang = c.lang.newValue ?? "th"; for (const l of labels) l.refresh(); } });
})();
