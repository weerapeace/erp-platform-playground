"use client";

/**
 * 🔫 ทดสอบเครื่องสแกน (ข้อเสนอ 1 รอบมือถือ · 2026-11-19) — ยิงอะไรก็ได้ 1 ครั้ง → บอกว่าอ่านได้อะไร ใช้กับสถานีได้ไหม + วิธีแก้
 *   ฟังปุ่มเองตอนการ์ดนี้เปิดอยู่ (หน้า "ตั้งค่าสถานี" — ตัวจับเครื่องยิงของสถานีปิดอยู่) · กติกา lib/packing-scan-test
 *   ลองค้นออเดอร์ให้ด้วย (GET อ่านอย่างเดียว ไม่เริ่มแพ็ค)
 */
import { useEffect, useRef, useState } from "react";
import { packFetch } from "./trial";   // 🧪 ด่านเดียวของโหมดทดลอง (ปกติ = apiFetch)
import { Icon } from "@/components/icon";
import { useT, useLang } from "@/components/i18n";
import { typedChar } from "@/lib/shortcut-key";
import { parsePackCommand, PACK_COMMANDS } from "@/lib/packing";
import { analyzeScan, type ScanKey, type ScanReport } from "@/lib/packing-scan-test";

const IDLE_MS = 400;   // เงียบเกินนี้ = ยิงจบ (กรณีไม่มี Enter)
const TONE = { ok: "bg-emerald-50 text-emerald-800", warn: "bg-amber-50 text-amber-800", error: "bg-red-50 text-red-700" } as const;

