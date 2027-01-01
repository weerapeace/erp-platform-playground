/* node tools/build.js          → dist/ISG-Studio/ (INSTALL.bat + panel + วิธีติดตั้ง.txt) for other machines
   node tools/build.js --local  → also installs on THIS machine (%APPDATA%\Adobe\CEP\extensions\ISGStudio)
   Same pattern as I-Line Dimension / Louis Template. A new panel needs Photoshop restarted once. */
"use strict";
var fs = require("fs");
var path = require("path");
var cp = require("child_process");

var root = path.join(__dirname, "..");
var FOLDER = "ISGStudio";
var out = path.join(root, "dist", "ISG-Studio");
var FILES = ["index.html", "CSXS/manifest.xml", "jsx/host.jsx", "css/panel.css", "js/csinterface.min.js", "js/erp.js", "js/scene-light.js", "js/panel.js"];

/* ตัวปรับแสงเข้าฉากใช้โค้ดเดียวกับเว็บ (lib/photo-harmonize.ts) — ห้ามแก้ js/scene-light.js ด้วยมือ */
require("esbuild").buildSync({ entryPoints: [path.join(root, "../../lib/photo-harmonize.ts")], bundle: true, format: "iife", globalName: "SceneLight", target: "chrome88", outfile: path.join(root, "js/scene-light.js"), banner: { js: "/* สร้างจาก lib/photo-harmonize.ts ด้วย tools/build.js — ห้ามแก้ด้วยมือ */" } });

function copyTo(dest) {
  fs.rmSync(dest, { recursive: true, force: true });
  FILES.forEach(function (f) {
    var from = path.join(root, f), to = path.join(dest, f);
    if (!fs.existsSync(from)) throw new Error("missing " + f);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  });
}

["js/erp.js", "js/scene-light.js", "js/panel.js"].forEach(function (f) { cp.execFileSync(process.execPath, ["--check", path.join(root, f)]); });

var INSTALL = [
  "@echo off",
  "chcp 65001 >nul",
  "echo.",
  "echo   ISG Studio - installer",
  "echo   ======================",
  "echo.",
  "set \"DEST=%APPDATA%\\Adobe\\CEP\\extensions\"",
  "if not exist \"%DEST%\" mkdir \"%DEST%\"",
  "if exist \"%DEST%\\" + FOLDER + "\" rmdir /s /q \"%DEST%\\" + FOLDER + "\"",
  "xcopy \"%~dp0panel\\" + FOLDER + "\" \"%DEST%\\" + FOLDER + "\\\" /e /i /q /y >nul",
  "if exist \"%DEST%\\" + FOLDER + "\\index.html\" (echo   copy panel ... OK) else (echo   copy panel ... FAILED & goto end)",
  "for %%V in (9 10 11 12 13 14 15 16 17 18 19 20) do (",
  "  reg add \"HKCU\\Software\\Adobe\\CSXS.%%V\" /v PlayerDebugMode /t REG_SZ /d 1 /f >nul 2>&1",
  ")",
  "echo   allow panel ... OK",
  "echo.",
  "echo   DONE. Close Photoshop completely, open it again,",
  "echo   then menu  Window ^> Extensions (Legacy) ^> ISG Studio",
  ":end",
  "echo.",
  "pause"
].join("\r\n");

var GUIDE = [
  "ISG Studio — แผง Photoshop ของ Creative Studio (ERP)",
  "",
  "ติดตั้ง",
  "  1. ปิด Photoshop ก่อน",
  "  2. ดับเบิลคลิก INSTALL.bat",
  "  3. เปิด Photoshop → เมนู Window > Extensions (Legacy) > ISG Studio",
  "",
  "ใช้งาน",
  "  1. กด \"เชื่อม ERP\" → เบราว์เซอร์เปิดหน้า ERP → กด \"อนุญาต\" (ทำครั้งแรกครั้งเดียว)",
  "  2. บนเว็บ: แท็บแบบร่าง → ปุ่ม Photoshop → เลือกขนาด → ส่งเข้าคิว",
  "  3. ในแผง: กด \"สร้าง PSD\" → ได้ไฟล์ PSD แก้ต่อได้ทีละชั้น (เก็บที่ Documents\\ISG Studio และขึ้น Drive ให้เอง)",
  "  4. แก้เสร็จ → \"บันทึกกลับ ERP\" (ไฟล์ใหม่ใน Drive · ของเก่ายังอยู่) → \"ส่ง PNG\" ให้หัวหน้าตรวจ",
  "",
  "ต้องใช้ Photoshop 2022 ขึ้นไป · ฟอนต์ที่ไม่มีในเครื่องจะใช้ Kanit แทน (แผงบอกชื่อฟอนต์ที่ขาด)"
].join("\r\n");

copyTo(path.join(out, "panel", FOLDER));
fs.writeFileSync(path.join(out, "INSTALL.bat"), INSTALL);
fs.writeFileSync(path.join(out, "วิธีติดตั้ง.txt"), "\ufeff" + GUIDE);
console.log("built " + out);

if (process.argv.indexOf("--local") >= 0) {
  var dest = path.join(process.env.APPDATA, "Adobe", "CEP", "extensions", FOLDER);
  copyTo(dest);
  for (var v = 9; v <= 20; v++) {
    try { cp.execFileSync("reg", ["add", "HKCU\\Software\\Adobe\\CSXS." + v, "/v", "PlayerDebugMode", "/t", "REG_SZ", "/d", "1", "/f"], { stdio: "ignore" }); } catch (e) { }
  }
  console.log("installed " + dest + " — restart Photoshop once");
}
