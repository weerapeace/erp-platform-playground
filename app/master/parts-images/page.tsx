"use client";

/**
 * รูปอะไหล่สำหรับค้นด้วยรูป (/master/parts-images) — เจ้าของสั่ง 2026-12-03 (ข้อเสนอ 3)
 *   ① ภาพรวมรายหมวด: มีรูปกี่ % · ตัวที่ใช้ในสูตร BOM มีรูปกี่ % · เก็บเข้าระบบค้นแล้วกี่รูป
 *   ② ปุ่ม "เก็บรูปเข้าระบบค้น" (เฉพาะผู้ดูแลศูนย์ AI · เสียเงิน ~0.005 บาท/รูป) ทำทีละชุดจนครบ
 *   ③ รายการ "ยังไม่มีรูป" เรียงตามใช้ในสูตร BOM บ่อยสุด → กด "ถ่าย/ใส่รูป" ได้ทันที (มือถือเปิดกล้อง) + ย้อนกลับได้
 * ของกลาง: MiniTable · Pager · ConfirmDialog · useToast · Icon · API /api/admin/image-embeddings + /api/bom/components/image-photo
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { Pager } from "@/components/pager";
import { ConfirmDialog } from "@/components/modal";
import { LoadingState, ErrorState } from "@/components/state-views";

type GroupStat = { id: string; code: string; name: string; total: number; with_image: number; indexed: number; to_index: number; used_in_bom: number; used_with_image: number };
type Missing = { id: string; code: string; name: string; group: string; bom_uses: number };

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

async function shrink(file: Blob, max = 1280): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext("2d")?.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise<Blob>((res) => c.toBlob((b) => res(b ?? file), "image/jpeg", 0.88));
  } catch { return file; }
}

export default function PartsImagesPage() {
  const { can } = useAuth();
  const toast = useToast();
  const isAiAdmin = can("admin.paid_services");
  const [stats, setStats] = useState<{ ready: boolean; groups: GroupStat[] } | null>(null);
  const [err, setErr] = useState("");
  const [group, setGroup] = useState("");
  const [page, setPage] = useState(0);
  const [missing, setMissing] = useState<{ rows: Missing[]; total: number } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [run, setRun] = useState<{ done: number; failed: number; remaining: number; running: boolean; wait?: number } | null>(null);
  const stopRef = useRef(false);   // ออกจากหน้า = หยุดวน (ไม่ยิง API ต่อเบื้องหลัง)
  useEffect(() => () => { stopRef.current = true; }, []);
  const fileRef = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<Missing | null>(null);

  const loadStats = useCallback(async () => {
    setErr("");
    try {
      const r = await apiFetch("/api/admin/image-embeddings", { cache: "no-store" }); const j = await r.json();
      if (!r.ok) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setStats(j);
      setGroup((g) => g || (j.groups as GroupStat[]).find((x) => x.name === "อะไหล่")?.id || "");
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
  }, []);
  const loadMissing = useCallback(async () => {
    setMissing(null);
    const r = await apiFetch(`/api/admin/image-embeddings?view=missing&group=${encodeURIComponent(group)}&page=${page}`, { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    setMissing({ rows: (j.rows ?? []) as Missing[], total: Number(j.total) || 0 });
  }, [group, page]);
  useEffect(() => { void loadStats(); }, [loadStats]);
  useEffect(() => { if (stats) void loadMissing(); }, [stats, loadMissing]);

  const toIndex = stats?.groups.reduce((s, g) => s + g.to_index, 0) ?? 0;

  const runIndex = async () => {
    setConfirm(false);
    stopRef.current = false;
    let done = 0, failed = 0, remaining = toIndex, stuck = 0, stopped = false;
    const skip: string[] = [];   // รหัสที่รูปเสียจริง — ส่งให้ API ข้าม ไม่ค้างหัวคิว
    setRun({ done, failed, remaining, running: true });
    try {
      for (let guard = 0; guard < 400 && remaining > 0 && !stopRef.current; guard++) {
        const r = await apiFetch("/api/admin/image-embeddings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ limit: 24, skip }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { toast.error(j.error || "เก็บรูปไม่สำเร็จ"); stopped = true; break; }
        const bad = ((j.failed ?? []) as { code: string }[]).map((f) => f.code);
        skip.push(...bad);
        done += Number(j.done) || 0; failed += bad.length; remaining = Number(j.remaining) || 0;
        setRun({ done, failed, remaining, running: true });
        if (Number(j.rateLimited) > 0) {
          // Google จำกัดต่อนาที (บัญชีฟรี ~100 รูป/นาที) → รอ 60 วิแล้วทำต่อเอง · ไม่คืบ 5 รอบติด = หยุด
          stuck = j.done ? 0 : stuck + 1;
          if (stuck >= 5) { toast.error("Google ยังไม่ให้ส่งรูปเพิ่ม (เกินโควตา) — ลองกดใหม่ภายหลัง"); stopped = true; break; }
          for (let s = 60; s > 0 && !stopRef.current; s--) {
            setRun({ done, failed, remaining, running: true, wait: s });
            await new Promise((res) => setTimeout(res, 1000));
          }
          continue;
        }
        if (!j.done && !bad.length) break;   // ไม่คืบเลย → หยุด ไม่วนเสียเงินซ้ำ
      }
      if (!stopped) toast.success(`เก็บรูปเข้าระบบค้นแล้ว ${done} รูป${failed ? ` · อ่านไม่ได้ ${failed} รูป` : ""}`);
    } finally {
      setRun((x) => (x ? { ...x, running: false } : x));
      void loadStats();
    }
  };

  const onFile = async (f: File | undefined) => {
    const t = target;
    if (!f || !t) return;
    const fd = new FormData();
    fd.append("sku_id", t.id); fd.append("image", await shrink(f), "photo.jpg");
    const r = await apiFetch("/api/bom/components/image-photo", { method: "POST", body: fd });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error || "ใส่รูปไม่สำเร็จ"); return; }
    setMissing((m) => (m ? { rows: m.rows.filter((x) => x.id !== t.id), total: m.total - 1 } : m));
    toast.undo(`ใส่รูปให้ ${t.code} แล้ว`, async () => {
      const u = await apiFetch(`/api/bom/components/image-photo?id=${j.id}`, { method: "DELETE" });
      if (u.ok) { toast.success("ย้อนกลับแล้ว"); void loadMissing(); } else toast.error("ย้อนกลับไม่สำเร็จ");
    }, { ms: 10000 });
  };

  const cols: MiniColumn<Missing>[] = [
    { key: "code", header: "รหัส", width: "9rem", cell: (r) => <code className="text-xs">{r.code}</code> },
    { key: "name", header: "ชื่อ", width: "1fr", cell: (r) => <span className="text-sm">{r.name}</span> },
    { key: "uses", header: "ใช้ในสูตร BOM", width: "7rem", align: "right", cell: (r) => (r.bom_uses ? `${r.bom_uses} สูตร` : <span className="text-slate-300">—</span>) },
    { key: "act", header: "", width: "8rem", align: "right", cell: (r) => (
      <button type="button" onClick={() => { setTarget(r); fileRef.current?.click(); }}
        className="h-8 px-2.5 text-xs border border-blue-200 text-blue-700 rounded-lg hover:bg-blue-50 inline-flex items-center gap-1"><Icon name="camera" size={14} /> ถ่าย/ใส่รูป</button>
    ) },
  ];

  if (err) return <div className="p-4"><ErrorState title="โหลดข้อมูลไม่สำเร็จ" hint={err} onRetry={() => void loadStats()} /></div>;
  if (!stats) return <div className="p-4"><LoadingState label="กำลังนับรูปอะไหล่…" /></div>;

  return (
    <div className="p-3 sm:p-5 space-y-4 max-w-6xl">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1 min-w-0">
          <h1 className="text-lg font-semibold text-slate-800">รูปอะไหล่สำหรับค้นด้วยรูป</h1>
          <p className="text-sm text-slate-500">ระบบค้นด้วยรูปหาเจอเฉพาะวัตถุดิบที่มีรูป · ไล่ถ่ายตัวที่ใช้ในสูตร BOM บ่อยก่อน</p>
        </div>
        {isAiAdmin && (
          <button type="button" disabled={!stats.ready || !toIndex || run?.running} onClick={() => setConfirm(true)}
            className="h-9 px-3 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 inline-flex items-center gap-1.5">
            <Icon name="upload" size={16} /> {run?.running ? (run.wait ? `รอโควตา Google ${run.wait} วิ… (${run.done} / ${run.done + run.remaining})` : `กำลังเก็บ… ${run.done} / ${run.done + run.remaining}`) :`เก็บรูปเข้าระบบค้น (${toIndex.toLocaleString()} รูป)`}
          </button>
        )}
      </div>
      {!stats.ready && (
        <div className="px-3 py-2 text-[13px] rounded-lg bg-amber-50 border border-amber-200 text-amber-800">ยังไม่ได้ตั้งรหัส Gemini (GEMINI_API_KEY ใน Vercel) หรือปิดฟีเจอร์ "สแกนหาอะไหล่ด้วยรูป" ในศูนย์ AI ที่เสียเงิน — ใส่รูปได้แต่ยังค้นไม่ได้</div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
        {stats.groups.map((g) => (
          <button key={g.id} type="button" onClick={() => { setGroup(g.id); setPage(0); }}
            className={`text-left p-3 rounded-xl border ${group === g.id ? "border-blue-400 bg-blue-50/50" : "border-slate-200 bg-white hover:border-slate-300"}`}>
            <div className="text-sm font-medium text-slate-700">{g.name}</div>
            <div className="text-2xl font-semibold text-slate-800">{pct(g.with_image, g.total)}%<span className="text-xs font-normal text-slate-400"> มีรูป</span></div>
            <div className="text-[11px] text-slate-500">{g.with_image.toLocaleString()} / {g.total.toLocaleString()} ตัว</div>
            <div className="text-[11px] text-slate-500">ใช้ใน BOM มีรูป {g.used_with_image} / {g.used_in_bom}</div>
            <div className="text-[11px] text-slate-400">ค้นได้แล้ว {g.indexed.toLocaleString()}{g.to_index ? ` · รอเก็บ ${g.to_index}` : ""}</div>
          </button>
        ))}
      </div>

      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />

      <div className="space-y-2">
        {!missing && <LoadingState label="กำลังโหลดรายการที่ยังไม่มีรูป…" />}
        {missing && (
          <>
            <MiniTable rows={missing.rows} columns={cols} rowKey={(r) => r.id} hideSearch
              title={`ยังไม่มีรูป · ${stats.groups.find((g) => g.id === group)?.name ?? "ทุกหมวด"} (${missing.total.toLocaleString()} ตัว)`}
              emptyText="หมวดนี้มีรูปครบแล้ว"
              layout="table" renderCard={(r) => (
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1"><code className="text-[11px] text-slate-500">{r.code}</code><div className="text-sm leading-tight">{r.name}</div><div className="text-[11px] text-slate-400">{r.bom_uses ? `ใช้ใน ${r.bom_uses} สูตร` : "ยังไม่ใช้ในสูตร"}</div></div>
                  <button type="button" onClick={() => { setTarget(r); fileRef.current?.click(); }} className="h-9 px-3 text-xs border border-blue-200 text-blue-700 rounded-lg inline-flex items-center gap-1 shrink-0"><Icon name="camera" size={14} /> ถ่ายรูป</button>
                </div>
              )} />
            <Pager page={page} pageSize={50} count={missing.rows.length} total={missing.total} onPage={setPage} hideWhenSingle />
          </>
        )}
      </div>

      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={() => void runIndex()}
        title="เก็บรูปเข้าระบบค้น"
        message={`ทำลายนิ้วมือรูปปกที่ยังไม่ได้ทำ ${toIndex.toLocaleString()} รูป · ค่าใช้จ่ายประมาณ ${Math.max(1, Math.ceil(toIndex * 0.005)).toLocaleString()} บาท (ลงยอดในศูนย์ AI ที่เสียเงิน) · ใช้เวลาไม่กี่นาที`}
        confirmText="เริ่มเก็บ" />
    </div>
  );
}
