/* ISG Studio — the link to the ERP (Node side of the CEP panel). Creative Studio รอบ 4.

   Login = the same "connect via browser" flow as Louis Batch (ERP /desktop-link, docs/desktop-link.md):
     1. "เชื่อม ERP" starts a tiny server on 127.0.0.1:<random port> and opens
        <ERP>/desktop-link?app=ISG Studio&return=http://127.0.0.1:<port>/erp-linked&state=<random>
        in the normal browser, where the person is already logged in
     2. they press "อนุญาต"; the ERP mints a login of the panel's own and sends the browser back
        to /erp-linked with the tokens after the "#" (no server on the way sees them)
     3. that page posts them to this server, which only takes a state it handed out in the last 15 min
   The panel then renews its own login and keeps it in %APPDATA%\ISG Studio\erp-session.json,
   encrypted with Windows' per-user key (DPAPI through PowerShell). If encryption is unavailable the
   login stays in memory only (link again next time) — it is never written in plain text.

   All HTTP goes through Node's https (the panel page itself would hit CORS). */
"use strict";

var nodeRequire = typeof require === "function" ? require : (window.cep_node && window.cep_node.require);
var fs = nodeRequire("fs"), os = nodeRequire("os"), path = nodeRequire("path"), crypto = nodeRequire("crypto");
var http = nodeRequire("http"), https = nodeRequire("https"), cp = nodeRequire("child_process"), urlMod = nodeRequire("url");

var ERP_URL = (process.env.ISG_ERP_URL || "https://erp-platform-playground.vercel.app").replace(/\/+$/, "");
var SUPABASE_URL = (process.env.ISG_SUPABASE_URL || "https://cyivhkecxeoonlowcvaz.supabase.co").replace(/\/+$/, "");
// public ("anon") key — the same one every ERP page ships to every browser; what a call may do is decided by the login
var ANON_KEY = process.env.ISG_SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImN5aXZoa2VjeGVvb25sb3djdmF6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc0NzIwOTAsImV4cCI6MjA5MzA0ODA5MH0.5tAnCX7v41dvAsbjJ9oKm8cvLiJB6dgEbdaGL1v1CMg";
var APP_NAME = process.env.ISG_APP_NAME || "ISG Studio"; // tools/submit-template.js links as its own program
var STATE_TTL_MS = 15 * 60 * 1000;
var HOME = path.join(process.env.APPDATA || os.homedir(), APP_NAME);
var SESSION_FILE = path.join(HOME, "erp-session.json");

var session = null, loaded = false, pending = {}, renewing = null, server = null, onLinked = null;

/* ---------------- DPAPI through PowerShell ---------------- */
function ps(script, input) {
  return cp.execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { input: input, encoding: "utf8", windowsHide: true, timeout: 20000 }).trim();
}
function protect(text) {
  var b64 = Buffer.from(text, "utf8").toString("base64");
  return ps("$t=[Console]::In.ReadToEnd().Trim(); ConvertTo-SecureString -String $t -AsPlainText -Force | ConvertFrom-SecureString", b64);
}
function unprotect(blob) {
  var b64 = ps("$s=ConvertTo-SecureString -String ([Console]::In.ReadToEnd().Trim()); [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))", blob);
  return Buffer.from(b64, "base64").toString("utf8");
}

function load() {
  if (loaded) return;
  loaded = true; session = null;
  try { var raw = JSON.parse(fs.readFileSync(SESSION_FILE, "utf8")); if (raw.enc) session = JSON.parse(unprotect(raw.enc)); } catch (e) { session = null; }
}
function save() {
  try {
    fs.mkdirSync(HOME, { recursive: true });
    if (!session) { try { fs.unlinkSync(SESSION_FILE); } catch (e) { } return; }
    fs.writeFileSync(SESSION_FILE, JSON.stringify({ enc: protect(JSON.stringify(session)) }));
  } catch (e) { /* kept in memory for this run only */ }
}
function notLinked(msg) { var e = new Error(msg || "ยังไม่ได้เชื่อม ERP — กด “เชื่อม ERP” ก่อน"); e.notLinked = true; return e; }

