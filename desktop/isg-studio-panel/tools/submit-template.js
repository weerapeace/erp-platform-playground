#!/usr/bin/env node
/* ส่งเทมเพลต Photoshop เข้าคลังของ ERP เป็น "ร่าง" (Claude / Codex ใช้ตัวนี้) — เจ้าของกดเปิดใช้เองที่ /tasks/studio/ps-templates
   node tools/submit-template.js <โฟลเดอร์ที่มี manifest.json>   [--check = ตรวจไฟล์อย่างเดียว ไม่ส่ง]
   ครั้งแรก: เบราว์เซอร์เปิดหน้า ERP ให้เจ้าของกด "อนุญาต" 1 ครั้ง (โปรแกรมชื่อ ISG Template Submit แยกจากแผง ถอนสิทธิ์แยกได้)
   --reuse 3x4,1x1 = ขนาดที่ไม่ได้แก้ ใช้ไฟล์ของรุ่นล่าสุดในคลัง ไม่อัปโหลดซ้ำ
   --same-psd 3x4,1x1 = PSD ไม่ได้แก้ แต่ภาพตัวอย่าง/รายการชิ้นใหม่ (ใช้ไฟล์เดิมใน Drive)
   PSD ขึ้น Google Drive ตรง · ERP เก็บแค่ภาพปกกับชิ้นส่วนตัวอย่าง · รหัส (code) เดิม = รุ่นใหม่ ตัวที่ใช้อยู่ไม่เปลี่ยนจนกว่าจะอนุมัติ */
"use strict";
process.env.ISG_APP_NAME = "ISG Template Submit";
var fs = require("fs"), path = require("path"), Erp = require("../js/erp.js");

function check(dir) {
  var m = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8")), bad = [];
  var at = function (f) { return path.isAbsolute(f) ? f : path.join(dir, f); };
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(m.code || "")) bad.push("code ใช้ได้เฉพาะ a-z 0-9 และขีดกลาง");
  if (!m.name || !m.name_en) bad.push("ต้องมี name และ name_en");
  if (!Array.isArray(m.sizes) || !m.sizes.length) bad.push("ต้องมีอย่างน้อย 1 ขนาด");
  // อัลบั้ม (sizes[].pages) = ตรวจทุกแผ่นเหมือนขนาดปกติ · ตัวขนาดเองมีแค่ PSD ตัวอย่างทั้งชุด + ปก
  (m.sizes || []).reduce(function (a, s) { return a.concat([s], (s.pages || []).map(function (p) { p.at = s.key + "/" + p.key; return p; })); }, []).forEach(function (s) {
    if (!s.pages && (!s.slots || !s.slots.length)) bad.push((s.at || s.key) + ": ไม่มีช่องรูป [รูป 1]");
    [["psd", "8BPS", 0], ["cover", "\xff\xd8", 4e6], ["preview", "{", 4e6]].forEach(function (x) {
      if (s.pages && x[0] === "preview") return;
      var f = s[x[0]] && at(s[x[0]]);
      if (!f || !fs.existsSync(f)) return bad.push((s.at || s.key) + ": ไม่พบไฟล์ " + x[0]);
      var fd = fs.openSync(f, "r"), b = Buffer.alloc(x[1].length); fs.readSync(fd, b, 0, b.length, 0); fs.closeSync(fd);
      if (b.toString("latin1") !== x[1]) bad.push((s.at || s.key) + ": ไฟล์ " + x[0] + " ผิดชนิด");
      if (x[2] && fs.statSync(f).size > x[2]) bad.push((s.at || s.key) + ": ไฟล์ " + x[0] + " ใหญ่เกิน 4 MB");
      s[x[0]] = f;
    });
  });
  return { m: m, bad: bad };
}

