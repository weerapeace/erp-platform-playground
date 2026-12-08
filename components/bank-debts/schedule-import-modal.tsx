"use client";

/**
 * ป๊อป "นำเข้าตารางผ่อน" (สเปกการเงินข้อ 7.4) — รูป / ไฟล์ Excel-CSV / วางตาราง → คนตรวจทุกแถว → บันทึก
 * --------------------------------------------------------------------------
 * ขั้น 1 เลือกที่มา: รูปถ่าย (AI อ่านให้ · หลายรูป = หลายหน้า) · ไฟล์ .xlsx/.csv · วางจาก Excel
 * ขั้น 2 ตรวจ: แก้วันที่/เงินต้น/ดอกเบี้ยได้ทุกแถว · เพิ่ม/ลบแถว · แถวน่าสงสัยไฮไลต์เหลือง
 * ขั้น 3 กล่องยืนยัน → POST /api/loan-schedule/import (สร้างเวอร์ชันใหม่ ของเดิมเก็บเป็นประวัติ)
 *        → แจ้งผลมีปุ่ม "ย้อนกลับ" (กลับไปตารางเดิม)
 * บันทึกแล้วหน้ากระแสเงินสดนับงวดทันที (อ่านตารางเวอร์ชันที่ใช้อยู่)
 *
 * ของกลางที่ใช้: ERPModal · ConfirmDialog · ImageAttachKeys (ช่องแนบรูปกลาง) · DateInput · MoneyInput · toast.undo
 *               lib/loan-schedule-import (อ่าน/ตรวจแถว) · lib/paste-table
 */
import { useMemo, useState } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { ImageAttachKeys } from "@/components/image-attach";
import { DateInput } from "@/components/date-input";
import { MoneyInput } from "@/components/money-input";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { formatAmount } from "@/lib/money";
import { formatDate } from "@/lib/date";
import { parsePastedTable } from "@/lib/paste-table";
import {
  FLAG_LABEL, checkRows, fillFromTotal, parseScheduleGrid, rowsForSave, summarizeRows, type ImportRow,
} from "@/lib/loan-schedule-import";

type Source = "image" | "file" | "paste";
const SOURCES: { key: Source; label: string; icon: string; hint: string }[] = [
  { key: "image", label: "รูปถ่าย / แคปหน้าจอ", icon: "photo", hint: "AI อ่านให้ · ตารางยาวแนบได้หลายรูป" },
  { key: "file", label: "ไฟล์ Excel / CSV", icon: "file-spreadsheet", hint: "คอลัมน์: งวดที่ · วันครบกำหนด · เงินต้น · ดอกเบี้ย" },
  { key: "paste", label: "วางจาก Excel", icon: "clipboard-text", hint: "คัดลอกทั้งตารางมาวาง" },
];

const btn = "h-9 px-3 rounded-lg border text-sm inline-flex items-center gap-1.5 disabled:opacity-40";
const r2 = (n: number) => Math.round(n * 100) / 100;

