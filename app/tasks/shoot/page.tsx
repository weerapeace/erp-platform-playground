"use client";

// ============================================================
// 📸 อ้างอิงถ่ายงาน (/tasks/shoot?c=<campaignId>) — มือถือก่อน · ติดตั้งเป็นแอปได้ (/solo/tasks/shoot)
// เจ้าของขอ 2026-11-29: "หน้าสำหรับโทรศัพท์ ทำเป็น app ให้โหลด มีรายการวิดีโอ/รูปที่แปะบนกระดานให้ดูเป็นอัลบัม
//   เวลาไปถ่าย outdoor จะได้มี reference"
// - อัลบัม = กรอบบนกระดานแคมเปญ (รวมกรอบชื่อซ้ำ · นอกกรอบ = "อื่น ๆ") — ตรรกะ lib/campaign-shoot
// - ติ๊ก "ถ่ายแล้ว" ทั้งทีมเห็นร่วมกัน (กดซ้ำ = ยกเลิก · แจ้งผลมีปุ่มย้อนกลับ)
// - ซ่อนอัลบัมที่ไม่ใช้ถ่าย (คนมีสิทธิ์แก้งาน) · เลือกแคมเปญได้ในแอป (ติดตั้งครั้งเดียวใช้ทุกแคมเปญ)
// ของกลาง: VideoSegmentPlayer (เล่นคลิป) · ImageLightbox (รูปเต็มจอ) · BottomSheet · state-views · toast
// ============================================================

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ImageLightbox } from "@/components/image-lightbox";
import { VideoSegmentPlayer } from "@/components/video-segment";
import { BottomSheet } from "@/components/modal/bottom-sheet";
import { useEscLayer } from "@/components/modal/esc-layer";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { soloUrl } from "@/lib/solo-page";
import { youtubeThumb, parseShotLink, SHOT_PLATFORMS } from "@/lib/video-shot";
import { clipAuthor, type ShootAlbum, type ShootItem } from "@/lib/campaign-shoot";

type Marks = Record<string, { by: string | null; at: string }>;
type ShootData = { campaign: { id: string; name: string }; albums: ShootAlbum[]; marks: Marks; hidden: string[]; can_edit: boolean };
type CampRow = { id: string; name: string; status: string; updated_at: string; brand_label?: string | null };

const LAST_KEY = "erp_shoot_last_campaign";
const PAGE_PATH = "/tasks/shoot";
const thumbOf = (url: string) => `${url}${url.includes("?") ? "&" : "?"}w=480`;

export default function ShootPage() {
  return <Suspense fallback={<LoadingState className="p-6" />}><ShootInner /></Suspense>;
}

function ShootInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const cid = sp.get("c");
  const go = useCallback((id: string | null) => {
    try { if (id) localStorage.setItem(LAST_KEY, id); } catch { /* ignore */ }
    router.replace(id ? `${PAGE_PATH}?c=${encodeURIComponent(id)}` : `${PAGE_PATH}?list=1`);
  }, [router]);
  // เปิดแอปเปล่า ๆ → กลับไปแคมเปญล่าสุดที่ดู
  useEffect(() => {
    if (cid || sp.get("list")) return;
    try { const last = localStorage.getItem(LAST_KEY); if (last) router.replace(`${PAGE_PATH}?c=${encodeURIComponent(last)}`); } catch { /* ignore */ }
  }, [cid, sp, router]);
  return (
    <div className="min-h-[100dvh] bg-slate-50 pb-[env(safe-area-inset-bottom)]">
      {cid ? <CampaignShoot key={cid} id={cid} onBack={() => go(null)} /> : <CampaignList onPick={go} />}
    </div>
  );
}

