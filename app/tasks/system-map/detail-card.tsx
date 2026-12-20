"use client";
/**
 * การ์ดรายละเอียดบนผังวางแผนระบบ (เจ้าของเลือก 2026-12-20 ข้อ 1-4)
 *   กดเส้น/ป้ายบนเส้น หรือกดกล่อง → เห็นว่า "มีจริงในระบบหรือยัง" + "ทำงานยังไง" + ปุ่มเปิดหน้าจริง + แก้ข้อความได้
 *   คอม = การ์ดลอยมุมขวาบนของผัง · มือถือ = แผ่นเลื่อนขึ้นจากล่าง (ของกลาง BottomSheet)
 *   กล่องที่มาจากผังงานกลาง (lib/flow-map) ยังไม่มีคำอธิบาย → ดึงคำอธิบายของทางนั้นให้เอง
 *   แก้ = เขียนลงกระดานผ่าน FlowchartBoard (บันทึกอัตโนมัติ · ย้อน Ctrl+Z / ประวัติเวอร์ชันได้)
 */
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { BottomSheet } from "@/components/modal";
import { Choice } from "@/components/choice";
import { useMediaQuery } from "@/lib/use-media-query";
import { cleanDetail, shownFlowLabel, type FlowEdgeState, type FlowScene } from "@/lib/flowchart";
import type { FlowBoardDetailApi, FlowBoardItem } from "@/components/flowchart-board";
import { STATE_META, flowInfoForLabel, lineState, nodeState } from "@/lib/system-plan";

const CHIP: Record<string, string> = {
  have: "bg-emerald-50 text-emerald-800 border-emerald-200",
  planned: "bg-amber-50 text-amber-800 border-amber-200",
  doing: "bg-blue-50 text-blue-800 border-blue-200",
  done: "bg-slate-100 text-slate-700 border-slate-200",
};

