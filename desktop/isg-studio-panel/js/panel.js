/* ISG Studio — the panel UI (Creative Studio รอบ 4 · เจ้าของเลือกแบบ A + ข้อ 1–5 · แยกไฟล์ต่อขนาด)
   คิวจากเว็บ (/api/studio/ps) → "สร้าง PSD" = รับงาน → โหลดสเปกเลเยอร์ + รูป → เช็กฟอนต์ → host.jsx สร้างเอกสาร
   → บันทึกในเครื่อง (Documents\ISG Studio\<โปรเจกต์>) → อัปขึ้น Drive ทันที → แจ้ง ERP ว่าเสร็จ
   แก้ต่อแล้ว "บันทึก PSD กลับ ERP" = อัปไฟล์ใหม่ (ของเก่ายังอยู่ใน Drive) · "ส่ง PNG ให้ตรวจ" = รูปเข้าคลังกลาง แล้วผูกกับงาน */
"use strict";

var WANT_HOST = "15"; // must match isgVersion() in jsx/host.jsx
var cs = new CSInterface();
var nodeRequire = typeof require === "function" ? require : window.cep_node.require;
var path = nodeRequire("path"), fs = nodeRequire("fs"), os = nodeRequire("os");
var EXT = cs.getSystemPath(SystemPath.EXTENSION);
var Erp = nodeRequire(path.join(EXT, "js", "erp.js"));
var LOCAL_FILE = path.join(Erp.HOME, "jobs.json");
var OUT_ROOT = path.join(os.homedir(), "Documents", "ISG Studio");

var state = { linked: false, name: "", all: false, queue: [], tpl: [], fp: [], busy: null, msg: "", msgKind: "", active: null };

