"use client";
/**
 * 📥 นำเข้าไฟล์ (เครื่องมือวาดชิ้น · เจ้าของขอ 2026-12-07) — เลือกแหล่งแล้วส่งต่อให้ตัวเลือกชิ้น
 *   แท็บ 1 ไฟล์ในเครื่อง: .ai · .eps · .pdf · .svg · .dxf (เลือก / ลากมาวาง)
 *   แท็บ 2 ตั๋วงานช่าง Pattern: ตั๋วของ SKU เดียวกันขึ้นก่อน → ไฟล์เวกเตอร์ในโฟลเดอร์ Drive ของตั๋ว → ดึงทีละท่อน 4MB (/api/pattern-tickets/[id]/files)
 *   แท็บ 3 สตูดิโอแพทเทิร์น: โปรเจกต์ที่บันทึกไว้ → ติ๊กชิ้นที่เอา (พร้อมตะเข็บระหว่างชิ้นที่เลือก)
 *     ปุ่ม "ค้นไฟล์ทุกตั๋ว" = ค้นชื่อไฟล์ข้ามตั๋ว (/api/pattern-tickets/files-search · เจ้าของขอ 2026-12-10)
 *   ได้ไฟล์แล้ว → onFile (หน้าแม่ส่ง .dxf ไป DxfModal · ที่เหลือไป fabric-lay PatternImportModal ให้เลือกชิ้นบนภาพ)
 *   ไม่บันทึกอะไรเอง — ชิ้นลงกระดานแล้วย้อนกลับได้ด้วยปุ่มย้อนของกระดาน (Ctrl+Z)
 * ใช้ที่: components/pattern-studio (ปุ่ม "นำเข้าไฟล์") · components/fabric-lay/pattern-editor (ปุ่ม "ดึงจากตั๋วช่าง / Drive / สตูดิโอ" · dest="แบบตัด")
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { ScrollTabs } from "@/components/scroll-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { FileDropHint, useFileDrop } from "@/components/file-drop";
import { FileTypeIcon } from "@/components/file-type-icon";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { flattenShape, polyD, shapeBox } from "@/lib/pattern-shape";
import type { ProjectPiece } from "@/lib/pattern-project";
import type { Seam } from "@/lib/pattern-seams";

export const IMPORT_FILE_EXTS = ["ai", "eps", "pdf", "svg", "dxf"];
const ACCEPT = IMPORT_FILE_EXTS.map((e) => `.${e}`).join(",");
const extOf = (n: string) => n.split(".").pop()?.toLowerCase() ?? "";
const fmtSize = (b: number | null) => (b == null ? "" : b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

type Ticket = { id: string; ticket_no: string | null; title: string; sku_code: string | null; status: string; assignee_name: string | null; drive_folder_url: string | null; updated_at: string };
type TFile = { id: string; name: string; ext: string; size: number | null; modified: string | null };
type Project = { id: string; pattern_no: string | null; name: string; sku_code: string | null; piece_count: number | null; thumb: string | null; updated_at: string };
export type ProjectPick = { name: string; pieces: ProjectPiece[]; seams: Seam[] };

/** ตั๋วของ SKU นี้ / Parent เดียวกัน ขึ้นก่อน (รหัสตรงกัน > ขึ้นต้นเหมือนกัน) แล้วตามวันที่แก้ล่าสุด */
function rankSku(code: string | null, sku: string | null): number {
  const a = (code ?? "").trim().toUpperCase(), b = (sku ?? "").trim().toUpperCase();
  if (!a || !b) return 0;
  if (a === b) return 2;
  return a.startsWith(b) || b.startsWith(a) ? 1 : 0;
}

async function downloadTicketFile(ticketId: string, f: TFile, onPct: (p: number) => void): Promise<File> {
  const parts: Uint8Array[] = [];
  let got = 0, total = f.size ?? 0;
  for (let n = 0; n < 40; n++) {
    const res = await apiFetch(`/api/pattern-tickets/${ticketId}/files?file=${encodeURIComponent(f.id)}&chunk=${n}`);
    if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.error || "ดึงไฟล์ไม่สำเร็จ กรุณาลองใหม่"); }
    total = Number(res.headers.get("x-total-size")) || total;
    const b = new Uint8Array(await res.arrayBuffer());
    parts.push(b); got += b.length;
    onPct(total ? Math.min(100, Math.round((got / total) * 100)) : 0);
    if (!b.length || (total && got >= total)) break;
  }
  return new File(parts as BlobPart[], f.name);
}

