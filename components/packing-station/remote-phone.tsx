"use client";

/**
 * 📱 จอมือถือแบบ A — มือถือเป็นเครื่องยิงของคอม (เจ้าของเลือก 2026-12-16 ข้อเสนอ 1, 2, 3, 8)
 *   ยังไม่จับคู่ = สแกน QR ที่จอคอม (ScanInput อ่าน QR ได้ทั้ง Android/iPhone)
 *   จับคู่แล้ว = ยิงด้วยกล้องหรือเครื่องยิงบลูทูธ → ส่งรหัสไปคอม · เห็นรายการสินค้าของออเดอร์ (ข้อ 1)
 *   ปุ่ม แพ็คเสร็จ / ของเสีย / มีปัญหา / ย้อน สั่งไปที่คอม (ข้อ 2) · คอมหลุด = เสนอสลับเป็นแบบ B/C (ข้อ 8)
 *   ⚠️ มือถือไม่เรียก API บันทึกเอง — คอมเป็นคนบันทึกด้วยสิทธิ์ของคอม
 */
import { useEffect, useRef, useState } from "react";
import { ScanInput } from "@/components/scan-input";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useRemotePhone } from "./remote-link";
import { vibrateFor } from "./screen-flash";
import { parsePairCode, isStale, PC_STALE_MS, type PhoneMode } from "@/lib/packing-remote";

const TONE = { ok: "bg-emerald-50 text-emerald-800", error: "bg-red-600 text-white", warn: "bg-amber-100 text-amber-900", info: "bg-slate-100 text-slate-700" } as const;

export function RemotePhone({ ch, packerName, onPair, onUnpair, onSwitch }: {
  ch: string | null; packerName: string;
  onPair: (ch: string) => void; onUnpair: () => void; onSwitch: (m: PhoneMode) => void;
}) {
  const t = useT();
  const [pairErr, setPairErr] = useState(false);
  if (!ch) {
    return (
      <div className="flex flex-col gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-lg font-bold text-slate-900">{t("จับคู่กับคอม", "Pair with a computer")}</p>
          <p className="mt-1 text-sm text-slate-600">{t("ที่คอมโต๊ะแพ็ค กด \"จับคู่มือถือ\" แล้วสแกน QR ที่ขึ้นบนจอ (หรือเปิดกล้องมือถือสแกนก็ได้)", "On the packing computer, tap \"Pair phone\" and scan the QR on screen (or use the phone camera app)")}</p>
          <div className="mt-3">
            <ScanInput autoFocus={false} placeholder={t("สแกน QR หรือวางลิงก์จับคู่", "Scan the QR or paste the pairing link")} onScan={(code) => { const c = parsePairCode(code); if (c) { setPairErr(false); onPair(c); } else setPairErr(true); }} />
          </div>
          {pairErr && <p className="mt-2 text-sm text-red-700">{t("ไม่ใช่ QR จับคู่ — สแกน QR ที่จอคอมในหน้าแพ็ค", "That's not a pairing QR — scan the QR on the computer's packing page")}</p>}
        </div>
        <SwitchModes onSwitch={onSwitch} />
      </div>
    );
  }
  return <Paired ch={ch} packerName={packerName} onUnpair={onUnpair} onSwitch={onSwitch} />;
}

