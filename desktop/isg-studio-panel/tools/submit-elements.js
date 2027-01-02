#!/usr/bin/env node
/* ส่งชิ้นส่วน (Element) เข้าคลังไฟล์ของ ERP → แท็บ /tasks/studio/elements (docs/studio-elements.md)
   node tools/submit-elements.js <sets.json>   [--check = ตรวจไฟล์อย่างเดียว ไม่ส่ง]
   sets.json = [{ name: "ไทย · English Elements", pieces: [{ file, th, en, w, h }] }] · file เทียบจากโฟลเดอร์ของ sets.json
   รันซ้ำได้: ชุดชื่อเดิมใช้ชุดเดิม ชิ้นชื่อเดิมในชุดข้าม · ใช้การเชื่อมเดียวกับ submit-template.js · ถามเจ้าของก่อนส่งทุกครั้ง */
"use strict";
process.env.ISG_APP_NAME = "ISG Template Submit";
var fs = require("fs"), path = require("path"), Erp = require("../js/erp.js");

function part(b, name, value, file) {
  return Buffer.concat([Buffer.from("--" + b + '\r\nContent-Disposition: form-data; name="' + name + '"' + (file ? '; filename="' + file + '"\r\nContent-Type: image/png' : "") + "\r\n\r\n"), Buffer.isBuffer(value) ? value : Buffer.from(String(value)), Buffer.from("\r\n")]);
}
async function main() {
  var src = path.resolve(process.argv[2] || "sets.json"), dir = path.dirname(src), sets = JSON.parse(fs.readFileSync(src, "utf8")), bad = [];
  sets.forEach(function (s) {
    if (!/element|ชิ้นส่วน/i.test(s.name)) bad.push(s.name + ": ชื่อชุดต้องมีคำว่า Elements");
    if (new Set(s.pieces.map(function (p) { return p.th; })).size !== s.pieces.length) bad.push(s.name + ": มีชื่อชิ้นซ้ำ");
    s.pieces.forEach(function (p) {
      var f = path.join(dir, p.file);
      if (!p.th || !p.en) bad.push(p.file + ": ต้องมีชื่อไทยและอังกฤษ");
      if (!fs.existsSync(f)) return bad.push("ไม่พบไฟล์ " + p.file);
      if (fs.readFileSync(f).subarray(1, 4).toString() !== "PNG" || fs.statSync(f).size > 4e6) bad.push(p.file + ": ต้องเป็น PNG ไม่เกิน 4 MB");
    });
  });
  if (bad.length) throw new Error("ยังส่งไม่ได้:\n - " + bad.join("\n - "));
  console.log("ตรวจไฟล์ผ่าน: " + sets.length + " ชุด " + sets.reduce(function (a, s) { return a + s.pieces.length; }, 0) + " ชิ้น");
  if (process.argv.includes("--check")) return;
  if (!Erp.status().linked) throw new Error("ยังไม่ได้เชื่อม ERP: รัน submit-template.js ให้เจ้าของกดอนุญาตก่อน");
  var have = (await Erp.api("GET", "/api/assets/collections")).data, failed = 0;
  for (var s of sets) {
    var set = have.filter(function (x) { return x.name === s.name; })[0] || (await Erp.api("POST", "/api/assets/collections", { name: s.name })).data;
    var old = (await Erp.api("GET", "/api/assets?collection_id=" + set.id + "&type=image&source=all&limit=200")).data.map(function (x) { return x.title; });
    var todo = s.pieces.filter(function (p) { return old.indexOf(p.th) < 0; }).reverse(), n = 0, linked = 0;   // คลังเรียงใหม่สุดก่อน → ส่งชิ้นท้ายก่อน
    for (var p of todo) {
      try {
        var b = "----isg" + Date.now() + Math.random().toString(36).slice(2), f = { title: p.th, keywords: p.en, collection_id: set.id, width: p.w, height: p.h };
        var body = Buffer.concat(Object.keys(f).map(function (k) { return part(b, k, f[k]); }).concat([part(b, "file", fs.readFileSync(path.join(dir, p.file)), path.basename(p.file)), Buffer.from("--" + b + "--\r\n")]));
        var r = await Erp.api("POST", "/api/assets", body, { "Content-Type": "multipart/form-data; boundary=" + b });
        n++; if (r.duplicate) linked++;
      } catch (e) { failed++; console.log("  ไม่สำเร็จ: " + p.th + " · " + e.message); }
    }
    console.log(s.name + ": เพิ่ม " + n + " · มีอยู่แล้ว " + (s.pieces.length - todo.length) + (linked ? " · ไฟล์ซ้ำในคลัง ใช้ตัวเดิม " + linked : "") + " · " + set.id);
  }
  if (failed) throw new Error("ไม่สำเร็จ " + failed + " ชิ้น รันซ้ำได้");
}
main().then(function () { process.exit(0); }, function (e) { console.error(e.message); process.exit(1); });
