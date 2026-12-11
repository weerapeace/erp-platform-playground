"use client";
// พอร์ทัลลูกค้า — หน้าส่วน "งานตัวอย่าง" · หลังบ้าน lib/customer-portal/samples-server.ts · กติกา lib/customer-portal/samples-shared.ts
// เจ้าของเลือก 2026-12-03: การ์ดงาน (รูปปก · สถานะภาษาลูกค้า · วันนัดส่ง) + แตะดูรายละเอียด + แถบขั้นตอน 4 ช่อง
// เจ้าของเลือก 2026-12-11: รายละเอียดมีใบเสนอราคา (ดู/PDF) + คอมเมนต์ · ลูกค้าพิมพ์/แนบรูป/อนุมัติ/ขอแก้ได้ (ดูแทน = อ่านอย่างเดียว)
// มือถือ = รายการแนวนอน (รูปเล็กซ้าย) · PC (md+) = การ์ด 3 คอลัมน์รูปบน · รายละเอียด = app/a/portal/sample-detail-view.tsx (ใช้ร่วมกับลิงก์แชร์)
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { ToneChip } from "@/components/tone-chip";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { withImageWidth } from "@/lib/r2-image";
import { downscaleImageWidth } from "@/lib/image-resize";
import { COMMENT_IMAGE_MAX_BYTES, type PortalCommentKind, type PortalSample, type PortalSampleDetail } from "@/lib/customer-portal/samples-shared";
import { SampleDateLine, SampleDetailView, SampleSteps, type SampleActions } from "./sample-detail-view";
import type { PortalSectionProps } from "./types";

type ListData = { ready: true; no_brand: boolean; items: PortalSample[] };

function Cover({ url, className }: { url: string | null; className: string }) {
  return url
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={withImageWidth(url, 480) ?? url} alt="" loading="lazy" className={`${className} object-cover bg-slate-100`} />
    : <div className={`${className} bg-slate-100 flex items-center justify-center text-slate-300`}><Icon name="photo" size={24} /></div>;
}

function SampleCard({ s, multiBrand, onOpen }: { s: PortalSample; multiBrand: boolean; onOpen: () => void }) {
  const t = useT();
  return (
    <button type="button" onClick={onOpen} className="w-full text-left rounded-2xl border border-slate-200 bg-white overflow-hidden hover:border-sky-300 active:scale-[0.99] transition">
      <Cover url={s.cover_url} className="hidden md:block w-full h-40" />
      <div className="p-3 flex gap-3">
        <Cover url={s.cover_url} className="md:hidden h-16 w-16 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-slate-800 truncate">{s.name || s.code}</div>
          <div className="text-[11px] text-slate-400 truncate">{s.code}{multiBrand && s.brand_name ? ` · ${s.brand_name}` : ""}</div>
          <div className="mt-1"><ToneChip tone={s.tone} size="xs">{t(s.stage_label, s.stage_label_en || s.stage_label)}</ToneChip></div>
          <SampleDateLine s={s} />
          <SampleSteps step={s.step} />
        </div>
      </div>
    </button>
  );
}

/** ย่อรูปในเครื่องก่อนส่ง (ให้ไม่เกินขนาดที่หลังบ้านรับ) → data URL */
async function toUploadData(f: File): Promise<{ data: string; type: string }> {
  let out = await downscaleImageWidth(f, 1600, 0.82);
  if (out.size > COMMENT_IMAGE_MAX_BYTES) out = await downscaleImageWidth(out, 1200, 0.72);
  if (out.size > COMMENT_IMAGE_MAX_BYTES) throw new Error("big");
  const data = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(out); });
  return { data, type: out.type || "image/jpeg" };
}

