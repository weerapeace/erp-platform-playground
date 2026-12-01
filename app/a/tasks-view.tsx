"use client";

// ============================================================
// TasksView — หน้าเล็ก "งานของฉัน" ในไลน์ (LIFF /a?me=tasks[&task=<id>]) · เจ้าของเลือก 2026-11-30 แบบ A + ข้อ 1-4
//   ล็อกอินด้วยไลน์ (id_token ทุกคำขอ) → บัญชี ERP ที่ผูกไลน์ · สิทธิ์เท่าบัญชีนั้น · ไม่ต้องกรอกรหัส
//   รายการ (ทั้งทีม / รอฉันตรวจ / ฉันทำอยู่ / เกินกำหนด · ลิงก์จากกลุ่มไลน์เปิดแท็บทั้งทีม ?tab=team) → รายละเอียด: รูป · สินค้า · ความพร้อม · งานย่อย · ความเห็น
//   ปุ่มเปลี่ยนสถานะ = เฉพาะเส้นทางที่ระบบอนุญาต · ต้องยืนยันก่อน · ตีกลับต้องพิมพ์เหตุผล (+แนบรูปได้) · ย้อนกลับได้ 10 นาที
//   มือถือ = ทีละหน้า · จอกว้าง (เปิดลิงก์บนคอม) = รายการซ้าย รายละเอียดขวา
//   API: /api/line-tasks (+ /photo) · กติกา lib/line-task-view · ตัวแก้กลางเดียวกับหน้าเว็บ (lib/line-task-view-server)
// ============================================================
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { ImageLightbox, type LightboxImage } from "@/components/image-lightbox";
import { PhotoCapture } from "@/components/photo-capture";
import { useToast } from "@/components/toast";
import { Box, Skeleton } from "./liff-parts";
import { initLiffIdToken, liffParam, type LiffSdk } from "@/lib/liff-client";
import { r2ImageUrl } from "@/lib/r2-image";
import { dueLabel, todayBkk, overdueDays } from "@/lib/task-inbox";
import {
  isLineTaskTab, LINE_TASK_GATE_TEXT, LINE_TASK_MAX_PHOTOS, LINE_TASK_TABS, LINE_TASK_UNDO_MIN,
  type LineTaskGate, type LineTaskItem, type LineTaskTab, type SubtaskAction, type TaskAction,
} from "@/lib/line-task-view";
import type { LineTaskDetail } from "@/lib/line-task-view-server";

type ListData = { gate: "ok"; me: { name: string }; items: LineTaskItem[]; counts: Record<string, number> } | { gate: LineTaskGate };
type Pending = { kind: "task"; action: TaskAction } | { kind: "sub"; subId: string; subTitle: string; action: SubtaskAction } | { kind: "claim" };
type LastChange = { taskId: string; from: string; to: string; at: number; label: string };

const img = (key: string, w = 400) => r2ImageUrl(key, w) ?? "";
const TONE: Record<string, string> = {
  success: "border-emerald-300 bg-emerald-600 text-white", danger: "border-rose-300 bg-white text-rose-700",
  primary: "border-indigo-300 bg-indigo-600 text-white", neutral: "border-slate-300 bg-white text-slate-700",
};
const PILL: Record<string, string> = {
  need_review: "bg-amber-50 text-amber-700", revision: "bg-rose-50 text-rose-700", approved: "bg-emerald-50 text-emerald-700",
  done: "bg-emerald-50 text-emerald-700", cancelled: "bg-slate-100 text-slate-500", in_progress: "bg-indigo-50 text-indigo-700",
};
const pill = (st: string) => PILL[st] ?? "bg-slate-100 text-slate-600";
const baht = (v: number | null) => (v == null ? "-" : `฿${v.toLocaleString("th-TH", { maximumFractionDigits: 2 })}`);

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const r = await fetch("/api/line-tasks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: "เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง" }));
  if (!r.ok || j.error) throw new Error(j.error || "ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง");
  return j.data as T;
}