// ---------- เลือกแคมเปญ ----------
function CampaignList({ onPick }: { onPick: (id: string) => void }) {
  const [rows, setRows] = useState<CampRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const load = useCallback(async () => {
    setErr(null);
    try {
      const r = await apiFetch("/api/creative-campaigns?kind=campaign");
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setRows(((j.data ?? []) as CampRow[]).sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at))));
    } catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const shown = (rows ?? []).filter((r) => !q.trim() || r.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="mx-auto max-w-2xl">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white px-4 pb-3 pt-[max(12px,env(safe-area-inset-top))]">
        <div className="flex items-center gap-2">
          <Icon value="i:camera" className="text-violet-600" />
          <h1 className="flex-1 text-base font-semibold text-slate-900">อ้างอิงถ่ายงาน</h1>
          <InstallLink search="" />
        </div>
        <p className="mt-0.5 text-xs text-slate-500">เลือกแคมเปญ — คลิปและรูปบนกระดานจะจัดเป็นอัลบัมตามกรอบ</p>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นชื่อแคมเปญ" className="mt-2 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
      </header>
      {err ? <ErrorState className="m-4" hint={err} onRetry={load} />
        : !rows ? <LoadingState className="m-4" variant="list" />
        : shown.length === 0 ? <EmptyState className="m-4" title="ไม่พบแคมเปญ" hint="ลองเปลี่ยนคำค้น" />
        : (
          <ul className="divide-y divide-slate-100 bg-white">
            {shown.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => onPick(r.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-slate-50">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-violet-50 text-violet-600"><Icon value="i:photo" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-800">{r.name}</span>
                    <span className="block text-[11px] text-slate-400">{r.brand_label ? `${r.brand_label} · ` : ""}แก้ล่าสุด {new Date(r.updated_at).toLocaleDateString("th-TH", { day: "numeric", month: "short" })}</span>
                  </span>
                  <Icon value="i:arrow-left" className="rotate-180 text-slate-300" />
                </button>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}

/** ปุ่มติดตั้งเป็นแอป — โชว์เฉพาะตอนเปิดในเบราว์เซอร์ (ไม่ใช่ในแอปที่ติดตั้งแล้ว / ในกรอบแอปหน้าเดียว) */
function InstallLink({ search }: { search: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try {
      const standalone = window.matchMedia("(display-mode: standalone)").matches || window.self !== window.top;
      setShow(!standalone);
    } catch { setShow(false); }
  }, []);
  if (!show) return null;
  return (
    <a href={soloUrl(PAGE_PATH, { search, install: true })} className="inline-flex h-8 items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2.5 text-xs font-medium text-violet-700">
      <Icon value="i:download" /> ติดตั้งแอป
    </a>
  );
}

// ---------- อัลบัมของแคมเปญ ----------
function CampaignShoot({ id, onBack }: { id: string; onBack: () => void }) {
  const toast = useToast();
  const [data, setData] = useState<ShootData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [album, setAlbum] = useState<string>("__all__");
  const [onlyTodo, setOnlyTodo] = useState(false);
  const [view, setView] = useState<{ list: ShootItem[]; index: number } | null>(null);
  const [hideOpen, setHideOpen] = useState(false);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setErr(null);
    try {
      const r = await apiFetch(`/api/creative-campaigns/${encodeURIComponent(id)}/shoot`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setData(j.data as ShootData);
    } catch (e) { if (!quiet) setErr((e as Error).message); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  // ทีมติ๊กพร้อมกันหลายเครื่อง → ดึงสถานะใหม่ทุก 30 วิ ตอนหน้าเปิดอยู่
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(true); }, 30000);
    return () => clearInterval(t);
  }, [load]);

  const hidden = useMemo(() => new Set(data?.hidden ?? []), [data?.hidden]);
  const albums = useMemo(() => (data?.albums ?? []).filter((a) => !hidden.has(a.key)), [data?.albums, hidden]);
  const allItems = useMemo(() => albums.flatMap((a) => a.items), [albums]);
  const marks = data?.marks ?? {};
  const doneCount = allItems.filter((i) => marks[i.key]).length;
  const cur = album === "__all__" ? null : albums.find((a) => a.key === album) ?? null;
  const items = (cur ? cur.items : allItems).filter((i) => !onlyTodo || !marks[i.key]);
  useEffect(() => { if (album !== "__all__" && data && !albums.some((a) => a.key === album)) setAlbum("__all__"); }, [album, albums, data]);

  const setMark = useCallback(async (key: string, done: boolean, silent = false) => {
    setData((d) => {
      if (!d) return d;
      const m = { ...d.marks };
      if (done) m[key] = { by: "คุณ", at: new Date().toISOString() }; else delete m[key];
      return { ...d, marks: m };
    });
    try {
      const r = await apiFetch(`/api/creative-campaigns/${encodeURIComponent(id)}/shoot`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ item_key: key, done }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      if (!silent) toast.undo(done ? "ติ๊กถ่ายแล้ว" : "ยกเลิกถ่ายแล้ว", () => setMark(key, !done, true));
    } catch (e) {
      toast.error((e as Error).message);
      void load(true);
    }
  }, [id, load, toast]);

  const saveHidden = useCallback(async (next: string[], silent = false) => {
    const prev = data?.hidden ?? [];
    setData((d) => (d ? { ...d, hidden: next } : d));
    try {
      const r = await apiFetch(`/api/creative-campaigns/${encodeURIComponent(id)}/shoot`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hidden: next }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      if (!silent) toast.undo("บันทึกอัลบัมที่ซ่อนแล้ว", () => saveHidden(prev, true));
    } catch (e) {
      toast.error((e as Error).message);
      setData((d) => (d ? { ...d, hidden: prev } : d));
    }
  }, [data?.hidden, id, toast]);

  if (err) return <div className="p-4"><BackBar onBack={onBack} title="อ้างอิงถ่ายงาน" /><ErrorState className="mt-4" hint={err} onRetry={() => load()} /></div>;
  if (!data) return <div className="p-4"><LoadingState variant="cards" rows={6} /></div>;

  const images = items.filter((i) => i.kind === "image");
  const albumOf = (key: string) => albums.find((a) => a.items.some((i) => i.key === key))?.label ?? "";

  return (
    <div className="lg:flex lg:min-h-[100dvh]">
      {/* PC: แถบอัลบัมด้านซ้าย */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white p-4 lg:block">
        <button type="button" onClick={onBack} className="mb-3 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800"><Icon value="i:arrow-left" /> เลือกแคมเปญอื่น</button>
        <h1 className="text-base font-semibold text-slate-900">{data.campaign.name}</h1>
        <p className="mb-3 text-xs text-slate-500">ถ่ายแล้ว {doneCount}/{allItems.length} · {albums.length} อัลบัม</p>
        <AlbumRow active={album === "__all__"} label="ทั้งหมด" count={allItems.length} onClick={() => setAlbum("__all__")} />
        {albums.map((a) => <AlbumRow key={a.key} active={album === a.key} label={a.label} count={a.items.length} done={a.items.filter((i) => marks[i.key]).length} onClick={() => setAlbum(a.key)} />)}
        {data.can_edit && <button type="button" onClick={() => setHideOpen(true)} className="mt-3 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-violet-700"><Icon value="i:eye-off" /> ซ่อน/แสดงอัลบัม</button>}
        <div className="mt-4"><InstallLink search={`?c=${id}`} /></div>
      </aside>

      <main className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 pt-[max(8px,env(safe-area-inset-top))] backdrop-blur">
          <div className="flex items-center gap-2 px-3 pb-1 lg:hidden">
            <button type="button" onClick={onBack} aria-label="เลือกแคมเปญอื่น" className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 active:bg-slate-100"><Icon value="i:arrow-left" /></button>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-slate-900">{data.campaign.name}</div>
              <div className="text-[11px] text-slate-500">ถ่ายแล้ว {doneCount}/{allItems.length} · {albums.length} อัลบัม</div>
            </div>
            {data.can_edit && <button type="button" onClick={() => setHideOpen(true)} aria-label="ซ่อน/แสดงอัลบัม" className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 active:bg-slate-100"><Icon value="i:eye-off" /></button>}
            <InstallLink search={`?c=${id}`} />
          </div>
          {/* มือถือ: ชิปอัลบัมเลื่อนแนวนอน */}
          <div className="flex gap-1.5 overflow-x-auto px-3 pb-2 lg:hidden [scrollbar-width:none]">
            <Chip active={album === "__all__"} onClick={() => setAlbum("__all__")}>ทั้งหมด {allItems.length}</Chip>
            {albums.map((a) => <Chip key={a.key} active={album === a.key} onClick={() => setAlbum(a.key)}>{a.label} {a.items.length}</Chip>)}
          </div>
          <div className="flex items-center gap-2 px-3 pb-2 text-xs lg:px-4 lg:py-3">
            <span className="hidden font-medium text-slate-700 lg:inline">{cur ? cur.label : "ทั้งหมด"}</span>
            <label className="ml-auto inline-flex items-center gap-1.5 text-slate-600">
              <input type="checkbox" checked={onlyTodo} onChange={(e) => setOnlyTodo(e.target.checked)} className="accent-violet-600" /> เฉพาะที่ยังไม่ถ่าย
            </label>
          </div>
        </header>

        {allItems.length === 0 ? (
          <EmptyState className="m-4" icon={<Icon value="i:photo" />} title="ยังไม่มีคลิปหรือรูปบนกระดาน" hint="แปะลิงก์ Pinterest / TikTok / Instagram / YouTube หรือรูปลงในกรอบบนกระดานแคมเปญ แล้วเปิดหน้านี้ใหม่" />
        ) : items.length === 0 ? (
          <EmptyState className="m-4" title="ถ่ายครบแล้วในอัลบัมนี้" hint="เอาติ๊ก 'เฉพาะที่ยังไม่ถ่าย' ออกเพื่อดูทั้งหมด" />
        ) : (
          <div className="grid grid-cols-3 gap-1 p-1 sm:grid-cols-4 sm:gap-2 sm:p-3 lg:grid-cols-6">
            {items.map((it) => (
              <Thumb key={it.key} item={it} done={!!marks[it.key]}
                onOpen={() => setView({ list: it.kind === "image" ? images : items.filter((x) => x.kind === "video"), index: (it.kind === "image" ? images : items.filter((x) => x.kind === "video")).findIndex((x) => x.key === it.key) })}
                onToggle={() => setMark(it.key, !marks[it.key])} />
            ))}
          </div>
        )}
      </main>

      {/* รูปเต็มจอ = ของกลาง ImageLightbox · ใต้รูปมีปุ่มถ่ายแล้ว */}
      {view && view.list[0]?.kind === "image" && (
        <ImageLightbox images={view.list.map((i) => ({ url: i.url, thumbUrl: thumbOf(i.url), label: albumOf(i.key) }))} index={view.index}
          onClose={() => setView(null)} onIndex={(i) => setView((v) => (v ? { ...v, index: i } : v))} thumbnails
          footer={(i) => { const it = view.list[i]; return it ? <MarkButton done={!!marks[it.key]} by={marks[it.key]?.by} onClick={() => setMark(it.key, !marks[it.key])} /> : null; }} />
      )}
      {view && view.list[0]?.kind === "video" && (
        <VideoViewer list={view.list} index={view.index} marks={marks} albumOf={albumOf}
          onIndex={(i) => setView((v) => (v ? { ...v, index: i } : v))} onClose={() => setView(null)} onToggle={(k) => setMark(k, !marks[k])} />
      )}

      <BottomSheet open={hideOpen} onClose={() => setHideOpen(false)} title="ซ่อน/แสดงอัลบัม" subtitle="อัลบัมที่ซ่อนจะไม่โชว์ในหน้านี้ (ทุกคนเห็นเหมือนกัน · ไม่กระทบกระดาน)">
        <ul className="divide-y divide-slate-100">
          {data.albums.map((a) => {
            const isHidden = hidden.has(a.key);
            return (
              <li key={a.key}>
                <label className="flex items-center gap-3 px-1 py-3 text-sm">
                  <input type="checkbox" checked={!isHidden} className="h-4 w-4 accent-violet-600"
                    onChange={() => saveHidden(isHidden ? [...hidden].filter((k) => k !== a.key) : [...hidden, a.key])} />
                  <span className={`flex-1 ${isHidden ? "text-slate-400 line-through" : "text-slate-800"}`}>{a.label}</span>
                  <span className="text-xs text-slate-400">{a.items.length} ชิ้น</span>
                </label>
              </li>
            );
          })}
        </ul>
      </BottomSheet>
    </div>
  );
}

function BackBar({ onBack, title }: { onBack: () => void; title: string }) {
  return <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-sm text-slate-600"><Icon value="i:arrow-left" /> {title}</button>;
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick}
      className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs ${active ? "border-violet-300 bg-violet-50 font-medium text-violet-700" : "border-slate-200 bg-white text-slate-600"}`}>
      {children}
    </button>
  );
}

function AlbumRow({ active, label, count, done, onClick }: { active: boolean; label: string; count: number; done?: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm ${active ? "bg-violet-50 font-medium text-violet-700" : "text-slate-700 hover:bg-slate-50"}`}>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {done ? <span className="text-[11px] text-emerald-600">{done}✓</span> : null}
      <span className="text-[11px] text-slate-400">{count}</span>
    </button>
  );
}