/* ---------------- plain HTTP(S) ---------------- */
/** request(method, url, { headers, body }) → { status, headers, body: Buffer } · GET follows up to 5 redirects */
function request(method, url, opts, hops) {
  opts = opts || {}; hops = hops || 0;
  return new Promise(function (resolve, reject) {
    var u = urlMod.parse(url), lib = u.protocol === "http:" ? http : https;
    var headers = Object.assign({}, opts.headers || {});
    if (opts.body && headers["Content-Length"] === undefined) headers["Content-Length"] = Buffer.byteLength(opts.body);
    var req = lib.request({ method: method, hostname: u.hostname, port: u.port, path: u.path, headers: headers, timeout: opts.timeout || 120000 }, function (res) {
      if ((method === "GET" || method === "HEAD") && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 5) {
        res.resume();
        resolve(request(method, urlMod.resolve(url, res.headers.location), { headers: opts.redirectHeaders || {}, timeout: opts.timeout }, hops + 1));
        return;
      }
      var chunks = [];
      res.on("data", function (c) { chunks.push(c); });
      res.on("end", function () { resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }); });
    });
    req.on("timeout", function () { req.destroy(new Error("หมดเวลารอเซิร์ฟเวอร์")); });
    req.on("error", reject);
    if (opts.body) req.write(opts.body);
    req.end();
  });
}
function jsonOf(res) { try { return JSON.parse(res.body.toString("utf8")); } catch (e) { return { error: "HTTP " + res.status }; } }

/* ---------------- linking ---------------- */
var LINKED_PAGE = '<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ISG Studio · เชื่อม ERP</title>' +
  '<style>body{font-family:system-ui,"Segoe UI",Tahoma,sans-serif;background:#f4f5f7;color:#111827;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0}' +
  '.box{background:#fff;border:1px solid #e3e6eb;border-radius:14px;padding:28px 32px;max-width:420px;text-align:center}h1{font-size:18px;margin:0 0 8px}p{font-size:14px;color:#6b7280;line-height:1.6;margin:0}.ok h1{color:#059669}.bad h1{color:#d92d20}</style></head>' +
  '<body><div class="box" id="box"><h1>กำลังเชื่อม…</h1><p>รอสักครู่</p></div><script>(function(){var box=document.getElementById("box");' +
  'function say(c,t,x){box.className="box "+c;box.innerHTML="<h1></h1><p></p>";box.firstChild.textContent=t;box.lastChild.textContent=x;}' +
  'var f={};new URLSearchParams(location.hash.slice(1)).forEach(function(v,k){f[k]=v;});history.replaceState(null,"",location.pathname);' +
  'if(!f.state){say("bad","ไม่มีข้อมูลการเชื่อม","กด “เชื่อม ERP” ในแผง ISG Studio อีกครั้ง");return;}' +
  'fetch("/erp-linked/done",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(f)}).then(function(r){return r.json();}).then(function(j){' +
  'if(j.error)say("bad","เชื่อมไม่สำเร็จ",j.error);else if(j.denied)say("bad","ไม่ได้อนุญาต","แผง ISG Studio ยังไม่ได้เชื่อมกับ ERP · ปิดแท็บนี้ได้");' +
  'else say("ok","เชื่อม ERP แล้ว","แผง ISG Studio ใช้บัญชี "+(j.name||j.email||"")+" แล้ว · ปิดแท็บนี้แล้วกลับไปที่ Photoshop ได้เลย");})' +
  '.catch(function(){say("bad","ต่อแผง ISG Studio ไม่ได้","เปิด Photoshop ค้างไว้ แล้วกด “เชื่อม ERP” อีกครั้ง");});})();</script></body></html>';

function linkComplete(f) {
  var state = String((f && f.state) || ""), at = pending[state];
  if (!at || Date.now() - at > STATE_TTL_MS) throw new Error("ลิงก์นี้หมดอายุหรือไม่ได้มาจากแผงนี้ — กด “เชื่อม ERP” ใหม่");
  delete pending[state];
  if (f.denied) return { denied: true };
  if (!f.at || !f.rt) throw new Error("ข้อมูลการเชื่อมไม่ครบ — ลองใหม่อีกครั้ง");
  session = { at: String(f.at), rt: String(f.rt), exp: Number(f.exp) || Math.floor(Date.now() / 1000) + 3000, email: String(f.email || ""), name: String(f.name || f.email || ""), linkedAt: new Date().toISOString() };
  loaded = true; save();
  if (onLinked) { try { onLinked(status()); } catch (e) { } }
  return { linked: true, email: session.email, name: session.name };
}

