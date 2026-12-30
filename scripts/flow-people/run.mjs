// ตัวละครในผัง: เปิดหน้า doll3d ใน Chrome ของตัวเองแล้วสั่งถ่าย/อบ (วิธีใช้: docs/warehouse-layout-3d.md)
//   node run.mjs sheet <out.png>            แผ่นดูตัว + ท่าทุกแบบ
//   node run.mjs faces <out.webp> <ตัว...>  แถบรูปหน้าตา (เรียงตาม PEOPLE_LOOKS ใน lib/warehouse-people.ts)
//   node run.mjs bake <ตัว> <ท่า> [...]      ไฟล์ดิบ out/<ตัว>-<ท่า>.bin
//   node run.mjs turn <ตัว> [...]            แผ่นภาพรอบตัว out/<ตัว>.webp
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), DOLL = path.join(HERE, "..", "..", "public", "doll3d"), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [cmd, ...args] = process.argv.slice(2), PORT = process.env.PORT || "4656";
const srv = spawn(process.execPath, [path.join(HERE, "server.cjs"), DOLL, PORT], { stdio: ["ignore", "pipe", "inherit"] });
await new Promise((ok, no) => { srv.stdout.once("data", ok); srv.once("exit", () => no(new Error("server"))); });
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "flow-people-"));
const c = spawn(process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${prof}`, "--no-first-run", "--disable-extensions", "--enable-gpu", "--ignore-gpu-blocklist", "--window-size=700,500", "about:blank"], { stdio: "ignore" });
let top;
try {
  const pf = path.join(prof, "DevToolsActivePort"); for (let i = 0; i < 100 && !fs.existsSync(pf); i++) await sleep(100); await sleep(200);
  const [port, ws0] = fs.readFileSync(pf, "utf8").trim().split("\n");
  const link = async (url, log) => { const ws = new WebSocket(url), wait = new Map(); let n = 0; await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (log && (m.method === "Runtime.exceptionThrown" || (m.method === "Runtime.consoleAPICalled" && m.params.type === "error"))) console.log("PAGE", String(JSON.stringify(m.params.exceptionDetails?.exception?.description ?? m.params.args?.map((a) => a.value))).slice(0, 900)); const w = m.id && wait.get(m.id); if (w) { wait.delete(m.id); m.error ? w[1](new Error(m.error.message)) : w[0](m.result); } };
    return (method, params = {}) => new Promise((ok, no) => { const id = ++n; wait.set(id, [ok, no]); ws.send(JSON.stringify({ id, method, params })); }); };
  top = await link(`ws://127.0.0.1:${port}${ws0}`);
  const { targetId } = await top("Target.createTarget", { url: "about:blank" }), send = await link(`ws://127.0.0.1:${port}/devtools/page/${targetId}`, true);
  await send("Runtime.enable"); await send("Page.enable");
  const ev = async (x) => { const r = await send("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  await send("Page.navigate", { url: `http://127.0.0.1:${PORT}/index.html` });
  const t0 = Date.now(), lap = () => ((Date.now() - t0) / 1000).toFixed(0) + "s";
  for (let i = 0; i < 400; i++) { await sleep(150); if (await ev("!!(window.DOLLA&&DOLLA.ready&&window.rigInit&&window.__x)").catch(() => 0)) break; }
  await ev("rigWarm()"); console.log("ready", lap());
  if (cmd === "sheet") { const u = await ev(`peopleSheet(${JSON.stringify(args.slice(1))})`); fs.writeFileSync(args[0], Buffer.from(u.split(",")[1], "base64")); }
  else if (cmd === "faces") { const u = await ev(`peopleFaces(${JSON.stringify(args.slice(1))})`); fs.writeFileSync(args[0], Buffer.from(u.split(",")[1], "base64")); }
  else if (cmd === "bake") for (let i = 0; i < args.length; i += 2) console.log(lap(), args[i], args[i + 1], JSON.stringify(await ev(`rigWear(${JSON.stringify(args[i])}).then(()=>rigBake(${JSON.stringify(args[i])},${JSON.stringify(args[i + 1])}))`)));
  else if (cmd === "turn") for (const k of args) console.log(lap(), k, JSON.stringify(await ev(`rigWear(${JSON.stringify(k)}).then(()=>sheet(${JSON.stringify(k)}))`)));
  else if (cmd === "ev") console.log(JSON.stringify(await ev(args[0])));
} finally { await top?.("Browser.close").catch(() => {}); srv.kill(); for (let i = 0; i < 25; i++) { await sleep(150); try { fs.rmSync(prof, { recursive: true, force: true }); break; } catch { /* Chrome ยังปิดไม่เสร็จ */ } } }