export function TasksView() {
  const toast = useToast();
  const [liff, setLiff] = useState<LiffSdk | null>(null);
  const [idToken, setIdToken] = useState("");
  const [list, setList] = useState<ListData | null>(null);
  const [tab, setTab] = useState<LineTaskTab>("review");
  const [taskId, setTaskId] = useState<string>("");
  const [detail, setDetail] = useState<LineTaskDetail | null>(null);
  const [err, setErr] = useState("");
  const [detailErr, setDetailErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [last, setLast] = useState<LastChange | null>(null);
  const [tabFromLink, setTabFromLink] = useState(false);

  useEffect(() => {
    let alive = true;
    setTaskId(liffParam("task"));
    const t0 = liffParam("tab");
    if (isLineTaskTab(t0)) { setTab(t0); setTabFromLink(true); }
    initLiffIdToken()
      .then((r) => { if (r && alive) { setLiff(r.liff); setIdToken(r.idToken); } })
      .catch((e: Error) => { if (alive) { setErr(e.message); setLoading(false); } });
    return () => { alive = false; };
  }, []);

  const loadList = useCallback(async () => {
    if (!idToken) return;
    setLoading(true); setErr("");
    try {
      const d = await call<ListData>({ id_token: idToken, op: "list" });
      setList(d);
      if (!tabFromLink && d.gate === "ok" && !d.counts.review && d.counts.mine) setTab((t) => (t === "review" ? "mine" : t));
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
    finally { setLoading(false); }
  }, [idToken, tabFromLink]);
  useEffect(() => { void loadList(); }, [loadList]);

  const loadDetail = useCallback(async (id: string) => {
    if (!idToken || !id) return;
    setDetailLoading(true); setDetailErr("");
    try { const d = await call<{ gate: string; task: LineTaskDetail }>({ id_token: idToken, op: "detail", task_id: id }); setDetail(d.task); }
    catch (e) { setDetail(null); setDetailErr(e instanceof Error ? e.message : "โหลดงานไม่สำเร็จ"); }
    finally { setDetailLoading(false); }
  }, [idToken]);
  useEffect(() => { if (taskId) void loadDetail(taskId); else setDetail(null); }, [taskId, loadDetail]);

  const open = (id: string) => {
    setTaskId(id);
    try { const u = new URL(window.location.href); u.searchParams.set("task", id); window.history.replaceState(null, "", u.toString()); } catch { /* noop */ }
  };
  const back = () => {
    setTaskId(""); setDetail(null);
    try { const u = new URL(window.location.href); u.searchParams.delete("task"); window.history.replaceState(null, "", u.toString()); } catch { /* noop */ }
  };
  const refreshAll = async (id: string) => { await Promise.all([loadDetail(id), loadList()]); };

  const undo = async () => {
    if (!last) return;
    try {
      await call({ id_token: idToken, op: "undo", task_id: last.taskId, from: last.from, to: last.to });
      toast.success("ย้อนกลับแล้ว");
      setLast(null);
      await refreshAll(last.taskId);
    } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); }
  };

  const today = todayBkk();
  const shown = useMemo(() => {
    if (!list || list.gate !== "ok") return [];
    if (tab === "team") return list.items.filter((x) => x.group === "team");
    if (tab === "review") return list.items.filter((x) => x.group === "review");
    if (tab === "mine") return list.items.filter((x) => x.group === "revision" || x.group === "assigned");
    return list.items.filter((x) => x.group !== "team" && (overdueDays(x.due_date, today) ?? -1) > 0);
  }, [list, tab, today]);

  const gate = list && list.gate !== "ok" ? list.gate : null;
  const me = list && list.gate === "ok" ? list.me : null;

  return (
    <main className="mx-auto min-h-screen max-w-5xl bg-slate-50 pb-10">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur flex items-center gap-2">
        {taskId && <button type="button" onClick={back} aria-label="กลับไปรายการ" className="md:hidden h-9 w-9 -ml-1 rounded-lg flex items-center justify-center text-slate-600"><Icon name="chevron-left" size={20} /></button>}
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-bold text-slate-900">{tab === "team" ? "งานของทีม" : "งานของฉัน"}</h1>
          {me && <p className="truncate text-xs text-slate-500">{me.name} · ล็อกอินด้วยไลน์</p>}
        </div>
        <button type="button" onClick={() => void (taskId ? refreshAll(taskId) : loadList())} aria-label="โหลดใหม่" className="h-9 w-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600"><Icon name="refresh" size={16} /></button>
        {liff?.closeWindow && liff.isInClient?.() && <button type="button" onClick={() => liff.closeWindow?.()} className="h-9 rounded-lg border border-slate-200 px-3 text-xs text-slate-600">ปิด</button>}
      </header>

      {err ? (
        <div className="p-4"><Box tone="danger" title="เปิดไม่สำเร็จ" body={err} action={idToken ? { label: "ลองใหม่", onClick: () => void loadList() } : undefined} /></div>
      ) : gate ? (
        <div className="p-4"><Box tone="warning" title={LINE_TASK_GATE_TEXT[gate].title} body={LINE_TASK_GATE_TEXT[gate].body} /></div>
      ) : (
        <div className="md:grid md:grid-cols-[minmax(0,360px)_minmax(0,1fr)] md:gap-4 md:p-4">
          {/* รายการ */}
          <section className={`${taskId ? "hidden md:block" : ""} md:rounded-2xl md:border md:border-slate-200 bg-white md:self-start`}>
            <nav className="grid grid-cols-4 gap-1 border-b border-slate-100 px-2">
              {LINE_TASK_TABS.map((t) => (
                <button key={t.key} type="button" onClick={() => setTab(t.key)}
                  className={`h-11 border-b-2 text-[13px] leading-tight ${t.key === tab ? "border-emerald-600 font-semibold text-emerald-700" : "border-transparent text-slate-500"}`}>
                  {t.label}{list && list.gate === "ok" ? ` ${list.counts[t.key] ?? 0}` : ""}
                </button>
              ))}
            </nav>
            {loading && !list ? <div className="p-3"><Skeleton /></div> : !shown.length ? (
              <p className="p-6 text-center text-sm text-slate-500">{tab === "team" ? "ทีมไม่มีงานค้าง" : tab === "review" ? "ไม่มีงานรอคุณตรวจ" : tab === "mine" ? "ไม่มีงานที่คุณทำค้าง" : "ไม่มีงานเกินกำหนด"}</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {shown.map((it) => {
                  const due = dueLabel(it.due_date, today);
                  return (
                    <li key={it.id}>
                      <button type="button" onClick={() => open(it.id)} className={`w-full flex items-center gap-3 px-3 py-2.5 text-left ${it.id === taskId ? "bg-emerald-50/60" : "active:bg-slate-50"}`}>
                        {it.cover_key ? <img src={img(it.cover_key, 120)} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover bg-slate-100" />
                          : <span className="h-12 w-12 shrink-0 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400"><Icon name="photo" size={18} /></span>}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-slate-800">{it.task_no ? `${it.task_no} · ` : ""}{it.title}</span>
                          <span className={`block truncate text-xs ${due.tone === "danger" ? "text-rose-600" : due.tone === "warn" ? "text-amber-700" : "text-slate-500"}`}>
                            {it.task_type ? `${it.task_type} · ` : ""}{it.group === "team" ? `${it.assignees?.length ? it.assignees.slice(0, 2).join(", ") : "ยังไม่มีคนรับ"} · ` : ""}{due.text}{it.checks ? ` · เช็กสินค้า ${it.checks} จุด` : ""}
                          </span>
                        </span>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${pill(it.status)}`}>{it.status_label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* รายละเอียด */}
          <section className={`${taskId ? "" : "hidden md:block"} min-w-0`}>
            {!taskId ? (
              <div className="hidden md:flex h-64 items-center justify-center rounded-2xl border border-dashed border-slate-300 text-sm text-slate-400">เลือกงานทางซ้ายเพื่อดูรายละเอียด</div>
            ) : detailErr ? (
              <div className="p-4 md:p-0"><Box tone="danger" title="เปิดงานไม่สำเร็จ" body={detailErr} action={{ label: "ลองใหม่", onClick: () => void loadDetail(taskId) }} /></div>
            ) : !detail || detailLoading && detail.id !== taskId ? (
              <div className="p-4 md:p-0"><Skeleton /></div>
            ) : (
              <TaskDetail d={detail} idToken={idToken} last={last && last.taskId === detail.id ? last : null}
                onDone={async (change) => { if (change) setLast(change); await refreshAll(detail.id); }} onUndo={undo} />
            )}
          </section>
        </div>
      )}
    </main>
  );
}

function TaskDetail({ d, idToken, last, onDone, onUndo }: {
  d: LineTaskDetail; idToken: string; last: LastChange | null;
  onDone: (change: LastChange | null) => Promise<void>; onUndo: () => Promise<void>;
}) {
  const toast = useToast();
  const [pending, setPending] = useState<Pending | null>(null);
  const [reason, setReason] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [lb, setLb] = useState<{ list: LightboxImage[]; i: number } | null>(null);
  const [showDesc, setShowDesc] = useState(false);
  const today = todayBkk();
  const due = dueLabel(d.due_date, today);
  const undoLeft = last ? Math.max(0, Math.ceil((last.at + LINE_TASK_UNDO_MIN * 60_000 - Date.now()) / 60_000)) : 0;

  useEffect(() => { setPending(null); setReason(""); setPhotos([]); }, [d.id]);

  const needReason = pending ? (pending.kind === "claim" ? false : pending.action.needReason) : false;
  const cancelPending = async () => {
    // รูปที่แนบไว้แต่ไม่ได้ใช้ → เอาออกจากงาน (ไม่ค้างในไฟล์แนบ)
    const keys = photos;
    setPending(null); setReason(""); setPhotos([]);
    for (const key of keys) void call({ id_token: idToken, op: "photo_remove", task_id: d.id, key }).catch(() => undefined);
  };

  const upload = async (files: File[]) => {
    const room = LINE_TASK_MAX_PHOTOS - photos.length;
    if (room <= 0) { toast.warning(`แนบได้ไม่เกิน ${LINE_TASK_MAX_PHOTOS} รูป`); return; }
    setUploading(true);
    try {
      for (const f of files.slice(0, room)) {
        const fd = new FormData();
        fd.set("id_token", idToken); fd.set("task_id", d.id); fd.set("file", f);
        const r = await fetch("/api/line-tasks/photo", { method: "POST", body: fd });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.data?.key) throw new Error(j.error || "แนบรูปไม่สำเร็จ");
        setPhotos((p) => [...p, j.data.key as string]);
      }
    } catch (e) { toast.error(e instanceof Error ? e.message : "แนบรูปไม่สำเร็จ"); }
    finally { setUploading(false); }
  };
  const removePhoto = (key: string) => {
    setPhotos((p) => p.filter((k) => k !== key));
    void call({ id_token: idToken, op: "photo_remove", task_id: d.id, key }).catch(() => undefined);
  };

  const confirm = async () => {
    if (!pending || busy) return;
    if (needReason && !reason.trim()) { toast.warning("พิมพ์เหตุผลก่อนนะครับ"); return; }
    setBusy(true);
    try {
      let change: LastChange | null = null;
      if (pending.kind === "claim") {
        const r = await call<{ message: string }>({ id_token: idToken, op: "claim", task_id: d.id });
        toast.success(r.message);
      } else if (pending.kind === "task") {
        const r = await call<{ message: string; undo: { from: string; to: string } | null }>({ id_token: idToken, op: "transition", task_id: d.id, to: pending.action.to, reason, photos });
        if (r.undo) change = { taskId: d.id, ...r.undo, at: Date.now(), label: pending.action.label };
        toast.success(r.message);
      } else {
        const r = await call<{ message: string }>({ id_token: idToken, op: "subtask", task_id: d.id, subtask_id: pending.subId, to: pending.action.to, reason, photos });
        toast.success(r.message);
      }
      setPending(null); setReason(""); setPhotos([]);
      await onDone(change);
    } catch (e) { toast.error(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ"); }
    finally { setBusy(false); }
  };

  const allImgs = d.images.parents.flatMap((p) => [
    ...p.images.map((k) => ({ url: img(k, 1200), thumbUrl: img(k, 160), label: p.code, group: p.id })),
    ...p.skus.flatMap((s) => s.images.map((k) => ({ url: img(k, 1200), thumbUrl: img(k, 160), label: [s.code, s.color].filter(Boolean).join(" · "), group: p.id }))),
  ]);

  return (
    <div className="space-y-3 p-4 md:p-0">
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            {d.task_no && <div className="text-xs text-slate-500">{d.task_no}</div>}
            <h2 className="text-base font-semibold text-slate-900">{d.title}</h2>
          </div>
          <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs ${pill(d.status)}`}>{d.status_label}</span>
        </div>
        <p className={`mt-1 text-xs ${due.tone === "danger" ? "text-rose-600" : due.tone === "warn" ? "text-amber-700" : "text-slate-500"}`}>
          {due.text}{d.assignees.length ? ` · ผู้รับผิดชอบ ${d.assignees.join(", ")}` : " · ยังไม่มีผู้รับผิดชอบ"}
        </p>
        {d.blocker_reason && <p className="mt-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700">หมายเหตุล่าสุด: {d.blocker_reason}</p>}
        {d.description && (
          <button type="button" onClick={() => setShowDesc((v) => !v)} className="mt-2 block w-full text-left text-xs text-slate-600">
            <span className={showDesc ? "whitespace-pre-line" : "line-clamp-2"}>{d.description}</span>
          </button>
        )}

        {last && undoLeft > 0 && (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            <span className="flex-1">{last.label}แล้ว · ย้อนได้อีก {undoLeft} นาที</span>
            <button type="button" onClick={() => void onUndo()} className="h-8 rounded-lg border border-emerald-300 bg-white px-3 text-xs">ย้อนกลับ</button>
          </div>
        )}

        {(d.actions.length > 0 || d.can_claim) && !pending && (
          <div className="mt-3 flex flex-wrap gap-2">
            {d.can_claim && <button type="button" onClick={() => setPending({ kind: "claim" })} className={`h-10 rounded-xl border px-4 text-sm ${TONE.primary}`}>รับงานนี้</button>}
            {d.actions.map((a) => (
              <button key={a.to} type="button" onClick={() => setPending({ kind: "task", action: a })} className={`h-10 rounded-xl border px-4 text-sm ${TONE[a.tone]}`}>{a.label}</button>
            ))}
          </div>
        )}
        {pending && (
          <ConfirmBox
            title={pending.kind === "claim" ? `รับงาน "${d.title}" เป็นของคุณ?` : pending.kind === "task" ? `${pending.action.label} — ${d.title}?` : `${pending.action.label} — งานย่อย "${pending.subTitle}"?`}
            note={pending.kind === "task" && pending.action.kind === "approve" ? "เปลี่ยนเป็นอนุมัติแล้ว · ย้อนกลับได้ 10 นาที" : pending.kind === "sub" && pending.action.to === "approved" ? "อนุมัติงานย่อย = รูป/ข้อความเข้าไปที่สินค้า (ขอแก้ทีหลัง = ถอดออก)" : null}
            needReason={needReason} reason={reason} setReason={setReason}
            photos={photos} onFiles={upload} onRemovePhoto={removePhoto} uploading={uploading}
            busy={busy} onYes={() => void confirm()} onNo={() => void cancelPending()} />
        )}
      </div>

      {allImgs.length > 0 && (
        <Section title={`รูป (${allImgs.length})`}>
          {d.images.parents.map((p) => {
            const list = [...p.images, ...p.skus.flatMap((s) => s.images)];
            if (!list.length) return null;
            return (
              <div key={p.id} className="mb-2">
                {d.images.parents.length > 1 && <div className="mb-1 text-xs text-slate-500">{p.code} · {p.name}</div>}
                <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                  {list.slice(0, 12).map((k) => {
                    const i = allImgs.findIndex((x) => x.url === img(k, 1200));
                    return <button key={k} type="button" onClick={() => setLb({ list: allImgs, i })} className="aspect-square overflow-hidden rounded-lg bg-slate-100"><img src={img(k, 200)} alt="" className="h-full w-full object-cover" /></button>;
                  })}
                </div>
                {list.length > 12 && <button type="button" onClick={() => setLb({ list: allImgs, i: 0 })} className="mt-1 text-xs text-indigo-700">ดูทั้งหมด {list.length} รูป</button>}
              </div>
            );
          })}
        </Section>
      )}

      {d.products.length > 0 && (
        <Section title="รายละเอียดสินค้า">
          {d.products.map((p) => (
            <div key={p.id} className="mb-2">
              <div className="text-sm font-medium text-slate-800">{p.code} · {p.name}</div>
              <table className="mt-1 w-full text-xs">
                <tbody>
                  {p.skus.map((s) => (
                    <tr key={s.code} className="border-t border-slate-100">
                      <td className="py-1 pr-2 text-slate-700">{s.code}</td>
                      <td className="py-1 pr-2 text-slate-500">{s.color || "-"}</td>
                      <td className="py-1 text-right text-slate-800">{baht(s.list_price)}{s.fake_price ? <span className="ml-1 text-slate-400 line-through">{baht(s.fake_price)}</span> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
          {d.readiness.length > 0 && (
            <ul className="mt-2 space-y-1">
              {d.readiness.map((r) => (
                <li key={r.label} className="flex gap-2 text-xs">
                  <Icon name={r.ok ? "circle-check" : "alert-triangle"} size={14} className={r.ok ? "text-emerald-600 mt-0.5" : "text-amber-600 mt-0.5"} />
                  <span className={r.ok ? "text-slate-500" : "text-slate-800"}>{r.label}{!r.ok && r.issues.length ? ` — ${r.issues.join(" · ")}` : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {d.subtasks.length > 0 && (
        <Section title={`งานย่อย (${d.subtasks.length})`}>
          <ul className="divide-y divide-slate-100">
            {d.subtasks.map((s) => (
              <li key={s.id} className="py-2">
                <div className="flex items-start gap-2 text-sm">
                  <Icon name={s.status === "approved" || s.status === "done" ? "circle-check" : "circle"} size={16} className={s.status === "approved" || s.status === "done" ? "text-emerald-600 mt-0.5" : "text-slate-400 mt-0.5"} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-slate-800">{s.title}</span>
                    <span className="block text-xs text-slate-500">{s.status_label}{s.assignees.length ? ` · ${s.assignees.join(", ")}` : ""}</span>
                    {s.review_note && s.status === "revision_requested" && <span className="mt-0.5 block text-xs text-rose-600">ต้องแก้: {s.review_note}</span>}
                  </span>
                </div>
                {s.actions.length > 0 && !pending && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5 pl-6">
                    {s.actions.map((a) => (
                      <button key={a.to} type="button" onClick={() => setPending({ kind: "sub", subId: s.id, subTitle: s.title, action: a })} className={`h-8 rounded-lg border px-3 text-xs ${TONE[a.tone]}`}>{a.label}</button>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {d.comments.length > 0 && (
        <Section title="ความเห็นล่าสุด">
          <ul className="space-y-2">
            {d.comments.map((c, i) => (
              <li key={i} className="text-xs"><span className="font-medium text-slate-700">{c.author || "—"}</span> <span className="text-slate-400">{new Date(c.at).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span><p className="whitespace-pre-line text-slate-600">{c.body}</p></li>
            ))}
          </ul>
        </Section>
      )}

      <a href={`/tasks?task=${encodeURIComponent(d.id)}`} target="_blank" rel="noreferrer" className="block rounded-xl border border-slate-200 bg-white py-2.5 text-center text-sm text-indigo-700">เปิดในเว็บ ERP เต็ม</a>

      {lb && <ImageLightbox images={lb.list} index={lb.i} onClose={() => setLb(null)} onIndex={(i) => setLb((x) => (x ? { ...x, i } : x))} thumbnails />}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <h3 className="mb-2 text-sm font-semibold text-slate-800">{title}</h3>
      {children}
    </section>
  );
}

function ConfirmBox({ title, note, needReason, reason, setReason, photos, onFiles, onRemovePhoto, uploading, busy, onYes, onNo }: {
  title: string; note: string | null; needReason: boolean; reason: string; setReason: (v: string) => void;
  photos: string[]; onFiles: (f: File[]) => void; onRemovePhoto: (k: string) => void; uploading: boolean;
  busy: boolean; onYes: () => void; onNo: () => void;
}) {
  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="text-sm font-medium text-slate-800">{title}</div>
      {note && <p className="mt-0.5 text-xs text-slate-500">{note}</p>}
      {needReason && (
        <>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={500} placeholder="เหตุผล / ต้องแก้อะไร (บังคับ)"
            className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200" />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {photos.map((k) => (
              <span key={k} className="relative">
                <img src={img(k, 160)} alt="" className="h-14 w-14 rounded-lg object-cover" />
                <button type="button" onClick={() => onRemovePhoto(k)} aria-label="เอารูปนี้ออก" className="absolute -right-1.5 -top-1.5 h-5 w-5 rounded-full bg-slate-800 text-white flex items-center justify-center"><Icon name="x" size={12} /></button>
              </span>
            ))}
            {photos.length < LINE_TASK_MAX_PHOTOS && <PhotoCapture onFiles={onFiles} maxSide={1600} size="sm" disabled={uploading} />}
            {uploading && <span className="text-xs text-slate-500">กำลังแนบรูป…</span>}
          </div>
        </>
      )}
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={onYes} disabled={busy || uploading} className="h-10 flex-1 rounded-xl bg-slate-900 text-sm text-white disabled:opacity-50">{busy ? "กำลังบันทึก…" : "ยืนยัน"}</button>
        <button type="button" onClick={onNo} disabled={busy} className="h-10 flex-1 rounded-xl border border-slate-300 bg-white text-sm text-slate-700">ไม่ใช่</button>
      </div>
    </div>
  );
}