/** start the callback server (once) and return the browser URL to open */
function linkStart(cb) {
  onLinked = cb || onLinked;
  return new Promise(function (resolve, reject) {
    function go() {
      var port = server.address().port, now = Date.now();
      Object.keys(pending).forEach(function (s) { if (now - pending[s] > STATE_TTL_MS) delete pending[s]; });
      var state = crypto.randomBytes(24).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      pending[state] = now;
      resolve(ERP_URL + "/desktop-link?app=" + encodeURIComponent(APP_NAME) + "&return=" + encodeURIComponent("http://127.0.0.1:" + port + "/erp-linked") + "&state=" + encodeURIComponent(state));
    }
    if (server) { go(); return; }
    server = http.createServer(function (req, res) {
      var p = urlMod.parse(req.url).pathname;
      if (p === "/erp-linked" && req.method === "GET") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
        res.end(LINKED_PAGE); return;
      }
      if (p === "/erp-linked/done" && req.method === "POST") {
        var body = "";
        req.on("data", function (c) { body += c; if (body.length > 20000) req.destroy(); });
        req.on("end", function () {
          var out, code = 200;
          try { out = linkComplete(JSON.parse(body || "{}")); } catch (e) { out = { error: String(e.message || e) }; code = 400; }
          res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(out));
        });
        return;
      }
      res.writeHead(404); res.end();
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", go);
  });
}

function status() { load(); return { linked: !!session, email: session ? session.email : "", name: session ? session.name : "", erpUrl: ERP_URL }; }
function unlink() { load(); session = null; save(); return status(); }

async function renew() {
  if (renewing) return renewing;
  renewing = (async function () {
    var res = await request("POST", SUPABASE_URL + "/auth/v1/token?grant_type=refresh_token", { headers: { apikey: ANON_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: session.rt }) });
    var j = jsonOf(res);
    if (res.status !== 200 || !j.access_token) {
      if (res.status === 400 || res.status === 401 || res.status === 403) { session = null; save(); throw notLinked("การเชื่อม ERP หมดอายุแล้ว — กด “เชื่อม ERP” ใหม่"); }
      throw new Error("ต่อ ERP ไม่ได้ตอนนี้ (" + res.status + ") — ลองใหม่อีกครั้ง");
    }
    session.at = j.access_token; session.rt = j.refresh_token || session.rt;
    session.exp = Number(j.expires_at) || Math.floor(Date.now() / 1000) + Number(j.expires_in || 3600);
    save();
    return session.at;
  })();
  try { return await renewing; } finally { renewing = null; }
}
async function token(force) {
  load();
  if (!session) throw notLinked();
  if (!force && session.exp - 90 > Date.now() / 1000) return session.at;
  return renew();
}

/** call the ERP API as the linked person → parsed JSON (throws the ERP's Thai error) · a 401 gets one renewal + retry */
async function api(method, apiPath, body, extraHeaders) {
  for (var attempt = 0; attempt < 2; attempt++) {
    var t = await token(attempt > 0);
    var headers = Object.assign({ Authorization: "Bearer " + t }, extraHeaders || {});
    var payload = body;
    if (body !== undefined && !Buffer.isBuffer(body)) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
    var res = await request(method, ERP_URL + apiPath, { headers: headers, body: payload });
    if (res.status === 401 && attempt === 0) continue;
    var j = jsonOf(res);
    if (res.status === 401) throw notLinked("การเชื่อม ERP หมดอายุแล้ว — กด “เชื่อม ERP” ใหม่");
    if (res.status === 403) throw new Error(j.error || "บัญชีนี้ไม่มีสิทธิ์ Creative Studio");
    if (res.status >= 400 || j.error) throw new Error(j.error || "ERP ตอบ " + res.status);
    return j;
  }
}

/** download an image the spec points at (ERP path, https or data:) into dir → local path */
async function download(src, dir, n) {
  fs.mkdirSync(dir, { recursive: true });
  var m = /^data:image\/([a-z+]+)(;base64)?,(.*)$/i.exec(src);
  if (m) {
    var ext = m[1].indexOf("svg") === 0 ? "svg" : m[1].replace("jpeg", "jpg");
    var data = m[2] ? Buffer.from(m[3], "base64") : Buffer.from(decodeURIComponent(m[3]), "utf8");
    var f1 = path.join(dir, n + "." + ext); fs.writeFileSync(f1, data); return f1;
  }
  var url = /^https?:\/\//.test(src) ? src : ERP_URL + src;
  var headers = url.indexOf(ERP_URL) === 0 ? { Authorization: "Bearer " + (await token(false)) } : {};
  var res = await request("GET", url, { headers: headers, timeout: 120000 });
  if (res.status !== 200 || !res.body.length) throw new Error("โหลดรูปไม่ได้ (" + res.status + ")");
  var ct = String(res.headers["content-type"] || "");
  var e = /png/.test(ct) ? "png" : /webp/.test(ct) ? "webp" : /svg/.test(ct) ? "svg" : /gif/.test(ct) ? "gif" : "jpg";
  // Photoshop รุ่นเก่าวาง webp ไม่ได้ → ขอแบบ png/jpg ก่อน (r2-image รองรับ &fmt) ถ้าได้ webp มาก็ยังลองวาง
  var f2 = path.join(dir, n + "." + e); fs.writeFileSync(f2, res.body); return f2;
}

