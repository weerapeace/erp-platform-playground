// แพ็กแอปแคปแชทขึ้นเว็บ: node desktop/chat-capture/package.js  (รัน build.bat ก่อน)
// → public/downloads/ChatCapture.exe (ตัวที่แอปอัปเดตตัวเองโหลด)
// → public/downloads/chat-capture.json (รุ่นล่าสุด + sha256 · แอปเช็กทุก 6 ชม.)
// → public/downloads/chat-capture.zip (exe + README สำหรับโหลดครั้งแรก)
// รุ่นอ่านจาก Program.Version ใน ChatCapture.cs · คู่มือ docs/chat-capture.md
const fs = require("fs"), path = require("path"), crypto = require("crypto"), os = require("os"), { execFileSync } = require("child_process");

const here = __dirname, dl = path.join(here, "..", "..", "public", "downloads");
const src = fs.readFileSync(path.join(here, "ChatCapture.cs"), "utf8");
const version = (src.match(/public const string Version = "([\d.]+)"/) || [])[1];
const notes = process.argv[2] || "";
if (!version) throw new Error("ไม่เจอ Program.Version");
const exe = path.join(here, "ChatCapture.exe");
if (!fs.existsSync(exe)) throw new Error("ยังไม่มี ChatCapture.exe — รัน build.bat ก่อน");
const readme = fs.readFileSync(path.join(here, "README.txt"), "utf8");
if (!readme.includes(version)) throw new Error(`README.txt ยังไม่ได้แก้เป็นรุ่น ${version}`);

fs.copyFileSync(exe, path.join(dl, "ChatCapture.exe"));
const sha = crypto.createHash("sha256").update(fs.readFileSync(exe)).digest("hex");
const old = fs.existsSync(path.join(dl, "chat-capture.json")) ? JSON.parse(fs.readFileSync(path.join(dl, "chat-capture.json"), "utf8")) : {};
const manifest = { version, exe: "/downloads/ChatCapture.exe", sha256: sha, released: new Date().toISOString().slice(0, 10), notes: notes || (old.version === version ? old.notes : "") || "" };
fs.writeFileSync(path.join(dl, "chat-capture.json"), JSON.stringify(manifest, null, 1) + "\n");

const stage = fs.mkdtempSync(path.join(os.tmpdir(), "cc-zip-"));
fs.copyFileSync(exe, path.join(stage, "ChatCapture.exe"));
fs.copyFileSync(path.join(here, "README.txt"), path.join(stage, "README.txt"));
const zip = path.join(dl, "chat-capture.zip");
if (fs.existsSync(zip)) fs.unlinkSync(zip);
execFileSync("C:\\Windows\\System32\\tar.exe", ["-a", "-c", "-f", zip, "ChatCapture.exe", "README.txt"], { cwd: stage });
fs.rmSync(stage, { recursive: true, force: true });
fs.unlinkSync(exe);
console.log(`แพ็กแล้ว รุ่น ${version} · sha256 ${sha.slice(0, 12)}… · zip ${fs.statSync(zip).size} bytes`);