function Paired({ ch, packerName, onUnpair, onSwitch }: { ch: string; packerName: string; onUnpair: () => void; onSwitch: (m: PhoneMode) => void }) {
  const t = useT();
  const r = useRemotePhone(ch, packerName, onUnpair);
  const [now, setNow] = useState(() => Date.now());
  const [joinedAt] = useState(() => Date.now());
  useEffect(() => { const i = window.setInterval(() => setNow(Date.now()), 2000); return () => window.clearInterval(i); }, []);
  // ผลจากคอม → สั่นตาม (ถูก/เตือน/ผิด)
  const lastFlash = useRef<string>("");
  const flash = r.state?.flash ?? null;
  useEffect(() => {
    if (!flash) return;
    const key = `${r.state?.at}|${flash.text}`;
    if (key === lastFlash.current) return;
    lastFlash.current = key;
    vibrateFor(flash.tone === "ok" ? "ok" : flash.tone === "error" ? "error" : flash.tone === "warn" ? "warn" : "ok");
  }, [flash, r.state?.at]);

  const pcGone = r.lastAt ? isStale(r.lastAt, now, PC_STALE_MS) : now - joinedAt > PC_STALE_MS;
  const s = r.state;
  return (
    <div className="flex flex-col gap-3 pb-28">
      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
        <Icon name="link" className={pcGone ? "text-slate-400" : "text-emerald-600"} />
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">
          {pcGone ? t("ยังไม่เจอคอม", "Computer not found") : t(`เชื่อม ${s?.station || "คอม"} แล้ว`, `Linked to ${s?.station || "computer"}`)}
          <span className="ml-1 text-xs font-normal text-slate-500">{t("· มือถือไม่อัดคลิป", "· phone doesn't record")}</span>
        </p>
        <button type="button" onClick={() => { r.bye(); onUnpair(); }} className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600">{t("ยกเลิกจับคู่", "Unpair")}</button>
      </div>

      {pcGone && (
        <div className="rounded-xl border-2 border-red-300 bg-red-50 p-3">
          <p className="font-semibold text-red-800">{r.lastAt ? t("คอมหลุด — รหัสที่ยิงตอนนี้จะไม่ถึงคอม", "Computer disconnected — scans won't reach it now") : t("ยังไม่เจอคอม — เปิดหน้าแพ็คที่คอมค้างไว้", "No computer yet — keep the packing page open on the computer")}</p>
          <p className="mt-1 text-sm text-red-700">{t("รอให้คอมกลับมา หรือสลับไปแพ็คในมือถือ:", "Wait for it, or switch to packing on this phone:")}</p>
          <SwitchModes onSwitch={onSwitch} compact />
        </div>
      )}

      <ScanInput autoFocus={false} scanGun onScan={(code) => r.scan(code)} placeholder={t("ยิงบาร์โค้ด (กล้อง/เครื่องยิง) หรือพิมพ์รหัส", "Scan (camera / scanner) or type a code")} />

      {flash && <div role="status" className={`rounded-xl px-4 py-3 text-base font-semibold ${TONE[flash.tone]}`}>{flash.text}</div>}

      {s?.order_no ? (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2">
            <p className="min-w-0 flex-1 truncate font-bold text-slate-900">{s.order_no}</p>
            {s.box && <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-sm font-semibold">{t("กล่อง", "Box")} {s.box}</span>}
            <span className={`text-sm font-bold tabular-nums ${s.done >= s.total ? "text-emerald-700" : "text-slate-600"}`}>{s.done}/{s.total}</span>
          </div>
          <ul className="divide-y divide-slate-100">
            {s.lines.map((l, i) => (
              <li key={`${l.code}-${i}`} className={`flex items-center gap-2 px-3 py-2 text-sm ${l.n >= l.qty ? "bg-emerald-50 text-emerald-800" : "text-slate-700"}`}>
                <span className="w-5 text-center">{l.n >= l.qty ? "✓" : "○"}</span>
                <span className="min-w-0 flex-1 truncate"><b>{l.code}</b> {l.name}</span>
                <span className="font-bold tabular-nums">{l.n}/{l.qty}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : !pcGone && <p className="rounded-xl border-2 border-dashed border-slate-300 bg-white p-6 text-center text-slate-600">{t("ยิงใบปะหน้าเพื่อเปิดออเดอร์ที่คอม", "Scan a shipping label to open the order on the computer")}</p>}

      {s?.order_no && (
        <div className="fixed inset-x-0 bottom-0 z-[35] flex gap-2 border-t border-slate-200 bg-white p-3 shadow-lg" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 0.75rem)" }}>
          <button type="button" onClick={() => r.cmd("done")} className="min-h-[64px] flex-1 rounded-xl bg-emerald-600 text-xl font-bold text-white">{t("แพ็คเสร็จ", "Done packing")} <span className="text-base tabular-nums opacity-90">{s.done}/{s.total}</span></button>
          <button type="button" onClick={() => r.cmd("undo")} aria-label={t("ย้อนการยิง", "Undo scan")} className="flex min-h-[64px] w-[56px] flex-col items-center justify-center rounded-xl border-2 border-slate-200 text-xs text-slate-600"><Icon name="back" className="text-lg" />{t("ย้อน", "Undo")}</button>
          <button type="button" onClick={() => r.cmd("defect")} className="flex min-h-[64px] w-[64px] flex-col items-center justify-center rounded-xl border-2 border-orange-300 text-xs font-semibold text-orange-700"><Icon name="warning" className="text-lg" />{t("ของเสีย", "Defect")}</button>
          <button type="button" onClick={() => r.cmd("problem")} className="flex min-h-[64px] w-[64px] flex-col items-center justify-center rounded-xl border-2 border-red-300 text-xs font-semibold text-red-700"><Icon name="cancel" className="text-lg" />{t("มีปัญหา", "Problem")}</button>
        </div>
      )}
      <p className="text-center text-xs text-slate-500">{t("ของเสีย / มีปัญหา จะเปิดฟอร์มที่คอม ให้กรอกต่อที่คอม", "Defect / Problem opens the form on the computer — fill it in there")}</p>
    </div>
  );
}

function SwitchModes({ onSwitch, compact = false }: { onSwitch: (m: PhoneMode) => void; compact?: boolean }) {
  const t = useT();
  return (
    <div className={`flex flex-wrap gap-2 ${compact ? "mt-2" : ""}`}>
      <button type="button" onClick={() => onSwitch("gun")} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">{t("ใช้เครื่องยิงต่อมือถือ (อัดคลิปในมือถือ)", "Use a scanner on this phone (phone records)")}</button>
      <button type="button" onClick={() => onSwitch("camera")} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">{t("ใช้กล้องมือถือยิง (ไม่มีคลิป)", "Scan with phone camera (no clip)")}</button>
    </div>
  );
}