export function ScheduleImportModal({
  open, onClose, contractId, contractLabel, principalHint, hasSchedule, onSaved,
}: {
  open: boolean;
  onClose: () => void;
  contractId: string;
  contractLabel?: string;
  /** เงินต้นตามสัญญา/คงเหลือ — ไว้เทียบกับเงินต้นรวมที่นำเข้า */
  principalHint?: number;
  /** มีตารางผ่อนอยู่แล้ว → เตือนว่าจะสร้างเวอร์ชันใหม่ (ของเดิมเก็บเป็นประวัติ) */
  hasSchedule?: boolean;
  onSaved?: () => void | Promise<void>;
}) {
  const toast = useToast();
  const [source, setSource] = useState<Source>("image");
  const [keys, setKeys] = useState<string[]>([]);
  const [pasteText, setPasteText] = useState("");
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);

  const reset = () => { setRows(null); setNotes([]); setErr(""); setKeys([]); setPasteText(""); setConfirm(false); };
  const close = () => { reset(); onClose(); };

  const flags = useMemo(() => (rows ? checkRows(rows) : []), [rows]);
  const sum = useMemo(() => (rows ? summarizeRows(rows) : null), [rows]);
  const savable = rows ? rowsForSave(rows) : null;

  const take = (got: ImportRow[], extra: string[] = []) => {
    if (got.length === 0) { setErr("ไม่เจอแถวงวดเลย — ลองรูปที่ชัดขึ้น หรือวาง/นำเข้าไฟล์แทน"); setNotes(extra); return; }
    setRows(got.map(fillFromTotal)); setNotes(extra); setErr("");
  };

  const readImages = async () => {
    if (keys.length === 0) { setErr("แนบรูปตารางผ่อนก่อน"); return; }
    setBusy(true); setErr("");
    try {
      const r = await apiFetch("/api/loan-schedule/read-image", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys }) });
      const j = await r.json();
      if (j?.error) { setErr(String(j.error)); return; }
      take((j.rows ?? []) as ImportRow[], (j.notes ?? []) as string[]);
    } catch { setErr("อ่านรูปไม่สำเร็จ ลองใหม่อีกครั้ง"); } finally { setBusy(false); }
  };

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setErr("");
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: false });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const grid = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, blankrows: false, raw: false }).map((r) => (r ?? []).map((c) => String(c ?? "").trim()));
      const { rows: got, bad } = parseScheduleGrid(grid);
      take(got, bad > 0 ? [`ข้าม ${bad} แถวที่ไม่มีวันที่ (หัวตาราง/แถวรวม)`] : []);
    } catch { setErr("อ่านไฟล์ไม่ได้ — รองรับ .xlsx .xls .csv"); } finally { setBusy(false); }
  };

  const readPaste = () => {
    if (!pasteText.trim()) { setErr("ยังไม่ได้วางตาราง"); return; }
    const { rows: got, bad } = parseScheduleGrid(parsePastedTable(pasteText));
    take(got, bad > 0 ? [`ข้าม ${bad} แถวที่ไม่มีวันที่ (หัวตาราง/แถวรวม)`] : []);
  };

  const setRow = (i: number, patch: Partial<ImportRow>) => setRows((p) => p && p.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const delRow = (i: number) => setRows((p) => p && p.filter((_, j) => j !== i));
  const addRow = () => setRows((p) => [...(p ?? []), { due_date: "", principal: 0, interest: 0, total: 0, paid_hint: false }]);

  const save = async () => {
    if (!savable) return;
    setSaving(true);
    try {
      const r = await apiFetch("/api/loan-schedule/import", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contract_id: contractId, rows: savable, source }),
      });
      const j = await r.json();
      if (!r.ok || j?.error) { toast.error(String(j?.error ?? "บันทึกไม่สำเร็จ")); setConfirm(false); return; }
      const newVersion = String(j.version_id);
      toast.undo(`บันทึกตารางผ่อน ${j.count} งวดแล้ว — หน้ากระแสเงินสดนับให้ทันที`, async () => {
        const u = await apiFetch("/api/loan-schedule/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ undo_version_id: newVersion }) });
        const uj = await u.json();
        if (!u.ok || uj?.error) toast.error(String(uj?.error ?? "ย้อนกลับไม่สำเร็จ"));
        else { toast.success("ย้อนกลับเป็นตารางเดิมแล้ว"); await onSaved?.(); }
      }, { ms: 15000 });
      reset();
      onClose();
      await onSaved?.();
    } catch { toast.error("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง"); } finally { setSaving(false); }
  };

  const principalGap = sum && principalHint ? r2(sum.principal - principalHint) : 0;

  return (
    <>
      <ERPModal
        open={open} onClose={close} size="xl" storageKey="loan-schedule-import"
        title={`นำเข้าตารางผ่อน${contractLabel ? ` — ${contractLabel}` : ""}`}
        description="ระบบอ่านให้เป็นตัวช่วยกรอก ต้องตรวจทุกแถวก่อนบันทึก"
        hasUnsavedChanges={!!rows}
        footer={rows ? (
          <div className="flex items-center justify-between gap-2 w-full flex-wrap">
            <button type="button" onClick={() => setRows(null)} className={`${btn} border-slate-200 text-slate-600 hover:bg-slate-50`}><Icon name="arrow-left" />เลือกที่มาใหม่</button>
            <div className="flex gap-2">
              <button type="button" onClick={close} className={`${btn} border-slate-200 text-slate-600 hover:bg-slate-50`}>ยกเลิก</button>
              <button type="button" onClick={() => setConfirm(true)} disabled={!savable}
                title={savable ? "" : "ทุกแถวต้องมีวันครบกำหนดก่อน"}
                className={`${btn} border-[#E8590C] bg-[#E8590C] text-white hover:opacity-90`}><Icon name="check" />ตรวจแล้ว บันทึก {rows.length} งวด</button>
            </div>
          </div>
        ) : undefined}
      >
        {!rows ? (
          <div className="space-y-4">
            {hasSchedule && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 flex gap-2">
                <Icon name="info-circle" className="mt-0.5 shrink-0" />
                สัญญานี้มีตารางผ่อนอยู่แล้ว — นำเข้าแล้วจะใช้ตารางใหม่แทน ตารางเดิมเก็บไว้เป็นประวัติ (ย้อนกลับได้) · ใบจ่ายที่บันทึกไว้จะถูกตัดเข้างวดใหม่ให้เอง
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {SOURCES.map((s) => (
                <button key={s.key} type="button" onClick={() => { setSource(s.key); setErr(""); }}
                  className={`text-left rounded-lg border p-3 transition-colors ${source === s.key ? "border-[#E8590C] ring-1 ring-[#E8590C] bg-orange-50/40" : "border-slate-200 hover:bg-slate-50"}`}>
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Icon name={s.icon} size={18} />{s.label}</div>
                  <div className="text-[11px] text-slate-500 mt-1">{s.hint}</div>
                </button>
              ))}
            </div>

            {source === "image" && (
              <div className="space-y-2">
                <ImageAttachKeys value={keys} onChange={setKeys} folder="loan-schedules" maxSize={2400} library contextLabel="ตารางผ่อน" />
                <button type="button" onClick={readImages} disabled={busy || keys.length === 0}
                  className={`${btn} border-violet-600 bg-violet-600 text-white hover:bg-violet-700`}>
                  <Icon name="sparkles" />{busy ? "กำลังอ่านรูป…" : `ให้ AI อ่าน ${keys.length || ""} รูป`}
                </button>
                <p className="text-[11px] text-slate-400">ถ่ายให้เห็นทั้งแถว ไม่เอียง · PDF ให้แคปหน้าจอเป็นรูปก่อน</p>
              </div>
            )}
            {source === "file" && (
              <label className="flex flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-300 py-8 text-sm text-slate-500 cursor-pointer hover:bg-slate-50">
                <Icon name="upload" size={22} />
                {busy ? "กำลังอ่านไฟล์…" : "เลือกไฟล์ .xlsx / .xls / .csv"}
                <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { void readFile(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
            )}
            {source === "paste" && (
              <div className="space-y-2">
                <textarea value={pasteText} onChange={(e) => setPasteText(e.target.value)} rows={8}
                  placeholder={"งวดที่\tวันครบกำหนด\tเงินต้น\tดอกเบี้ย\n1\t09/01/2570\t50,000.00\t14,444.55"}
                  className="w-full rounded-lg border border-slate-200 p-2 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-blue-500" />
                <button type="button" onClick={readPaste} className={`${btn} border-slate-700 bg-slate-700 text-white`}><Icon name="table" />อ่านตาราง</button>
              </div>
            )}
            {err && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div>}
            {notes.length > 0 && <ul className="text-[11px] text-slate-500 list-disc pl-4">{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
          </div>
        ) : (
          <div className="space-y-3">
            {sum && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-sm">
                <Stat label="จำนวนงวด" value={`${sum.count} งวด`} sub={sum.first ? `${formatDate(sum.first)} – ${formatDate(sum.last)}` : ""} />
                <Stat label="เงินต้นรวม" value={formatAmount(sum.principal)}
                  sub={principalHint ? (Math.abs(principalGap) <= 1 ? "ตรงกับเงินต้นของสัญญา" : `ต่างจากสัญญา ${formatAmount(principalGap)}`) : ""}
                  warn={!!principalHint && Math.abs(principalGap) > 1} />
                <Stat label="ดอกเบี้ยรวม" value={formatAmount(sum.interest)} />
                <Stat label="ต้องตรวจ" value={`${sum.flagged} แถว`} warn={sum.flagged > 0} sub={sum.flagged ? "แถวสีเหลือง" : "ไม่มีแถวน่าสงสัย"} />
              </div>
            )}
            {notes.length > 0 && <ul className="text-[11px] text-slate-500 list-disc pl-4">{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
            {sum && sum.paidHint > 0 && (
              <p className="text-[11px] text-slate-500">ต้นฉบับบอกว่าจ่ายแล้ว {sum.paidHint} งวด — สถานะจ่ายจริงในระบบมาจาก &ldquo;ใบบันทึกการจ่าย&rdquo; (ระบบตัดเข้างวดเก่าสุดก่อน)</p>
            )}

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-sm min-w-[620px]">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="px-2 py-2 text-left w-10">#</th>
                    <th className="px-2 py-2 text-left w-40">วันครบกำหนด</th>
                    <th className="px-2 py-2 text-right">เงินต้น</th>
                    <th className="px-2 py-2 text-right">ดอกเบี้ย</th>
                    <th className="px-2 py-2 text-right">รวม</th>
                    <th className="px-2 py-2 w-8" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => {
                    const f = flags[i] ?? [];
                    return (
                      <tr key={i} className={`border-t border-slate-100 ${f.length ? "bg-amber-50" : ""}`} title={f.map((x) => FLAG_LABEL[x]).join(" · ")}>
                        <td className="px-2 py-1 text-slate-500 tabular-nums">{i + 1}{r.paid_hint && <span className="ml-1 text-[10px] text-emerald-600">จ่ายแล้ว</span>}</td>
                        <td className="px-2 py-1"><DateInput value={r.due_date} onChange={(v) => setRow(i, { due_date: v })} quick={false} /></td>
                        <td className="px-2 py-1"><MoneyInput value={r.principal || ""} onChange={(v) => setRow(i, { principal: r2(Number(v) || 0) })} className="w-full h-8 px-2 text-right border border-slate-200 rounded-md" /></td>
                        <td className="px-2 py-1"><MoneyInput value={r.interest || ""} onChange={(v) => setRow(i, { interest: r2(Number(v) || 0) })} className="w-full h-8 px-2 text-right border border-slate-200 rounded-md" /></td>
                        <td className="px-2 py-1 text-right tabular-nums">
                          {formatAmount(r2(r.principal + r.interest))}
                          {f.length > 0 && <div className="text-[10px] text-amber-700">{f.map((x) => FLAG_LABEL[x]).join(" · ")}{r.total > 0 && f.includes("total_mismatch") ? ` (ต้นฉบับ ${formatAmount(r.total)})` : ""}</div>}
                        </td>
                        <td className="px-1 py-1 text-center">
                          <button type="button" onClick={() => delRow(i)} className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50" aria-label={`ลบงวดที่ ${i + 1}`}><Icon name="trash" /></button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <button type="button" onClick={addRow} className={`${btn} border-slate-200 text-slate-600 hover:bg-slate-50`}><Icon name="plus" />เพิ่มงวด</button>
          </div>
        )}
      </ERPModal>

      <ConfirmDialog
        open={confirm} onClose={() => setConfirm(false)} onConfirm={save} loading={saving}
        title="บันทึกตารางผ่อนนี้?"
        confirmText={`บันทึก ${rows?.length ?? 0} งวด`}
        message={
          <div className="space-y-1 text-sm">
            <div>{rows?.length ?? 0} งวด · เงินต้นรวม {formatAmount(sum?.principal ?? 0)} · ดอกเบี้ยรวม {formatAmount(sum?.interest ?? 0)}</div>
            {hasSchedule && <div className="text-amber-700">ตารางเดิมจะเก็บเป็นประวัติ และย้อนกลับได้จากปุ่มในแจ้งผล</div>}
            {(sum?.flagged ?? 0) > 0 && <div className="text-amber-700">ยังมี {sum?.flagged} แถวที่น่าสงสัย — ตรวจแล้วใช่ไหม</div>}
            <div className="text-slate-500">บันทึกแล้วหน้ากระแสเงินสดจะนับงวดเหล่านี้ทันที</div>
          </div>
        }
      />
    </>
  );
}

function Stat({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div className={`rounded-lg px-3 py-2 ${warn ? "bg-amber-50 border border-amber-200" : "bg-slate-50"}`}>
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className={`font-semibold tabular-nums ${warn ? "text-amber-800" : "text-slate-800"}`}>{value}</div>
      {sub && <div className="text-[11px] text-slate-500 truncate">{sub}</div>}
    </div>
  );
}
