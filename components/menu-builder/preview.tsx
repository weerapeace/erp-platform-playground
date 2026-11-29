"use client";
/**
 * พรีวิวแถบจริงของหน้าจัดเมนูแบบลากวาง — PC (แถบแอปบน + เมนูซ้าย) / มือถือ (หัวแอป + รายการ + แถบล่าง)
 * ใช้กฎ "เห็นไหม" ตัวเดียวกับแถบจริง (lib/menu-visibility · ข้อเสนอ 3 "ดูแบบคนนี้") บนข้อมูลร่าง (ยังไม่บันทึกก็เห็นผล)
 */
import { Icon } from "@/components/icon";
import { previewMenusFor, type MenuViewer } from "@/lib/menu-visibility";
import { DEFAULT_MORE_LABEL } from "@/lib/app-menu-layout";
import { appTree, inApp, type MBMenu, type MBState } from "@/lib/menu-builder";

export type ViewerOption = { key: string; label: string };

export function MenuPreview({ state, app, viewer, viewerKey, viewerOptions, onViewer, device, onDevice, onPickApp }: {
  state: MBState;
  app: string | null;
  viewer: MenuViewer | null;
  viewerKey: string;
  viewerOptions: { roles: ViewerOption[]; people: ViewerOption[] };
  onViewer: (k: string) => void;
  device: "pc" | "m";
  onDevice: (d: "pc" | "m") => void;
  onPickApp: (k: string) => void;
}) {
  const a = state.apps.find((x) => x.key === app) ?? state.apps[0];
  const key = a?.key ?? "";
  const tree = key ? appTree(state, key) : [];
  const pool = Object.values(state.menus).filter((m) => inApp(m, key) && m.show_in_sidebar);
  const orderedTop = tree.flatMap((s) => s.items.map((i) => i.menu)).filter((m) => m.show_in_sidebar);
  const pv = viewer ? previewMenusFor(pool, orderedTop, key, viewer) : null;
  const sees = (m: MBMenu) => !pv || !pv.hidden.some((h) => h.item.id === m.id);
  const groups = tree.map((s) => ({
    name: s.name,
    items: s.items.filter((i) => i.menu.show_in_sidebar && sees(i.menu)).map((i) => ({ m: i.menu, kids: i.kids.filter((k) => k.show_in_sidebar && sees(k)) })),
  })).filter((g) => g.items.length);
  const barItems = pv ? pv.bar : orderedTop;
  const moreItems = pv ? pv.more : [];
  const tabBtn = (on: boolean) => `h-7 rounded-md px-2 text-xs inline-flex items-center gap-1 ${on ? "bg-violet-100 text-violet-800" : "text-slate-600 hover:bg-slate-100"}`;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-slate-500">ดูแบบ</span>
        <select value={viewerKey} onChange={(e) => onViewer(e.target.value)} aria-label="ดูเมนูแบบตำแหน่งหรือพนักงานคนนี้"
          className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs">
          <option value="">ทุกเมนู (แอดมิน)</option>
          {viewerOptions.roles.length > 0 && <optgroup label="ตำแหน่ง">{viewerOptions.roles.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</optgroup>}
          {viewerOptions.people.length > 0 && <optgroup label="พนักงาน">{viewerOptions.people.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</optgroup>}
        </select>
        <span className="inline-flex rounded-lg border border-slate-200 p-0.5">
          <button type="button" onClick={() => onDevice("pc")} className={tabBtn(device === "pc")} aria-pressed={device === "pc"}><Icon value="i:device-desktop" /> PC</button>
          <button type="button" onClick={() => onDevice("m")} className={tabBtn(device === "m")} aria-pressed={device === "m"}><Icon value="i:device-mobile" /> มือถือ</button>
        </span>
      </div>
      {pv && <div className="text-[11px] text-slate-500">เห็น {pv.shown} จาก {pv.total} เมนูในแอปนี้{viewer && !viewer.perms ? " · กำลังโหลดสิทธิ์…" : ""}</div>}

      {device === "pc" ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex gap-1 overflow-x-auto border-b border-slate-100 bg-slate-50 px-2 py-1.5">
            {state.apps.filter((x) => x.is_active !== false).map((x) => (
              <button key={x.key} type="button" onClick={() => onPickApp(x.key)} className={`${tabBtn(x.key === key)} shrink-0`}>
                <Icon value={x.icon || "i:apps"} /> {x.label}
              </button>
            ))}
          </div>
          <div className="max-h-[440px] min-h-[220px] overflow-y-auto p-2 text-[13px]">
            {groups.length === 0 && <div className="py-8 text-center text-xs text-slate-400">ไม่มีเมนูที่เห็นในแอปนี้</div>}
            {groups.map((g) => (
              <div key={g.name} className="mb-2">
                <div className="px-1 pb-0.5 text-[11px] font-medium text-slate-400">{g.name}</div>
                {g.items.map(({ m, kids }) => (
                  <div key={m.id}>
                    <div className="flex items-center gap-1.5 rounded px-1.5 py-1 text-slate-700"><Icon value={m.icon || "i:category"} /> <span className="truncate">{m.label}</span>{kids.length > 0 && <Icon value="i:chevron-down" className="ml-auto text-slate-400" />}</div>
                    {kids.map((k) => <div key={k.id} className="flex items-center gap-1.5 py-0.5 pl-7 pr-1.5 text-[12px] text-slate-500"><Icon value={k.icon || "i:category"} /> <span className="truncate">{k.label}</span></div>)}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="mx-auto flex h-[480px] w-[260px] flex-col overflow-hidden rounded-[26px] border-4 border-slate-800 bg-white">
          <div className="flex items-center gap-1.5 border-b border-slate-100 px-3 py-2 text-sm font-medium text-slate-800"><Icon value={a?.icon || "i:apps"} /> {a?.label ?? "-"}</div>
          <div className="flex-1 overflow-y-auto p-2 text-[13px]">
            {groups.map((g) => (
              <div key={g.name} className="mb-2">
                <div className="px-1 text-[11px] text-slate-400">{g.name}</div>
                {g.items.map(({ m, kids }) => (
                  <div key={m.id}>
                    <div className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-slate-700"><Icon value={m.icon || "i:category"} /> {m.label}</div>
                    {kids.map((k) => <div key={k.id} className="py-1 pl-8 text-[12px] text-slate-500">{k.label}</div>)}
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-5 border-t border-slate-100 bg-slate-50 py-1 text-[10px] text-slate-600">
            {barItems.slice(0, 4).map((m) => <div key={m.id} className="flex flex-col items-center gap-0.5 truncate px-0.5"><Icon value={m.icon || "i:category"} /><span className="max-w-full truncate">{m.label}</span></div>)}
            {(barItems.length > 4 || moreItems.length > 0) && <div className="flex flex-col items-center gap-0.5"><Icon value="i:menu-2" /><span>{a?.menu_more_label?.trim() || DEFAULT_MORE_LABEL}</span></div>}
          </div>
        </div>
      )}
    </div>
  );
}
