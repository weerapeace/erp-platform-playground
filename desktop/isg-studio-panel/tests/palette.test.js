/* node tests/palette.test.js — Creative Studio รอบ 12: ชุดสีใน Photoshop จริง (COM ผ่าน bridge ของ Louis Batch)
   สร้างเอกสารทดสอบ (รูป 1 + ชุดสี: Swatches · แถบ Palette · Gradient Map 40%) → ตรวจ → ปิดโดยไม่บันทึก
   แล้วลบช่องสีทดสอบ "ISG palette test · …" ออกจาก Swatches · ไม่แตะเอกสารอื่นของนักออกแบบ */
"use strict";
var fs = require("fs"), path = require("path"), os = require("os");
var bridge = require(process.env.ISG_PS_BRIDGE || "C:/Users/Gogo/Documents/louis-studio/app/photoshop.js");
var hostSrc = fs.readFileSync(path.join(__dirname, "..", "jsx", "host.jsx"), "utf8");
var fwd = function (p) { return p.split(path.sep).join("/"); };
var out = fwd(path.join(os.tmpdir(), "isg-studio-test", "palette-test.psd"));
var img = fwd(process.env.ISG_TEST_IMG || path.join(__dirname, "fixture.png"));
var sw = [{ hex: "#264653", name: "ISG palette test · น้ำเงิน" }, { hex: "#e9c46a", name: "ISG palette test · เหลือง" }, { hex: "#e76f51", name: "ISG palette test · ส้ม" }];
var spec = {
  v: 1, name: "ISG palette test", width: 800, height: 800, bg: { color: "#ffffff", url: null, fit: "cover" }, fallbackFont: "Kanit", fonts: ["Kanit"],
  layers: [
    { t: "image", name: "รูป cover", url: "u1", fit: "cover", flipX: false, x: 80, y: 80, w: 300, h: 300, rot: 0, opacity: 100, visible: true },
    { t: "image", name: "รูป contain", url: "u1", fit: "contain", flipX: false, x: 420, y: 420, w: 300, h: 300, rot: 0, opacity: 100, visible: true },
  ],
  palette: { name: "ISG palette test", swatches: sw, addSwatches: true, bar: true, tone: 40, stops: ["#264653", "#e76f51", "#e9c46a"] },
};
var files = fs.existsSync(img) ? { u1: img } : {};
var jsx = hostSrc + "\n(function(){var keep=app.documents.length?app.activeDocument:null;" +
  "var r=isgBuild(" + JSON.stringify(spec) + "," + JSON.stringify(files) + "," + JSON.stringify(out) + ");" +
  "var d=app.activeDocument,names=[];function walk(c,p){for(var k=0;k<c.layers.length;k++){var L=c.layers[k];names.push(p+L.name+(L.typename=='ArtLayer'&&L.kind==LayerKind.GRADIENTMAP?'[GM '+Math.round(L.opacity)+' clip='+L.grouped+']':''));if(L.typename=='LayerSet')walk(L,p+L.name+'/');}}walk(d,'');" +
  "d.close(SaveOptions.DONOTSAVECHANGES);if(keep){try{app.activeDocument=keep;}catch(e){}}" +
  "var rm=[],sw=" + JSON.stringify(sw) + ";for(var q=0;q<sw.length;q++){var c=0;while(c<20&&isgRemoveSwatch(sw[q].name))c++;rm.push(c);}" +
  "var again=isgRemoveSwatch(" + JSON.stringify(sw[0].name) + ");" +
  "return '{\"build\":'+r+',\"names\":'+isgJson(names)+',\"removed\":'+isgJson(rm)+',\"removeAgain\":'+again+'}';})()";
bridge.run(jsx, 240000).then(function (r) {
  var j; try { j = JSON.parse(String(r).trim().split(/\r?\n/).pop()); } catch (e) { console.log("RAW", r); process.exit(1); }
  console.log(JSON.stringify(j, null, 1));
  var gm = j.names.filter(function (n) { return n.indexOf("[GM 40 clip=true]") >= 0; }).length;
  var ok = j.build.ok && j.build.palette && j.build.palette.swatches === 3 && j.build.palette.bar && j.build.palette.toned === (files.u1 ? 2 : 0) &&
    gm === (files.u1 ? 2 : 0) && j.names.filter(function (n) { return n.indexOf("Palette/") === 0; }).length === 3 && j.removed.every(function (c) { return c >= 1; }) && j.removeAgain === false;
  console.log(ok ? "PALETTE TEST OK" : "PALETTE TEST FAILED");
  process.exit(ok ? 0 : 1);
}).catch(function (e) { console.log("ERR", e.message); process.exit(1); });
