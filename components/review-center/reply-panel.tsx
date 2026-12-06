"use client";

/**
 * แผงตอบรีวิว 1 อัน (หน้ารีวิวสินค้า) — แม่แบบ (ข้อความสำเร็จรูปของแชต · ข้อเสนอ 1) · AI ร่างให้ · ร่างเก็บไว้ · ตอบบนร้าน (มีหน้ายืนยัน)
 * · จดเป็นปัญหาของสินค้า (ข้อเสนอ 3 · ย้อนได้จากแจ้งผลมุมจอ)
 * วางใน ListDetailLayout (2026-12-06): เนื้อรีวิว = ListDetailBody (เลื่อนเอง) · ช่องตอบ + ปุ่ม "ตอบบนร้าน" = ListDetailFooter (ติดล่าง)
 * ร่างที่พิมพ์ค้าง: ส่ง draft/onDraft จากหน้า → สลับรีวิวแล้วกลับมาข้อความยังอยู่ (เก็บต่อรีวิว)
 * ยังไม่มีแม่แบบ + มีสิทธิ์ตั้งค่าแชต → ปุ่ม "เพิ่มแม่แบบเริ่มต้น" (ข้อเสนอ 3 รอบ 6 ธ.ค. · ย้อนได้)
 * ⚠️ ตอบบนร้าน = ลูกค้าเห็นทันที · Shopee ตอบได้ครั้งเดียว แก้/ลบไม่ได้ → ต้องผ่าน ConfirmDialog ทุกครั้ง
 */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { HoverImage } from "@/components/hover-image";
import { PlatformIcon } from "@/components/platform-icon";
import { ListDetailBody, ListDetailFooter } from "@/components/list-detail-layout";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { quickRepliesFor } from "@/lib/chat/rules";
import { renderReviewReply, replyProblem, replySourceLabel, reviewPlatformInfo, type ReviewReplySource } from "@/lib/review-center";
import { ago, stars, type ReviewData, type ReviewRow } from "./types";

