/* node tests/freepik.test.js — Creative Studio รอบ 13: วางชิ้น Freepik ลงงานที่เปิดอยู่ ใน Photoshop จริง
   เปิดเอกสารทดสอบ 1000×600 → isgPlaceElement(รูป) → เช็กว่าย่อไม่เกิน 40% ด้านสั้น + อยู่กลาง + ชื่อเลเยอร์ → ปิดโดยไม่บันทึก */
"use strict";
var fs = require("fs"), path = require("path");
var bridge = require(process.env.ISG_PS_BRIDGE || "C:/Users/Gogo/Documents/louis-studio/app/photoshop.js");
var hostSrc = fs.readFileSync(path.join(__dirname, "..", "jsx", "host.jsx"), "utf8");
var img = (process.env.ISG_TEST_IMG || path.join(__dirname, "fixture.png")).split(path.sep).join("/");
if (!fs.existsSync(img)) { console.log("need ISG_TEST_IMG"); process.exit(1); }
var jsx = hostSrc + "\n(function(){var keep=app.documents.length?app.activeDocument:null;" +
  "var d=app.documents.add(1000,600,72,'ISG freepik test',NewDocumentMode.RGB,DocumentFill.WHITE);" +
  "var r=isgPlaceElement(" + JSON.stringify(img) + ",'Freepik · star #123');" +
  "var L=d.activeLayer,b=L.bounds,w=b[2].as('px')-b[0].as('px'),h=b[3].as('px')-b[1].as('px'),cx=(b[0].as('px')+b[2].as('px'))/2,cy=(b[1].as('px')+b[3].as('px'))/2;" +
  "var info={name:L.name,w:Math.round(w),h:Math.round(h),cx:Math.round(cx),cy:Math.round(cy)};" +
  "d.close(SaveOptions.DONOTSAVECHANGES);if(keep){try{app.activeDocument=keep;}catch(e){}}" +
  "return '{\"r\":'+r+',\"info\":'+isgJson(info)+'}';})()";
bridge.run(jsx, 120000).then(function (r) {
  var j; try { j = JSON.parse(String(r).trim().split(/\r?\n/).pop()); } catch (e) { console.log("RAW", r); process.exit(1); }
  console.log(JSON.stringify(j));
  var i = j.info, ok = j.r.ok && i.name === "Freepik · star #123" && Math.max(i.w, i.h) <= 241 && Math.abs(i.cx - 500) <= 2 && Math.abs(i.cy - 300) <= 2;
  console.log(ok ? "FREEPIK TEST OK" : "FREEPIK TEST FAILED");
  process.exit(ok ? 0 : 1);
}).catch(function (e) { console.log("ERR", e.message); process.exit(1); });
