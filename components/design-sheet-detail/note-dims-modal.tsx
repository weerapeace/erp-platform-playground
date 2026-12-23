"use client";

/**
 * 📝 ป๊อป "อ่านจากรูปโน้ต (AI)" ของตารางตีราคา (เจ้าของขอ 2026-11-16) — หน้าคอม + มือถือใช้ตัวเดียวกัน
 *   อัปรูปโน้ตขนาดชิ้นที่ช่างจดมือ → AI อ่าน (POST /api/design-sheets/read-note · เสียเงิน ai.note_dims)
 *   → ตารางยืนยัน: เลือกวัตถุดิบทีละกลุ่ม (AI เดาจากชื่อกลุ่มให้ก่อน) / เปลี่ยนรายบรรทัด · แก้ชื่อชิ้น กว้าง ยาว จำนวน · ติ๊กแถวที่จะเอา
 *   ชื่อชิ้นตรงวัสดุในทะเบียน = ใส่ให้เลย ("ตรงชื่อ") · คล้าย = ใส่ให้ + ป้าย "AI เดา" · เลือกบรรทัดหนึ่ง → บรรทัดชื่อเดียวกันได้ตาม (ไม่ทับที่เลือกเอง)
 *   ช่องเลือกวัสดุเปิดมาพร้อมคำค้น = ชื่อชิ้น → ปุ่ม "+ เพิ่มวัสดุใหม่" โผล่ทันที
 *   → onAdd(บรรทัดตีราคา) — หน้าแม่เติมลงตาราง แล้วผู้ใช้กดบันทึกตามปกติ (ป๊อปนี้ไม่เขียนฐานข้อมูลเอง)
 *   📐 ใส่ไฟล์แพทเทิร์น .dxf ได้ด้วย (เจ้าของขอ 2026-12-23) — อ่านในเครื่อง ไม่ใช้ AI: ชื่อชิ้น กว้าง ยาว จำนวน · เลือกรวมเผื่อเย็บ / รวมชิ้นเหมือนกัน / หน่วย
 *      · เก็บไฟล์ลงโฟลเดอร์ Drive ของใบตอนกดเพิ่ม (ส่ง sheetId) · สูตร lib/cost-dxf · คู่มือ docs/cost-dxf-import.md
 *   สูตร/ตัวตรวจ: lib/note-dims (costLineFromNote ใช้สูตรกลางของบรรทัดตีราคา)
 * ใช้ที่: components/design-sheet-detail/index.tsx (ตารางตีราคา) · components/design-sheet-mobile/cost-tab.tsx
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { SearchableSelect } from "@/components/searchable-select";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { toChatJpeg } from "@/lib/image-resize";
import { costLineFromNote, guessNoteItem, matchNoteName, sameNoteName, type NoteDimRow, type NoteDims } from "@/lib/note-dims";
import type { CostItemLike } from "@/lib/design-sheet-cost-row";
import type { CostLine } from "@/app/api/design-sheets/[id]/cost-lines/route";
import { CameraButton } from "@/components/photo-capture";
import { FileDropHint, useFileDrop } from "@/components/file-drop";
import { getLang } from "@/lib/lang";
import { COST_DXF_MAX_BYTES, dxfCostRows, dxfHasAllow, dxfPieceSize, dxfUnitLooksOff } from "@/lib/cost-dxf";
import { parseDxfPattern, type DxfImport, type DxfUnit } from "@/lib/pattern-dxf-import";
import { shapePathD } from "@/lib/pattern-shape";
import { startSheetDriveUpload } from "@/lib/design-sheet-drive-client";
import { uploadFileToDrive } from "@/lib/drive-chunk-upload";

type Row = NoteDimRow & { pieces?: number[]; use: boolean; item: string | undefined; src?: "match" | "guess" | "follow" | "user" };   // item: undefined = ตามกลุ่ม · "" = ไม่เลือก · id = เลือกเฉพาะบรรทัด · src = มาจากไหน (ชื่อตรง / AI เดา / ตามชื่อเดียวกัน / เลือกเอง)

const fileToDataUrl = (f: File) => new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => bad(r.error); r.readAsDataURL(f); });
const numIn = (s: string): number | null => { const n = Number(s.replace(",", ".")); return s.trim() !== "" && Number.isFinite(n) && n > 0 ? n : null; };

export function NoteDimsModal<T extends CostItemLike>({ open, onClose, items, onCreateItem, parentCode, startIdx, onAdd, sheetId, onFileKept }: {
  open: boolean; onClose: () => void;
  /** ทะเบียนวัสดุตีราคา (ตัวเดียวกับช่องเลือกวัสดุในตาราง) */
  items: readonly T[];
  /** ไม่มีในทะเบียน → เพิ่มวัสดุใหม่จากช่องเลือก (หน้าคอม) */
  onCreateItem?: (name: string, onPicked: (it: T) => void) => void;
  /** แท็บ Parent ที่กำลังตีราคา ("" / null = ทั่วไป) */
  parentCode: string | null;
  /** จำนวนบรรทัดที่มีอยู่ (ไว้เรียงลำดับต่อท้าย) */
  startIdx: number;
  onAdd: (lines: CostLine[], from: "note" | "dxf") => void;
  /** ใบงานที่บันทึกแล้ว → เก็บไฟล์ .dxf ลงโฟลเดอร์ Drive ของใบได้ (ไม่ส่ง = ไม่มีช่องติ๊ก) */
  sheetId?: string | null;
  /** เก็บไฟล์ .dxf ขึ้น Drive เสร็จ (ป๊อปอาจปิดไปแล้ว) — ลิงก์โฟลเดอร์ของใบ */
  onFileKept?: (folderUrl: string) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [groups, setGroups] = useState<string[]>([]);
  const [groupItem, setGroupItem] = useState<Record<string, string>>({});
  const [guessed, setGuessed] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState("");
  const [extraItems, setExtraItems] = useState<T[]>([]);   // วัสดุที่เพิ่งสร้างในป๊อปนี้ (หน้าแม่ยังไม่โหลดใหม่)
  const [showPhoto, setShowPhoto] = useState(false);       // มือถือ: รูปพับไว้

  // 📐 ไฟล์ .dxf
  const [dxf, setDxf] = useState<{ file: File; text: string } | null>(null);
  const [imp, setImp] = useState<DxfImport | null>(null);
  const [withAllow, setWithAllow] = useState(true);
  const [merge, setMerge] = useState(true);
  const [keepFile, setKeepFile] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [ver, setVer] = useState(0);   // ช่องตัวเลขเป็น defaultValue → เปลี่ยนชุดขนาดต้องสร้างช่องใหม่
  const dxfRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => { if (!open) { setDxf(null); setImp(null); setErr(null); setPhoto(null); setRows(null); setGroups([]); setGroupItem({}); setGuessed(new Set()); setNotes(""); setBusy(false); } }, [open]);

  const allItems = useMemo(() => [...extraItems, ...items.filter((i) => !extraItems.some((x) => x.id === i.id))], [items, extraItems]);
  const byId = useMemo(() => new Map(allItems.map((i) => [i.id, i])), [allItems]);
  const options = useMemo(() => allItems.map((p) => ({ value: p.id, label: p.name, sub: p.group_name ?? undefined })), [allItems]);

  /** ชิ้นในไฟล์ → แถว · วัสดุ/ติ๊กที่เลือกไว้แล้วตามชิ้นเดิมไป (old) */
  const rowsOf = (im: DxfImport, o: { withAllow: boolean; merge: boolean }, old: Row[] | null): Row[] =>
    dxfCostRows(im.pieces, { ...o, lang: getLang() === "en" ? "en" : "th" }).map((r) => {
      const was = old?.find((x) => x.pieces?.some((p) => r.pieces.includes(p)));
      return { ...r, use: was?.use ?? true, item: was?.item, src: was?.src };
    });
  const showDxf = (im: DxfImport, next: Row[]) => {
    const gs = [...new Set(next.map((r) => r.group))], gi: Record<string, string> = {}, gu = new Set<string>();
    for (const g of gs) { const it = groupItem[g] ? byId.get(groupItem[g]) : guessNoteItem(g, items); if (it) { gi[g] = it.id; if (!groupItem[g] || guessed.has(g)) gu.add(g); } }
    setImp(im); setRows(next); setGroups(gs); setGroupItem(gi); setGuessed(gu); setVer((v) => v + 1);
  };
  const readDxf = async (file: File) => {
    setErr(null);
    if (file.size > COST_DXF_MAX_BYTES) { setErr(t("ไฟล์ใหญ่เกิน 8 MB — ลองส่งออกเฉพาะชิ้นแพทเทิร์น", "The file is over 8 MB — export only the pattern pieces")); return; }
    setBusy(true);
    try {
      const text = await file.text(), im = parseDxfPattern(text);
      if (!im) { setErr(t("อ่านไฟล์นี้ไม่ได้ หรือไม่พบเส้นรอบชิ้นที่ปิดเป็นวง — ต้องเป็น DXF แบบข้อความ (ASCII) ลองส่งออกใหม่", "Couldn't read this file, or no closed piece outlines were found — it must be a text (ASCII) DXF. Try exporting again")); return; }
      setPhoto(null); setNotes(""); setDxf({ file, text });
      showDxf(im, rowsOf(im, { withAllow, merge }, null));
    } catch { setErr(t("เปิดไฟล์ไม่ได้ ลองใหม่อีกครั้ง", "Could not open the file. Try again.")); }
    finally { setBusy(false); }
  };
  const changeUnit = (u: DxfUnit) => { const im = dxf && parseDxfPattern(dxf.text, u); if (im) showDxf(im, rowsOf(im, { withAllow, merge }, null)); };
  const changeMerge = (m: boolean) => { setMerge(m); if (imp) showDxf(imp, rowsOf(imp, { withAllow, merge: m }, rows)); };
  /** สลับเผื่อเย็บ = เปลี่ยนเฉพาะกว้าง×ยาว ชื่อ/วัสดุ/จำนวนที่แก้ไว้อยู่ครบ */
  const changeAllow = (a: boolean) => {
    setWithAllow(a); if (!imp) return;
    setRows((rs) => rs && rs.map((r) => (r.pieces?.length ? { ...r, ...dxfPieceSize(imp.pieces[r.pieces[0]], a) } : r)));
    setVer((v) => v + 1);
  };
  /** เก็บไฟล์ขึ้น Drive เบื้องหลัง — พลาดก็ไม่กระทบบรรทัดที่เพิ่มไปแล้ว */
  const keepInDrive = async (file: File, id: string) => {
    try {
      const s = await startSheetDriveUpload(id, file);
      await uploadFileToDrive(file, s.upload_url);
      onFileKept?.(s.folder_url);
      toast.success(t(`เก็บ ${file.name} ในไฟล์งานแล้ว`, `Saved ${file.name} to work files`));
    } catch (e) { toast.error(t(`เก็บไฟล์ .dxf ไม่สำเร็จ (บรรทัดตีราคาเพิ่มแล้ว) — ${e instanceof Error ? e.message : ""}`, `Couldn't save the .dxf file (costing lines were added) — ${e instanceof Error ? e.message : ""}`)); }
  };
  const pickFile = (f: File | undefined) => { if (f && !busy) void (/\.dxf$/i.test(f.name) ? readDxf(f) : f.type.startsWith("image/") ? read(f) : Promise.resolve(setErr(t("ใส่ได้เฉพาะรูปโน้ต หรือไฟล์ .dxf", "Only a note photo or a .dxf file works here")))); };
  const drop = useFileDrop((fs) => pickFile(fs[0]), { disabled: busy });

  const read = async (file: File) => {
    setErr(null);
    const jpg = await toChatJpeg(file, 1600, 0.85);
    if (!jpg) { toast.error(t("เปิดรูปนี้ไม่ได้ — ใช้ JPG / PNG / WebP (รูป HEIC จากไอโฟนให้แคปหน้าจอแทน)", "Can't open this image — use JPG / PNG / WebP")); return; }
    const url = await fileToDataUrl(jpg);
    setDxf(null); setImp(null); setPhoto(url); setRows(null); setBusy(true);
    try {
      const j = await apiFetch("/api/design-sheets/read-note", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image: url }) }).then((r) => r.json());
      if (j.error || !j.data) throw new Error(j.error || t("AI อ่านรูปไม่สำเร็จ", "AI couldn't read the photo"));
      const d = j.data as NoteDims;
      const gi: Record<string, string> = {}, gs = new Set<string>();
      for (const g of d.groups) { const it = guessNoteItem(g, items); if (it) { gi[g] = it.id; gs.add(g); } }
      setGroups(d.groups); setGroupItem(gi); setGuessed(gs); setNotes(d.notes);
      setRows(d.rows.map((r) => { let m = r.name ? matchNoteName(r.name, items) : null; if (m?.kind === "guess" && gi[r.group]) m = null; /* ชื่อแค่คล้าย ไม่ทับวัสดุของกลุ่ม (เช่น "ช่องซิป" ในกลุ่ม PU) */ return { ...r, use: true, item: m?.item.id, src: m?.kind }; }));
    } catch (e) { toast.error(e instanceof Error ? e.message : t("AI อ่านรูปไม่สำเร็จ", "AI couldn't read the photo")); }
    finally { setBusy(false); }
  };

  const itemOf = (r: Row) => (r.item !== undefined ? r.item : groupItem[r.group] ?? "");
  const setRow = (i: number, p: Partial<Row>) => setRows((rs) => rs && rs.map((r, k) => (k === i ? { ...r, ...p } : r)));
  /** เลือกวัสดุให้บรรทัด i → บรรทัดอื่นที่ชื่อชิ้นเหมือนกัน และไม่ได้เลือกเอง ได้ตัวเดียวกันตาม */
  const pickRowItem = (i: number, id: string) => setRows((rs) => rs && rs.map((r, k) => {
    if (k === i) return { ...r, item: id, src: "user" as const };
    if (id && r.src !== "user" && sameNoteName(r.name, rs[i].name)) return { ...r, item: id, src: "follow" as const };
    return r;
  }));
  const create = (q: string, done: (it: T) => void) => onCreateItem?.(q, (it) => { setExtraItems((x) => [it, ...x]); done(it); });

  const picked = rows?.filter((r) => r.use) ?? [];
  const noItem = picked.filter((r) => !itemOf(r)).length;
  const add = () => {
    if (!picked.length) return;
    if (dxf && keepFile && sheetId) void keepInDrive(dxf.file, sheetId);
    onAdd(picked.map((r, k) => costLineFromNote(r, byId.get(itemOf(r)) ?? null, startIdx + k, parentCode || null)), dxf ? "dxf" : "note");
  };

  // มือถือ: ปุ่มถ่ายรูปโน้ตตรง (ของกลาง photo-capture · ดัดโน้ตเอียงให้ตรงก่อนให้ AI อ่าน)
  const fileBtn = (label: string) => (
    <>
    <CameraButton onFiles={(fs) => { if (fs[0]) void read(fs[0]); }} multiple={false} disabled={busy} label={t("ถ่ายรูปโน้ต", "Photo of note")}
      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50 px-3 text-sm font-medium text-blue-700 disabled:opacity-50" />
    <label className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-sm font-medium ${busy ? "border-slate-200 text-slate-400" : "border-blue-300 bg-white text-blue-700 hover:bg-blue-50"}`}>
      <Icon value="i:camera" className="text-[15px]" />{label}
      <input type="file" accept="image/*" className="hidden" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); e.target.value = ""; }} />
    </label>
    </>
  );
  const dxfBtn = (label: string) => (
    <>
      <button type="button" disabled={busy} data-cost-dxf onClick={() => dxfRef.current?.click()}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-300 bg-white px-3 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50">
        <Icon value="i:file-import" className="text-[15px]" />{label}
      </button>
      {/* จอสัมผัส: ระบบมือถือไม่รู้จักนามสกุล .dxf (ไฟล์จะเป็นสีเทาเลือกไม่ได้) → ไม่จำกัดชนิด แล้วตรวจชื่อไฟล์เอง */}
      <input ref={dxfRef} type="file" accept={typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches ? undefined : ".dxf"} className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; if (/\.dxf$/i.test(f.name)) void readDxf(f); else setErr(t("เลือกได้เฉพาะไฟล์ .dxf", "Only .dxf files can be used")); }} />
    </>
  );
  const errBox = err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>;
  const oneLine = imp?.pieces.filter((p) => !(p.allow > 0)).length ?? 0;
  const dxfWarn: string[] = !imp ? [] : [
    ...(dxfUnitLooksOff(imp.pieces) ? [t("ขนาดชิ้นดูผิดปกติ — ตรวจหน่วยในไฟล์", "Piece sizes look unusual — check the file unit")]
      : !imp.detected ? [t("ไฟล์ไม่ได้บอกหน่วย — ตรวจว่าขนาดตรงกับของจริง", "The file doesn't state its unit — check the sizes against the real piece")] : []),
    ...(oneLine ? [t(`${oneLine} ชิ้นไม่มีระยะเผื่อเย็บในไฟล์ — ใช้ขนาดตามเส้นในไฟล์`, `${oneLine} piece(s) have no seam allowance in the file — sizes follow the drawn line`)] : []),
    ...(imp.notes.includes("uneven") ? [t("บางชิ้นเผื่อเย็บไม่เท่ากันทุกด้าน — ระบบใช้ค่าน้อยสุด ตรวจขนาดก่อนเพิ่ม", "Some pieces have uneven allowances — the smallest is used, so check the sizes")] : []),
    ...(imp.notes.includes("spline") ? [t("มีเส้นโค้งที่อ่านได้แบบใกล้เคียง — ตรวจขนาดก่อนเพิ่ม", "Some curves are approximated — check the sizes")] : []),
    ...(imp.notes.includes("open") ? [t("มีเส้นที่ต่อไม่ครบวง ระบบข้ามไป — ดูว่าชิ้นครบไหม", "Some lines aren't closed and were skipped — check that no piece is missing")] : []),
  ];
  const segCls = (on: boolean) => `h-8 px-3 text-xs font-medium ${on ? "bg-blue-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`;
  const sw = imp ? Math.max(imp.width, imp.height, 10) / 220 : 1;

  return (
    <ERPModal open={open} onClose={onClose} size="xl" storageKey="note-dims-modal" hasUnsavedChanges={!!rows?.length}
      title={t("อ่านขนาดจากรูปโน้ต / .dxf", "Read sizes from a note photo / .dxf")}
      description={t("รูปโน้ตที่ช่างจด (AI อ่าน) หรือไฟล์แพทเทิร์น .dxf → ตารางขนาดชิ้น → เลือกวัตถุดิบ ตรวจตัวเลข แล้วเพิ่มเป็นบรรทัดตีราคา", "A handwritten note photo (read by AI) or a .dxf pattern file → a table of piece sizes → pick materials, check the numbers, then add as costing lines")}
      footer={rows ? (
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <span className={`text-xs ${noItem ? "text-amber-700" : "text-slate-500"}`}>
            {noItem ? t(`${noItem} บรรทัดยังไม่เลือกวัตถุดิบ — เพิ่มได้ แต่ยอดจะเป็น 0 จนกว่าจะเลือก`, `${noItem} lines have no material — they'll show 0 until you pick one`) : t("หน่วย ซม. · ระบบคิดปริมาณ/ราคาจากวัตถุดิบให้", "Units in cm · quantity/price come from the material")}
          </span>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-300 px-3 text-sm text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" onClick={add} disabled={!picked.length} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{t(`เพิ่ม ${picked.length} บรรทัด`, `Add ${picked.length} lines`)}</button>
          </div>
        </div>
      ) : undefined}>
      <div className="space-y-3" {...drop.guard}>
      {errBox}
      {!photo && !dxf ? (
        <div {...drop.zone("src")} className={`relative flex flex-col items-center gap-3 rounded-xl border-2 border-dashed px-4 py-10 text-center ${drop.over === "src" ? "border-blue-400 bg-blue-50" : "border-slate-200"}`}>
          <FileDropHint show={drop.over === "src"} label={t("วางรูปโน้ต หรือไฟล์ .dxf ที่นี่", "Drop a note photo or .dxf file here")} />
          <Icon value="i:notes" className="text-3xl text-slate-300" />
          <p className="text-sm text-slate-500">{t("ถ่ายให้ตรง เห็นโน้ตเต็มแผ่น ตัวเลขชัด · รูปไม่ถูกเก็บ", "Shoot straight on with the whole note and clear numbers · the photo isn't stored")}</p>
          {fileBtn(t("เลือก / ถ่ายรูปโน้ต", "Choose / take a note photo"))}
          <div className="flex items-center gap-2">{dxfBtn(t("เลือกไฟล์ .dxf", "Choose a .dxf file"))}</div>
          <p className="text-[11px] text-slate-500">{t("ไฟล์ .dxf อ่านในเครื่อง ไม่เสียค่า AI", ".dxf files are read on this device, with no AI cost")}</p>
          <p className="text-[11px] text-slate-400">{t("รูปโน้ตใช้ AI แบบเสียเงิน (ไม่กี่สิบสตางค์ต่อรูป)", "Uses paid AI (a few satang per photo)")}</p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-[220px_minmax(0,1fr)]">
          {/* รูปที่อัป — ไว้ดูเทียบ (มือถือ: พับไว้ กดดู) */}
          <div className="space-y-2">
            <button type="button" onClick={() => setShowPhoto((v) => !v)} className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-2 py-1.5 text-xs text-slate-600 md:hidden">
              <span><Icon value="i:photo" /> {dxf ? t("ภาพชิ้นในไฟล์", "Pieces in the file") : t("รูปที่อัป", "Uploaded photo")}</span><Icon value={showPhoto ? "i:chevron-up" : "i:chevron-down"} />
            </button>
            <div className={`${showPhoto ? "block" : "hidden"} md:block md:sticky md:top-0`}>
              {photo && (
                // eslint-disable-next-line @next/next/no-img-element
                <a href={photo} target="_blank" rel="noreferrer" title={t("เปิดรูปเต็ม", "Open full photo")}><img src={photo} alt="" className="w-full rounded-lg border border-slate-200" /></a>
              )}
              {imp && (
                <svg viewBox={`${-sw * 4} ${-sw * 4} ${imp.width + sw * 8} ${imp.height + sw * 8}`} className="max-h-[320px] w-full rounded-lg border border-slate-200 bg-white p-1" role="img" aria-label={t("ภาพชิ้นที่อ่านได้จากไฟล์", "Pieces read from the file")} data-cost-dxf-preview>
                  {imp.pieces.map((p, i) => (
                    <g key={i}>
                      <path d={shapePathD(p.shape) + p.holes.map((h) => shapePathD(h)).join("")} fillRule="evenodd" fill="#dbeafe" stroke="#2563eb" strokeWidth={sw} />
                      <text x={p.at[0] + p.w / 2} y={p.at[1] + p.h / 2} textAnchor="middle" dominantBaseline="middle" fontSize={sw * 13} fill="#1e3a8a">{i + 1}</text>
                    </g>
                  ))}
                </svg>
              )}
            </div>
            {dxf && <p className="truncate text-xs text-slate-500" title={dxf.file.name}>{dxf.file.name}</p>}
            <div className="flex flex-wrap gap-2">{dxf ? dxfBtn(t("เปลี่ยนไฟล์", "Change file")) : fileBtn(t("เปลี่ยนรูป", "Change photo"))}</div>
          </div>

          <div className="min-w-0 space-y-3">
            {busy && !dxf && <div className="rounded-lg bg-blue-50 px-3 py-6 text-center text-sm text-blue-700">{t("AI กำลังอ่านโน้ต… (ประมาณ 10–30 วินาที)", "AI is reading the note… (about 10–30 seconds)")}</div>}

            {rows && <>
              {notes && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{t("AI บอกว่า:", "AI says:")} {notes}</p>}

              {imp && (
                <div className="space-y-2" data-cost-dxf-opts>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600">
                    <label className="inline-flex items-center gap-1.5">{t("หน่วยในไฟล์", "File unit")}
                      <select value={imp.unit} onChange={(e) => changeUnit(e.target.value as DxfUnit)} className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs">
                        <option value="mm">{t("มม.", "mm")}</option><option value="cm">{t("ซม.", "cm")}</option><option value="inch">{t("นิ้ว", "inch")}</option>
                      </select>
                    </label>
                    {dxfHasAllow(imp.pieces) && (
                      <div className="inline-flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label={t("เผื่อเย็บ", "Seam allowance")}>
                        <button type="button" aria-pressed={withAllow} onClick={() => changeAllow(true)} className={segCls(withAllow)}>{t("รวมเผื่อเย็บ", "With allowance")}</button>
                        <button type="button" aria-pressed={!withAllow} onClick={() => changeAllow(false)} className={segCls(!withAllow)}>{t("ไม่รวม", "Without")}</button>
                      </div>
                    )}
                    <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={merge} onChange={(e) => changeMerge(e.target.checked)} />{t("รวมชิ้นที่เหมือนกัน", "Merge identical pieces")}</label>
                    {sheetId && <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={keepFile} onChange={(e) => setKeepFile(e.target.checked)} />{t("เก็บไฟล์ไว้ในไฟล์งานของใบ", "Keep the file in this sheet's work files")}</label>}
                  </div>
                  {dxfWarn.map((w) => <p key={w} className="rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-800">{w}</p>)}
                </div>
              )}

              {/* เลือกวัตถุดิบทีละกลุ่ม */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                <p className="mb-1.5 text-xs text-slate-500">{t("เลือกวัตถุดิบให้ทั้งกลุ่ม (จากทะเบียนวัสดุตีราคา) · เปลี่ยนรายบรรทัดได้ข้างล่าง", "Pick a material per group (from the costing materials register) · change per line below")}</p>
                <div className="space-y-1.5">
                  {groups.map((g) => (
                    <div key={g || "-"} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                      <span className="w-full truncate text-sm font-medium text-slate-700 sm:w-32 sm:shrink-0" title={g}>{g || (imp ? (groups.length > 1 ? t("ชิ้นที่ไม่ระบุวัสดุ", "No material given") : t("ทุกชิ้น", "All pieces")) : t("(ไม่มีหัวกลุ่ม)", "(no group)"))}</span>
                      <div className="min-w-0 flex-1">
                        <SearchableSelect value={groupItem[g] ?? ""} options={options} placeholder={t("— เลือกวัตถุดิบ —", "— Pick material —")}
                          onChange={(v) => { setGroupItem((m) => ({ ...m, [g]: v })); setGuessed((s) => { const n = new Set(s); n.delete(g); return n; }); }}
                          onCreate={onCreateItem ? (q) => create(q, (it) => { setGroupItem((m) => ({ ...m, [g]: it.id })); setGuessed((s) => { const n = new Set(s); n.delete(g); return n; }); }) : undefined}
                          createLabel={t("เพิ่มวัสดุใหม่", "Add new material")} initialQuery={groupItem[g] ? undefined : g.replace(/ชิ้น\s*\d*/g, "").trim()} />
                      </div>
                      {guessed.has(g) && <span className="shrink-0 rounded bg-violet-50 px-1.5 py-0.5 text-[11px] text-violet-700" title={t("AI เดาจากชื่อกลุ่ม — ตรวจให้ถูกก่อนเพิ่ม", "Guessed from the group name — check before adding")}>{t("AI เดา", "AI guess")}</span>}
                    </div>
                  ))}
                </div>
              </div>

              {/* แถวที่อ่านได้ */}
              <div className="space-y-1.5">
                <div className="hidden grid-cols-[1.5rem_minmax(0,1fr)_4.5rem_4.5rem_3.5rem_minmax(0,14rem)] gap-1.5 px-1 text-[11px] text-slate-500 sm:grid">
                  <span /><span>{t("ชื่อชิ้น (หมายเหตุ)", "Piece name (note)")}</span><span className="text-right">{t("กว้าง", "Width")}</span><span className="text-right">{t("ยาว", "Length")}</span><span className="text-right">{t("ชิ้น", "Pcs")}</span><span>{t("วัตถุดิบ", "Material")}</span>
                </div>
                {rows.map((r, i) => {
                  const warn = r.unsure ? "border-amber-400 bg-amber-50" : "border-slate-200";
                  const own = r.src === "user";
                  const chip = r.item ? ({ match: ["ตรงชื่อ", "Name match", "bg-emerald-50 text-emerald-700"], guess: ["AI เดา", "AI guess", "bg-violet-50 text-violet-700"], follow: ["ตามชื่อเดียวกัน", "Same name", "bg-blue-50 text-blue-700"] } as const)[r.src as "match" | "guess" | "follow"] : undefined;
                  return (
                    <div key={`${ver}-${i}`} className={`grid grid-cols-[1.5rem_minmax(0,1fr)] gap-1.5 rounded-lg border p-1.5 sm:grid-cols-[1.5rem_minmax(0,1fr)_4.5rem_4.5rem_3.5rem_minmax(0,14rem)] sm:items-center sm:border-0 sm:p-0.5 ${r.use ? "" : "opacity-50"} ${r.unsure ? "border-amber-200" : "border-slate-200"}`}>
                      <input type="checkbox" checked={r.use} onChange={(e) => setRow(i, { use: e.target.checked })} aria-label={t("เอาแถวนี้", "Use this row")} className="h-4 w-4 self-center" />
                      <div className="min-w-0">
                        <input value={r.name} onChange={(e) => setRow(i, { name: e.target.value })} placeholder={r.group || t("ชื่อชิ้น", "Piece name")}
                          className="h-8 w-full rounded border border-slate-200 px-1.5 text-sm" />
                        {r.pieces && <span className="px-1.5 text-[11px] text-slate-400">{t("เลขบนภาพ", "No. on drawing")} {r.pieces.map((p) => p + 1).join(", ")}</span>}
                      </div>
                      <div className="col-span-2 grid grid-cols-3 gap-1.5 pl-7 sm:col-span-3 sm:pl-0">
                        {(["w", "h"] as const).map((k) => (
                          <label key={k} className="flex items-center gap-1 text-[11px] text-slate-400 sm:block">
                            <span className="sm:hidden">{k === "w" ? t("กว้าง", "W") : t("ยาว", "L")}</span>
                            <input inputMode="decimal" defaultValue={r[k] ?? ""} onChange={(e) => setRow(i, { [k]: numIn(e.target.value) })}
                              className={`h-8 w-full rounded border px-1.5 text-right text-sm text-slate-800 ${r[k] == null ? "border-amber-400 bg-amber-50" : warn}`} />
                          </label>
                        ))}
                        <label className="flex items-center gap-1 text-[11px] text-slate-400 sm:block">
                          <span className="sm:hidden">{t("ชิ้น", "Pcs")}</span>
                          <input inputMode="numeric" defaultValue={r.qty} onChange={(e) => setRow(i, { qty: Math.max(1, Math.round(numIn(e.target.value) ?? 1)) })}
                            className={`h-8 w-full rounded border px-1.5 text-right text-sm text-slate-800 ${warn}`} />
                        </label>
                      </div>
                      <div className="col-span-2 flex min-w-0 items-center gap-1 pl-7 sm:col-span-1 sm:pl-0">
                        <SearchableSelect value={itemOf(r)} options={options} placeholder={t("— ตามกลุ่ม / ไม่เลือก —", "— Group / none —")}
                          className={`min-w-0 flex-1 ${own ? "ring-1 ring-blue-300 rounded" : r.src === "guess" && r.item ? "ring-1 ring-violet-300 rounded" : !itemOf(r) ? "ring-1 ring-rose-300 rounded" : ""}`}
                          onChange={(v) => pickRowItem(i, v)}
                          initialQuery={itemOf(r) ? undefined : (r.name || r.group.replace(/ชิ้น\s*\d*/g, "")).trim() || undefined}
                          onCreate={onCreateItem ? (q) => create(q, (it) => pickRowItem(i, it.id)) : undefined} createLabel={t("เพิ่มวัสดุใหม่", "Add new material")} />
                        {chip && <span className={`shrink-0 rounded px-1 py-0.5 text-[10px] ${chip[2]}`} title={r.src === "guess" ? t("ชื่อคล้ายวัสดุนี้ — ตรวจให้ถูกก่อนเพิ่ม", "Similar name — check before adding") : undefined}>{t(chip[0], chip[1])}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
              {imp ? <p className="text-[11px] text-slate-500">{t("ขนาด = กรอบสี่เหลี่ยมที่ครอบชิ้น ชิ้นโค้งหรือเฉียงจึงใช้พื้นที่มากกว่าชิ้นจริง", "Sizes are the rectangle around each piece, so curved or slanted pieces take more area than the real shape")}</p> :
              <p className="text-[11px] text-amber-700"><Icon value="i:alert-triangle" /> {t("ช่องสีเหลือง = AI ไม่แน่ใจ หรือยังไม่มีค่า — เทียบกับรูปก่อนเพิ่ม", "Yellow = AI unsure or missing — compare with the photo before adding")}</p>}
            </>}
          </div>
        </div>
      )}
      </div>
    </ERPModal>
  );
}
