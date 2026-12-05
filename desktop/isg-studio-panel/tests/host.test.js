/* node tests/host.test.js — runs jsx/host.jsx in the real Photoshop (COM, through Louis Batch's bridge)
   builds a sample spec, checks the result, then closes the test document without saving to the open files.
   Never touches the designer's other documents. */
"use strict";
var fs = require("fs"), path = require("path"), os = require("os");
var bridge = require(process.env.ISG_PS_BRIDGE || "C:/Users/Gogo/Documents/louis-studio/app/photoshop.js");
var hostSrc = fs.readFileSync(path.join(__dirname, "..", "jsx", "host.jsx"), "utf8");
var out = path.join(os.tmpdir(), "isg-studio-test", "host-test.psd").replace(/\\/g, "/");
var img = (process.env.ISG_TEST_IMG || path.join(__dirname, "fixture.png")).replace(/\\/g, "/");
var spec = {
  v: 1, name: "ISG host test", width: 1080, height: 1080, bg: { color: "#f3efe9", url: null, fit: "cover" }, fallbackFont: "Kanit",
  fonts: ["Kanit", "NoSuchFontXYZ"],
  layers: [
    { t: "frame", name: "กรอบรูป — วางรูปสินค้า", label: "วางรูปสินค้า", x: 100, y: 120, w: 500, h: 600, rot: 0, opacity: 100, visible: true, fill: "#cbd5e1", stroke: "#7f77dd", strokePx: 4, radiusPx: 8 },
    { t: "shape", shape: "rect", name: "กล่อง", x: 620, y: 820, w: 360, h: 110, rot: 0, opacity: 100, visible: true, fill: "#d85a30", stroke: null, strokePx: 0, radiusPx: 55 },
    { t: "shape", shape: "ellipse", name: "วงรี", x: 760, y: 120, w: 220, h: 220, rot: 0, opacity: 80, visible: true, fill: null, stroke: "#5b1d12", strokePx: 6, radiusPx: 0 },
    { t: "shape", shape: "rect", name: "เส้น", x: 100, y: 760, w: 500, h: 4, rot: -8, opacity: 100, visible: true, fill: "#000000", stroke: null, strokePx: 0, radiusPx: 0 },
    { t: "text", name: "Louis", text: "Louis Montini\nลด 50% 12.12", font: { family: "Kanit", bold: true, italic: false }, sizePx: 72, color: "#5b1d12", align: "left", valign: "top", leadingPx: 90, tracking: 20, underline: false, x: 620, y: 380, w: 440, h: 200, rot: 0, opacity: 100, visible: true, fx: ["shadow", "glow", "outline", "gradient", "curve"] },
    { t: "text", name: "ซื้อเลย", text: "ซื้อเลย", font: { family: "NoSuchFontXYZ", bold: false, italic: false }, sizePx: 48, color: "#ffffff", align: "center", valign: "middle", leadingPx: 60, tracking: 0, underline: false, x: 620, y: 820, w: 360, h: 110, rot: 0, opacity: 100, visible: true },
    { t: "image", name: "รูป", url: "u1", fit: "cover", flipX: false, x: 640, y: 600, w: 200, h: 180, rot: 10, opacity: 100, visible: true },
  ],
};
var files = fs.existsSync(img) ? { u1: img } : {};
var jsx = hostSrc + "\n(function(){var keep=app.documents.length?app.activeDocument:null;" +
  "var f=isgCheckFonts(" + JSON.stringify(spec.fonts) + ");" +
  "var r=isgBuild(" + JSON.stringify(spec) + "," + JSON.stringify(files) + "," + JSON.stringify(out) + ");" +
  "var info=isgActiveInfo();" +
  "var png=isgExportPng(" + JSON.stringify(out) + "," + JSON.stringify(out.replace(/\.psd$/, ".png")) + ");" +
  "var n=0;function cnt(c){for(var k=0;k<c.layers.length;k++){n++;if(c.layers[k].typename=='LayerSet')cnt(c.layers[k]);}}" +
  "var d=app.activeDocument;cnt(d);var kinds=[];for(var i=0;i<d.layers.length;i++)kinds.push(d.layers[i].name+':'+d.layers[i].typename);" +
  "d.close(SaveOptions.DONOTSAVECHANGES);if(keep){try{app.activeDocument=keep;}catch(e){}}" +
  "return '{\"fonts\":'+f+',\"build\":'+r+',\"info\":'+info+',\"png\":'+png+',\"count\":'+n+',\"top\":'+isgJson(kinds)+'}';})()";
bridge.run(jsx, 240000).then(function (r) {
  var j; try { j = JSON.parse(String(r).trim().split(/\r?\n/).pop()); } catch (e) { console.log("RAW", r); process.exit(1); }
  console.log(JSON.stringify(j, null, 1));
  var ok = j.build.ok && j.fonts.missing.indexOf("NoSuchFontXYZ") >= 0 && j.fonts.found.indexOf("Kanit") >= 0 && j.png.ok && fs.existsSync(out) && fs.existsSync(out.replace(/\.psd$/, ".png"));
  console.log(ok ? "HOST TEST OK" : "HOST TEST FAILED");
  process.exit(ok ? 0 : 1);
}).catch(function (e) { console.log("ERR", e.message); process.exit(1); });