function MarkButton({ done, by, onClick }: { done: boolean; by?: string | null; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className={`inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-medium ${done ? "bg-emerald-500 text-white" : "border border-white/40 bg-white/10 text-white"}`}>
      <Icon value={done ? "i:circle-check" : "i:circle"} /> {done ? `ถ่ายแล้ว${by ? ` · ${by}` : ""}` : "กดเมื่อถ่ายแล้ว"}
    </button>
  );
}

// ---------- ภาพย่อ ----------
/** ภาพปกพิน Pinterest — ถาม /api/social-embed เฉพาะตอนเลื่อนมาเห็น (จำไว้ในหน่วยความจำ ไม่ถามซ้ำ) */
const pinCache = new Map<string, Promise<string | null>>();
function pinImage(url: string): Promise<string | null> {
  let p = pinCache.get(url);
  if (!p) {
    p = apiFetch(`/api/social-embed?url=${encodeURIComponent(url)}`).then((r) => r.json()).then((j) => (j?.data?.image as string | null) ?? null).catch(() => null);
    pinCache.set(url, p);
  }
  return p;
}
function usePoster(item: ShootItem, visible: boolean): string | null {
  const link = useMemo(() => (item.kind === "video" ? parseShotLink(item.url) : null), [item]);
  const [pin, setPin] = useState<string | null>(null);
  useEffect(() => {
    if (!visible || link?.platform !== "pinterest") return;
    let alive = true;
    void pinImage(item.url).then((u) => { if (alive) setPin(u); });
    return () => { alive = false; };
  }, [visible, link, item.url]);
  if (item.kind === "image") return thumbOf(item.url);
  if (link?.platform === "youtube" && link.id) return youtubeThumb(link.id);
  return pin;
}

