"use client";

/**
 * 🧍 ตัวละคร 3D — หน้าคลัง + เปิดหน้าปั้น (?character=<ตัวตั้งต้น> หรือ ?look=<ลุคที่บันทึก>)
 *   การ์ด: ตัวตั้งต้น · ลุคที่บันทึก (เปลี่ยนชื่อ / ทำสำเนา / ลบ) · ถังขยะ (เอาคืน / ลบถาวร)
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useAuth } from "@/components/auth";
import { useLang, useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { ScrollTabs } from "@/components/scroll-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { CHARACTERS, CHARACTERS_3D_EDIT, CHARACTERS_3D_VIEW, characterCover, characterOf, cleanRunners, RUNNER_DEFAULT, RUNNER_PREF_KEY } from "@/lib/characters-3d";
import { useUserPref } from "@/lib/use-user-pref";
import { RunnerSettings } from "./runner-settings";
import { copyLook, createLook, destroyLook, renameLook, trashLook, useLooks, type SavedLook } from "./store";

const CharacterEditor = dynamic(() => import("./editor").then((m) => m.CharacterEditor), { ssr: false, loading: () => <LoadingState /> });

type Open = { character: string | null; look: string | null };
const readOpen = (): Open => { const q = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search); return { character: q.get("character"), look: q.get("look") }; };
const iconBtn = "inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100";

function Card({ img, name, sub, onOpen, children }: { img: string | null; name: string; sub: string; onOpen?: () => void; children?: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <button type="button" onClick={onOpen} disabled={!onOpen} className="block w-full text-left enabled:hover:opacity-90">
        <span className="flex aspect-[4/5] w-full items-center justify-center overflow-hidden bg-slate-200 text-3xl text-slate-400">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {img ? <img src={img} alt="" loading="lazy" className="h-full w-full object-cover" /> : <Icon value="i:user" />}
        </span>
        <span className="block px-3 pt-2.5">
          <span className="block truncate text-sm font-medium text-slate-800">{name}</span>
          <span className="block truncate text-xs text-slate-500">{sub}</span>
        </span>
      </button>
      <div className="flex min-h-11 items-center justify-end gap-0.5 px-1.5 pb-1">{children}</div>
    </div>
  );
}

export function CharactersApp() {
  const t = useT(), toast = useToast();
  const { lang } = useLang();
  const { can, permsReady } = useAuth();
  const canView = can(CHARACTERS_3D_VIEW), canEdit = can(CHARACTERS_3D_EDIT);
  const { ready, error, reload, active, trash } = useLooks(permsReady && canView);
  const [tab, setTab] = useState<"all" | "trash">("all");
  const [open, setOpen] = useState<Open>({ character: null, look: null });
  const [naming, setNaming] = useState<{ row: SavedLook; name: string } | null>(null);
  const [runners, setRunners] = useUserPref(RUNNER_PREF_KEY, RUNNER_DEFAULT, cleanRunners);
  const [runnerOpen, setRunnerOpen] = useState(false);
  const [hard, setHard] = useState<SavedLook | null>(null);

  useEffect(() => { const on = () => setOpen(readOpen()); on(); window.addEventListener("popstate", on); return () => window.removeEventListener("popstate", on); }, []);
  const go = useCallback((o: Partial<Open>, replace = false) => {
    const u = new URL(window.location.href);
    for (const k of ["character", "look"] as const) if (o[k]) u.searchParams.set(k, o[k]!); else u.searchParams.delete(k);
    window.history[replace ? "replaceState" : "pushState"]({}, "", u.toString());
    setOpen({ character: o.character ?? null, look: o.look ?? null });
  }, []);

  const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : t("ทำรายการไม่ได้", "Something went wrong"));
  const run = async (f: () => Promise<void>) => { try { await f(); } catch (e) { fail(e); } };
  const label = (key: string) => { const c = characterOf(key); return c ? t(c.th, c.en) : key; };
  const when = (iso: string) => new Date(iso).toLocaleDateString(lang === "en" ? "en-GB" : "th-TH", { day: "numeric", month: "short", year: "2-digit" });

  if (!permsReady) return <div className="p-4"><LoadingState /></div>;
  if (!canView) return <div className="p-4"><EmptyState icon="i:lock" title={t("ยังไม่มีสิทธิ์ดูตัวละคร 3D", "You can't view 3D characters yet")} hint={t("ตอนนี้เปิดให้แอดมินใช้ก่อน", "Open to admins only for now")} /></div>;

  if (open.look || open.character) {
    const row = open.look ? active.find((r) => r.id === open.look) ?? null : null;
    const c = characterOf(open.look ? row?.character : open.character);
    if (open.look && !ready) return <div className="p-4"><LoadingState /></div>;
    if (!c) return (
      <div className="p-4"><EmptyState title={t("ไม่พบตัวละครนี้", "Character not found")} hint={t("อาจถูกย้ายไปถังขยะแล้ว", "It may be in the trash")} action={{ label: t("กลับหน้าคลัง", "Back to gallery"), onClick: () => go({}) }} /></div>
    );
    return <CharacterEditor key={c.key + (row?.id ?? "")} character={c} saved={row} count={active.length} canEdit={canEdit} runners={runners} onBack={() => go({})} onCreated={(id) => go({ look: id })} />;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 basis-64">
        <h1 className="flex items-center gap-2 text-xl font-semibold"><Icon value="i:user" />{t("ตัวละคร 3D", "3D characters")}</h1>
        <p className="text-sm text-slate-500">{t("แตะตัวละครเพื่อปรับหน้า ผม ชุด กระเป๋า ท่า และแสง แล้วบันทึกหรือถ่ายรูปไปใช้ต่อ", "Tap a character to change its face, hair, outfit, bag, pose and light. Then save it or take a picture.")}</p>
        </div>
        <button type="button" onClick={() => setRunnerOpen(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 hover:bg-slate-50"><Icon name="settings" />{t("ตัววิ่งตอนโหลด", "Loading runners")}</button>
      </div>
      <ScrollTabs activeKey={tab} onChange={(k) => setTab(k as "all" | "trash")} items={[
        { key: "all", label: t("คลังตัวละคร", "Gallery") },
        { key: "trash", label: t("ถังขยะ", "Trash"), count: trash.length || null },
      ]} />
      {tab === "all" && (<>
        <section className="space-y-2">
          <h2 className="text-sm font-medium text-slate-600">{t("เริ่มจากตัวนี้", "Start from")}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {CHARACTERS.map((c) => (
              <Card key={c.key} img={characterCover(c.key)} name={t(c.th, c.en)} sub={t("ตัวตั้งต้น", "Starter")} onOpen={() => go({ character: c.key })} />
            ))}
          </div>
        </section>
        <section className="space-y-2">
          <h2 className="text-sm font-medium text-slate-600">{t("ที่บันทึกไว้", "Saved")}{active.length ? ` (${active.length})` : ""}</h2>
          {!ready ? <LoadingState variant="cards" /> : error ? <ErrorState title={t("โหลดตัวที่บันทึกไว้ไม่ได้", "Couldn't load saved characters")} hint={error} onRetry={() => void reload()} />
            : !active.length ? <EmptyState title={t("ยังไม่มีตัวที่บันทึกไว้", "Nothing saved yet")} hint={t("เปิดตัวละครด้านบน ปรับตามใจ แล้วกดบันทึก", "Open a character above, change it, then save")} /> : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {active.map((r) => (
                  <Card key={r.id} img={r.thumb} name={r.name} sub={`${label(r.character)} · ${when(r.updatedAt)}`} onOpen={() => go({ look: r.id })}>
                    {canEdit && (<>
                      <button type="button" className={iconBtn} title={t("เปลี่ยนชื่อ", "Rename")} aria-label={t("เปลี่ยนชื่อ", "Rename")} onClick={() => setNaming({ row: r, name: r.name })}><Icon name="edit" /></button>
                      <button type="button" className={iconBtn} title={t("ทำสำเนา", "Duplicate")} aria-label={t("ทำสำเนา", "Duplicate")} onClick={() => void run(async () => {
                        const n = await copyLook(r.id, `${r.name} (${t("สำเนา", "copy")})`);
                        toast.undo(t("ทำสำเนาแล้ว", "Duplicated"), () => run(() => trashLook(n.id, true)));
                      })}><Icon name="documents" /></button>
                      <button type="button" className={`${iconBtn} hover:text-red-600`} title={t("ลบ", "Delete")} aria-label={t("ลบ", "Delete")} onClick={() => void run(async () => {
                        await trashLook(r.id, true);
                        toast.undo(t(`ย้าย "${r.name}" ไปถังขยะแล้ว`, `Moved "${r.name}" to trash`), () => run(() => trashLook(r.id, false)));
                      })}><Icon name="delete" /></button>
                    </>)}
                  </Card>
                ))}
              </div>
            )}
        </section>
      </>)}
      {tab === "trash" && (!trash.length ? <EmptyState title={t("ถังขยะว่าง", "Trash is empty")} /> : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {trash.map((r) => (
            <Card key={r.id} img={r.thumb} name={r.name} sub={t(`ลบเมื่อ ${when(r.deletedAt!)}`, `Deleted ${when(r.deletedAt!)}`)}>
              {canEdit && (<>
                <button type="button" className="h-9 rounded-lg px-2.5 text-sm text-slate-700 hover:bg-slate-100" onClick={() => void run(async () => { await trashLook(r.id, false); toast.success(t(`เอา "${r.name}" คืนแล้ว`, `Restored "${r.name}"`)); })}>{t("เอาคืน", "Restore")}</button>
                <button type="button" className="h-9 rounded-lg px-2.5 text-sm text-red-600 hover:bg-red-50" onClick={() => setHard(r)}>{t("ลบถาวร", "Delete forever")}</button>
              </>)}
            </Card>
          ))}
        </div>
      ))}

      {runnerOpen && <RunnerSettings value={runners} onChange={setRunners} onClose={() => setRunnerOpen(false)} />}
      {naming && (
        <ERPModal open size="sm" onClose={() => setNaming(null)} title={t("เปลี่ยนชื่อ", "Rename")} hasUnsavedChanges={naming.name !== naming.row.name}
          footer={<div className="flex justify-end"><SaveButton disabled={!naming.name.trim()} onSave={() => run(async () => {
            const old = naming.row; await renameLook(old.id, naming.name); setNaming(null);
            toast.undo(t("เปลี่ยนชื่อแล้ว", "Renamed"), () => run(async () => { await renameLook(old.id, old.name); }));
          })} /></div>}>
          <label className="block text-sm"><span className="text-xs text-slate-500">{t("ชื่อตัวละคร", "Character name")}</span>
            <input autoFocus maxLength={80} value={naming.name} onChange={(e) => setNaming({ ...naming, name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm focus:border-blue-400 focus:outline-none" /></label>
        </ERPModal>
      )}
      <ConfirmDialog open={!!hard} onClose={() => setHard(null)} variant="danger" title={t("ลบถาวร", "Delete forever")}
        message={t(`ลบ "${hard?.name}" ถาวร จะเอาคืนจากถังขยะไม่ได้อีก`, `Delete "${hard?.name}" forever? You won't be able to restore it from the trash.`)} confirmText={t("ลบถาวร", "Delete forever")}
        onConfirm={() => { const h = hard; if (!h) return; setHard(null); void run(async () => { await destroyLook(h.id); toast.undo(t("ลบถาวรแล้ว", "Deleted forever"), () => run(async () => { await createLook({ character: h.character, name: h.name, look: h.look, thumb: h.thumb }); })); }); }} />
    </div>
  );
}