/* ---------- helpers ---------- */
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
function say(text, kind) { state.msg = text || ""; state.msgKind = kind || ""; renderMsg(); }
function readLocal() { try { return JSON.parse(fs.readFileSync(LOCAL_FILE, "utf8")) || {}; } catch (e) { return {}; } }
function writeLocal(m) { try { fs.mkdirSync(Erp.HOME, { recursive: true }); fs.writeFileSync(LOCAL_FILE, JSON.stringify(m, null, 1)); } catch (e) { } }
function remember(id, patch) { var m = readLocal(); m[id] = Object.assign({}, m[id] || {}, patch, { at: new Date().toISOString() }); writeLocal(m); }
function safeName(s) { return String(s || "Studio").replace(/[\\/:*?"<>|#%\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "Studio"; }
function freePath(dir, base, ext) {
  var p = path.join(dir, base + ext), n = 2;
  while (fs.existsSync(p)) p = path.join(dir, base + " (" + (n++) + ")" + ext);
  return p;
}
function host(code) {
  return new Promise(function (resolve) {
    cs.evalScript(code, function (r) {
      if (r === "EvalScript error.") { resolve({ ok: false, error: "Photoshop ทำคำสั่งไม่สำเร็จ" }); return; }
      try { resolve(JSON.parse(r)); } catch (e) { resolve({ ok: false, error: String(r) }); }
    });
  });
}
function loadHost() {
  return new Promise(function (resolve) {
    cs.evalScript("typeof isgVersion === 'function' ? isgVersion() : ''", function (v) {
      if (String(v) === WANT_HOST) { resolve(); return; }
      cs.evalScript("$.evalFile(" + JSON.stringify(path.join(EXT, "jsx", "host.jsx").replace(/\\/g, "/")) + ")", function () { resolve(); });
    });
  });
}
function J(v) { return JSON.stringify(v); }

/* ---------- render ---------- */
function renderMsg() {
  var el = $("msg");
  el.className = "msg " + state.msgKind;
  el.textContent = state.msg;
  el.style.display = state.msg ? "block" : "none";
}
function render() {
  $("who").textContent = state.linked ? state.name || "เชื่อมแล้ว" : "ยังไม่ได้เชื่อม ERP";
  $("who").className = state.linked ? "who ok" : "who";
  $("link").style.display = state.linked ? "none" : "block";
  $("main").style.display = state.linked ? "block" : "none";
  $("unlink").style.display = state.linked ? "inline-block" : "none";
  $("mine").className = state.all ? "" : "on";
  $("all").className = state.all ? "on" : "";
  var q = state.queue, html = "";
  if (!q.length) html = '<div class="empty">ไม่มีงานรอ — กด "ส่งไป Photoshop" ในแท็บแบบร่างบนเว็บ</div>';
  q.forEach(function (j) {
    var mineBuilding = j.status === "building";
    html += '<div class="row"><div class="grow"><div class="t">' + esc(j.project_name || "โปรเจกต์") + "</div>" +
      '<div class="s">' + esc((j.draft_name || ("v" + j.version_no)) + " · " + j.size.label + " " + j.size.w + "×" + j.size.h) + "</div>" +
      '<div class="s">' + (mineBuilding ? "กำลังทำ" + (j.machine ? " (" + esc(j.machine) + ")" : "") : "ส่งโดย " + esc(j.requested_by_name || "")) + "</div></div>" +
      '<button class="go" data-build="' + j.id + '"' + (state.busy ? " disabled" : "") + ">" + (mineBuilding ? "สร้างใหม่" : "สร้าง PSD") + "</button></div>";
  });
  $("queue").innerHTML = html;
  $("qcount").textContent = q.length ? "(" + q.length + ")" : "";
  renderTpl();
  renderFp();
  renderRecent();
}
/* คลังเทมเพลต: งานใส่รูปลงเทมเพลตจากเว็บ (/tasks/studio/ps-templates) */
function renderTpl() {
  var html = "";
  state.tpl.forEach(function (j) {
    var b = j.status === "building";
    html += '<div class="row"><div class="grow"><div class="t">' + esc(j.title) + "</div>" +
      '<div class="s">' + esc(j.template_name + " · " + j.size_label + (j.pages ? " · อัลบั้ม " + j.pages.length + " แผ่น" : "") + (j.project_name ? " · " + j.project_name : "")) + "</div>" +
      '<div class="s">' + (b ? "กำลังทำ" + (j.machine ? " (" + esc(j.machine) + ")" : "") : "ส่งโดย " + esc(j.requested_by_name || "")) + "</div></div>" +
      '<button class="go" data-tpl="' + j.id + '"' + (state.busy ? " disabled" : "") + ">" + (b ? "ทำใหม่" : "ใส่รูปให้") + "</button></div>";
  });
  $("tplq").innerHTML = html || '<div class="empty">ไม่มีงานรอ — ส่งได้จากหน้า "คลังเทมเพลต Photoshop" บนเว็บ</div>';
  $("tplcount").textContent = state.tpl.length ? "(" + state.tpl.length + ")" : "";
}
/** เส้นทาง API ของงาน: งานเทมเพลตอยู่คนละคิวกับงานแบบร่าง */
function jobApi(id) { var r = readLocal()[id]; return (r && r.kind === "tpl" ? "/api/studio/psd-jobs/" : "/api/studio/ps/") + id; }
/** PSD เทมเพลตจาก Google Drive → เก็บในเครื่องต่อรหัสไฟล์ (โหลดครั้งแรกครั้งเดียว) */
async function templateFile(t) {
  var dir = path.join(Erp.HOME, "templates"), f = path.join(dir, String(t.file_id).replace(/[^A-Za-z0-9_-]/g, "") + ".psd");
  if (fs.existsSync(f) && (!t.bytes || fs.statSync(f).size === t.bytes)) return f;
  await Erp.downloadFile(t.url, f, t.bytes, function (n, all) { say("โหลดเทมเพลตจาก Google Drive… " + (all ? Math.round((n / all) * 100) + "%" : "")); });
  return f;
}
/** อัลบั้ม: โหลด PSD ของแต่ละแบบแผ่น + รูปทุกช่อง → ข้อมูลให้ isgAlbum */
/** ตัวหนังสือแต่ง: โหลดรูปลงเครื่องแล้วแปลงเป็นค่าที่ host.jsx ใช้ */
async function letterArt(lt, dir, front) {
  say("โหลดตัวหนังสือแต่ง…");
  return { path: (await Erp.download(lt.url, dir, "lettering")).replace(/\\/g, "/"), name: lt.name, rect: lt.rect, front: front, edge: lt.edge || null, hide: lt.hide };
}
async function albumJob(spec, dir) {
  var out = { w: spec.album.w, h: spec.album.h, color: spec.color, theme: spec.theme || null, pages: [] }, total = 0, n = 0;
  spec.album.pages.forEach(function (p) { total += Object.keys(p.photos).length; });
  for (var i = 0; i < spec.album.pages.length; i++) {
    var p = spec.album.pages[i], photos = {}, keys = Object.keys(p.photos), tpl = await templateFile(p);
    for (var k = 0; k < keys.length; k++) {
      say("โหลดรูป " + (++n) + "/" + total + "…");
      photos[keys[k]] = (await Erp.download(p.photos[keys[k]], dir, "p" + (i + 1) + "-photo" + keys[k])).replace(/\\/g, "/");
    }
    out.pages.push({ tpl: tpl.replace(/\\/g, "/"), words: p.words, photos: photos, cuts: p.cuts, lettering: p.lettering ? await letterArt(p.lettering, dir, false) : null });
  }
  return out;
}
/** ช่องในฉาก 3 มิติ: ปรับแสงและสีของรูปให้เข้าฉากก่อนวาง (โค้ดเดียวกับภาพตัวอย่างบนเว็บ) · ทำไม่ได้ = ใช้รูปเดิม */
async function lightPhoto(file, color, lit) {
  var im = new Image(), b = new Blob([fs.readFileSync(file)]), u = URL.createObjectURL(b);
  try {
    await new Promise(function (ok, no) { im.onload = ok; im.onerror = function () { no(new Error("อ่านรูปไม่ได้")); }; im.src = u; });
    var k = Math.min(1, 2400 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas"), g = c.getContext("2d");
    c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
    g.imageSmoothingQuality = "high"; g.drawImage(im, 0, 0, c.width, c.height);
    var d = g.getImageData(0, 0, c.width, c.height), r = SceneLight.matchCut({ data: d.data, w: c.width, h: c.height }, color, lit);
    if (!r) return file;
    d.data.set(r); g.putImageData(d, 0, 0);
    var out = file.replace(/\.[^.\/]*$/, "") + "-lit.png";
    fs.writeFileSync(out, Buffer.from(c.toDataURL("image/png").split(",")[1], "base64"));
    return out.replace(/\\/g, "/");
  } finally { URL.revokeObjectURL(u); }
}
async function buildTpl(id) {
  if (state.busy) return;
  state.busy = id; render();
  var api = "/api/studio/psd-jobs/" + id, claimed = false;
  try {
    say("รับงาน…");
    await Erp.api("PATCH", api, { action: "claim", machine: os.hostname() });
    claimed = true;
    var res = await Erp.api("GET", api), spec = res.spec, job = res.data;
    await loadHost();
    var dir = path.join(os.tmpdir(), "isg-studio", id), album = spec.album ? await albumJob(spec, dir) : null;
    var tpl = album ? "" : await templateFile(spec.template);
    if (!album) say("โหลดรูป…");
    var files = {}, keys = album ? [] : Object.keys(spec.photos);
    for (var i = 0; i < keys.length; i++) files[keys[i]] = (await Erp.download(spec.photos[keys[i]], dir, "photo" + keys[i])).replace(/\\/g, "/");
    var litBad = [];
    if (!album && spec.lit) for (i = 0; i < keys.length; i++) if (spec.lit.slots[keys[i]]) {
      say("ปรับแสงรูป " + keys[i] + " ให้เข้าฉาก…");
      try { files[keys[i]] = await lightPhoto(files[keys[i]], spec.lit.color, spec.lit.slots[keys[i]]); } catch (e0) { litBad.push("รูป " + keys[i] + " ปรับแสงไม่ได้ ใช้รูปเดิม"); }
    }
    var art = null;
    if (!album && spec.lettering) art = await letterArt(spec.lettering, dir, !!spec.lettering.front);
    var els = [], list = (!album && spec.elements) || [], got = {};
    for (i = 0; i < list.length; i++) {
      say("โหลดชิ้นส่วน " + (i + 1) + "/" + list.length + "…");
      var e1 = list[i];
      got[e1.url] = got[e1.url] || (await Erp.download(e1.url, dir, "element" + (i + 1))).replace(/\\/g, "/");
      els.push({ path: got[e1.url], name: e1.name, x: e1.x, y: e1.y, w: e1.w, rot: e1.rot, opacity: e1.opacity, flip: !!e1.flip, back: !!e1.back });
    }
    say(album ? "ใส่รูปและต่อแผ่น " + album.pages.length + " แผ่น… ใช้เวลาหลายนาที (อย่าเพิ่งใช้ Photoshop ระหว่างนี้)" : "ใส่รูปลงแบบ… (อย่าเพิ่งใช้ Photoshop ระหว่างนี้)");
    var outDir = path.join(OUT_ROOT, safeName(job.project_name || "งานจากเทมเพลต"));
    fs.mkdirSync(outDir, { recursive: true });
    var outPath = freePath(outDir, safeName(spec.name), ".psd");
    var r = await host(album ? "isgAlbum(" + J(album) + "," + J(outPath.replace(/\\/g, "/")) + ")" : "isgTemplate(" + J(tpl.replace(/\\/g, "/")) + "," + J({ words: spec.words, color: spec.color, theme: spec.theme || null, lettering: art, elements: els, look: spec.look || null }) + "," + J(files) + "," + J(outPath.replace(/\\/g, "/")) + ")");
    if (!r || !r.ok) throw new Error((r && r.error) || "Photoshop ไม่ตอบ");
    remember(id, { kind: "tpl", album: album ? { w: album.w, n: album.pages.length } : null, path: r.path || outPath, title: job.title + " · " + job.size_label, project: job.project_name });
    await uploadPsd(id, r.path || outPath, r.missing || []);
    claimed = false;
    var notes = (r.missing && r.missing.length ? ["เครื่องนี้ไม่มีฟอนต์ " + r.missing.join(", ")] : []).concat(r.warnings || [], litBad);
    say("ใส่รูปแล้ว เปิดค้างไว้ให้แก้ต่อ · เก็บใน Google Drive แล้ว" + (notes.length ? " · " + notes.join(" · ") : "") + " · ดูรูปก่อนส่งงานทุกครั้ง", notes.length ? "warn" : "ok");
  } catch (e) {
    if (e.notLinked) state.linked = false;
    say((e.notLinked ? "" : "ใส่รูปไม่สำเร็จ: ") + e.message, "bad");
    if (claimed && !e.notLinked) { try { await Erp.api("PATCH", api, { action: "fail", error: e.message }); } catch (e2) { } }
  } finally {
    state.busy = null;
    await refresh(true);
  }
}
/* รอบ 13: ชิ้นจาก Freepik ที่ส่งมาจากเว็บ → วางในงานที่เปิดอยู่ (ไม่เก็บไฟล์ในระบบ) */
var LIC = { free: "ฟรี · ต้องให้เครดิต", premium: "Premium", unknown: "ไม่ทราบสิทธิ์" };
function renderFp() {
  var f = state.fp, html = "";
  f.forEach(function (s) {
    html += '<div class="row"><div class="grow"><div class="t">' + esc(s.title || ("Freepik #" + s.freepik_id)) + "</div>" +
      '<div class="s">' + esc((s.project_name || "") + " · " + (LIC[s.license] || "")) + (s.status === "placing" ? " · กำลังวาง" : "") + "</div></div>" +
      '<button class="go" data-place="' + s.id + '"' + (state.busy ? " disabled" : "") + ">วาง</button></div>";
  });
  $("fpq").innerHTML = html || '<div class="empty">ไม่มีชิ้นรอวาง — กด "ส่ง PS" ในหน้า Freepik → Photoshop บนเว็บ</div>';
  $("fpcount").textContent = f.length ? "(" + f.length + ")" : "";
  $("fpall").style.display = f.length > 1 ? "inline-block" : "none";
}
async function placeFp(id) {
  if (state.busy) return;
  var info = await host("isgActiveInfo()");
  if (!info || !info.open) { say("เปิดไฟล์งานใน Photoshop ก่อน แล้วกด \"วาง\" อีกครั้ง", "warn"); return false; }
  state.busy = id; render();
  var ok = false;
  try {
    say("ขอลิงก์ดาวน์โหลดจาก Freepik…");
    var c = await Erp.api("PATCH", "/api/studio/freepik/sends/" + id, { action: "claim", machine: os.hostname() });
    var s = c.data;
    say("ดาวน์โหลด…");
    var file = await Erp.download(c.url, path.join(os.tmpdir(), "isg-studio", "freepik"), "fp-" + s.freepik_id);
    say("วางในงาน…");
    var name = "Freepik · " + String(s.title || "ชิ้นส่วน").slice(0, 60) + " #" + s.freepik_id;
    var r = await host("isgPlaceElement(" + J(file.replace(/\\/g, "/")) + "," + J(name) + ")");
    try { fs.unlinkSync(file); } catch (e) { }
    if (!r || !r.ok) throw new Error((r && r.error) || "Photoshop ไม่ตอบ");
    await Erp.api("PATCH", "/api/studio/freepik/sends/" + id, { action: "done" });
    say("วาง \"" + (s.title || "ชิ้นส่วน") + "\" ใน " + r.doc + " แล้ว" + (s.license === "free" ? " · ไฟล์ฟรีต้องให้เครดิตผู้สร้าง" : ""), s.license === "free" ? "warn" : "ok");
    ok = true;
  } catch (e) {
    if (e.notLinked) { state.linked = false; say(e.message, "bad"); }
    else {
      say("วางไม่สำเร็จ: " + e.message, "bad");
      try { await Erp.api("PATCH", "/api/studio/freepik/sends/" + id, { action: "fail", error: e.message }); } catch (e2) { }
    }
  } finally {
    state.busy = null;
    await refresh(true);
  }
  return ok;
}
async function placeAllFp() {
  var ids = state.fp.filter(function (s) { return s.status === "queued"; }).map(function (s) { return s.id; });
  for (var i = 0; i < ids.length; i++) { if (!(await placeFp(ids[i]))) break; }
}

function renderRecent() {
  var m = readLocal(), ids = Object.keys(m).sort(function (a, b) { return String(m[b].at).localeCompare(String(m[a].at)); }).slice(0, 8), html = "";
  ids.forEach(function (id) {
    var r = m[id], isActive = state.active && r.path && state.active.path === r.path;
    html += '<div class="row' + (isActive ? " active" : "") + '"><div class="grow"><div class="t">' + esc(r.title || "งาน") + "</div>" +
      '<div class="s">' + (r.uploadedAt ? "PSD อยู่ใน ERP แล้ว" : "ยังไม่ได้อัปขึ้น ERP") + (r.pngAt ? " · ส่ง PNG แล้ว" : "") + (isActive ? " · เปิดอยู่" : "") + "</div></div>" +
      '<div class="btns"><button data-open="' + id + '" title="เปิดไฟล์ในเครื่อง">เปิด</button>' +
      '<button data-save="' + id + '"' + (state.busy ? " disabled" : "") + ' title="บันทึก แล้วอัป PSD ไฟล์ใหม่ขึ้น Drive">บันทึกกลับ ERP</button>' +
      '<button data-png="' + id + '"' + (state.busy ? " disabled" : "") + ' title="บันทึก PNG ทั้งภาพ ส่งให้หัวหน้าตรวจบนเว็บ">ส่ง PNG</button></div></div>';
  });
  $("recent").innerHTML = html || '<div class="empty">ยังไม่มีงานในเครื่องนี้</div>';
}

/* ---------- ERP ---------- */
async function refresh(quiet) {
  var st = Erp.status();
  state.linked = st.linked; state.name = st.name;
  if (!state.linked) { render(); return; }
  try {
    var j = await Erp.api("GET", "/api/studio/ps" + (state.all ? "?all=1" : ""));
    state.queue = j.data || [];
    try { var tj = await Erp.api("GET", "/api/studio/psd-jobs?queue=1" + (state.all ? "&all=1" : "")); state.tpl = tj.data || []; } catch (et) { state.tpl = []; }
    try { var f = await Erp.api("GET", "/api/studio/freepik/sends?queue=1" + (state.all ? "&all=1" : "")); state.fp = f.data || []; } catch (ef) { state.fp = []; }
    if (j.me && j.me.name) state.name = j.me.name;
    if (!quiet) say("");
  } catch (e) {
    if (e.notLinked) state.linked = false;
    if (!quiet || e.notLinked) say(e.message, "bad");
  }
  render();
}

async function build(id) {
  if (state.busy) return;
  state.busy = id; render();
  var fail = async function (msg, fonts) {
    say(msg, "bad");
    try { await Erp.api("PATCH", "/api/studio/ps/" + id, { action: "fail", error: msg, fonts_missing: fonts || [] }); } catch (e) { }
  };
  try {
    say("รับงาน…");
    await Erp.api("PATCH", "/api/studio/ps/" + id, { action: "claim", machine: os.hostname() });
    var res = await Erp.api("GET", "/api/studio/ps/" + id), spec = res.spec, job = res.data;
    await loadHost();
    say("เช็กฟอนต์ในเครื่อง…");
    var fonts = await host("isgCheckFonts(" + J(spec.fonts) + ")");
    var missing = (fonts && fonts.missing) || [];
    say("โหลดรูป…");
    var files = {}, urls = [], dir = path.join(os.tmpdir(), "isg-studio", id), warn = [];
    if (spec.bg.url) urls.push(spec.bg.url);
    spec.layers.forEach(function (L) { if (L.t === "image" && urls.indexOf(L.url) < 0) urls.push(L.url); });
    for (var i = 0; i < urls.length; i++) {
      try { files[urls[i]] = await Erp.download(urls[i], dir, "img" + i); } catch (e) { warn.push("รูปที่ " + (i + 1) + ": " + e.message); }
    }
    say("สร้างเลเยอร์ใน Photoshop…");
    var outDir = path.join(OUT_ROOT, safeName(job.project_name));
    fs.mkdirSync(outDir, { recursive: true });
    var outPath = freePath(outDir, safeName(spec.name), ".psd");
    var r = await host("isgBuild(" + J(spec) + "," + J(files) + "," + J(outPath.replace(/\\/g, "/")) + ")");
    if (!r || !r.ok) { await fail("สร้าง PSD ไม่สำเร็จ: " + ((r && r.error) || "Photoshop ไม่ตอบ"), missing); return; }
    remember(id, { path: r.path || outPath, title: (job.project_name || "งาน") + " · " + job.size.label + " v" + job.version_no, project: job.project_name });
    await uploadPsd(id, r.path || outPath, missing);
    var notes = [];
    if (missing.length) notes.push("ไม่มีฟอนต์ " + missing.join(", ") + " ในเครื่อง — ใช้ " + spec.fallbackFont + " แทน");
    warn = warn.concat(r.warnings || []);
    var pal = r.palette;
    if (pal) notes.push("ชุดสี: " + [pal.swatches ? pal.swatches + " ช่องใน Swatches" : "", pal.bar ? "แถบสีกลุ่ม Palette" : "", pal.toned ? "ปรับโทน " + pal.toned + " รูป" : ""].filter(Boolean).join(" · "));
    if (warn.length) notes.push("ข้อควรดู: " + warn.slice(0, 4).join(" · "));
    say("สร้าง PSD แล้ว " + r.layers + " ชั้น · อัปขึ้น ERP แล้ว" + (notes.length ? " · " + notes.join(" · ") : ""), (missing.length || warn.length) ? "warn" : "ok");
  } catch (e) {
    if (e.notLinked) { state.linked = false; say(e.message, "bad"); }
    else await fail(e.message);
  } finally {
    state.busy = null;
    await refresh(true);
  }
}

async function uploadPsd(id, file, fontsMissing) {
  say("อัป PSD ขึ้น Drive…");
  var d = await Erp.api("POST", jobApi(id) + "/drive", {});
  var fileId = await Erp.uploadResumable(d.data.upload_url, file, function (sent, total) {
    say("อัป PSD ขึ้น Drive… " + Math.round((sent / total) * 100) + "%");
  });
  var body = { action: "done", psd_file_id: fileId };
  if (fontsMissing) body.fonts_missing = fontsMissing;
  await Erp.api("PATCH", jobApi(id), body);
  remember(id, { uploadedAt: new Date().toISOString(), driveId: fileId });
}

async function saveBack(id) {
  var r = readLocal()[id];
  if (!r || !r.path) return;
  state.busy = id; render();
  try {
    await loadHost();
    var s = await host("isgSave(" + J(r.path.replace(/\\/g, "/")) + ")");
    if (!s.ok) throw new Error(s.error || "บันทึกไม่สำเร็จ");
    if (!fs.existsSync(r.path)) throw new Error("ไม่พบไฟล์ในเครื่อง (ถูกย้าย/ลบ?)");
    await uploadPsd(id, r.path, null);
    say("บันทึก PSD กลับ ERP แล้ว (ไฟล์ใหม่ใน Drive · ของเก่ายังอยู่)", "ok");
  } catch (e) { say(e.message, "bad"); }
  finally { state.busy = null; render(); }
}

/** อัลบั้ม: ตัดผืนยาวเป็น PNG ทีละแผ่น → ส่งทุกแผ่นให้ตรวจเรียงซ้าย → ขวา */
async function sendPages(id, r, base) {
  var p = await host("isgExportPages(" + J(r.path.replace(/\\/g, "/")) + "," + J(base.replace(/\\/g, "/")) + "," + r.album.w + ")"), ids = [];
  if (!p.ok) throw new Error(p.error || "บันทึก PNG ไม่สำเร็จ");
  for (var i = 0; i < p.files.length; i++) {
    say("ส่ง PNG แผ่น " + (i + 1) + "/" + p.files.length + "…");
    var a = await Erp.postFile("/api/assets", p.files[i], { title: (r.title || "Album") + " แผ่น " + (i + 1), tags: "Studio final", source: "studio" });
    if (!a.data || !a.data.id) throw new Error("คลังรูปไม่ส่งรหัสกลับมา");
    ids.push(a.data.id);
  }
  await Erp.api("PATCH", jobApi(id), { action: "png", png_asset_ids: ids });
  remember(id, { pngAt: new Date().toISOString() });
  say("ส่ง PNG ครบ " + ids.length + " แผ่นแล้ว — ดูได้ในแท็บ \"งานที่ส่งไป\" บนเว็บ", "ok");
}

async function sendPng(id) {
  var r = readLocal()[id];
  if (!r || !r.path) return;
  if (!r.uploadedAt) { say("กด \"บันทึกกลับ ERP\" ก่อน แล้วค่อยส่ง PNG", "warn"); return; }
  state.busy = id; render();
  try {
    await loadHost();
    var out = path.join(os.tmpdir(), "isg-studio", id + "-final.png");
    fs.mkdirSync(path.dirname(out), { recursive: true });
    say("บันทึก PNG…");
    if (r.album) { await sendPages(id, r, out.replace(/-final\.png$/, "-page")); return; }
    var p = await host("isgExportPng(" + J(r.path.replace(/\\/g, "/")) + "," + J(out.replace(/\\/g, "/")) + ")");
    if (!p.ok) throw new Error(p.error || "บันทึก PNG ไม่สำเร็จ");
    say("ส่ง PNG เข้าคลังรูป…");
    var a = await Erp.postFile("/api/assets", out, { title: (r.title || "Studio") + " (final)", tags: "Studio final", source: "studio" });
    if (!a.data || !a.data.id) throw new Error("คลังรูปไม่ส่งรหัสกลับมา");
    await Erp.api("PATCH", jobApi(id), { action: "png", png_asset_id: a.data.id });
    remember(id, { pngAt: new Date().toISOString() });
    say("ส่ง PNG ให้ตรวจแล้ว — หัวหน้าดูได้ในป๊อป \"ส่งไป Photoshop\" ของแบบร่างนี้", "ok");
  } catch (e) { say(e.message, "bad"); }
  finally { state.busy = null; render(); }
}

async function openLocal(id) {
  var r = readLocal()[id];
  if (!r || !r.path) return;
  await loadHost();
  var o = await host("isgOpen(" + J(r.path.replace(/\\/g, "/")) + ")");
  if (!o.ok) say(o.error, "bad");
}

/* ---------- active document (ทุก 3 วินาที) ---------- */
async function watchActive() {
  try {
    await loadHost();
    var a = await host("isgActiveInfo()");
    var before = state.active && state.active.path;
    state.active = a && a.open ? a : null;
    if ((state.active && state.active.path) !== before) renderRecent();
  } catch (e) { }
}

/* ---------- events ---------- */
document.addEventListener("click", function (ev) {
  var t = ev.target.closest ? ev.target.closest("button") : null;
  if (!t) return;
  if (t.id === "linkBtn") {
    Erp.linkStart(function () { refresh(); }).then(function (url) {
      cs.openURLInDefaultBrowser(url);
      say("เปิดเบราว์เซอร์แล้ว — กด \"อนุญาต\" ในหน้า ERP แล้วกลับมาที่นี่", "");
    }).catch(function (e) { say("เปิดหน้าเชื่อมไม่ได้: " + e.message, "bad"); });
  } else if (t.id === "unlink") { Erp.unlink(); state.queue = []; refresh(); }
  else if (t.id === "refresh") refresh();
  else if (t.id === "mine") { state.all = false; refresh(); }
  else if (t.id === "all") { state.all = true; refresh(); }
  else if (t.dataset.build) build(t.dataset.build);
  else if (t.dataset.tpl) buildTpl(t.dataset.tpl);
  else if (t.dataset.save) saveBack(t.dataset.save);
  else if (t.dataset.png) sendPng(t.dataset.png);
  else if (t.dataset.open) openLocal(t.dataset.open);
  else if (t.dataset.place) placeFp(t.dataset.place);
  else if (t.id === "fpall") placeAllFp();
});

loadHost().then(function () { refresh(); });
setInterval(function () { if (state.linked && !state.busy) refresh(true); }, 20000);
setInterval(watchActive, 3000);