export function ReplyPanel({ row, data, onChanged, draft, onDraft }: {
  row: ReviewRow; data: ReviewData; onChanged: () => void;
  /** ร่างที่พิมพ์ค้างของรีวิวนี้ (ยังไม่เก็บ) */
  draft?: string;
  onDraft?: (text: string | null) => void;
}) {
  const toast = useToast();
  const info = reviewPlatformInfo(row.platform);
  const brand = row.brand_id ? data.brands[row.brand_id] ?? "" : "";
  const templates = useMemo(() => quickRepliesFor(data.templates, row.brand_id), [data.templates, row.brand_id]);
  const [text, setTextState] = useState(draft ?? row.draft_reply ?? "");
  const [source, setSource] = useState<ReviewReplySource>(row.draft_rule ? "auto" : "manual");
  const [hint, setHint] = useState("");
  const [busy, setBusy] = useState<"" | "ai" | "save" | "send" | "seed">("");
  const [confirm, setConfirm] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);
  // เปลี่ยนรีวิว / ร่างในระบบเปลี่ยน → ใช้ร่างที่พิมพ์ค้างของรีวิวนั้นก่อน
  useEffect(() => { setTextState(draft ?? row.draft_reply ?? ""); setSource(row.draft_rule ? "auto" : "manual"); setHint(""); }, [row.id, row.draft_reply, row.draft_rule]); // eslint-disable-line react-hooks/exhaustive-deps
  const setText = (v: string) => { setTextState(v); onDraft?.(v === (row.draft_reply ?? "") ? null : v); };

  const max = info?.maxReply ?? 500;
  const problem = replyProblem(text, row.platform);
  const dirty = (text.trim() || null) !== ((row.draft_reply ?? "").trim() || null);
  const canWrite = !row.reply && !!info?.reply && data.can.reply;

  const applyTemplate = (body: string) => {
    setText(renderReviewReply(body, { brand, product: row.product, sku: row.parent_code }, max));
    setSource("template");
  };
  const aiDraft = async () => {
    setBusy("ai");
    try {
      const r = await apiFetch("/api/reviews", { method: "POST", body: JSON.stringify({ action: "ai_draft", id: row.id, hint }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "AI ร่างไม่สำเร็จ");
      setText(String(j.text ?? "")); setSource("ai");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(""); }
  };
  const saveDraft = async (next: string | null) => {
    setBusy("save");
    try {
      const r = await apiFetch("/api/reviews", { method: "POST", body: JSON.stringify({ action: "draft", id: row.id, text: next }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "บันทึกร่างไม่สำเร็จ");
      const prev = (j.previous as string | null) ?? null;
      onDraft?.(null);
      onChanged();
      toast.undo(next ? "เก็บร่างแล้ว (ยังไม่ส่งถึงลูกค้า)" : "ลบร่างแล้ว", async () => {
        await apiFetch("/api/reviews", { method: "POST", body: JSON.stringify({ action: "draft", id: row.id, text: prev }) });
        onChanged();
      });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(""); }
  };
  const send = async () => {
    setBusy("send");
    try {
      const r = await apiFetch("/api/reviews", { method: "POST", body: JSON.stringify({ action: "reply", items: [{ id: row.id, text, source: source === "auto" ? "template" : source }] }) });
      const j = await r.json();
      const res = (j.results ?? [])[0] as { ok: boolean; error: string | null } | undefined;
      if (!r.ok || !res?.ok) throw new Error(res?.error || j.error || "ส่งไม่สำเร็จ");
      toast.success(`ตอบรีวิวบน ${info?.label ?? "ร้าน"} แล้ว`);
      setConfirm(false);
      onDraft?.(null);
      onChanged();
    } catch (e) { toast.error((e as Error).message); setConfirm(false); onChanged(); } finally { setBusy(""); }
  };
  // ข้อเสนอ 3: แม่แบบเริ่มต้น 2 อัน → ข้อความสำเร็จรูปของแชต · ย้อนได้
  const seedTemplates = async () => {
    setBusy("seed");
    try {
      const r = await apiFetch("/api/reviews", { method: "POST", body: JSON.stringify({ action: "seed_templates" }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "เพิ่มแม่แบบไม่สำเร็จ");
      const added = (j.added ?? []) as string[];
      onChanged();
      if (added.length) toast.undo(`เพิ่มแม่แบบเริ่มต้น ${added.length} อันแล้ว (แก้/ลบที่ตั้งค่าหน้าแชท)`, async () => {
        await apiFetch("/api/reviews", { method: "POST", body: JSON.stringify({ action: "unseed_templates", ids: added }) });
        onChanged();
      });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(""); }
  };

  return (
    <>
      <ListDetailBody className="space-y-3 p-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <PlatformIcon code={info?.platformCode ?? row.platform} size={16} />
          <span>{info?.label ?? row.platform}{brand ? ` · ${brand}` : ""}</span>
          {row.order_sn && <span>· ออเดอร์ {row.order_sn}</span>}
          <span className="ml-auto">{ago(row.created_at_shop)}</span>
        </div>
        <div>
          <div className="text-amber-500 text-sm tracking-wider">{stars(row.rating)}</div>
          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{(row.comment ?? "").trim() || <span className="text-slate-400">(ลูกค้าให้แค่ดาว ไม่มีข้อความ)</span>}</p>
          {row.images.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{row.images.map((u) => <HoverImage key={u} url={u} size={56} rounded="rounded-md" />)}</div>}
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
            {row.parent_code
              ? <Link href={`/master/parent-skus?open=${row.parent_id}`} target="_blank" className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700 hover:underline">{row.parent_code}</Link>
              : <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-500" title="สินค้าบนร้านตัวนี้ยังไม่ได้จับคู่กับรุ่นในระบบ">ยังไม่จับคู่รุ่น</span>}
            {row.product && <span className="truncate text-slate-500">{row.product}</span>}
            {(row.ai_tags ?? []).map((t) => <span key={t} className="rounded bg-rose-50 px-1.5 py-0.5 text-rose-700">{t}</span>)}
          </div>
        </div>

        {row.reply ? (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
            <div className="mb-1 text-xs text-emerald-700">ตอบแล้ว · {replySourceLabel(row.reply_source)}{row.replied_by_name ? ` · ${row.replied_by_name}` : ""}{row.replied_at ? ` · ${ago(row.replied_at)}` : ""}</div>
            <p className="whitespace-pre-wrap text-emerald-900">{row.reply}</p>
          </div>
        ) : !info?.reply ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">{info?.note ?? "ร้านนี้ยังตอบจากระบบไม่ได้"}</div>
        ) : !data.can.reply ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">ยังไม่ตอบ · ต้องมีสิทธิ์ตอบรีวิว (reviews.reply)</div>
        ) : (
          <div className="space-y-2">
            {row.reply_error && <div className="rounded-md bg-rose-50 px-2 py-1.5 text-xs text-rose-700"><Icon name="warning" /> ส่งครั้งล่าสุดไม่ผ่าน: {row.reply_error}</div>}
            {row.draft_rule && <div className="rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-800">ร่างโดยกฎตอบอัตโนมัติ (โหมดทดลอง) — ตรวจแล้วกดส่งเอง</div>}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-400">แม่แบบ:</span>
              {templates.map((q) => (
                <button key={q.id} type="button" onClick={() => applyTemplate(q.body)} title={q.body}
                  className="rounded-full border border-slate-200 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50">{q.label || q.body.slice(0, 18)}</button>
              ))}
              {templates.length === 0 && (data.can.templates
                ? <button type="button" onClick={() => void seedTemplates()} disabled={busy !== ""}
                    title="เพิ่ม ขอบคุณ (4–5 ดาว) และ ขอโทษ (1–3 ดาว) ลงข้อความสำเร็จรูปของแชต · แก้/ลบภายหลังได้ · ย้อนได้"
                    className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs text-blue-700 hover:bg-blue-100 disabled:opacity-50">
                    <Icon name="add" /> {busy === "seed" ? "กำลังเพิ่ม…" : "เพิ่มแม่แบบเริ่มต้น 2 อัน"}
                  </button>
                : <span className="text-xs text-slate-400">ยังไม่มีแม่แบบ — ให้ผู้ดูแลเพิ่มที่ “ข้อความสำเร็จรูป” ในตั้งค่าหน้าแชท</span>)}
              {data.can.templates && templates.length > 0 && <Link href="/chat" target="_blank" className="rounded-full px-2 py-1 text-xs text-blue-600 hover:underline"><Icon name="edit" /> แก้แม่แบบ</Link>}
            </div>
            {data.can.ai_draft && (
              <div className="flex gap-1.5">
                <input value={hint} onChange={(e) => setHint(e.target.value)} placeholder="อยากให้ AI ใส่อะไร (ไม่บังคับ) เช่น เปลี่ยนไซซ์ให้ฟรี"
                  className="h-8 min-w-0 flex-1 rounded-md border border-slate-200 px-2 text-xs" />
                <button type="button" onClick={() => void aiDraft()} disabled={busy !== ""}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 text-xs text-blue-700 hover:bg-blue-100 disabled:opacity-50">
                  <Icon name="ai" /> {busy === "ai" ? "กำลังร่าง…" : "AI ร่างให้"}
                </button>
              </div>
            )}
          </div>
        )}

        {data.can.reply && (
          <button type="button" onClick={() => setIssueOpen(true)} disabled={!row.parent_id}
            title={row.parent_id ? "จดเข้า “ปัญหาของสินค้า” ของรุ่นนี้ (ฝ่ายผลิต/QC เห็นที่เดิม)" : "สินค้าบนร้านตัวนี้ยังไม่จับคู่รุ่น — จับคู่ที่หน้า จับคู่สินค้า ก่อน"}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-3 text-xs text-amber-800 hover:bg-amber-100 disabled:opacity-40">
            <Icon name="warning" /> จดเป็นปัญหาของสินค้า
          </button>
        )}
      </ListDetailBody>

      {canWrite && info && (
        <ListDetailFooter className="space-y-1.5 p-3">
          <textarea value={text} onChange={(e) => { setText(e.target.value); if (source === "auto") setSource("template"); }} rows={3} maxLength={max + 50}
            placeholder="พิมพ์คำตอบ หรือกดแม่แบบ / AI ร่างให้" className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm" />
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>{problem && text.trim() ? <span className="text-rose-600">{problem}</span> : "ลูกค้าเห็นทันทีหลังส่ง"}</span>
            <span className={text.length > max ? "text-rose-600" : ""}>{text.length}/{max}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => setConfirm(true)} disabled={!!problem || busy !== ""}
              className="inline-flex h-8 items-center gap-1 rounded-md bg-slate-900 px-3 text-xs text-white hover:bg-slate-700 disabled:opacity-40"><Icon name="chat" /> ตอบบน{info.label}…</button>
            <button type="button" onClick={() => void saveDraft(text.trim() || null)} disabled={!dirty || busy !== ""}
              className="h-8 rounded-md border border-slate-200 bg-white px-3 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40">{busy === "save" ? "กำลังเก็บ…" : "เก็บร่าง"}</button>
            {(row.draft_reply ?? "").trim() && (
              <button type="button" onClick={() => void saveDraft(null)} disabled={busy !== ""}
                className="h-8 rounded-md border border-slate-200 bg-white px-3 text-xs text-slate-500 hover:bg-slate-50"><Icon name="delete" /> ลบร่าง</button>
            )}
          </div>
        </ListDetailFooter>
      )}

      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={() => void send()} loading={busy === "send"}
        title={`ยืนยันตอบบน ${info?.label ?? "ร้าน"}?`} confirmText="ยืนยันส่ง" cancelText="กลับไปแก้"
        message={<div className="space-y-2 text-sm"><p className="rounded-md bg-slate-50 p-2 whitespace-pre-wrap">{text.trim()}</p><p className="text-amber-700">ลูกค้าเห็นทันที · {info?.replyOnce ? `${info.label} ให้ตอบได้ครั้งเดียว แก้หรือลบภายหลังไม่ได้` : "ส่งแล้วดึงกลับไม่ได้"}</p></div>} />
      <IssueModal open={issueOpen} onClose={() => setIssueOpen(false)} parentId={row.parent_id} parentCode={row.parent_code} reviewIds={[row.id]} suggestions={row.ai_tags ?? []} onDone={onChanged} />
    </>
  );
}

/** ป๊อปจดเป็นปัญหาของสินค้า — เลือกป้ายที่ AI อ่าน หรือพิมพ์เอง · ย้อนได้จากแจ้งผลมุมจอ */
export function IssueModal({ open, onClose, parentId, parentCode, reviewIds, suggestions, initial = "", onDone }: {
  open: boolean; onClose: () => void; parentId: string | null; parentCode: string | null; reviewIds: string[]; suggestions: string[]; initial?: string; onDone: () => void;
}) {
  const toast = useToast();
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setText(initial || suggestions[0] || ""); }, [open, initial, suggestions]);
  const save = async () => {
    if (!parentId || !text.trim()) return;
    setBusy(true);
    try {
      const r = await apiFetch("/api/reviews", { method: "POST", body: JSON.stringify({ action: "issue", parent_id: parentId, text, review_ids: reviewIds }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "จดไม่สำเร็จ");
      const added = (j.added ?? []) as string[];
      onClose(); onDone();
      toast.undo(j.existed ? `ผูกเข้าปัญหาเดิม “${text.trim()}” แล้ว (นับเพิ่ม)` : `จดเป็นปัญหาของ ${parentCode ?? "รุ่นนี้"} แล้ว`, async () => {
        await apiFetch("/api/reviews", { method: "POST", body: JSON.stringify({ action: "unissue", issue_id: j.id, review_ids: added }) });
        onDone();
      });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <ERPModal open={open} onClose={onClose} title={`จดเป็นปัญหาของสินค้า${parentCode ? ` — ${parentCode}` : ""}`} size="sm" hasUnsavedChanges={false}
      footer={<div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="h-9 rounded-md border border-slate-200 px-3 text-sm">ยกเลิก</button>
        <button type="button" onClick={() => void save()} disabled={busy || !text.trim() || !parentId} className="h-9 rounded-md bg-slate-900 px-4 text-sm text-white disabled:opacity-40">{busy ? "กำลังจด…" : "จด"}</button>
      </div>}>
      <div className="space-y-2 text-sm">
        <p className="text-xs text-slate-500">จดเข้า “ปัญหาของสินค้า” ตัวเดิม (หน้า Parent SKU ข้าง BOM · ใบสั่งผลิต · QC เห็นด้วย) · ข้อความเดียวกันมีอยู่แล้ว = นับเพิ่ม ไม่จดซ้ำ · ทุกสีของรุ่นนี้</p>
        {suggestions.length > 0 && <div className="flex flex-wrap gap-1.5">{suggestions.map((s) => (
          <button key={s} type="button" onClick={() => setText(s)} className={`rounded-full border px-2.5 py-1 text-xs ${text === s ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-700"}`}>{s}</button>
        ))}</div>}
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="เช่น รูเข็มขัดใหญ่เกิน" className="h-9 w-full rounded-md border border-slate-200 px-2" />
      </div>
    </ERPModal>
  );
}