function SampleDetail({ id, call, onBack, multiBrand, readOnly }: { id: string; call: PortalSectionProps["call"]; onBack: () => void; multiBrand: boolean; readOnly: boolean }) {
  const t = useT();
  const toast = useToast();
  const [state, setState] = useState<{ item?: PortalSampleDetail; error?: string; loading: boolean }>({ loading: true });
  const [retry, setRetry] = useState(0);
  const reload = useCallback(() => setRetry((n) => n + 1), []);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: !s.item }));
    call("get", { id })
      .then((r) => { if (alive) setState({ loading: false, item: (r as { item: PortalSampleDetail }).item }); })
      .catch((e: unknown) => { if (alive) setState({ loading: false, error: e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Couldn't load") }); });
    return () => { alive = false; };
  }, [id, retry, call, t]);

  const actions: SampleActions | undefined = readOnly ? undefined : {
    add: async (kind: PortalCommentKind, text: string, files: File[]) => {
      const r = await call("add_comment", { id, kind, body: text, image_count: files.length }) as { comment_id: string };
      let failed = 0;
      for (const f of files) {
        try { const img = await toUploadData(f); await call("add_comment_image", { comment_id: r.comment_id, ...img }); }
        catch { failed++; }
      }
      reload();
      if (failed) toast.warning(t(`ส่งแล้ว แต่แนบรูปไม่สำเร็จ ${failed} รูป`, `Sent, but ${failed} photo(s) failed to upload`));
      else toast.success(kind === "approve" ? t("อนุมัติแล้ว ทีมงานได้รับแจ้งแล้ว", "Approved — the team has been notified")
        : kind === "revise" ? t("ส่งขอแก้แล้ว", "Change request sent") : t("ส่งคอมเมนต์แล้ว", "Comment sent"));
    },
    edit: async (commentId, text) => {
      try { await call("edit_comment", { comment_id: commentId, body: text }); toast.success(t("แก้แล้ว", "Updated")); reload(); }
      catch (e) { toast.error(e instanceof Error ? e.message : t("แก้ไม่สำเร็จ", "Couldn't update")); throw e; }
    },
    remove: async (commentId) => {
      try {
        await call("delete_comment", { comment_id: commentId });
        reload();
        toast.undo(t("ลบคอมเมนต์แล้ว", "Comment deleted"), async () => {
          try { await call("restore_comment", { comment_id: commentId }); toast.success(t("ย้อนกลับแล้ว", "Restored")); reload(); }
          catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนไม่สำเร็จ", "Couldn't restore")); }
        }, { label: t("ย้อนกลับ", "Undo") });
      } catch (e) { toast.error(e instanceof Error ? e.message : t("ลบไม่สำเร็จ", "Couldn't delete")); }
    },
  };

  const s = state.item;
  return (
    <div className="space-y-3">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-sm text-slate-600 rounded-lg px-2 py-1 -ml-2 hover:bg-slate-100">
        <Icon name="chevron-left" size={16} /> {t("กลับไปรายการ", "Back to list")}
      </button>
      {state.loading && <LoadingState label={t("กำลังโหลด…", "Loading…")} />}
      {state.error && !s && <ErrorState title={t("เปิดงานนี้ไม่ได้", "Couldn't open this sample")} hint={state.error} onRetry={reload} />}
      {s && (
        <SampleDetailView s={s} multiBrand={multiBrand} actions={actions}
          onViewQuote={async (quoteId) => (await call("view_quote", { id, quote_id: quoteId })) as { html: string; file_name: string }} />
      )}
    </div>
  );
}

export function SamplesSection({ data, head, call, readOnly }: PortalSectionProps) {
  const t = useT();
  const d = data as ListData | null;
  const [openId, setOpenId] = useState<string | null>(null);
  const items = d?.items ?? [];
  const multiBrand = head.brands.length > 1;

  if (openId) return <SampleDetail id={openId} call={call} onBack={() => setOpenId(null)} multiBrand={multiBrand} readOnly={readOnly} />;

  if (d?.no_brand) {
    return <EmptyState icon={<Icon name="palette" size={28} />} title={t("ยังไม่ได้ผูกแบรนด์กับร้านนี้", "No brand linked to this shop yet")} hint={t("ทักแชตบอกทีมงาน เพื่อเปิดให้เห็นงานตัวอย่างของแบรนด์คุณ", "Message the team to see your brand's samples")} />;
  }
  if (items.length === 0) {
    return <EmptyState icon={<Icon name="palette" size={28} />} title={t("ตอนนี้ไม่มีงานตัวอย่างที่ค้างอยู่", "No open samples right now")} hint={t("เมื่อเริ่มออกแบบงานใหม่ให้คุณ จะขึ้นที่นี่พร้อมสถานะ", "New design work for you will show up here with its status")} />;
  }

  const waiting = items.filter((s) => s.waiting_you).length;
  return (
    <div className="space-y-3">
      <div className="text-sm text-slate-500">
        {t("ยังเปิดอยู่", "Open")} <b className="text-slate-700">{items.length}</b> {t("งาน", "samples")}
        {waiting ? <> · {t("รอคุณตอบ", "Waiting for you")} <b className="text-amber-600">{waiting}</b></> : null}
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {items.map((s) => <SampleCard key={s.id} s={s} multiBrand={multiBrand} onOpen={() => setOpenId(s.id)} />)}
      </div>
      <p className="text-[11px] text-slate-400 text-center">{t("แตะการ์ดเพื่อดูรูป ใบเสนอราคา และคอมเมนต์", "Tap a card to see photos, quotation and comments")}</p>
    </div>
  );
}
