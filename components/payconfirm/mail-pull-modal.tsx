"use client";
/**
 * ป๊อป "ดึงเมลแจ้งโอน" (PayConfirm เฟส 2 · สเปก 5.2) — เลือกกล่องเมล · ช่วงเวลา (วันนี้/7/30 วัน/เลือกเดือน/กำหนดเอง)
 *   → ตรวจก่อนดึง (เจอ / เคยนำเข้า=ข้าม / ใหม่ + ตัวอย่าง) → ยืนยัน → นำเข้าทีละชุด (≤15 ฉบับ/รอบ วนจนครบ)
 *   ใช้การเชื่อม Gmail ของกลาง (อ่านอย่างเดียว) · API /api/payconfirm/mail · audit ที่ API
 */
import { useCallback, useEffect, useState } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { DateInput } from "@/components/date-input";
import { LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { formatDateTime } from "@/lib/date";
import { startGmailConnect, onGmailConnected } from "@/lib/gmail-connect-client";
import type { MailRangePreset, PayConfirmMailSettings } from "@/lib/payconfirm-mail";
import { money, readJson } from "./shared";

type Conn = { email: string; last_error: string };
type BoxSum = { email: string; error: string; reconnect: boolean; found: number; known: number; fresh: number };
type Item = { box: string; id: string; subject: string; from: string; date: string | null; bank: string; amount: number | null; direction: "in" | "out" | null };
type Preview = { boxes: BoxSum[]; total: { found: number; known: number; fresh: number }; items: Item[] };
type Result = { imported: number; incoming: number; autoCut: number; failed: number; errors: string[] };

const PRESETS: { key: MailRangePreset; label: string }[] = [
  { key: "today", label: "วันนี้" }, { key: "7d", label: "7 วัน" }, { key: "30d", label: "30 วัน" }, { key: "month", label: "เลือกเดือน" }, { key: "custom", label: "กำหนดเอง" },
];
const thisMonth = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);