/** stream a big file (a template PSD from Google Drive, through the ERP) to disk → path · a broken download never replaces a good file */
async function downloadFile(apiPath, file, size, onProgress) {
  var headers = { Authorization: "Bearer " + (await token(false)) };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  var part = file + ".part";
  await new Promise(function (resolve, reject) {
    var u = urlMod.parse(ERP_URL + apiPath), lib = u.protocol === "http:" ? http : https, got = 0;
    var req = lib.get({ hostname: u.hostname, port: u.port, path: u.path, headers: headers, timeout: 120000 }, function (res) {
      if (res.statusCode !== 200) { res.resume(); reject(new Error("โหลดเทมเพลตจาก Google Drive ไม่ได้ (" + res.statusCode + ")")); return; }
      var total = size || Number(res.headers["content-length"]) || 0, out = fs.createWriteStream(part);
      res.on("data", function (c) { got += c.length; if (onProgress) onProgress(got, total); });
      res.on("aborted", function () { out.destroy(); reject(new Error("เน็ตหลุดระหว่างโหลดเทมเพลต ลองใหม่อีกครั้ง")); });
      out.on("error", reject);
      out.on("finish", function () { if (total && got !== total) reject(new Error("โหลดเทมเพลตไม่ครบ ลองใหม่อีกครั้ง")); else resolve(); });
      res.pipe(out);
    });
    req.on("timeout", function () { req.destroy(new Error("หมดเวลารอ Google Drive")); });
    req.on("error", reject);
  }).catch(function (e) { try { fs.unlinkSync(part); } catch (x) { } throw e; });
  fs.renameSync(part, file);
  return file;
}

/** PUT a file into a Google Drive resumable session in 8 MB pieces → Drive file id */
async function uploadResumable(uploadUrl, file, onProgress) {
  var total = fs.statSync(file).size, CH = 32 * 256 * 1024, start = 0, fd = fs.openSync(file, "r");
  try {
    while (start < total) {
      var len = Math.min(CH, total - start), buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, start);
      var res = null, err = "";
      for (var a = 0; a < 3 && !res; a++) {
        try {
          var r = await request("PUT", uploadUrl, { headers: { "Content-Length": len, "Content-Range": "bytes " + start + "-" + (start + len - 1) + "/" + total }, body: buf, timeout: 300000 });
          if (r.status === 200 || r.status === 201 || r.status === 308) res = r; else err = "Drive ตอบ " + r.status;
        } catch (e) { err = e.message; }
        if (!res) await new Promise(function (ok) { setTimeout(ok, 1500 * (a + 1)); });
      }
      if (!res) throw new Error("อัปขึ้น Drive ไม่สำเร็จ: " + err);
      if (res.status === 200 || res.status === 201) { var j = jsonOf(res); if (onProgress) onProgress(total, total); return j.id; }
      var rg = /bytes=\d+-(\d+)/.exec(String(res.headers.range || ""));
      start = rg ? Number(rg[1]) + 1 : start + len;
      if (onProgress) onProgress(start, total);
    }
    throw new Error("Drive ไม่ส่งรหัสไฟล์กลับมา");
  } finally { fs.closeSync(fd); }
}

/** multipart POST of one file to an ERP API (คลังรูป /api/assets) → parsed JSON */
async function postFile(apiPath, file, fields) {
  var boundary = "----isg" + crypto.randomBytes(12).toString("hex"), parts = [];
  Object.keys(fields || {}).forEach(function (k) {
    parts.push(Buffer.from("--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + k + "\"\r\n\r\n" + fields[k] + "\r\n", "utf8"));
  });
  parts.push(Buffer.from("--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"" + path.basename(file).replace(/"/g, "") + "\"\r\nContent-Type: image/png\r\n\r\n", "utf8"));
  parts.push(fs.readFileSync(file));
  parts.push(Buffer.from("\r\n--" + boundary + "--\r\n", "utf8"));
  return api("POST", apiPath, Buffer.concat(parts), { "Content-Type": "multipart/form-data; boundary=" + boundary });
}

module.exports = {
  ERP_URL: ERP_URL, HOME: HOME,
  linkStart: linkStart, status: status, unlink: unlink, api: api,
  download: download, downloadFile: downloadFile, uploadResumable: uploadResumable, postFile: postFile,
  _linkComplete: linkComplete, _pending: pending
};
