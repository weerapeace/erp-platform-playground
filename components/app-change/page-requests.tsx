"use client";
/**
 * 📝 กล่อง "ขอเพิ่ม" ของหน้า (ของกลาง) — เขียนว่าอยากให้หน้านี้ทำอะไรเพิ่ม → เก็บเป็นงานแก้ของศูนย์งานแก้แอป (ผูกหน้านี้)
 *   → ติ๊กหลายข้อ → "คัดลอกคำสั่งให้ Claude Code" (ตัวสร้างคำสั่งเดิม buildChangePrompt — มีกติกา CLAUDE.md + รหัส [CH-…])
 * เจ้าของเลือก 2026-12-02 (แบบ A + ข้อ 1-5): คลังไอเดีย · ติ๊กหลายข้อคัดลอกรวม · ป้ายสถานะ · ใช้ทั้งหน้า Discord และ LINE · AI เรียบเรียง
 *
 * ไม่มีตารางใหม่ — issue_reports (page_path = หน้านี้) ผ่าน /api/issue-reports · ป้ายขึ้นเว็บ /api/app-changes/deploy-marks
 *   บันทึก → ย้อนกลับได้ (ถอนคำขอ = ปิดใบ) · แก้ข้อความได้ (ของตัวเอง + ยังรอทำ) · ถอนได้ · ทุกอย่างลงประวัติที่ API เดิม
 *   แนบรูป = เปิดป๊อป "ขอแก้หน้านี้" เดิมพร้อมข้อความที่พิมพ์ค้าง · AI เรียบเรียง = /api/app-changes/polish (ai.change_request)
 * ใช้เมื่อ: หน้าตั้งค่าที่เจ้าของอยากจดว่า "อยากให้ทำอะไรเพิ่ม" แล้วส่งต่อให้ AI ทำ · ห้ามใช้แทนแจ้งปัญหาทั่วไป (/issue-report)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { askConfirm } from "@/components/modal/ask-dialog";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { APP_CHANGE_APP_NAME, AppChangeRequestModal } from "@/components/app-change/request-modal";
import { apiFetch } from "@/lib/api";
import { buildChangePrompt, changeBadge, changeCode, type DeployMark } from "@/lib/app-change";

export type RequestIdea = { icon: string; label: string; text: string };
type Row = { id: string; description: string; status: string; reporter_id: string | null; created_at: string; images: string[] | null; page_path: string | null };

const TONE: Record<string, string> = {
  warn: "bg-amber-50 text-amber-700", info: "bg-blue-50 text-blue-700", wait: "bg-violet-50 text-violet-700",
  ok: "bg-emerald-50 text-emerald-700", muted: "bg-slate-100 text-slate-500",
};
const btn = "text-xs px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1";
const post = (url: string, method: string, body?: unknown) =>
  apiFetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) })
    .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok || j?.error) throw new Error(j?.error || "ทำไม่สำเร็จ กรุณาลองใหม่"); return j; });

export function PageChangeRequests({ pagePath, topic, ideas, placeholder }: {
  /** หน้าที่ผูกคำขอ เช่น "/admin/discord" */
  pagePath: string;
  /** หัวข้อ (โชว์ในหัวกล่อง + ส่งให้ AI) เช่น "Discord" */
  topic: string;
  ideas: RequestIdea[];
  placeholder?: string;
}) {
  const { can, user } = useAuth();
  const toast = useToast();
  const canCreate = can("report.create");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [marks, setMarks] = useState<Record<string, DeployMark>>({});
  const [err, setErr] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [showDone, setShowDone] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const j = await post(`/api/issue-reports?page=${encodeURIComponent(pagePath)}`, "GET");
      setRows(((j.data ?? []) as Row[]).filter((r) => r.page_path === pagePath));
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
    try { const m = await post("/api/app-changes/deploy-marks", "GET"); if (m?.marks) setMarks(m.marks); } catch { /* ป้ายขึ้นเว็บแค่ไม่ขึ้น (ต้องมี report.manage) */ }
  }, [pagePath]);
  useEffect(() => { if (canCreate) void load(); }, [canCreate, load]);

  const visible = useMemo(() => (rows ?? []).filter((r) => showDone || (r.status !== "resolved" && r.status !== "closed")), [rows, showDone]);
  const doneCount = (rows ?? []).length - (rows ?? []).filter((r) => r.status !== "resolved" && r.status !== "closed").length;

  if (!canCreate) return <EmptyState title="ต้องมีสิทธิ์แจ้งงานแก้ (report.create)" />;

  const addIdea = (i: RequestIdea) => setText((t) => (t.trim() ? `${t.trim()}\n${i.text}` : i.text));

  const save = async () => {
    if (!text.trim()) { toast.warning("พิมพ์ก่อนว่าอยากได้อะไรเพิ่ม"); return; }
    setBusy("save");
    try {
      const j = await post("/api/issue-reports", "POST", {
        app_name: APP_CHANGE_APP_NAME, description: text.trim(), images: [], priority: "medium",
        reporterName: user?.name ?? user?.email ?? null, page_path: pagePath, parts: [], flow_refs: [],
      });
      const id = String(j.id);
      setText("");
      toast.undo("บันทึกคำขอแล้ว", async () => { try { await post(`/api/issue-reports/${id}`, "DELETE"); } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนไม่สำเร็จ"); } void load(); });
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); } finally { setBusy(null); }
  };

  const polish = async () => {
    if (text.trim().length < 5) { toast.warning("พิมพ์คำขอก่อนสักประโยค"); return; }
    setBusy("ai");
    const before = text;
    try {
      const j = await post("/api/app-changes/polish", "POST", { text, page_path: pagePath, topic });
      setText(String(j.text));
      toast.undo("AI เรียบเรียงแล้ว — ตรวจ/แก้ได้ก่อนบันทึก", () => setText(before));
    } catch (e) { toast.error(e instanceof Error ? e.message : "เรียบเรียงไม่สำเร็จ"); } finally { setBusy(null); }
  };

  const saveEdit = async () => {
    if (!editing?.text.trim()) return;
    setBusy(`e:${editing.id}`);
    const old = rows?.find((r) => r.id === editing.id)?.description ?? "";
    try {
      await post(`/api/issue-reports/${editing.id}`, "PATCH", { description: editing.text.trim() });
      const id = editing.id;
      setEditing(null);
      toast.undo("แก้คำขอแล้ว", async () => { try { await post(`/api/issue-reports/${id}`, "PATCH", { description: old }); } catch { /* ใบถูกรับไปแล้ว */ } void load(); });
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "แก้ไม่สำเร็จ"); } finally { setBusy(null); }
  };

  const withdraw = async (r: Row) => {
    const ok = await askConfirm({ title: "ถอนคำขอนี้?", message: "คำขอจะถูกปิด (ยังดูย้อนหลังได้ในศูนย์งานแก้แอป)", confirmText: "ถอนคำขอ", variant: "danger" });
    if (!ok) return;
    setBusy(`d:${r.id}`);
    try { await post(`/api/issue-reports/${r.id}`, "DELETE"); toast.success("ถอนคำขอแล้ว"); void load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "ถอนไม่สำเร็จ"); } finally { setBusy(null); }
  };

  const copyPrompt = async () => {
    const list = (rows ?? []).filter((r) => picked.has(r.id));
    if (!list.length) { toast.warning("ติ๊กคำขอที่จะส่งก่อน"); return; }
    const prompt = buildChangePrompt(list.map((r) => ({ id: r.id, description: r.description, page_path: r.page_path, parts: [], flow: [], images: r.images?.length ?? 0 })));
    try { await navigator.clipboard.writeText(prompt); toast.success(`คัดลอกคำสั่ง ${list.length} ข้อแล้ว — ไปวางใน Claude Code ได้เลย`); }
    catch { toast.error("คัดลอกไม่ได้ — เบราว์เซอร์ไม่อนุญาต"); }
  };
  const togglePick = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="space-y-3">
      <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
        <div className="text-sm font-semibold text-slate-700">อยากให้ {topic} เชื่อม / แจ้งเตือนอะไรเพิ่ม</div>
        {ideas.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {ideas.map((i) => (
              <button key={i.label} type="button" onClick={() => addIdea(i)} className="text-xs px-2.5 py-1 rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1">
                <Icon value={i.icon} /> {i.label}
              </button>
            ))}
          </div>
        )}
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4}
          placeholder={placeholder ?? "เขียนสิ่งที่อยากได้ เช่น แจ้งเข้าห้องไหน · เมื่อไหร่ · แท็กใคร · ข้อความมีอะไร"}
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200" />
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={btn} disabled={!!busy} onClick={() => void polish()}><Icon value="i:sparkles" /> {busy === "ai" ? "กำลังเรียบเรียง…" : "ให้ AI เรียบเรียง"}</button>
          <button type="button" className={btn} disabled={!!busy} onClick={() => setAttachOpen(true)}><Icon value="i:photo" /> แนบรูป</button>
          <button type="button" disabled={!!busy || !text.trim()} onClick={() => void save()}
            className="text-xs px-3 py-1 rounded-lg bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-50">{busy === "save" ? "กำลังบันทึก…" : "บันทึกคำขอ"}</button>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <span className="text-sm font-semibold text-slate-700 flex-1">คำขอของหน้านี้</span>
          {doneCount > 0 && <label className="text-xs text-slate-500 inline-flex items-center gap-1"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> ดูที่เสร็จแล้ว ({doneCount})</label>}
          <button type="button" className={btn} disabled={picked.size === 0} onClick={() => void copyPrompt()}><Icon value="i:copy" /> คัดลอกคำสั่งให้ Claude Code{picked.size ? ` (${picked.size})` : ""}</button>
        </div>
        {err ? <ErrorState title={err} onRetry={() => void load()} /> : !rows ? <LoadingState rows={3} /> : visible.length === 0
          ? <EmptyState title="ยังไม่มีคำขอ" hint="เขียนด้านบนแล้วกดบันทึก หรือกดไอเดียเพื่อเริ่ม" />
          : (
            <ul className="divide-y divide-slate-100">
              {visible.map((r) => {
                const badge = changeBadge(r.status, marks[changeCode(r.id)]);
                const mine = !!user?.id && r.reporter_id === user.id && r.status === "open";
                const isEdit = editing?.id === r.id;
                return (
                  <li key={r.id} className="py-2 flex items-start gap-2 text-sm">
                    <input type="checkbox" className="mt-1" checked={picked.has(r.id)} onChange={() => togglePick(r.id)} aria-label="เลือกส่งให้ Claude Code" />
                    <div className="flex-1 min-w-0">
                      {isEdit ? (
                        <div className="space-y-1">
                          <textarea value={editing.text} onChange={(e) => setEditing({ id: r.id, text: e.target.value })} rows={3} className="w-full rounded-lg border border-slate-200 px-2 py-1 text-sm" />
                          <div className="flex gap-1.5 justify-end">
                            <button type="button" className={btn} onClick={() => setEditing(null)}>ยกเลิก</button>
                            <button type="button" className={btn} disabled={busy === `e:${r.id}`} onClick={() => void saveEdit()}>บันทึก</button>
                          </div>
                        </div>
                      ) : <div className="text-slate-700 whitespace-pre-line">{r.description}</div>}
                      <div className="text-[11px] text-slate-400 mt-0.5">[{changeCode(r.id)}] · {new Date(r.created_at).toLocaleDateString("th-TH", { day: "numeric", month: "short" })}{r.images?.length ? ` · รูป ${r.images.length}` : ""}</div>
                    </div>
                    <span className={`text-[11px] px-1.5 py-0.5 rounded whitespace-nowrap ${TONE[badge.tone] ?? TONE.muted}`}>{badge.label}</span>
                    {mine && !isEdit && <>
                      <button type="button" className="text-slate-400 hover:text-slate-700 p-1" title="แก้ข้อความ" aria-label="แก้ข้อความ" onClick={() => setEditing({ id: r.id, text: r.description })}><Icon value="i:pencil" /></button>
                      <button type="button" className="text-slate-400 hover:text-rose-600 p-1" title="ถอนคำขอ" aria-label="ถอนคำขอ" disabled={busy === `d:${r.id}`} onClick={() => void withdraw(r)}><Icon value="i:trash" /></button>
                    </>}
                  </li>
                );
              })}
            </ul>
          )}
        <p className="text-xs text-slate-500 mt-2">ติ๊กคำขอ → คัดลอกคำสั่ง → วางใน Claude Code · ระบบเปลี่ยนป้ายเป็น "ขึ้นเว็บแล้ว" ให้เองเมื่องานขึ้นเว็บ · ดูทั้งหมดที่ <Link href={`/admin/app-changes`} className="text-blue-600 hover:underline">ศูนย์งานแก้แอป</Link></p>
      </section>

      <AppChangeRequestModal open={attachOpen} onClose={() => setAttachOpen(false)} pagePath={pagePath} pageTitle={`จัดการ ${topic}`} initialText={text}
        onSaved={() => { setText(""); void load(); }} />
    </div>
  );
}