export function ScannerTest() {
  const t = useT();
  const { lang } = useLang();
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState<ScanReport | null>(null);
  const [found, setFound] = useState<string | null>(null);
  const [count, setCount] = useState(0);
  const buf = useRef<ScanKey[]>([]);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const done = (enter: boolean) => {
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = null;
      const keys = buf.current; buf.current = [];
      if (!keys.length) return;
      const r = analyzeScan(keys, enter, lang);
      setReport(r); setCount((n) => n + 1); setFound(null);
      if (!r.text) return;
      const cmd = parsePackCommand(r.text);
      if (cmd) {   // การ์ดคำสั่ง (รวมการ์ด "รับทราบ" งานพิเศษ · สเปก 6 ธ.ค. ข้อเสนอ 5) → บอกชื่อการ์ด ไทย/อังกฤษ
        const c = PACK_COMMANDS.find((x) => x.code.toUpperCase() === r.text.trim().toUpperCase());
        setFound(c ? `${t("การ์ดคำสั่ง", "Command card")}: ${c.label} / ${c.en} (${c.code}) — ${t("ยิงติด ใช้ได้", "scans OK")}` : cmd.kind === "defect_code" ? `${t("การ์ดรหัสของเสีย", "Defect code card")} ${cmd.code} — ${t("ยิงติด ใช้ได้", "scans OK")}` : cmd.kind === "box" ? `${t("การ์ดกล่อง", "Box card")} ${cmd.box} — ${t("ยิงติด ใช้ได้", "scans OK")}` : `${t("การ์ดคำสั่ง", "Command card")}: ${r.text}`);
        return;
      }
      setFound(t("กำลังลองค้นออเดอร์…", "Looking up order…"));
      packFetch(`/api/packing?code=${encodeURIComponent(r.text)}`)
        .then(async (res) => { const j = await res.json().catch(() => ({})); setFound(res.ok ? `${t("เจอออเดอร์", "Found order")} ${j.order?.order_no ?? ""}` : res.status === 404 ? t("ไม่ใช่เลขออเดอร์/เลขพัสดุ (ถ้ายิงสินค้า ปกติ)", "Not an order/tracking no. (normal if you scanned a product)") : t("ค้นไม่ได้ตอนนี้", "Can't look up right now")); })
        .catch(() => setFound(t("ค้นไม่ได้ (เน็ตหลุด)", "Can't look up (connection lost)")));
    };
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (e.key === "Enter") { e.preventDefault(); done(true); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.length === 1) e.preventDefault();
      buf.current.push({ key: e.key, ch: typedChar(e), t: performance.now() });
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => done(false), IDLE_MS);
    };
    window.addEventListener("keydown", h, true);
    return () => { window.removeEventListener("keydown", h, true); if (timer.current) window.clearTimeout(timer.current); };
  }, [open, lang, t]);

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-slate-800">{t("ทดสอบเครื่องสแกน", "Test scanner")}</p>
          <p className="text-xs text-slate-500">{t("ต่อเครื่องสแกนกับมือถือ/คอมใหม่ หรือยิงแล้วไม่ติด — กดเริ่ม แล้วยิงอะไรก็ได้ 1 ครั้ง · ลองยิงการ์ดคำสั่งทุกใบ (รวม \"รับทราบ\") ว่าติดครบ", "New scanner on a phone/PC, or scans don't work — press start, then scan anything once · try every command card (including \"Got it\") to check they all work")}</p>
        </div>
        <button type="button" onClick={() => { setOpen((v) => !v); setReport(null); setFound(null); setCount(0); (document.activeElement as HTMLElement | null)?.blur(); }}
          className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm ${open ? "border border-slate-300 text-slate-700" : "bg-slate-900 text-white"}`}>
          <Icon value="i:scan" /> {open ? t("หยุดทดสอบ", "Stop test") : t("เริ่มทดสอบ", "Start test")}
        </button>
      </div>
      {open && (
        <div className="mt-3 grid gap-2">
          {!report ? (
            <div className="grid min-h-[90px] place-items-center rounded-lg border-2 border-dashed border-sky-300 bg-sky-50 p-4 text-center text-sm text-sky-800">
              <div><Icon value="i:scan" className="text-2xl" /><p className="mt-1">{t("รอยิง… (ยิงใบปะหน้า การ์ดคำสั่ง หรือสติกเกอร์สินค้า)", "Waiting for a scan… (scan a shipping label, command card or product sticker)")}</p><p className="text-xs text-sky-700">{t("ยิงแล้วไม่ขึ้นอะไรเลย = ยังไม่ได้จับคู่ หรือเครื่องอยู่โหมด SPP — ดูวิธีต่อด้านล่าง", "Nothing shows after scanning = not paired yet, or the scanner is in SPP mode — see how to connect below")}</p></div>
            </div>
          ) : (
            <>
              <div className={`rounded-lg border p-3 ${report.works ? "border-emerald-300 bg-emerald-50" : "border-red-300 bg-red-50"}`}>
                <p className={`text-sm font-semibold ${report.works ? "text-emerald-800" : "text-red-700"}`}>{report.works ? t("ใช้กับสถานีแพ็คได้", "Works with the packing station") : t("ยังใช้กับสถานีแพ็คไม่ได้ — ดูวิธีแก้ด้านล่าง", "Doesn't work with the packing station yet — see fixes below")} <span className="text-xs font-normal text-slate-500">({t("ครั้งที่", "Try")} {count})</span></p>
                <p className="mt-1 break-all font-mono text-base text-slate-900">{report.text || "—"}</p>
                {found && <p className="mt-1 text-xs text-slate-600">{found}</p>}
              </div>
              <ul className="grid gap-1">
                {report.issues.map((i) => (
                  <li key={i.text} className={`rounded-lg px-3 py-1.5 text-xs ${TONE[i.level]}`}>
                    <Icon name={i.level === "ok" ? "done" : "warning"} /> {i.text}{i.fix && <span className="block pl-5 opacity-90">{t("วิธีแก้:", "Fix:")} {i.fix}</span>}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-slate-400">{t("ยิงซ้ำได้เรื่อย ๆ เพื่อทดสอบใหม่", "Scan again any time to retest")}</p>
            </>
          )}
          <details className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
            <summary className="cursor-pointer font-medium text-slate-700">{t("วิธีต่อเครื่องสแกนกับมือถือ", "How to connect a scanner to a phone")}</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-4">
              <li><b>{t("บลูทูธ:", "Bluetooth:")}</b> {t("ตั้งเครื่องเป็นโหมด Bluetooth HID (Keyboard) — ยิงบาร์โค้ดตั้งค่าในคู่มือ · ห้ามใช้ SPP / BLE Serial", "Set the scanner to Bluetooth HID (Keyboard) mode — scan the setup barcode in its manual · don't use SPP / BLE Serial")}</li>
              <li>{t("เปิดบลูทูธในมือถือ → จับคู่ (ขึ้นเป็น \"คีย์บอร์ด\")", "Turn on Bluetooth on the phone → pair (it shows as a \"keyboard\")")}</li>
              <li>{t("ในคู่มือเครื่อง ตั้ง", "In the scanner manual, set")} <b>{t("ส่ง Enter ท้าย", "Enter at the end")}</b> (Suffix CR) {t("และ", "and")} <b>{t("ภาษาคีย์บอร์ด US", "US keyboard layout")}</b></li>
              <li><b>{t("สาย:", "Cable:")}</b> {t("ใช้สาย OTG (USB-C ↔ USB-A) เสียบมือถือได้เลย", "Plug into the phone with an OTG cable (USB-C ↔ USB-A)")}</li>
              <li>{t("iPhone: ต่อแล้วคีย์บอร์ดบนจอจะหาย — อยากพิมพ์เอง กดปุ่มเครื่องสแกน 2 ครั้ง (หลายยี่ห้อ) · Android: คีย์บอร์ดบนจอเด้งบัง → ตั้งค่า › ภาษาและการป้อนข้อมูล › แป้นพิมพ์จริง › ปิด \"แสดงแป้นพิมพ์เสมือน\"", "iPhone: the on-screen keyboard disappears once connected — to type, press the scanner button twice (many brands) · Android: on-screen keyboard covers the screen → Settings › Languages & input › Physical keyboard › turn off \"Show virtual keyboard\"")}</li>
            </ol>
          </details>
        </div>
      )}
    </div>
  );
}
