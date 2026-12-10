"use client";
/**
 * หน้าลูกค้าตรวจแบบ (Vector Editor เซสชัน 11) — /approve-design/<token> · ไม่ต้องล็อกอิน
 *   ดูรูปตัวอย่าง (ลายน้ำ/ปิดดาวน์โหลดตามที่ทีมตั้ง) → อนุมัติ หรือ ขอแก้ + คอมเมนต์ · ตอบได้ครั้งเดียว
 *   ข้อมูลผ่าน /api/vector-approval/[token] เท่านั้น
 */
import { use, useCallback, useEffect, useState } from "react";

type Info = { needPin: boolean; title: string; note?: string | null; status?: string; customer_name?: string | null; customer_comment?: string | null; decided_at?: string | null; expires_at?: string; watermark?: boolean; allow_download?: boolean };

const WM = `url("data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="260" height="160"><text x="20" y="100" transform="rotate(-24 130 80)" font-family="sans-serif" font-size="18" fill="rgba(0,0,0,0.13)">ตัวอย่างเพื่อตรวจแบบ</text></svg>')}")`;

export default function ApproveDesignPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const api = `/api/vector-approval/${encodeURIComponent(token)}`;
  const [info, setInfo] = useState<Info | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [pinTry, setPinTry] = useState("");
  const [mode, setMode] = useState<"approve" | "changes" | null>(null);
  const [name, setName] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [sendErr, setSendErr] = useState<string | null>(null);

  const load = useCallback(async (p: string) => {
    try {
      const res = await fetch(api, { headers: p ? { "x-pin": p } : {}, cache: "no-store" });
      const j = await res.json();
      if (!res.ok || j.error) { setErr(j.error || "เปิดลิงก์ไม่สำเร็จ"); return; }
      setInfo(j.data); setErr(null);
      if (!j.data.needPin) setPin(p);
    } catch { setErr("เชื่อมต่อไม่สำเร็จ ลองใหม่อีกครั้ง"); }
  }, [api]);
  useEffect(() => { void load(""); }, [load]);

  const send = async () => {
    if (!mode) return;
    if (mode === "changes" && !comment.trim()) { setSendErr("บอกสิ่งที่อยากให้แก้ด้วยนะคะ"); return; }
    setBusy(true); setSendErr(null);
    try {
      const res = await fetch(api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision: mode, name, comment, pin }) });
      const j = await res.json();
      if (!res.ok || j.error) { setSendErr(j.error || "ส่งไม่สำเร็จ"); return; }
      await load(pin);
    } catch { setSendErr("ส่งไม่สำเร็จ ลองใหม่อีกครั้ง"); } finally { setBusy(false); }
  };

  const shell = (body: React.ReactNode) => (
    <main className="min-h-screen bg-[#F6F6F4] px-4 py-6 text-[#1C1C1B]">
      <div className="mx-auto max-w-3xl">{body}</div>
    </main>
  );
  if (err) return shell(<div className="rounded-xl border border-[#E6E5E1] bg-white p-6 text-center text-[15px]">{err}</div>);
  if (!info) return shell(<div className="p-6 text-center text-[#8A8984]">กำลังเปิดแบบงาน…</div>);
  if (info.needPin) return shell(
    <form onSubmit={(e) => { e.preventDefault(); void load(pinTry); }} className="mx-auto max-w-sm space-y-3 rounded-xl border border-[#E6E5E1] bg-white p-6">
      <h1 className="text-[17px] font-semibold">{info.title}</h1>
      <p className="text-[14px] text-[#6B6B66]">ใส่รหัสที่ทีมงานแจ้งเพื่อดูแบบงาน</p>
      <input value={pinTry} onChange={(e) => setPinTry(e.target.value)} inputMode="numeric" autoFocus className="h-11 w-full rounded-lg border border-[#D9D8D3] px-3 text-[16px]" aria-label="รหัส" />
      <button type="submit" className="h-11 w-full rounded-lg bg-[#1C1C1B] text-[15px] font-medium text-white">ดูแบบงาน</button>
    </form>,
  );

  const imgSrc = `${api}?img=1${pin ? `&pin=${encodeURIComponent(pin)}` : ""}`;
  const done = info.status === "approved" || info.status === "changes";
  return shell(
    <div className="space-y-4">
      <header>
        <h1 className="text-[19px] font-semibold">{info.title}</h1>
        {info.note && <p className="mt-1 whitespace-pre-wrap text-[14px] text-[#4A4A46]">{info.note}</p>}
        {info.expires_at && <p className="mt-1 text-[12px] text-[#8A8984]">ลิงก์ใช้ได้ถึง {new Date(info.expires_at).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" })}</p>}
      </header>
      <div className="relative overflow-hidden rounded-xl border border-[#E6E5E1] bg-white" onContextMenu={info.allow_download ? undefined : (e) => e.preventDefault()}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imgSrc} alt="แบบงาน" draggable={!!info.allow_download} className="mx-auto block max-h-[70vh] w-auto max-w-full select-none" />
        {info.watermark && <div aria-hidden className="pointer-events-none absolute inset-0" style={{ backgroundImage: WM }} />}
      </div>
      {info.allow_download && <a href={imgSrc} download="design.png" className="inline-block text-[14px] text-[#2B55C8] underline">ดาวน์โหลดรูป</a>}

      {done ? (
        <div className={`rounded-xl border p-4 text-[15px] ${info.status === "approved" ? "border-[#BFDCC3] bg-[#F0F8F1] text-[#2F6B3A]" : "border-[#F2C7C2] bg-[#FDF3F2] text-[#9B2C20]"}`}>
          {info.status === "approved" ? "อนุมัติแบบนี้แล้ว ขอบคุณค่ะ ทีมงานจะดำเนินการต่อ" : "ส่งคำขอแก้ให้ทีมงานแล้ว ขอบคุณค่ะ"}
          {info.customer_comment && <p className="mt-2 whitespace-pre-wrap text-[14px] text-[#4A4A46]">“{info.customer_comment}”</p>}
        </div>
      ) : (
        <section className="space-y-3 rounded-xl border border-[#E6E5E1] bg-white p-4">
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setMode("approve")} className={`h-12 rounded-lg border text-[15px] font-medium ${mode === "approve" ? "border-[#2F8A3E] bg-[#2F8A3E] text-white" : "border-[#BFDCC3] text-[#2F6B3A]"}`}>อนุมัติแบบนี้</button>
            <button type="button" onClick={() => setMode("changes")} className={`h-12 rounded-lg border text-[15px] font-medium ${mode === "changes" ? "border-[#C2410C] bg-[#C2410C] text-white" : "border-[#F2C7C2] text-[#9B2C20]"}`}>ขอแก้</button>
          </div>
          {mode && (
            <>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="ชื่อผู้ตอบ (ไม่บังคับ)" className="h-11 w-full rounded-lg border border-[#D9D8D3] px-3 text-[15px]" />
              <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={4} placeholder={mode === "changes" ? "อยากให้แก้ตรงไหน อย่างไร" : "ข้อความถึงทีมงาน (ไม่บังคับ)"} className="w-full rounded-lg border border-[#D9D8D3] p-3 text-[15px]" />
              {sendErr && <p className="text-[14px] text-[#B42318]">{sendErr}</p>}
              <button type="button" disabled={busy} onClick={() => void send()} className="h-12 w-full rounded-lg bg-[#1C1C1B] text-[15px] font-medium text-white disabled:opacity-50">{busy ? "กำลังส่ง…" : mode === "approve" ? "ยืนยันอนุมัติ" : "ส่งคำขอแก้"}</button>
              <p className="text-center text-[12px] text-[#8A8984]">ตอบได้ครั้งเดียว · ถ้าต้องการเปลี่ยนภายหลัง ติดต่อทีมงาน</p>
            </>
          )}
        </section>
      )}
    </div>,
  );
}