async function main() {
  var dir = process.argv[2], r = check(path.resolve(dir || "."));
  if (r.bad.length) throw new Error("ยังส่งไม่ได้:\n - " + r.bad.join("\n - "));
  console.log("ตรวจไฟล์ผ่าน: " + r.m.code + " · " + r.m.sizes.length + " ขนาด");
  if (process.argv.includes("--check")) return;
  if (!Erp.status().linked) {
    console.log("รอเจ้าของกด \"อนุญาต\" ในเบราว์เซอร์…");
    await new Promise(function (ok, no) { var t = setTimeout(function () { no(new Error("ไม่มีใครกดอนุญาตใน 14 นาที")); }, 14 * 60000); Erp.linkStart(function () { clearTimeout(t); ok(); }).then(function (url) {
      console.log("ถ้าเบราว์เซอร์ไม่เปิดเอง เปิดลิงก์นี้: " + url);
      require("child_process").spawn("rundll32.exe", ["url.dll,FileProtocolHandler", url], { detached: true, stdio: "ignore" }).unref();
    }, no); });
  }
  var ri = process.argv.indexOf("--reuse"), keep = ri > 0 ? String(process.argv[ri + 1] || "").split(",") : [], si = process.argv.indexOf("--same-psd"), same = si > 0 ? String(process.argv[si + 1] || "").split(",") : [], old = null, sizes = [];
  if (keep.length || same.length) {
    old = (await Erp.api("GET", "/api/studio/psd-templates")).data.filter(function (x) { return x.code === r.m.code; }).sort(function (a, b) { return b.version_no - a.version_no; })[0];
    keep.concat(same).forEach(function (k) { if (!old || !old.sizes.some(function (z) { return z.key === k; }) || !r.m.sizes.some(function (z) { return z.key === k; })) throw new Error("ใช้ไฟล์เดิมไม่ได้: ไม่มีขนาด " + k + " ในคลังหรือใน manifest"); });
  }
  var send = async function (s, name) {
    var d = same.indexOf(name) >= 0 ? null : await Erp.api("POST", "/api/studio/psd-templates/drive", { filename: r.m.code + " " + name });
    var was = same.indexOf(name) >= 0 ? old.sizes.filter(function (z) { return z.key === name; })[0] : null; // ไฟล์ PSD ใน Drive ใช้ตัวเดิม ส่งใหม่เฉพาะภาพตัวอย่างและรายการชิ้น
    var id = was ? was.psd_file_id : await Erp.uploadResumable(d.data.upload_url, s.psd, function (n, all) { process.stdout.write("\r" + name + " ขึ้น Drive " + Math.round((n / all) * 100) + "%  "); });
    var up = async function (kind, type) { return s[kind] ? (await Erp.api("POST", "/api/studio/psd-templates/files?kind=" + kind, fs.readFileSync(s[kind]), { "Content-Type": type })).data.key : null; };
    var o = { key: s.key, label: s.label, label_en: s.label_en, psd_file_id: id, cover_key: await up("cover", "image/jpeg"), preview_key: await up("preview", "application/json"), slots: s.slots, texts: s.texts, color: s.color };
    if (s.pieces) o.pieces = s.pieces; if (s.swatches) o.swatches = s.swatches;
    console.log("เสร็จ");
    return o;
  };
  for (var s of r.m.sizes) {
    if (keep.indexOf(s.key) >= 0) { sizes.push(old.sizes.filter(function (z) { return z.key === s.key; })[0]); console.log(s.key + " ใช้ไฟล์เดิม (รุ่น " + old.version_no + ")"); continue; }
    var one = Object.assign(await send(s, s.key), { w: s.w, h: s.h, fonts: s.fonts });
    if (s.pages) { one.pages = []; for (var p of s.pages) one.pages.push(await send(p, s.key + " " + p.key)); }
    sizes.push(one);
  }
  var m = r.m, out = await Erp.api("POST", "/api/studio/psd-templates", { code: m.code, name: m.name, name_en: m.name_en, note: m.note, note_en: m.note_en, lesson: m.lesson, source: m.source || "claude", sizes: sizes });
  console.log("ส่งเป็นร่างแล้ว: " + out.data.name + " รุ่น " + out.data.version_no + " → " + Erp.ERP_URL + "/tasks/studio/ps-templates");
}
if (require.main === module) main().then(function () { process.exit(0); }, function (e) { console.error(e.message); process.exit(1); });
module.exports = { check: check };