function Thumb({ item, done, onOpen, onToggle }: { item: ShootItem; done: boolean; onOpen: () => void; onToggle: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setVisible(true); io.disconnect(); } }, { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const poster = usePoster(item, visible);
  const author = item.kind === "video" ? clipAuthor(item.url) : null;
  const label = item.platform ? SHOT_PLATFORMS[item.platform].label : item.kind === "image" ? "รูป" : "ลิงก์";
  return (
    <div ref={ref} className={`relative aspect-[9/14] overflow-hidden rounded-md bg-slate-800 ${done ? "ring-2 ring-emerald-500" : ""}`}>
      <button type="button" onClick={onOpen} className="absolute inset-0 flex items-center justify-center text-white/80" aria-label={`เปิด${label}`}>
        {poster && visible && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={poster} alt="" loading="lazy" referrerPolicy="no-referrer" className={`absolute inset-0 h-full w-full object-cover ${done ? "opacity-60" : ""}`} onError={(e) => { e.currentTarget.style.display = "none"; }} />
        )}
        {item.kind === "video" && <span className="relative flex h-9 w-9 items-center justify-center rounded-full bg-black/45"><Icon value="i:player-play" /></span>}
      </button>
      <span className="pointer-events-none absolute bottom-1 left-1 max-w-[85%] truncate rounded bg-black/55 px-1.5 py-0.5 text-[10px] text-white">{author ?? label}</span>
      <button type="button" onClick={onToggle} aria-label={done ? "ยกเลิกถ่ายแล้ว" : "ติ๊กถ่ายแล้ว"}
        className={`absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full border-2 ${done ? "border-emerald-500 bg-emerald-500 text-white" : "border-white bg-black/30 text-transparent"}`}>
        <Icon value="i:check" />
      </button>
    </div>
  );
}

