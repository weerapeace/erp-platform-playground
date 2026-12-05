"use client";
/**
 * 🖼 เปลี่ยนปกโปรทุกร้าน — ชิ้นเล็กที่ใช้หลายจุดในหน้า (ป้ายสถานะ · รูปย่อ · แปลงเวลาไทย · แถบความคืบหน้า)
 */
import { campaignProgress, type TargetCounts, type Tone } from "@/lib/promo-cover";

const TONE: Record<Tone, string> = {
  neutral: "bg-slate-100 text-slate-700",
  info: "bg-sky-50 text-sky-700",
  ok: "bg-emerald-50 text-emerald-700",
  warn: "bg-amber-50 text-amber-800",
  bad: "bg-rose-50 text-rose-700",
  muted: "bg-slate-50 text-slate-500",
};
export function Pill({ tone, children, className = "" }: { tone: Tone; children: React.ReactNode; className?: string }) {
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[12px] ${TONE[tone]} ${className}`}>{children}</span>;
}

/** รูปย่อจัตุรัส · ไม่มีรูป = กล่องเส้นประพร้อมข้อความ */
export function Thumb({ src, label, size = 56, accent = false }: { src: string | null; label?: string; size?: number; accent?: boolean }) {
  const box = { width: size, height: size };
  if (!src) return <div style={box} className="flex shrink-0 items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50 px-1 text-center text-[11px] leading-tight text-slate-400">{label ?? "ไม่มีรูป"}</div>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={label ?? ""} style={box} loading="lazy" className={`shrink-0 rounded-md bg-white object-cover ${accent ? "ring-2 ring-orange-400" : "border border-slate-200"}`} />;
}

/** ISO → ค่าในช่องวันเวลา (YYYY-MM-DDTHH:mm เวลาไทย) */
export function isoToLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  return new Date(t + 7 * 3600_000).toISOString().slice(0, 16);
}
/** ค่าในช่องวันเวลา (เวลาไทย) → ISO · ว่าง = null */
export function localToIso(v: string): string | null {
  if (!v || v.length < 16) return null;
  const t = Date.parse(`${v.slice(0, 16)}:00+07:00`);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/** ความคืบหน้าชุดโปร (รายการซ้าย): "ขึ้นแล้ว · รอร้านตรวจ · ล้มเหลว จาก N" + แถบเขียว/เหลือง/แดง — รอร้านตรวจไม่นับเป็นขึ้นแล้ว */
export function ProgressLine({ n }: { n: TargetCounts }) {
  const p = campaignProgress(n);
  const w = (x: number) => `${p.total ? (x / p.total) * 100 : 0}%`;
  return (
    <div className="mt-1.5">
      <div className="flex h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden>
        <div className="bg-emerald-500" style={{ width: w(p.applied) }} />
        <div className="bg-amber-400" style={{ width: w(p.review) }} />
        <div className="bg-rose-500" style={{ width: w(p.bad) }} />
      </div>
      <p className="mt-1 text-[11px] text-slate-500">
        <span className="text-emerald-700">ขึ้นแล้ว {p.applied}</span>
        {p.review > 0 && <> · <span className="text-amber-700">รอร้านตรวจ {p.review}</span></>}
        {" · "}<span className={p.bad ? "text-rose-700" : ""}>ล้มเหลว {p.bad}</span>
        {p.pending > 0 && <> · รอส่ง {p.pending}</>}
        {" "}จาก {p.total}
      </p>
    </div>
  );
}