export function ImportFileModal({ open, skuCode, onClose, onFile, onProject, initialTab = "local", dest }: {
  open: boolean;
  /** แท็บที่เปิดก่อน (ค่าเริ่มต้น = ไฟล์ในเครื่อง) */ initialTab?: "local" | "ticket" | "studio";
  /** ปลายทางที่ชิ้นจะไปลง (ไม่ส่ง = "กระดาน") เช่น "แบบตัด" */ dest?: string;
  /** SKU ของงานนี้ (ถ้ามี) — ใช้เรียงตั๋ว/โปรเจกต์ของ SKU เดียวกันขึ้นก่อน */ skuCode?: string | null;
  onClose: () => void;
  /** ได้ไฟล์แล้ว (from = ข้อความบอกแหล่ง เช่น "ตั๋ว PT-0012") */ onFile: (file: File, from: string) => void;
  /** เลือกชิ้นจากโปรเจกต์สตูดิโอแล้ว */ onProject: (pick: ProjectPick) => void;
}) {
  const t = useT();
  const [tab, setTab] = useState<"local" | "ticket" | "studio">(initialTab);
  const destTh = dest ?? "กระดาน";
  const [err, setErr] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const takeLocal = (f: File | undefined) => {
    if (!f) return;
    if (!IMPORT_FILE_EXTS.includes(extOf(f.name))) { setErr(t("รองรับไฟล์ AI · EPS · PDF · SVG · DXF", "Supported files: AI · EPS · PDF · SVG · DXF")); return; }
    setErr(null); onFile(f, t("ไฟล์ในเครื่อง", "This device"));
  };
  const drop = useFileDrop((files) => takeLocal(files[0]), { disabled: tab !== "local" });

  // ── ตั๋วงานช่าง Pattern
  const [tq, setTq] = useState("");
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [tErr, setTErr] = useState<string | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [files, setFiles] = useState<TFile[] | null>(null);
  const [fErr, setFErr] = useState<string | null>(null);
  const [dl, setDl] = useState<{ id: string; pct: number } | null>(null);
  // ค้นไฟล์ทุกตั๋ว (ข้ามตั๋ว)
  const [allMode, setAllMode] = useState(false);
  const [hits, setHits] = useState<{ ticket: Pick<Ticket, "id" | "ticket_no" | "title" | "sku_code">; file: TFile }[] | null>(null);
  const [hErr, setHErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open || tab !== "ticket" || !allMode) return;
    let live = true;
    const h = setTimeout(async () => {
      setHErr(null); setHits(null);
      const res = await apiFetch(`/api/pattern-tickets/files-search${tq.trim() ? `?q=${encodeURIComponent(tq.trim())}` : ""}`).catch(() => null);
      const j = res ? await res.json().catch(() => ({})) : {};
      if (!live) return;
      if (!res?.ok) { setHErr(res?.status === 403 ? t("คุณไม่มีสิทธิ์ดูตั๋วงานช่าง Pattern", "You can't view pattern tickets") : j.error || t("ค้นไฟล์ไม่สำเร็จ", "Search failed")); setHits([]); return; }
      setHits((j.data ?? []) as NonNullable<typeof hits>);
    }, tq ? 400 : 0);
    return () => { live = false; clearTimeout(h); };
  }, [open, tab, tq, allMode, t]);
  const hitRows = useMemo(() => [...(hits ?? [])].sort((a, b) => rankSku(b.ticket.sku_code, skuCode ?? null) - rankSku(a.ticket.sku_code, skuCode ?? null)), [hits, skuCode]);
  const pickHit = async (h: { ticket: Pick<Ticket, "id" | "ticket_no" | "title" | "sku_code">; file: TFile }) => {
    if (dl) return;
    setDl({ id: h.file.id, pct: 0 }); setHErr(null);
    try {
      const file = await downloadTicketFile(h.ticket.id, h.file, (pct) => setDl({ id: h.file.id, pct }));
      onFile(file, t(`ตั๋ว ${h.ticket.ticket_no ?? h.ticket.title}`, `Ticket ${h.ticket.ticket_no ?? h.ticket.title}`));
    } catch (e) { setHErr(e instanceof Error ? e.message : t("ดึงไฟล์ไม่สำเร็จ", "Download failed")); }
    finally { setDl(null); }
  };
  useEffect(() => {
    if (!open || tab !== "ticket" || ticket) return;
    let live = true;
    const h = setTimeout(async () => {
      setTErr(null);
      const res = await apiFetch(`/api/pattern-tickets?view=all${tq.trim() ? `&q=${encodeURIComponent(tq.trim())}` : ""}`).catch(() => null);
      const j = res ? await res.json().catch(() => ({})) : {};
      if (!live) return;
      if (!res?.ok) { setTErr(res?.status === 403 ? t("คุณไม่มีสิทธิ์ดูตั๋วงานช่าง Pattern", "You can't view pattern tickets") : j.error || t("โหลดตั๋วงานไม่สำเร็จ", "Could not load tickets")); setTickets([]); return; }
      setTickets((j.data ?? []) as Ticket[]);
    }, tq ? 300 : 0);
    return () => { live = false; clearTimeout(h); };
  }, [open, tab, tq, ticket, t]);
  const ticketRows = useMemo(() => [...(tickets ?? [])].sort((a, b) => rankSku(b.sku_code, skuCode ?? null) - rankSku(a.sku_code, skuCode ?? null) || (b.drive_folder_url ? 1 : 0) - (a.drive_folder_url ? 1 : 0) || b.updated_at.localeCompare(a.updated_at)), [tickets, skuCode]);
  const openTicket = async (tk: Ticket) => {
    setTicket(tk); setFiles(null); setFErr(null);
    const res = await apiFetch(`/api/pattern-tickets/${tk.id}/files`).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) { setFErr(j.error || t("เปิดโฟลเดอร์ของตั๋วไม่สำเร็จ", "Could not open the ticket folder")); setFiles([]); return; }
    setFiles((j.data?.files ?? []) as TFile[]);
  };
  const pickTicketFile = async (f: TFile) => {
    if (!ticket || dl) return;
    setDl({ id: f.id, pct: 0 }); setFErr(null);
    try {
      const file = await downloadTicketFile(ticket.id, f, (pct) => setDl({ id: f.id, pct }));
      onFile(file, t(`ตั๋ว ${ticket.ticket_no ?? ticket.title}`, `Ticket ${ticket.ticket_no ?? ticket.title}`));
    } catch (e) { setFErr(e instanceof Error ? e.message : t("ดึงไฟล์ไม่สำเร็จ", "Download failed")); }
    finally { setDl(null); }
  };

  // ── สตูดิโอแพทเทิร์น
  const [pq, setPq] = useState("");
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [pErr, setPErr] = useState<string | null>(null);
  const [proj, setProj] = useState<{ row: Project; pieces: ProjectPiece[]; seams: Seam[] } | null>(null);
  const [pickPids, setPickPids] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!open || tab !== "studio" || proj) return;
    let live = true;
    const h = setTimeout(async () => {
      setPErr(null);
      const res = await apiFetch(`/api/pattern-projects${pq.trim() ? `?q=${encodeURIComponent(pq.trim())}` : ""}`).catch(() => null);
      const j = res ? await res.json().catch(() => ({})) : {};
      if (!live) return;
      if (!res?.ok) { setPErr(res?.status === 403 ? t("คุณไม่มีสิทธิ์ดูสตูดิโอแพทเทิร์น", "You can't view Pattern Studio") : j.error || t("โหลดรายการไม่สำเร็จ", "Could not load projects")); setProjects([]); return; }
      setProjects((j.data ?? []) as Project[]);
    }, pq ? 300 : 0);
    return () => { live = false; clearTimeout(h); };
  }, [open, tab, pq, proj, t]);
  const projRows = useMemo(() => [...(projects ?? [])].sort((a, b) => rankSku(b.sku_code, skuCode ?? null) - rankSku(a.sku_code, skuCode ?? null)), [projects, skuCode]);
  const openProject = async (row: Project) => {
    setPErr(null);
    const res = await apiFetch(`/api/pattern-projects/${row.id}`).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok || !j.data) { setPErr(j.error || t("เปิดโปรเจกต์ไม่สำเร็จ", "Could not open the project")); return; }
    const pieces = (j.data.pieces ?? []) as ProjectPiece[];
    setProj({ row, pieces, seams: (j.data.seams ?? []) as Seam[] });
    setPickPids(new Set(pieces.map((p) => p.pid)));
  };
  const confirmProject = () => {
    if (!proj) return;
    const pieces = proj.pieces.filter((p) => pickPids.has(p.pid));
    if (!pieces.length) return;
    onProject({ name: proj.row.name, pieces, seams: proj.seams.filter((s) => pickPids.has(s.a.pid) && pickPids.has(s.b.pid)) });
  };

  const back = (fn: () => void) => (
    <button type="button" onClick={fn} className="inline-flex items-center gap-1 text-sm text-blue-700 hover:underline"><Icon value="i:arrow-left" className="text-xs" />{t("กลับ", "Back")}</button>
  );
  const row = "flex w-full items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-sm hover:border-blue-300 hover:bg-blue-50/40 disabled:opacity-50";
  const search = (v: string, set: (s: string) => void, ph: string) => (
    <input value={v} onChange={(e) => set(e.target.value)} placeholder={ph} className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm" />
  );

  return (
    <ERPModal open={open} onClose={onClose} size="lg" title={t("นำเข้าไฟล์แพทเทิร์น", "Import a pattern file")}
      description={t(`เลือกแหล่งไฟล์ แล้วเลือกชิ้นที่จะเอาเข้า${destTh} — ยังไม่วางอะไรจนกว่าจะกดยืนยัน`, "Pick a source, then choose which pieces to bring in — nothing is placed until you confirm")}
      footer={tab === "studio" && proj ? (
        <div className="flex w-full items-center justify-between gap-2">
          <span className="text-xs text-slate-500">{t(`เลือก ${pickPids.size} จาก ${proj.pieces.length} ชิ้น`, `${pickPids.size} of ${proj.pieces.length} pieces`)}</span>
          <button type="button" disabled={!pickPids.size} onClick={confirmProject} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40" data-import-project-confirm>
            {t(`เพิ่ม ${pickPids.size} ชิ้นเข้า${destTh}`, `Add ${pickPids.size} pieces`)}
          </button>
        </div>
      ) : undefined}>
      <div className="space-y-3" {...drop.guard}>
        <ScrollTabs activeKey={tab} onChange={(k) => { setTab(k as typeof tab); setErr(null); }} items={[
          { key: "local", label: t("ไฟล์ในเครื่อง", "This device"), icon: "upload" },
          { key: "ticket", label: t("ตั๋วงานช่าง Pattern", "Pattern tickets"), icon: "document" },
          { key: "studio", label: t("สตูดิโอแพทเทิร์น", "Pattern Studio"), icon: "cut" },
        ]} />

        {tab === "local" && (
          <div {...drop.zone("file")} className={`relative grid place-items-center gap-2 rounded-xl border-2 border-dashed px-4 py-10 text-center text-sm ${drop.over === "file" ? "border-blue-400 bg-blue-50" : "border-slate-300 bg-slate-50"}`} data-import-local>
            <FileDropHint show={drop.over === "file"} label={t("วางไฟล์ที่นี่", "Drop the file here")} />
            <input ref={inputRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => { takeLocal(e.target.files?.[0]); e.target.value = ""; }} />
            <Icon value="i:file-import" className="text-3xl text-slate-400" />
            <button type="button" onClick={() => inputRef.current?.click()} className="h-9 rounded-lg bg-blue-600 px-4 font-medium text-white hover:bg-blue-700">{t("เลือกไฟล์", "Choose a file")}</button>
            <span className="text-slate-500">{t("หรือลากไฟล์มาวางในกรอบนี้", "or drag the file into this box")}</span>
            <span className="text-xs text-slate-400">AI · EPS · PDF · SVG · DXF — {t("ไฟล์ .eps / .ai รุ่นเก่า ครั้งแรกต้องโหลดตัวแปลง ~16MB", "first .eps / old .ai needs a ~16MB converter")}</span>
            {err && <p className="text-xs text-rose-600">{err}</p>}
          </div>
        )}

        {tab === "ticket" && !ticket && (
          <div className="space-y-2" data-import-tickets>
            <div className="flex gap-2">
              <div className="min-w-0 flex-1">{search(tq, setTq, allMode ? t("ค้นชื่อไฟล์ · เลขตั๋ว · SKU", "Search file name · ticket no. · SKU") : t("ค้นเลขตั๋ว · ชื่องาน · SKU · ช่าง", "Search ticket no. · title · SKU · assignee"))}</div>
              <div className="inline-flex shrink-0 rounded-lg border border-slate-200 p-0.5 text-xs" role="group">
                <button type="button" aria-pressed={!allMode} onClick={() => setAllMode(false)} className={`h-8 rounded-md px-2.5 ${!allMode ? "bg-blue-50 font-medium text-blue-700" : "text-slate-600 hover:bg-slate-50"}`}>{t("ทีละตั๋ว", "By ticket")}</button>
                <button type="button" aria-pressed={allMode} onClick={() => setAllMode(true)} className={`h-8 rounded-md px-2.5 ${allMode ? "bg-blue-50 font-medium text-blue-700" : "text-slate-600 hover:bg-slate-50"}`}>{t("ค้นไฟล์ทุกตั๋ว", "All files")}</button>
              </div>
            </div>
            {allMode ? (hErr ? <ErrorState title={hErr} /> : !hits ? <LoadingState label={t("กำลังค้นในโฟลเดอร์ Drive ของทุกตั๋ว…", "Searching every ticket folder…")} /> : !hitRows.length ? <EmptyState title={t("ไม่พบไฟล์ AI · EPS · PDF · SVG · DXF", "No AI · EPS · PDF · SVG · DXF files found")} /> : (
              <div className="max-h-[50vh] space-y-1.5 overflow-y-auto pr-1">
                {hitRows.map((h) => (
                  <button key={`${h.ticket.id}:${h.file.id}`} type="button" onClick={() => void pickHit(h)} disabled={!!dl} className={row}>
                    <FileTypeIcon ext={h.file.ext} size={22} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-slate-800">{h.file.name}</span>
                      <span className="block truncate text-xs text-slate-500">{[h.ticket.ticket_no, h.ticket.title, h.ticket.sku_code].filter(Boolean).join(" · ")}</span>
                    </span>
                    {rankSku(h.ticket.sku_code, skuCode ?? null) > 0 && <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">{t("SKU เดียวกัน", "Same SKU")}</span>}
                    <span className="shrink-0 text-xs text-slate-500">{dl?.id === h.file.id ? t(`กำลังดึง ${dl.pct}%`, `Downloading ${dl.pct}%`) : fmtSize(h.file.size)}</span>
                  </button>
                ))}
              </div>
            )) : tErr ? <ErrorState title={tErr} /> : !tickets ? <LoadingState /> : !ticketRows.length ? <EmptyState title={t("ไม่พบตั๋วงาน", "No tickets found")} /> : (
              <div className="max-h-[50vh] space-y-1.5 overflow-y-auto pr-1">
                {ticketRows.map((tk) => {
                  const same = rankSku(tk.sku_code, skuCode ?? null) > 0;
                  return (
                    <button key={tk.id} type="button" onClick={() => void openTicket(tk)} disabled={!tk.drive_folder_url} className={row} title={tk.drive_folder_url ? undefined : t("ตั๋วนี้ยังไม่มีไฟล์แนบ", "This ticket has no files yet")}>
                      <Icon value="i:document" className="text-base text-slate-400" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-slate-800">{tk.ticket_no ? `${tk.ticket_no} · ` : ""}{tk.title}</span>
                        <span className="block truncate text-xs text-slate-500">{[tk.sku_code, tk.assignee_name].filter(Boolean).join(" · ") || "—"}</span>
                      </span>
                      {same && <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">{t("SKU เดียวกัน", "Same SKU")}</span>}
                      {!tk.drive_folder_url && <span className="shrink-0 text-[11px] text-slate-400">{t("ไม่มีไฟล์", "No files")}</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
        {tab === "ticket" && ticket && (
          <div className="space-y-2" data-import-ticket-files>
            <div className="flex items-center justify-between gap-2">{back(() => { setTicket(null); setFiles(null); })}<span className="truncate text-sm font-medium">{ticket.ticket_no ? `${ticket.ticket_no} · ` : ""}{ticket.title}</span></div>
            {fErr && <ErrorState title={fErr} />}
            {!files ? <LoadingState /> : !files.length ? (
              <EmptyState title={t("โฟลเดอร์ของตั๋วนี้ไม่มีไฟล์ AI · EPS · PDF · SVG · DXF", "No AI · EPS · PDF · SVG · DXF files in this ticket's folder")} />
            ) : (
              <div className="max-h-[50vh] space-y-1.5 overflow-y-auto pr-1">
                {files.map((f) => (
                  <button key={f.id} type="button" onClick={() => void pickTicketFile(f)} disabled={!!dl} className={row}>
                    <FileTypeIcon ext={f.ext} size={22} />
                    <span className="min-w-0 flex-1 truncate">{f.name}</span>
                    <span className="shrink-0 text-xs text-slate-500">{dl?.id === f.id ? t(`กำลังดึง ${dl.pct}%`, `Downloading ${dl.pct}%`) : fmtSize(f.size)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "studio" && !proj && (
          <div className="space-y-2" data-import-projects>
            {search(pq, setPq, t("ค้นชื่อแพทเทิร์น · เลขที่ · SKU", "Search name · no. · SKU"))}
            {pErr ? <ErrorState title={pErr} /> : !projects ? <LoadingState /> : !projRows.length ? <EmptyState title={t("ยังไม่มีแพทเทิร์นที่บันทึกไว้", "No saved patterns yet")} /> : (
              <div className="grid max-h-[50vh] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
                {projRows.map((r) => {
                  const [vb, d] = (r.thumb ?? "").split("|");
                  return (
                    <button key={r.id} type="button" onClick={() => void openProject(r)} className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white text-left hover:border-blue-300">
                      <div className="grid h-24 place-items-center bg-slate-50 p-2">
                        {vb && d ? <svg viewBox={`0 0 ${vb}`} className="h-full w-full" aria-hidden="true"><path d={d} fill="#e2e8f0" fillRule="evenodd" stroke="#475569" strokeWidth={1} vectorEffect="non-scaling-stroke" /></svg> : <span className="text-xs text-slate-400">—</span>}
                      </div>
                      <div className="p-2 text-xs">
                        <div className="truncate font-medium text-slate-800">{r.name || t("ไม่มีชื่อ", "Untitled")}</div>
                        <div className="truncate text-slate-500">{[r.pattern_no, r.sku_code, r.piece_count != null ? t(`${r.piece_count} ชิ้น`, `${r.piece_count} pcs`) : null].filter(Boolean).join(" · ")}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
        {tab === "studio" && proj && (
          <div className="space-y-2" data-import-project-pieces>
            <div className="flex items-center justify-between gap-2">
              {back(() => setProj(null))}
              <button type="button" onClick={() => setPickPids(pickPids.size === proj.pieces.length ? new Set() : new Set(proj.pieces.map((p) => p.pid)))} className="text-xs text-blue-700 hover:underline">
                {pickPids.size === proj.pieces.length ? t("ไม่เลือกเลย", "Select none") : t("เลือกทั้งหมด", "Select all")}
              </button>
            </div>
            {!proj.pieces.length ? <EmptyState title={t("โปรเจกต์นี้ยังไม่มีชิ้น", "This project has no pieces")} /> : (
              <div className="grid max-h-[50vh] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-4">
                {proj.pieces.map((p, i) => {
                  const b = shapeBox(p.shape), on = pickPids.has(p.pid), pad = Math.max(b.w, b.h) * 0.06;
                  const d = [flattenShape(p.shape), ...p.holes.map((h) => flattenShape(h))].map((P) => polyD(P)).join(" ");
                  return (
                    <label key={p.pid} className={`flex cursor-pointer flex-col overflow-hidden rounded-lg border text-xs ${on ? "border-indigo-400 ring-1 ring-indigo-300" : "border-slate-200 opacity-70"}`}>
                      <div className="grid h-20 place-items-center bg-slate-50 p-1.5">
                        <svg viewBox={`${b.x - pad} ${b.y - pad} ${b.w + 2 * pad} ${b.h + 2 * pad}`} className="h-full w-full" aria-hidden="true"><path d={d} fill={on ? "#e0e7ff" : "#f1f5f9"} fillRule="evenodd" stroke="#475569" strokeWidth={1} vectorEffect="non-scaling-stroke" /></svg>
                      </div>
                      <span className="flex items-center gap-1.5 p-1.5">
                        <input type="checkbox" checked={on} onChange={() => setPickPids((s) => { const n = new Set(s); if (n.has(p.pid)) n.delete(p.pid); else n.add(p.pid); return n; })} />
                        <span className="min-w-0 flex-1 truncate">{p.name || `P${i + 1}`}{p.count > 1 ? ` ×${p.count}` : ""}</span>
                        <span className="shrink-0 text-slate-400">{Math.round(b.w)}×{Math.round(b.h)}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </ERPModal>
  );
}
