"use client";
/**
 * ปิดขาย / ลบถาวร / กู้คืน สินค้าบนร้าน — ของกลาง (ใช้: หน้าร้าน แถบติ๊กหลายรายการ · ลิ้นชักสินค้าบนร้าน · สินค้าซ้ำ · ถังขยะ)
 * เจ้าของเลือก 2026-12-03: 2 ขั้น (ปิดขาย → ลบถาวร พิมพ์ยืนยัน) · หลายรายการ · เฉพาะผู้มีสิทธิ์ products.platforms.delete (admin) · ข้อเสนอ 1-5
 *   const rm = useListingRemove(() => reload());   rm.canRemove → โชว์ปุ่ม · rm.request("unlist" | "delete" | "recover", items) · {rm.dialog}
 *   ปิดขาย: ถาม → ส่งทีละ 4 พร้อมแถบความคืบหน้า → สรุปผล + ปุ่ม "เปิดขายกลับ" (ย้อนกลับ)
 *   ลบถาวร: บอกตรง ๆ ว่าย้อนไม่ได้ (TikTok กู้คืนได้) · พิมพ์รหัสสินค้า (1 รายการ) / จำนวนรายการ (หลายรายการ) · ตัวที่ยังเปิดขาย/มีออเดอร์ค้าง/อยู่ในโปร = ระบบข้ามให้พร้อมเหตุผล
 * กติกา lib/platform-listing-remove · API /api/platform-catalog/listing-remove · ของกลางที่ใช้: ERPModal · ConfirmDialog · toast · Icon
 */
import { useState, type ReactNode } from "react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import {
  REMOVE_CAPS, REMOVE_PERMISSION, REMOVE_STATE_LABEL, removeConfirmOk, removeConfirmWord, removeSummary,
  type RemoveAction, type RemoveItemResult, type RemoveResponse, type RemoveShop, type RemoveTarget,
} from "@/lib/platform-listing-remove";

export type RemoveItem = RemoveTarget & {
  /** สถานะที่หน้ารู้อยู่แล้ว (เช่น "เปิดขาย") — ใช้เตือนก่อนลบว่าตัวไหนจะถูกข้าม */
  selling?: boolean | null;
};
type UiAction = Exclude<RemoveAction, "check">;
type Phase = "ask" | "run" | "done";

const CHUNK = 4;
const VERB: Record<UiAction, string> = { unlist: "ปิดการขาย", relist: "เปิดขายกลับ", delete: "ลบถาวร", recover: "กู้คืน" };
const shopName = (s: RemoveShop | null) => (s ? REMOVE_CAPS[s].name : "ร้าน");

export type ListingRemoveApi = {
  /** มีสิทธิ์ใช้ (admin) — ไม่มี = อย่าโชว์ปุ่ม */
  canRemove: boolean;
  request: (action: UiAction, items: RemoveItem[]) => void;
  busy: boolean;
  dialog: ReactNode;
};