export function MailPullModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [conns, setConns] = useState<Conn[]>([]);
  const [settings, setSettings] = useState<PayConfirmMailSettings | null>(null);
  const [lastRun, setLastRun] = useState<{ at: string; auto: boolean; imported: number } | null>(null);
  const [boxes, setBoxes] = useState<string[]>([]);
  const [preset, setPreset] = useState<MailRangePreset>("7d");
  const [month, setMonth] = useState(thisMonth());
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [checking, setChecking] = useState(false);
  const [ask, setAsk] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [newBox, setNewBox] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const res = await apiFetch("/api/payconfirm/mail");
    const j = await readJson(res);
    if (res.ok && !j.error) {
      const c = (j.connections ?? []) as Conn[];
      const s = j.settings as PayConfirmMailSettings;
      setConns(c); setSettings(s); setConfigured(j.configured !== false);
      setLastRun((j.lastRun as typeof lastRun) ?? null);
      const saved = s.boxes.filter((b) => c.some((x) => x.email.toLowerCase() === b));
      setBoxes(saved.length ? saved : c.length === 1 ? [c[0].email.toLowerCase()] : []);
    } else toast.error(String(j.error || "โหลดไม่สำเร็จ"));
    setLoading(false);
  }, [toast]);
  useEffect(() => { if (open) load(); }, [open, load]);
  useEffect(() => onGmailConnected(() => { load(); }), [load]);
  useEffect(() => { setPreview(null); setResult(null); }, [boxes, preset, month, from, to]);

  const range = { preset, month, from, to };
  const send = async (action: "preview" | "import") => {
    const res = await apiFetch("/api/payconfirm/mail", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, boxes, range }) });
    const j = await readJson(res);
    if (!res.ok || j.error) throw new Error(String(j.error || "ทำรายการไม่สำเร็จ"));
    return j;
  };

  const check = async () => {
    if (!boxes.length) return toast.warning("เลือกกล่องเมลก่อน");
    setChecking(true);
    try { setPreview((await send("preview")) as unknown as Preview); }
    catch (e) { toast.error((e as Error).message); }
    finally { setChecking(false); }
  };

  const runImport = async () => {
    setImporting(true); setProgress(0);
    const sum: Result = { imported: 0, incoming: 0, autoCut: 0, failed: 0, errors: [] };
    try {
      for (let round = 0; round < 12; round++) {
        const j = await send("import");
        sum.imported += Number(j.imported ?? 0); sum.incoming += Number(j.incoming ?? 0); sum.autoCut += Number(j.autoCut ?? 0); sum.failed += Number(j.failed ?? 0);
        sum.errors.push(...((j.errors ?? []) as string[]));
        setProgress(sum.imported + sum.incoming);
        if (!Number(j.remaining ?? 0)) break;
      }
      setResult(sum); setAsk(false);
      toast.success(`นำเข้าเมลแล้ว ${sum.imported + sum.incoming} ฉบับ`);
    } catch (e) { toast.error((e as Error).message); setAsk(false); }
    finally { setImporting(false); }
  };

  const connect = async () => {
    const email = newBox.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return toast.warning("ใส่อีเมลที่จะเชื่อม");
    const r = await startGmailConnect(email, "/cashflow/payconfirm");
    if (r.error) toast.error(r.error); else toast.info("ล็อกอิน Gmail ในหน้าต่างใหม่ แล้วกลับมาหน้านี้");
  };

  const toggleBox = (e: string) => setBoxes((b) => (b.includes(e) ? b.filter((x) => x !== e) : [...b, e]));
  const fresh = preview?.total.fresh ?? 0;

  return (
    <ERPModal open={open} onClose={onClose} title="ดึงเมลแจ้งโอน" size="md" defaultExpanded={false} storageKey="payconfirm-mail" hasUnsavedChanges={importing}>
      {loading ? <LoadingState rows={4} /> : !configured ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">ระบบยังไม่ได้ตั้งค่าการเชื่อม Gmail (ผู้ดูแลต้องตั้งค่าก่อน · docs/gmail-connect-setup.md)</div>
      ) : (
        <div className="space-y-4 text-sm">
          <section>
            <div className="mb-1.5 text-xs text-slate-500">กล่องเมล (เชื่อม Gmail แบบอ่านอย่างเดียว)</div>
            {conns.length === 0 ? <div className="text-xs text-slate-500">ยังไม่มีกล่องที่เชื่อมไว้</div> : (
              <div className="flex flex-wrap gap-1.5">
                {conns.map((c) => {
                  const e = c.email.toLowerCase(); const on = boxes.includes(e);
                  return (
                    <button key={e} type="button" onClick={() => toggleBox(e)} title={c.last_error || e}
                      className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs ${on ? "border-blue-300 bg-blue-50 text-blue-800" : "border-slate-300 text-slate-700"}`}>
                      {on && <Icon value="i:check" size={12} />}{e}{c.last_error && <Icon value="i:alert-circle" size={12} />}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="mt-2 flex gap-1.5">
              <input value={newBox} onChange={(e) => setNewBox(e.target.value)} placeholder="เชื่อมกล่องใหม่ เช่น finance@company.co.th" className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-xs" />
              <button type="button" onClick={connect} className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50">เชื่อม Gmail</button>
            </div>
          </section>

          <section>
            <div className="mb-1.5 text-xs text-slate-500">ธนาคาร (แก้ผู้ส่งได้ที่ปุ่มตั้งค่า)</div>
            <div className="flex flex-wrap gap-1.5">
              {(settings?.banks ?? []).map((b) => (
                <span key={b.key} title={b.from.join(", ") || "ยังไม่ได้ตั้งผู้ส่ง"} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700">{b.label}{b.from.length ? "" : " (ยังไม่ตั้งผู้ส่ง)"}</span>
              ))}
            </div>
          </section>

          <section>
            <div className="mb-1.5 flex items-center gap-1 text-xs text-slate-500"><Icon value="i:calendar" size={13} /> ช่วงเวลา</div>
            <div className="inline-flex overflow-hidden rounded border border-slate-300">
              {PRESETS.map((p) => (
                <button key={p.key} type="button" onClick={() => setPreset(p.key)}
                  className={`border-r border-slate-200 px-2.5 py-1.5 text-xs last:border-r-0 ${preset === p.key ? "bg-blue-50 text-blue-800" : "bg-white text-slate-700 hover:bg-slate-50"}`}>{p.label}</button>
              ))}
            </div>
            {preset === "month" && <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="mt-2 block rounded border border-slate-300 px-2 py-1 text-sm" />}
            {preset === "custom" && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <DateInput value={from} onChange={setFrom} className="rounded border border-slate-300 px-2 py-1 text-sm" />
                <span className="text-slate-400">ถึง</span>
                <DateInput value={to} onChange={setTo} className="rounded border border-slate-300 px-2 py-1 text-sm" />
              </div>
            )}
          </section>

          {!preview && !result && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-400">{lastRun ? `ดึงล่าสุด ${formatDateTime(lastRun.at)}${lastRun.auto ? " (อัตโนมัติ)" : ""} · ${lastRun.imported} ฉบับ` : "ยังไม่เคยดึง"}</span>
              <button type="button" onClick={check} disabled={checking} className="flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 hover:bg-slate-50 disabled:opacity-60">
                <Icon value="i:search" size={14} /> {checking ? "กำลังตรวจ…" : "ตรวจก่อนดึง"}
              </button>
            </div>
          )}

          {preview && !result && (
            <section className="space-y-2">
              <div className="grid grid-cols-3 gap-2 rounded-md bg-slate-50 p-2 text-center">
                <div><div className="text-lg font-medium">{preview.total.found}</div><div className="text-[11px] text-slate-500">เจอเมล</div></div>
                <div><div className="text-lg font-medium text-slate-500">{preview.total.known}</div><div className="text-[11px] text-slate-500">เคยนำเข้า (ข้าม)</div></div>
                <div><div className="text-lg font-medium text-emerald-700">{fresh}</div><div className="text-[11px] text-slate-500">ใหม่</div></div>
              </div>
              {preview.boxes.filter((b) => b.error).map((b) => (
                <div key={b.email} className="rounded border border-red-200 bg-red-50 px-2 py-1 text-xs text-red-700">{b.email}: {b.error}{b.reconnect ? " — กดเชื่อม Gmail กล่องนี้ใหม่" : ""}</div>
              ))}
              {preview.items.length > 0 && (
                <div className="max-h-56 divide-y divide-slate-100 overflow-auto rounded-md border border-slate-200">
                  {preview.items.map((it) => (
                    <div key={`${it.box}:${it.id}`} className="flex items-center gap-2 px-2 py-1.5 text-xs">
                      <Icon value="i:mail" size={14} />
                      <span className={`min-w-0 flex-1 truncate ${it.direction === "in" ? "text-slate-400" : ""}`}>{it.subject || "(ไม่มีหัวเรื่อง)"}{it.bank ? ` · ${it.bank}` : ""}{it.direction === "in" ? " · เงินเข้า" : ""}</span>
                      <span className="whitespace-nowrap text-slate-500">{it.date ? formatDateTime(it.date) : ""}</span>
                      {it.amount != null && <span className="whitespace-nowrap">฿{money(it.amount)}</span>}
                    </div>
                  ))}
                </div>
              )}
              {fresh > preview.items.length && <div className="text-[11px] text-slate-400">แสดงตัวอย่าง {preview.items.length} จาก {fresh} ฉบับใหม่</div>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setPreview(null)} className="rounded-md border border-slate-300 px-3 py-1.5">ย้อนกลับ</button>
                <button type="button" disabled={!fresh} onClick={() => setAsk(true)} className="rounded-md px-3 py-1.5 text-white disabled:opacity-50" style={{ background: "#E8590C" }}>นำเข้า {fresh} ฉบับ</button>
              </div>
            </section>
          )}

          {result && (
            <section className="space-y-2">
              <div className="rounded-md bg-emerald-50 p-3 text-emerald-800">
                นำเข้า {result.imported + result.incoming} ฉบับ · เงินออก {result.imported}{result.autoCut ? ` (ตัดเองแล้ว ${result.autoCut})` : ""} · เงินเข้า {result.incoming}{result.failed ? ` · ไม่สำเร็จ ${result.failed}` : ""}
              </div>
              {result.errors.slice(0, 5).map((e, i) => <div key={i} className="text-xs text-red-700">{e}</div>)}
              <div className="flex justify-end"><button type="button" onClick={onDone} className="rounded-md px-3 py-1.5 text-white" style={{ background: "#E8590C" }}>ไปดูรายการ</button></div>
            </section>
          )}
        </div>
      )}
      {ask && (
        <ConfirmDialog open onClose={() => { if (!importing) setAsk(false); }} onConfirm={runImport} loading={importing}
          title={`นำเข้าเมล ${fresh} ฉบับ?`} confirmText="นำเข้า" cancelText="ยกเลิก"
          message={importing ? `กำลังนำเข้า… ${progress} ฉบับ` : "ระบบจะอ่านยอดจากเมล แล้วหารายการต้องจ่ายที่ตรงให้ · เมลเงินเข้าไปแท็บแยก · ฉบับที่เคยนำเข้าจะข้าม · รายการที่นำเข้าซ่อนได้ภายหลัง"} />
      )}
    </ERPModal>
  );
}