export function SystemMapDetailCard({ item, scene, api, editable, onClose, extra }: {
  item: FlowBoardItem; scene: FlowScene; api: FlowBoardDetailApi | null; editable: boolean; onClose: () => void;
  /** ส่วนเสริมใต้คำอธิบาย (เช่น คนดูแลกล่อง ./people BoxOwners) */
  extra?: ReactNode;
}) {
  const t = useT();
  const toast = useToast();
  const wide = useMediaQuery("(min-width: 1024px)");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [lineSt, setLineSt] = useState<"auto" | FlowEdgeState>("auto");
  useEffect(() => { setEditing(false); }, [item.kind, item.id]);

  const edge = item.kind === "line" ? scene.edges.find((e) => e.id === item.id) : undefined;
  const node = item.kind === "box" ? scene.nodes.find((n) => n.id === item.id) : undefined;
  if (!edge && !node) return null;
  const byId = (id: string) => scene.nodes.find((n) => n.id === id);
  const from = edge ? byId(edge.source) : undefined;
  const to = edge ? byId(edge.target) : undefined;
  const name = (l?: string) => (l?.trim() ? l.trim() : t("(ไม่มีชื่อ)", "(untitled)"));

  const title = edge ? (edge.label || `${name(from && shownFlowLabel(from.data, t))} → ${name(to && shownFlowLabel(to.data, t))}`) : name(shownFlowLabel(node!.data, t));
  const own = edge ? edge.detail : node!.data.detail;
  const flow = node && !own ? flowInfoForLabel(node.data.label) : null;
  const detail = own || flow?.detail || "";
  const state = edge ? lineState(edge, scene.nodes) : nodeState(node!);
  const chip = edge
    ? (state === "have" ? t("มีจริงในระบบแล้ว", "Works in the system") : t("ยังไม่มีจริง", "Not built yet"))
    : state === "other" ? null : t(STATE_META[state as keyof typeof STATE_META].th, STATE_META[state as keyof typeof STATE_META].en);
  const pages = (edge ? [from, to] : [node]).filter((n) => n?.data.href).map((n) => ({ href: n!.data.href!, label: name(shownFlowLabel(n!.data, t)) }));

  const startEdit = () => { setDraft(own || ""); setLineSt(edge?.state ?? "auto"); setEditing(true); };
  const save = () => {
    if (!api) return;
    const text = cleanDetail(draft) || null;
    if (edge) api.setLine(edge.id, { detail: text, state: lineSt === "auto" ? null : lineSt });
    else api.setBoxDetail(node!.id, text);
    setEditing(false);
    toast.success(t("บันทึกแล้ว · ย้อนได้ด้วย Ctrl+Z", "Saved · undo with Ctrl+Z"));
  };

  const body = (
    <div className="space-y-3 text-[13px]">
      {edge && (
        <p className="text-[12px] text-slate-500 flex items-center gap-1 flex-wrap">
          <span className="text-slate-700">{name(from && shownFlowLabel(from.data, t))}</span><span aria-hidden className="text-slate-400">→</span><span className="text-slate-700">{name(to && shownFlowLabel(to.data, t))}</span>
        </p>
      )}
      {chip && <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] ${CHIP[state] ?? CHIP.done}`}>
        <Icon value={state === "have" ? "i:circle-check" : state === "planned" ? "i:circle-dashed" : "i:progress"} />{chip}</span>}

      {editing ? (
        <div className="space-y-2">
          <label className="block"><span className="text-slate-600">{t("ทำงานยังไง", "How it works")}</span>
            <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={5} maxLength={1500} autoFocus
              className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-[13px]"
              placeholder={t("ใครทำอะไร ที่หน้าไหน แล้วไปไหนต่อ", "Who does what, on which page, and what happens next")} /></label>
          {edge && <Choice use="one" label={t("เส้นนี้มีจริงหรือยัง", "Is this flow real yet?")} value={lineSt} onChange={(v) => setLineSt(v as typeof lineSt)} collapseAt={false}
            options={[{ key: "auto", label: "ตามกล่อง 2 ข้าง", label_en: "Follow its boxes" }, { key: "have", label: "มีจริงแล้ว", label_en: "Real" }, { key: "planned", label: "ยังไม่มี (เส้นประ)", label_en: "Not yet (dashed)" }]} />}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(false)} className="h-8 px-3 rounded-lg border border-slate-200 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" onClick={save} className="h-8 px-3 rounded-lg bg-violet-600 text-white hover:bg-violet-700">{t("บันทึก", "Save")}</button>
          </div>
        </div>
      ) : (
        <div>
          <div className="text-[12px] text-slate-500 flex items-center gap-1.5">{t("ทำงานยังไง", "How it works")}
            {flow && <span className="rounded border border-slate-200 px-1 text-[11px] text-slate-500">{t("จากผังงานกลาง", "From the workflow map")}</span>}</div>
          {detail ? <p className="mt-1 leading-relaxed text-slate-800 whitespace-pre-line">{detail}</p>
            : <p className="mt-1 text-slate-400">{t("ยังไม่มีคำอธิบาย — กด \"แก้\" เพื่อเขียน หรือบอกผู้ช่วยให้เขียนให้", "No description yet — tap \"Edit\" to write one, or ask the assistant")}</p>}
          {flow?.warn && <p className="mt-2 rounded-lg bg-amber-50 border border-amber-200 px-2 py-1.5 text-[12px] text-amber-900"><Icon value="i:alert-triangle" /> {flow.warn}</p>}
        </div>
      )}

      {!editing && extra}
      {!editing && (pages.length > 0 || (editable && api)) && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {pages.map((p) => (
            <Link key={p.href} href={p.href} target="_blank" className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 max-w-full">
              <Icon value="i:external-link" /><span className="truncate">{pages.length > 1 ? p.label : t("เปิดหน้านี้", "Open this page")}</span>
            </Link>
          ))}
          {editable && api && <button type="button" onClick={startEdit} className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700"><Icon name="edit" />{t("แก้", "Edit")}</button>}
        </div>
      )}
    </div>
  );

  if (!wide) return <BottomSheet open onClose={onClose} title={title} backKey="system-map-detail">{body}</BottomSheet>;
  return (
    <div className="absolute right-3 top-36 z-20 w-80 max-h-[calc(100%-10rem)] overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
      <div className="flex items-start gap-2 mb-2">
        <h3 className="flex-1 min-w-0 font-semibold text-slate-900 text-[14px] leading-snug">{title}</h3>
        <button type="button" onClick={onClose} aria-label={t("ปิด", "Close")} className="h-7 w-7 rounded-md hover:bg-slate-100 text-slate-500 flex items-center justify-center"><Icon name="x" /></button>
      </div>
      {body}
    </div>
  );
}