export function useListingRemove(onDone?: (action: UiAction, results: RemoveItemResult[]) => void): ListingRemoveApi {
  const { can } = useAuth();
  const toast = useToast();
  const canRemove = can(REMOVE_PERMISSION);
  const [ask, setAsk] = useState<{ action: UiAction; items: RemoveItem[] } | null>(null);
  const [phase, setPhase] = useState<Phase>("ask");
  const [typed, setTyped] = useState("");
  const [typedErr, setTypedErr] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<RemoveItemResult[]>([]);

  const close = () => { if (phase === "run") return; setAsk(null); setPhase("ask"); setTyped(""); setTypedErr(null); setResults([]); setProgress(0); };

  const run = async (action: UiAction, items: RemoveItem[], confirm?: string): Promise<RemoveItemResult[]> => {
    const out: RemoveItemResult[] = [];
    for (let i = 0; i < items.length; i += CHUNK) {
      const part = items.slice(i, i + CHUNK);
      try {
        const r = await apiFetch("/api/platform-catalog/listing-remove", { method: "POST", body: JSON.stringify({ action, listing_ids: part.map((x) => x.id), ...(action === "delete" ? { confirm, total: items.length } : {}) }) });
        const j = await r.json().catch(() => null) as RemoveResponse | null;
        if (!r.ok || !j?.results) {
          const error = r.status === 401 || r.status === 403 ? "ไม่มีสิทธิ์ (เฉพาะ admin)" : (j as { error?: string } | null)?.error ?? `HTTP ${r.status}`;
          out.push(...part.map((x) => ({ listing_id: x.id, ok: false, error })));
          if (r.status === 400 || r.status === 401 || r.status === 403) { out.push(...items.slice(i + CHUNK).map((x) => ({ listing_id: x.id, ok: false, error: "ยังไม่ได้ทำ" }))); break; }
        } else out.push(...j.results);
      } catch (e) { out.push(...part.map((x) => ({ listing_id: x.id, ok: false, error: (e as Error).message }))); }
      setProgress(Math.min(items.length, i + CHUNK));
      setResults([...out]);
    }
    return out;
  };

  const start = async () => {
    if (!ask) return;
    if (ask.action === "delete" && !removeConfirmOk(ask.items, typed)) { setTypedErr(`พิมพ์ ${removeConfirmWord(ask.items)} ให้ตรงก่อน`); return; }
    const { action, items } = ask;
    setPhase("run"); setProgress(0); setResults([]);
    const res = await run(action, items, typed.trim());
    setPhase("done");
    const okIds = res.filter((r) => r.ok && !r.skipped).map((r) => r.listing_id);
    const msg = removeSummary(action, res);
    if (action === "unlist" && okIds.length) {
      // ย้อนกลับ = เปิดขายกลับเฉพาะตัวที่เพิ่งปิด
      toast.action(`${msg} — บันทึกประวัติแล้ว`, "เปิดขายกลับ", () => { void (async () => {
        const back = await run("relist", items.filter((x) => okIds.includes(x.id)));
        toast.success(removeSummary("relist", back)); onDone?.("relist", back);
      })(); });
    } else if (res.some((r) => !r.ok && !r.skipped)) toast.warning(msg);
    else toast.success(`${msg} — บันทึกประวัติแล้ว`);
    onDone?.(action, res);
  };

  const a = ask?.action;
  const items = ask?.items ?? [];
  const word = removeConfirmWord(items);
  const selling = items.filter((x) => x.selling === true);
  const shops = [...new Set(items.map((x) => x.shop))];
  const unrecoverable = shops.filter((s) => s && !REMOVE_CAPS[s].recoverable).map(shopName);
  const byId = new Map(results.map((r) => [r.listing_id, r]));
  const doneN = results.filter((r) => r.ok && !r.skipped).length;
  const skipN = results.filter((r) => r.skipped).length;
  const failN = results.filter((r) => !r.ok && !r.skipped).length;
  const danger = a === "delete";

  const list = (
    <ul className="max-h-60 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs">
      {items.map((x) => {
        const r = byId.get(x.id);
        const tone = !r ? "" : r.ok && !r.skipped ? "text-emerald-700" : r.skipped ? "text-amber-700" : "text-rose-700";
        return (
          <li key={x.id} className="flex flex-wrap items-start gap-x-2">
            <span className="min-w-0 flex-1 truncate text-slate-700" title={x.title ?? ""}>{x.title || "(ไม่มีชื่อ)"}</span>
            <span className="font-mono text-slate-400">{x.code || x.externalId}</span>
            <span className="text-slate-400">{shopName(x.shop)}</span>
            {phase === "ask" && danger && x.selling && <span className="rounded bg-amber-50 px-1 text-amber-700">ยังเปิดขาย — จะถูกข้าม</span>}
            {r && <span className={`w-full ${tone}`}>{r.ok && !r.skipped ? (r.state ? `สำเร็จ · ${REMOVE_STATE_LABEL[r.state]}` : "สำเร็จ") : r.skipped ? `ข้าม: ${(r.reasons ?? []).join(" · ")}` : `ไม่สำเร็จ: ${r.error ?? (r.reasons ?? []).join(" · ")}`}{(r.warnings ?? []).length ? ` · ${(r.warnings ?? []).join(" · ")}` : ""}</span>}
          </li>
        );
      })}
    </ul>
  );

  const dialog = (
    <ERPModal open={!!ask} onClose={close} size="md" closeOnBackdrop={!danger && phase !== "run"} storageKey="listing-remove-dialog"
      title={!a ? "" : phase === "done" ? `${VERB[a]} — สรุปผล` : `${VERB[a]} ${items.length.toLocaleString()} รายการ${danger ? " — ย้อนไม่ได้" : ""}`}
      footer={(
        <div className="flex w-full flex-wrap items-center justify-end gap-2">
          {phase === "run" && <span className="mr-auto text-xs text-slate-500">กำลังทำ {progress.toLocaleString()} / {items.length.toLocaleString()} — อย่าปิดหน้านี้</span>}
          {phase !== "run" && <button type="button" onClick={close} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">{phase === "done" ? "ปิด" : "ยกเลิก"}</button>}
          {phase === "ask" && a && (
            <button type="button" onClick={() => void start()}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-white ${danger ? "bg-rose-600 hover:bg-rose-700" : "bg-violet-600 hover:bg-violet-700"}`}>
              <Icon name={danger ? "delete" : a === "recover" ? "history" : "hide"} />{VERB[a]}{items.length > 1 ? ` ${items.length.toLocaleString()} รายการ` : ""}
            </button>
          )}
        </div>
      )}>
      {a && (
        <div className="space-y-3 text-sm">
          {phase === "ask" && a === "unlist" && <p>ลูกค้าจะมองไม่เห็นและสั่งซื้อไม่ได้ทันที · <b className="font-medium">ย้อนกลับได้</b> ด้วยการเปิดขายใหม่ (มีปุ่มเปิดขายกลับหลังทำเสร็จ){shops.includes("line_shopping") ? " · LINE = ซ่อนสินค้า" : ""} · มีประวัติว่าใครกด</p>}
          {phase === "ask" && a === "recover" && <p>กู้สินค้าที่ลบบน TikTok กลับมา — จะกลับมาเป็น <b className="font-medium">ปิดขาย</b> (เปิดขายเองในลิ้นชักเมื่อพร้อม) · มีประวัติว่าใครกด</p>}
          {phase === "ask" && danger && (
            <>
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                <p className="font-medium">ลบออกจากร้านจริง{unrecoverable.length ? ` — ${unrecoverable.join("/")} ลบแล้วกู้คืนไม่ได้` : ""}{shops.includes("tiktok") ? " · TikTok กู้คืนได้จากถังขยะ" : ""}</p>
                <p className="mt-0.5">ระบบเก็บสำเนาข้อมูลไว้ในถังขยะก่อนลบ · ตัวที่ยังเปิดขาย / มีออเดอร์ค้าง / อยู่ในโปรโมชัน ระบบจะข้ามให้พร้อมบอกเหตุผล</p>
              </div>
              {selling.length > 0 && <p className="flex items-start gap-1 text-xs text-amber-700"><Icon name="warning" className="mt-0.5 shrink-0" />{selling.length.toLocaleString()} รายการยังเปิดขายอยู่ — จะถูกข้าม (ปิดการขายก่อน)</p>}
              <label className="block text-xs text-slate-600">พิมพ์ <b className="font-mono text-sm text-slate-900">{word}</b> {items.length === 1 ? "(รหัสสินค้า)" : "(จำนวนรายการ)"} เพื่อยืนยัน
                <input value={typed} onChange={(e) => { setTyped(e.target.value); setTypedErr(null); }} placeholder={word} autoComplete="off"
                  className={`mt-1 h-9 w-full rounded-lg border px-3 font-mono text-sm ${typedErr ? "border-rose-400" : "border-slate-200"}`} />
              </label>
              {typedErr && <p className="text-xs text-rose-600">{typedErr}</p>}
            </>
          )}
          {phase !== "ask" && (
            <div className="space-y-1">
              <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full ${danger ? "bg-rose-500" : "bg-violet-500"} transition-all`} style={{ width: `${items.length ? Math.round((progress / items.length) * 100) : 0}%` }} /></div>
              <p className="text-xs text-slate-600">สำเร็จ {doneN.toLocaleString()} · ข้าม {skipN.toLocaleString()} · ไม่สำเร็จ {failN.toLocaleString()}</p>
            </div>
          )}
          {list}
        </div>
      )}
    </ERPModal>
  );

  return {
    canRemove,
    busy: phase === "run",
    request: (action, list) => { if (!canRemove || !list.length) return; setAsk({ action, items: list }); setPhase("ask"); setTyped(""); setTypedErr(null); setResults([]); setProgress(0); },
    dialog,
  };
}
