"use client";

/**
 * 🧩 Element — /tasks/studio/elements (เจ้าของเลือกแบบ A "แยกเป็นชุด" + ข้อ 1–4 · 2027-01-02)
 *   ชิ้นส่วนพื้นใสที่ใช้ซ้ำได้ แยกเป็นชุด · 1 ชุด = 1 อัลบั้มในคลังไฟล์กลาง → หน้าแก้เทมเพลตหยิบชุดเดียวกันได้ทันที
 *   เทมเพลตใหม่ทุกตัว = เก็บชิ้นส่วนเป็นชุดใหม่ที่นี่ · กติกา lib/studio-elements.ts · คู่มือ docs/studio-elements.md
 */
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { ScrollTabs } from "@/components/scroll-tabs";
import { StandaloneShell } from "@/components/standalone-shell";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { LAST_SET_KEY, pieceLabel, setLabel, setName } from "@/lib/studio-elements";
import { StudioNav } from "../studio-nav";
import { BTN, PiecePanel } from "./piece-panel";
import { PieceGrid, SetSection } from "./set-section";
import { addSet, forgetPieces, renameSet, restorePiece, restoreSet, trashPiece, trashSet, usePieces, useSets, type ElementSet, type Piece } from "./use-elements";

const IN = "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-800";
function useWide() {
  const [wide, setWide] = useState(true);
  useEffect(() => { const m = window.matchMedia("(min-width: 1024px)"), f = () => setWide(m.matches); f(); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  return wide;
}

function ElementsPage() {
  const t = useT(), toast = useToast(), router = useRouter(), { can } = useAuth(), wide = useWide();
  const may = { upload: can("assets.upload"), edit: can("assets.edit"), remove: can("assets.delete"), manage: can("assets.manage") };
  const [trash, setTrash] = useState(false), { sets, state, reload } = useSets(trash);
  const [only, setOnly] = useState(""), [q, setQ] = useState(""), [find, setFind] = useState(""), [rev, setRev] = useState(0);
  const [sel, setSel] = useState<{ piece: Piece; set: string } | null>(null), [form, setForm] = useState<{ id: string | null; th: string; en: string } | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { const x = setTimeout(() => setFind(q.trim()), 250); return () => clearTimeout(x); }, [q]);
  const one = sets.find((s) => s.id === only) ?? null, shown = one ? [one] : sets;
  const found = usePieces(find && !trash ? shown.map((s) => s.id).join(",") : "", find, 60, rev);
  const refresh = () => { forgetPieces(); setRev((n) => n + 1); void reload(); };
  const act = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); return true; } catch (e) { toast.error((e as Error).message); return false; } finally { setBusy(false); } };
  const undo = (msg: string, fn: () => Promise<unknown>) => toast.undo(msg, async () => { if (await act(fn)) refresh(); });

  const use = (id: string) => {
    if (id) try { localStorage.setItem(LAST_SET_KEY, id); } catch { /* ไม่มีที่จำ */ }
    toast.info(!id ? t("เลือกเทมเพลต แล้วเปิด ชิ้นส่วน > อัลบั้มรูป", "Pick a template, then open Elements > Albums") : t("เลือกเทมเพลต แล้วเปิด ชิ้นส่วน > อัลบั้มรูป ชุดนี้รออยู่แล้ว", "Pick a template, then open Elements > Albums. This set is ready there"));
    router.push("/tasks/studio");
  };
  const save = async () => {
    if (!form) return;
    const name = setName(form.th, form.en); if (!name) { toast.warning(t("ใส่ชื่อชุดก่อน", "Enter a set name first")); return; }
    if (sets.some((s) => s.id !== form.id && s.name === name)) { toast.warning(t("มีชุดชื่อนี้แล้ว", "A set with this name already exists")); return; }
    const old = sets.find((s) => s.id === form.id);
    await act(async () => {
      if (old) { await renameSet(old.id, name); undo(t("เปลี่ยนชื่อชุดแล้ว", "Set renamed"), () => renameSet(old.id, old.name)); }
      else { const x = await addSet(name); setOnly(x.id); undo(t("สร้างชุดแล้ว", "Set created"), () => trashSet(x.id)); }
      setForm(null); await reload();
    });
  };
  const dropSet = async (s: ElementSet) => { if (await act(() => trashSet(s.id))) { setOnly(""); setSel(null); refresh(); undo(t("ย้ายชุดไปถังขยะแล้ว รูปในชุดยังอยู่ในคลังไฟล์", "Set moved to trash. Its pictures stay in the file library"), () => restoreSet(s.id)); } };
  const dropPiece = async (p: Piece) => { if (await act(() => trashPiece(p.id))) { setSel(null); refresh(); undo(t("ลบชิ้นนี้แล้ว", "Element deleted"), () => restorePiece(p.id)); } };
  const pick = (set: string) => (piece: Piece) => setSel((c) => (c?.piece.id === piece.id ? null : { piece, set }));

  const panel = sel && <PiecePanel key={sel.piece.id} piece={sel.piece} setId={sel.set || sets[0]?.id || ""} can={{ upload: may.upload && !!sel.set, edit: may.edit, remove: may.remove }}
    onUse={() => use(sel.set)} onSaved={(p) => { setSel({ ...sel, piece: p }); forgetPieces(); setRev((n) => n + 1); toast.success(t("บันทึกชื่อแล้ว", "Names saved")); }}
    onAdded={(id) => { refresh(); undo(t("เก็บเป็นชิ้นใหม่แล้ว", "Saved as a new element"), () => trashPiece(id)); }} onTrash={() => void dropPiece(sel.piece)} />;
  const title = sel ? pieceLabel(sel.piece) : null;
  const tabs = [{ key: "", th: "ทั้งหมด", en: "All", n: sets.reduce((a, s) => a + s.count, 0) }, ...sets.map((s) => ({ key: s.id, ...setLabel(s.name), n: s.count }))];
  const go = (k: string) => { setOnly(k); setSel(null); };
  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-3 p-3 sm:p-4">
      <StudioNav active="elements" trash={trash} onTrash={may.manage ? () => { setTrash((v) => !v); go(""); } : undefined} hint={t("ชิ้นส่วนพื้นใสที่ใช้ซ้ำได้ หยิบไปวางบนเทมเพลต หรือโหลดเป็น PNG", "Reusable cut-out elements. Place them on a template or download as PNG")} />
      {state === "loading" ? <LoadingState variant="cards" rows={6} /> : state === "error" ? <ErrorState title={t("โหลดชุดชิ้นส่วนไม่สำเร็จ", "Couldn't load the element sets")} onRetry={() => void reload()} />
        : trash ? (sets.length ? <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">{sets.map((s) => { const n = setLabel(s.name); return (
            <li key={s.id} className="flex items-center gap-2 px-3 py-2 text-sm text-slate-700"><span className="min-w-0 flex-1 truncate">{t(n.th, n.en)} <span className="text-slate-400">({s.count})</span></span><button type="button" className={BTN} disabled={busy} onClick={() => void act(() => restoreSet(s.id)).then((ok) => { if (ok) { refresh(); toast.success(t("กู้คืนชุดแล้ว", "Set restored")); } })}>{t("กู้คืน", "Restore")}</button></li>); })}</ul>
          : <EmptyState title={t("ถังขยะว่าง", "Trash is empty")} />)
        : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[190px_minmax(0,1fr)]">
            <div className="min-w-0 space-y-2">
              <input className={IN} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นชิ้นส่วน เช่น ดาว", "Search, such as star")} aria-label={t("ค้นชิ้นส่วน", "Search elements")} />
              {wide ? <nav aria-label={t("ชุดชิ้นส่วน", "Element sets")} className="space-y-0.5">{tabs.map((x) => (
                <button key={x.key} type="button" aria-pressed={only === x.key} onClick={() => go(x.key)} className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] ${only === x.key ? "bg-violet-50 font-medium text-violet-700" : "text-slate-600 hover:bg-slate-50"}`}><span className="min-w-0 flex-1 truncate">{t(x.th, x.en)}</span><span className="text-[12px] text-slate-400">{x.n}</span></button>))}</nav>
                : <ScrollTabs activeKey={only} onChange={go} ariaLabel={t("ชุดชิ้นส่วน", "Element sets")} items={tabs.map((x) => ({ key: x.key, label: t(x.th, x.en), count: x.n }))} />}
              {may.manage && <button type="button" className={`${BTN} w-full`} onClick={() => setForm({ id: null, th: "", en: "" })}><Icon name="plus" /> {t("สร้างชุดใหม่", "New set")}</button>}
            </div>
            <div className={`grid min-w-0 grid-cols-1 gap-4 ${wide && sel ? "lg:grid-cols-[minmax(0,1fr)_280px]" : ""}`}>
              <div className="min-w-0 space-y-6">
                {!sets.length ? <EmptyState title={t("ยังไม่มีชุดชิ้นส่วน", "No element sets yet")} hint={t("สร้างชุดแรก แล้วโยนรูปพื้นใสเข้าไปได้เลย", "Create a set, then drop cut-out pictures into it")} onCreate={may.manage ? () => setForm({ id: null, th: "", en: "" }) : undefined} />
                  : find ? (found.state === "error" ? <ErrorState title={t("ค้นไม่สำเร็จ", "Search failed")} onRetry={() => void found.load(0)} /> : found.state === "loading" && !found.rows.length ? <LoadingState variant="cards" rows={4} />
                    : found.rows.length ? <><PieceGrid rows={found.rows} active={sel?.piece.id ?? null} onPick={pick(one?.id ?? "")} />{found.more && <button type="button" className={`${BTN} w-full`} onClick={() => void found.load(found.rows.length)}>{t("ดูเพิ่ม", "Show more")}</button>}</> : <EmptyState title={t("ไม่พบชิ้นส่วน ลองคำอื่น", "No elements found. Try another word")} onClearFilters={() => setQ("")} />)
                  : shown.map((s) => <SetSection key={`${s.id}|${!!one}`} set={s} open={!!one} active={sel?.piece.id ?? null} rev={rev} can={may} onOpen={() => go(s.id)} onPick={pick(s.id)} onUse={() => use(s.id)} onChanged={refresh}
                      onRename={() => { const n = setLabel(s.name); setForm({ id: s.id, th: n.th, en: n.en === n.th ? "" : n.en }); }} onTrash={() => void dropSet(s)} />)}
              </div>
              {wide && panel && title && <aside className="sticky top-3 h-fit space-y-3 rounded-xl border border-slate-200 bg-white p-3"><div className="flex items-center gap-2"><h3 className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">{t(title.th, title.en)}</h3><button type="button" className="text-slate-400 hover:text-slate-700" aria-label={t("ปิด", "Close")} onClick={() => setSel(null)}><Icon name="x" /></button></div>{panel}</aside>}
            </div>
          </div>
        )}
      {!wide && panel && title && <ERPModal open onClose={() => setSel(null)} title={t(title.th, title.en)} size="md">{panel}</ERPModal>}
      {form && <ERPModal open onClose={() => setForm(null)} size="sm" title={form.id ? t("เปลี่ยนชื่อชุด", "Rename set") : t("สร้างชุดใหม่", "New set")} hasUnsavedChanges={!form.id && !!(form.th || form.en)}
        footer={<div className="flex justify-end gap-2"><button type="button" className={BTN} onClick={() => setForm(null)}>{t("ยกเลิก", "Cancel")}</button><SaveButton onSave={save} saving={busy} /></div>}>
        <div className="space-y-3">
          <label className="block space-y-1 text-[13px] text-slate-600">{t("ชื่อชุดไทย", "Thai name")}<input autoFocus className={IN} value={form.th} onChange={(e) => setForm({ ...form, th: e.target.value })} /></label>
          <label className="block space-y-1 text-[13px] text-slate-600">{t("ชื่อชุดอังกฤษ", "English name")}<input className={IN} value={form.en} onChange={(e) => setForm({ ...form, en: e.target.value })} /></label>
        </div>
      </ERPModal>}
    </div>
  );
}

export default function Page() {
  return <StandaloneShell title="Creative Studio" icon="i:palette" accent="violet"><ElementsPage /></StandaloneShell>;
}