// ---------- ดูคลิปเต็มจอ (ปัดซ้าย/ขวา = คลิปถัดไป) ----------
function VideoViewer({ list, index, marks, albumOf, onIndex, onClose, onToggle }: {
  list: ShootItem[]; index: number; marks: Marks; albumOf: (k: string) => string;
  onIndex: (i: number) => void; onClose: () => void; onToggle: (key: string) => void;
}) {
  useEscLayer(true, onClose);
  const it = list[index];
  const goBy = useCallback((d: number) => { if (list.length > 1) onIndex((index + d + list.length) % list.length); }, [index, list.length, onIndex]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "ArrowRight") goBy(1); else if (e.key === "ArrowLeft") goBy(-1); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goBy]);
  const touchX = useRef<number | null>(null);
  const poster = usePoster(it, true);
  if (!it) return null;
  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-black text-white"
      onTouchStart={(e) => { touchX.current = e.touches[0]?.clientX ?? null; }}
      onTouchEnd={(e) => { const s = touchX.current; touchX.current = null; const x = e.changedTouches[0]?.clientX; if (s === null || x === undefined) return; if (Math.abs(x - s) > 60) goBy(x < s ? 1 : -1); }}>
      <div className="flex items-center gap-2 px-3 pb-2 pt-[max(10px,env(safe-area-inset-top))] text-sm">
        <button type="button" onClick={onClose} aria-label="ปิด" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><Icon value="i:x" /></button>
        <span className="min-w-0 flex-1 truncate text-center text-white/80">{albumOf(it.key)} · {index + 1}/{list.length}</span>
        <a href={it.url} target="_blank" rel="noreferrer" aria-label="เปิดในแอปต้นทาง" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><Icon value="i:external-link" /></a>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-2">
        <VideoSegmentPlayer key={it.key} url={it.url} thumb={poster} autoLoad className="w-full max-w-md [&_a]:text-indigo-700" />
        {list.length > 1 && (
          <>
            <button type="button" onClick={() => goBy(-1)} aria-label="ก่อนหน้า" className="absolute left-1 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 sm:flex"><Icon value="i:arrow-left" /></button>
            <button type="button" onClick={() => goBy(1)} aria-label="ถัดไป" className="absolute right-1 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 sm:flex"><Icon value="i:arrow-left" className="rotate-180" /></button>
          </>
        )}
      </div>
      <div className="flex items-center justify-center gap-3 px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-2">
        <MarkButton done={!!marks[it.key]} by={marks[it.key]?.by} onClick={() => onToggle(it.key)} />
      </div>
      <p className="pb-2 text-center text-[11px] text-white/50">ปัดซ้าย/ขวาเพื่อดูคลิปถัดไป</p>
    </div>
  );
}
