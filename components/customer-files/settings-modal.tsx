"use client";
/**
 * ⚙️ ตั้งค่า "ไฟล์จากลูกค้า" — 3 แท็บ
 *   กลุ่มแชต มีกล่อง "เริ่มใช้ N/4 ขั้น" ติ๊กเขียวตามสถานะจริง (บอทต่อได้ · มีกลุ่มแรก · ผูกลูกค้าครบ · คัดลอกคำอธิบายกลุ่ม)
 *   กลุ่มแชต: ผูกกลุ่ม → ลูกค้า (+ ใบสั่งขาย) ครั้งเดียว · เปิด/ปิดตอบรับในกลุ่ม · หยุดเก็บกลุ่มนี้ — ย้อนกลับได้
 *   ตั้งค่า: เปิด/ปิดทั้งระบบ · ชนิดไฟล์ที่รับ · ชนิดที่ไป Drive · ขนาดที่ตัดไป Drive · รวบอัลบั้มกี่นาที · รูปธรรมดา · แจ้งเตือน
 *   บันทึก: บอทเก็บ/ไม่เก็บอะไร เพราะอะไร · ลองเก็บใหม่
 */
import { useCallback, useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { ScrollTabs } from "@/components/scroll-tabs";
import { CustomerPicker, type CustomerPickerValue } from "@/components/pickers";
import { LoadingState, EmptyState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { fileSizeText, ITEM_STATUS_LABEL, type CustomerFilesSettings } from "@/lib/customer-files";
import { SoSelect } from "./album-actions";
import { Icon } from "@/components/icon";
import { copyText } from "@/components/copy-button";

type Group = {
  id: string; name: string | null; partner_id: string | null; so_order_id: string | null; partner_name: string | null; order_no: string | null;
  reply_on: boolean; active: boolean; linked_by: string | null; last_file_at: string | null; created_at: string; albums: number;
};
type LogRow = { id: string; created_at: string; status: string; reason: string | null; last_error: string | null; attempts: number; original_name: string | null; ext: string | null; size_bytes: number | null; sender_name: string | null; group_name: string | null; customer: string | null };

const jsonReq = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const dt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");

function GroupRow({ g, canManage, onSaved }: { g: Group; canManage: boolean; onSaved: () => void }) {
  const toast = useToast();
  const [cust, setCust] = useState<CustomerPickerValue | null>(g.partner_id ? ({ id: g.partner_id, code: null, name: g.partner_name ?? "ลูกค้า" } as CustomerPickerValue) : null);
  const [so, setSo] = useState(g.so_order_id ?? "");
  const [busy, setBusy] = useState(false);
  const dirty = (cust?.id ?? null) !== g.partner_id || (so || null) !== g.so_order_id;

  const patch = async (body: Record<string, unknown>, msg: string) => {
    setBusy(true);
    try {
      const r = await apiFetch("/api/customer-files/groups", jsonReq("PATCH", { id: g.id, ...body }));
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      onSaved();
      const prev = { ...(j.prev ?? {}) } as Record<string, unknown>;
      delete prev.linked_at; delete prev.linked_by;
      toast.undo(msg + (j.moved_albums?.length ? ` · ย้ายอัลบั้มเดิม ${j.moved_albums.length} อัลบั้มไปที่ลูกค้านี้` : ""), async () => {
        await apiFetch("/api/customer-files/groups", jsonReq("PATCH", { id: g.id, ...prev, restore_album_ids: j.moved_albums ?? [] }));
        onSaved();
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setBusy(false); }
  };

  return (
    <div className={`rounded-xl border p-3 ${g.partner_id ? "border-slate-200" : "border-amber-300 bg-amber-50/40"} ${g.active ? "" : "opacity-60"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 truncate text-[14px] font-semibold text-slate-800">💬 {g.name || "กลุ่มไม่มีชื่อ"}</p>
        <span className="text-[11px] text-slate-500">{g.albums} อัลบั้ม · ไฟล์ล่าสุด {dt(g.last_file_at)}</span>
        {!g.active && <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] text-slate-600">หยุดเก็บ</span>}
      </div>
      <div className="mt-2 grid gap-2 md:grid-cols-[1fr_1fr_auto]">
        <CustomerPicker value={cust} onChange={(v) => { setCust(v); setSo(""); }} placeholder="เลือกลูกค้าของกลุ่มนี้…" disabled={!canManage} />
        <SoSelect partnerId={cust?.id ?? null} value={so} onChange={setSo} />
        {canManage && (
          <button type="button" disabled={!dirty || busy} onClick={() => patch({ partner_id: cust?.id ?? null, so_order_id: so || null }, cust ? `ผูกกลุ่มกับ ${cust.name} แล้ว` : "เลิกผูกกลุ่มแล้ว")}
            className="h-9 rounded-lg bg-indigo-600 px-4 text-[13px] font-medium text-white disabled:opacity-40">{busy ? "…" : "บันทึก"}</button>
        )}
      </div>
      {canManage && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-slate-600">
          <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={g.reply_on} disabled={busy} onChange={(e) => patch({ reply_on: e.target.checked }, e.target.checked ? "เปิดตอบรับในกลุ่มแล้ว" : "ปิดตอบรับในกลุ่มแล้ว")} /> บอทตอบ "รับไฟล์ N ไฟล์แล้ว" ในกลุ่ม</label>
          <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={g.active} disabled={busy} onChange={(e) => patch({ active: e.target.checked }, e.target.checked ? "เก็บไฟล์กลุ่มนี้ต่อแล้ว" : "หยุดเก็บไฟล์กลุ่มนี้แล้ว")} /> เก็บไฟล์จากกลุ่มนี้</label>
        </div>
      )}
    </div>
  );
}

type BotCheck = { ok: boolean; name: string | null; basic_id: string | null; error: string | null };
const NOTE_COPIED_KEY = "customer-files:group-note-copied";

/** กล่อง "เริ่มใช้" — 4 ขั้น ติ๊กเขียวตามสถานะจริง (บอทต่อได้ · มีกลุ่มแรก · ผูกลูกค้าครบ · คัดลอกคำอธิบายกลุ่มแล้ว) */
function SetupSteps({ groups, groupNote, onRecheck }: { groups: Group[]; groupNote: string; onRecheck: () => void }) {
  const toast = useToast();
  const [bot, setBot] = useState<BotCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(true);
  const check = useCallback(() => {
    setChecking(true);
    apiFetch("/api/customer-files/settings?check=1").then((r) => r.json()).then((j) => setBot(j.bot_check ?? null)).catch(() => setBot({ ok: false, name: null, basic_id: null, error: "ตรวจไม่ได้ ลองใหม่อีกครั้ง" })).finally(() => setChecking(false));
  }, []);
  useEffect(() => { check(); try { setCopied(localStorage.getItem(NOTE_COPIED_KEY) === "1"); } catch { /* ไม่มี storage */ } }, [check]);

  const active = groups.filter((g) => g.active);
  const unlinked = active.filter((g) => !g.partner_id).length;
  const hasGroup = groups.length > 0;
  const done = [!!bot?.ok, hasGroup, hasGroup && unlinked === 0, copied];
  const count = done.filter(Boolean).length;
  useEffect(() => { if (count === 4) setOpen(false); }, [count]);
  const oaUrl = bot?.basic_id ? `https://manager.line.biz/account/${encodeURIComponent(bot.basic_id)}/setting` : "https://manager.line.biz/";
  const copyNote = async () => {
    if (!(await copyText(groupNote))) { toast.error("คัดลอกไม่ได้ — เลือกข้อความแล้วคัดลอกเอง"); return; }
    setCopied(true); try { localStorage.setItem(NOTE_COPIED_KEY, "1"); } catch { /* ไม่มี storage */ }
    toast.success("คัดลอกข้อความแล้ว — วางในคำอธิบายกลุ่มไลน์");
  };
  const dot = (ok: boolean, n: number) => (
    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold ${ok ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{ok ? <Icon name="check" /> : n}</span>
  );
  const btn = "inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-[12px] font-medium text-slate-700 hover:bg-slate-50";
  const sub = "text-[12px] text-slate-500";

  return (
    <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3">
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setOpen((v) => !v)} className="flex min-w-0 flex-1 items-center gap-2 text-left text-[13px] font-semibold text-indigo-900">
          <Icon name={open ? "chevron-down" : "chevron-right"} /> เริ่มใช้ {count}/4 ขั้น{count === 4 && <span className="font-normal text-emerald-700"> · พร้อมใช้แล้ว</span>}
        </button>
        <button type="button" disabled={checking} onClick={() => { check(); onRecheck(); }} className={btn}><Icon name="refresh" /> {checking ? "กำลังตรวจ…" : "ตรวจอีกครั้ง"}</button>
      </div>
      {open && (
        <div className="mt-2 divide-y divide-indigo-100 text-[13px] text-slate-800">
          <div className="flex gap-2.5 py-2.5">
            {dot(done[0], 1)}
            <div className="min-w-0 flex-1">บอทเชื่อมต่อได้
              <p className={sub}>{!bot ? "กำลังตรวจ…" : bot.ok ? `${bot.name ?? "บอทบริษัท"}${bot.basic_id ? ` (${bot.basic_id})` : ""} ตอบกลับปกติ` : bot.error}</p>
            </div>
          </div>
          <div className="flex gap-2.5 py-2.5">
            {dot(done[1], 2)}
            <div className="min-w-0 flex-1">เปิด <b>"อนุญาตให้บัญชีเข้าร่วมกลุ่มแชต"</b> ใน LINE
              <p className={sub}>{done[1] ? "เปิดแล้ว — บอทเข้ากลุ่มได้" : "LINE ไม่ให้ระบบกดแทน: กดปุ่ม › ตั้งค่าบัญชี › เปิดข้อนี้ · ระบบติ๊กเขียวให้เองเมื่อบอทเข้ากลุ่มแรกได้"}</p>
              {!done[1] && <a href={oaUrl} target="_blank" rel="noreferrer" className={`${btn} mt-1.5`}><Icon name="external-link" /> เปิดหน้าตั้งค่า LINE</a>}
            </div>
          </div>
          <div className="flex gap-2.5 py-2.5">
            {dot(done[2], 3)}
            <div className="min-w-0 flex-1">เชิญบอทเข้ากลุ่มลูกค้า แล้วเลือกลูกค้าของกลุ่ม
              <p className={sub}>{!hasGroup ? "ในกลุ่มไลน์กด เชิญ › เลือกบอทบริษัท — กลุ่มจะโผล่ด้านล่างเอง" : unlinked ? `ยังไม่เลือกลูกค้า ${unlinked} กลุ่ม (กรอบสีส้มด้านล่าง)` : `ผูกลูกค้าครบ ${active.length} กลุ่ม`}</p>
            </div>
          </div>
          <div className="flex gap-2.5 py-2.5">
            {dot(done[3], 4)}
            <div className="min-w-0 flex-1">ใส่คำอธิบายกลุ่ม (แนะนำ)
              <p className="mt-1 rounded-lg bg-white px-2.5 py-1.5 text-[12px] text-slate-700">{groupNote}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => void copyNote()} className={btn}><Icon name="copy" /> {copied ? "คัดลอกอีกครั้ง" : "คัดลอกข้อความ"}</button>
                <span className="text-[11px] text-slate-400">แก้ข้อความได้ในแท็บ "ตั้งค่า"</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function GroupsTab({ canManage, groupNote }: { canManage: boolean; groupNote: string }) {
  const [groups, setGroups] = useState<Group[] | null>(null);
  const load = useCallback(() => { apiFetch("/api/customer-files/groups").then((r) => r.json()).then((j) => setGroups(j.groups ?? [])).catch(() => setGroups([])); }, []);
  useEffect(load, [load]);
  if (!groups) return <LoadingState variant="list" />;
  return (
    <div className="flex flex-col gap-3">
      <SetupSteps groups={groups} groupNote={groupNote} onRecheck={load} />
      {!groups.length ? <EmptyState icon="💬" title="บอทยังไม่ได้อยู่ในกลุ่มลูกค้าไหน" hint="เชิญบอทเข้ากลุ่มตามขั้นตอนด้านบน แล้วกด ตรวจอีกครั้ง" />
        : groups.map((g) => <GroupRow key={`${g.id}:${g.partner_id}:${g.so_order_id}:${g.reply_on}:${g.active}`} g={g} canManage={canManage} onSaved={load} />)}
    </div>
  );
}

function SettingsTab({ canManage, initial, driveOn, onSaved }: { canManage: boolean; initial: CustomerFilesSettings; driveOn: boolean; onSaved: (s: CustomerFilesSettings) => void }) {
  const toast = useToast();
  const [s, setS] = useState(initial);
  const [allowed, setAllowed] = useState(initial.allowed_exts.join(", "));
  const [drive, setDrive] = useState(initial.drive_exts.join(", "));
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof CustomerFilesSettings>(k: K, v: CustomerFilesSettings[K]) => setS((p) => ({ ...p, [k]: v }));
  const list = (t: string) => t.split(/[\s,]+/).map((x) => x.replace(/^\./, "").toLowerCase()).filter(Boolean);

  const save = async (next: CustomerFilesSettings, msg: string) => {
    setBusy(true);
    try {
      const r = await apiFetch("/api/customer-files/settings", jsonReq("PUT", { settings: next }));
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      setS(j.settings); setAllowed(j.settings.allowed_exts.join(", ")); setDrive(j.settings.drive_exts.join(", ")); onSaved(j.settings);
      toast.undo(msg, () => save(j.prev, "ย้อนค่าตั้งเดิมแล้ว"));
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setBusy(false); }
  };
  const field = "h-9 w-full rounded-lg border border-slate-300 px-2.5 text-[13px] disabled:bg-slate-50";
  const lbl = "mb-1 block text-[12px] font-medium text-slate-600";
  const dis = !canManage || busy;
  return (
    <div className="flex flex-col gap-4">
      {!driveOn && <p className="rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-800">ยังไม่ได้ต่อ Google Drive ของบริษัท — ไฟล์ที่ควรไป Drive จะพักไว้ในคลังก่อน (ไม่หาย)</p>}
      <label className="inline-flex items-center gap-2 text-[13px] font-medium"><input type="checkbox" checked={s.enabled} disabled={dis} onChange={(e) => set("enabled", e.target.checked)} /> เปิดให้บอทเก็บไฟล์จากกลุ่มลูกค้า</label>
      <div className="grid gap-3 md:grid-cols-2">
        <div><span className={lbl}>ชนิดไฟล์ที่รับ</span><input className={field} value={allowed} disabled={dis} onChange={(e) => setAllowed(e.target.value)} /><p className="mt-1 text-[11px] text-slate-500">ไฟล์โปรแกรม (.exe .bat .js …) ไม่รับเสมอ แม้ใส่ในรายการ</p></div>
        <div><span className={lbl}>ชนิดที่ส่งไฟล์จริงไป Google Drive</span><input className={field} value={drive} disabled={dis} onChange={(e) => setDrive(e.target.value)} /><p className="mt-1 text-[11px] text-slate-500">คลังเก็บแค่รูปตัวอย่าง + ลิงก์ Drive</p></div>
        <div><span className={lbl}>ไฟล์ใหญ่กว่า (MB) ไป Drive ด้วย</span><input type="number" min={1} className={field} value={s.drive_cutoff_mb} disabled={dis} onChange={(e) => set("drive_cutoff_mb", Number(e.target.value))} /></div>
        <div><span className={lbl}>ไม่รับไฟล์ใหญ่กว่า (MB)</span><input type="number" min={1} className={field} value={s.max_mb} disabled={dis} onChange={(e) => set("max_mb", Number(e.target.value))} /></div>
        <div><span className={lbl}>ส่งรัวภายในกี่นาที = อัลบั้มเดียว</span><input type="number" min={1} className={field} value={s.burst_min} disabled={dis} onChange={(e) => set("burst_min", Number(e.target.value))} /><p className="mt-1 text-[11px] text-slate-500">ลูกค้าพิมพ์ขึ้นต้นว่า "งานใหม่" = เริ่มอัลบั้มใหม่ทันที</p></div>
        <div><span className={lbl}>รูปธรรมดา (jpg/png)</span>
          <select className={field} value={s.image_rule} disabled={dis} onChange={(e) => set("image_rule", e.target.value as CustomerFilesSettings["image_rule"])}>
            <option value="order">เก็บเฉพาะกลุ่มที่ผูกใบสั่งขาย / ลูกค้ามีใบสั่งขายค้าง</option>
            <option value="all">เก็บทุกรูป</option>
            <option value="none">ไม่เก็บรูปธรรมดา (เก็บแค่ไฟล์งาน)</option>
          </select></div>
        <div className="md:col-span-2"><span className={lbl}>โฟลเดอร์ Google Drive (ไม่ใส่ = "ไฟล์จากลูกค้า" ในโฟลเดอร์หลักของบริษัท)</span><input className={field} placeholder="รหัสโฟลเดอร์ หรือเว้นว่าง" value={s.drive_folder_id} disabled={dis} onChange={(e) => set("drive_folder_id", e.target.value.trim())} /></div>
        <div className="md:col-span-2"><span className={lbl}>ข้อความแนะนำให้ใส่ในคำอธิบายกลุ่ม (ปุ่ม "คัดลอกข้อความ" ในแท็บกลุ่มแชต)</span><textarea rows={2} maxLength={300} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-[13px] disabled:bg-slate-50" value={s.group_note} disabled={dis} onChange={(e) => set("group_note", e.target.value)} /></div>
      </div>
      <div className="flex flex-col gap-1.5 text-[13px]">
        <label className="inline-flex items-center gap-2"><input type="checkbox" checked={s.reply_on} disabled={dis} onChange={(e) => set("reply_on", e.target.checked)} /> บอทตอบในกลุ่ม "รับไฟล์ N ไฟล์แล้ว" (ปิดรายกลุ่มได้ในแท็บกลุ่มแชต)</label>
        <label className="inline-flex items-center gap-2"><input type="checkbox" checked={s.notify_bell} disabled={dis} onChange={(e) => set("notify_bell", e.target.checked)} /> แจ้งกระดิ่งทีมเมื่อลูกค้าส่งไฟล์</label>
        <p className="text-[11px] text-slate-500">แจ้ง Discord: เปิดที่ /admin/discord แท็บเหตุการณ์ → "ลูกค้าส่งไฟล์ในกลุ่มแชต" (ค่าเริ่ม = ปิด)</p>
      </div>
      {canManage && (
        <div className="flex justify-end">
          <button type="button" disabled={busy} onClick={() => save({ ...s, allowed_exts: list(allowed), drive_exts: list(drive) }, "บันทึกการตั้งค่าแล้ว")}
            className="h-9 rounded-lg bg-indigo-600 px-5 text-[13px] font-medium text-white disabled:opacity-50">{busy ? "กำลังบันทึก…" : "บันทึกการตั้งค่า"}</button>
        </div>
      )}
    </div>
  );
}

function LogTab({ canManage }: { canManage: boolean }) {
  const toast = useToast();
  const [st, setSt] = useState("all");
  const [rows, setRows] = useState<LogRow[] | null>(null);
  const load = useCallback(() => { setRows(null); apiFetch(`/api/customer-files/log?status=${st}`).then((r) => r.json()).then((j) => setRows(j.rows ?? [])).catch(() => setRows([])); }, [st]);
  useEffect(load, [load]);
  const retry = async (id: string) => {
    const r = await apiFetch("/api/customer-files/log", jsonReq("POST", { id }));
    const j = await r.json().catch(() => ({}));
    if (r.ok) { toast.success(j.hint || "จะลองใหม่"); load(); } else toast.error(j.error || "ลองใหม่ไม่สำเร็จ");
  };
  const tone: Record<string, string> = { failed: "bg-rose-50 text-rose-700", skipped: "bg-slate-100 text-slate-600", pending_drive: "bg-amber-50 text-amber-700", drive: "bg-emerald-50 text-emerald-700", stored: "bg-emerald-50 text-emerald-700" };
  return (
    <div className="flex flex-col gap-2">
      <select value={st} onChange={(e) => setSt(e.target.value)} className="h-9 w-56 rounded-lg border border-slate-300 px-2 text-[13px]">
        <option value="all">ทุกรายการ (200 ล่าสุด)</option>
        {["failed", "pending_drive", "skipped", "stored", "drive", "queued"].map((k) => <option key={k} value={k}>{ITEM_STATUS_LABEL[k]}</option>)}
      </select>
      {!rows ? <LoadingState variant="list" /> : !rows.length ? <EmptyState icon="📋" title="ยังไม่มีบันทึก" /> : (
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {rows.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-[12px]">
              <span className={`rounded-full px-2 py-0.5 text-[11px] ${tone[r.status] ?? "bg-slate-100 text-slate-600"}`}>{ITEM_STATUS_LABEL[r.status] ?? r.status}</span>
              <span className="min-w-0 flex-1 truncate font-medium text-slate-700">{r.original_name || `(${r.ext || "รูป"})`} <span className="font-normal text-slate-400">{fileSizeText(r.size_bytes)}</span></span>
              <span className="text-slate-500">{r.customer || r.group_name || "—"} · {r.sender_name || "—"} · {dt(r.created_at)}</span>
              {(r.reason || r.last_error) && <span className="w-full text-[11px] text-slate-500">เหตุผล: {r.reason || r.last_error}{r.attempts ? ` (ลอง ${r.attempts} ครั้ง)` : ""}</span>}
              {canManage && r.status === "failed" && <button type="button" onClick={() => void retry(r.id)} className="h-7 rounded-md border border-slate-300 px-2 text-[11px]">ลองเก็บใหม่</button>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function CustomerFilesSettingsModal({ canManage, onClose }: { canManage: boolean; onClose: () => void }) {
  const [tab, setTab] = useState("groups");
  const [data, setData] = useState<{ settings: CustomerFilesSettings; drive_on: boolean; bot: { label: string; basic_id: string | null } | null } | null>(null);
  useEffect(() => { apiFetch("/api/customer-files/settings").then((r) => r.json()).then((j) => j.settings && setData(j)).catch(() => {}); }, []);
  return (
    <ERPModal open onClose={onClose} size="lg" title="ตั้งค่าไฟล์จากลูกค้า" description="บอทไลน์บริษัทเก็บไฟล์ที่ลูกค้าส่งในกลุ่มแชต เข้าคลังอัตโนมัติ" storageKey="customer-files-settings" defaultExpanded={false}>
      <ScrollTabs items={[{ key: "groups", label: "กลุ่มแชต", icon: "chat" }, { key: "settings", label: "ตั้งค่า", icon: "settings" }, { key: "log", label: "บันทึกการเก็บ", icon: "history" }]} activeKey={tab} onChange={setTab} className="mb-3" />
      {!data ? <LoadingState variant="list" />
        : tab === "groups" ? <GroupsTab canManage={canManage} groupNote={data.settings.group_note} />
        : tab === "settings" ? <SettingsTab canManage={canManage} initial={data.settings} driveOn={data.drive_on} onSaved={(s) => setData({ ...data, settings: s })} />
        : <LogTab canManage={canManage} />}
    </ERPModal>
  );
}
