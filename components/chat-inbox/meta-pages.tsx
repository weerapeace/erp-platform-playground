"use client";
/**
 * ห้องแชทรวม — ตั้งค่า Facebook Messenger + Instagram DM (ส่วนหนึ่งของหน้าต่างตั้งค่าแชท)
 *   เพจที่เชื่อมไว้ (หน้าบัญชีแพลตฟอร์ม) → ติ๊กรับแชท FB / IG · สถานะ ได้สิทธิ์แชทหรือยัง / เพจส่งแชทเข้า ERP หรือยัง
 *   ปุ่ม "ขอสิทธิ์แชท" = เชื่อมเพจใหม่พร้อมสิทธิ์แชท (ล็อกอิน Facebook เอง) · "ให้เพจส่งแชทเข้า ERP" = สมัครรับ webhook ของเพจ
 *   ลิงก์/รหัส webhook สำหรับตั้งครั้งเดียวใน Meta App Dashboard · API: /api/chat/meta · /api/meta/oauth/start?purpose=chat
 * ของกลาง: ToggleSwitch · CopyButton · useToast · Icon · navigateTop (lib/top-window)
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { navigateTop } from "@/lib/top-window";
import { Icon } from "@/components/icon";
import { ToggleSwitch } from "@/components/toggle-switch";
import { CopyButton } from "@/components/copy-button";
import { useToast } from "@/components/toast";
import type { ChatSettings } from "@/lib/chat/types";

type Setter = (fn: (d: ChatSettings | null) => ChatSettings | null) => void;
type MetaPageRow = {
  brand_id: string; brand_name: string | null; page_id: string; page_name: string | null; has_ig: boolean;
  chat_scopes: boolean | null; missing_scopes: string[]; subscribed: boolean | null;
};
type MetaRes = { configured: boolean; pages: MetaPageRow[]; webhook_url: string; verify_token: string; error: string | null };

function Status({ v, yes, no }: { v: boolean | null; yes: string; no: string }) {
  const cls = v === true ? "bg-emerald-50 text-emerald-800" : v === false ? "bg-amber-50 text-amber-900" : "bg-slate-100 text-slate-600";
  return <span className={`rounded px-1.5 ${cls}`}>{v === true ? yes : v === false ? no : "เช็กไม่ได้"}</span>;
}

export function MetaPagesSection({ draft, setDraft }: { draft: ChatSettings; setDraft: Setter }) {
  const toast = useToast();
  const [res, setRes] = useState<MetaRes | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    setErr(null);
    try {
      const r = await apiFetch("/api/chat/meta");
      const j = (await r.json()) as MetaRes;
      if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setRes(j);
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const setPage = (brandId: string, v: Partial<{ facebook: boolean; instagram: boolean }>) =>
    setDraft((d) => d ? { ...d, meta_pages: { ...d.meta_pages, [brandId]: { facebook: d.meta_pages[brandId]?.facebook ?? false, instagram: d.meta_pages[brandId]?.instagram ?? false, ...v } } } : d);

  const askScopes = async (brandId: string) => {
    setBusy(brandId);
    try {
      const r = await apiFetch(`/api/meta/oauth/start?brand_id=${encodeURIComponent(brandId)}&purpose=chat`);
      const j = (await r.json()) as { auth_url?: string; error?: string | null };
      if (!j.auth_url) { toast.error(j.error || "เริ่มขอสิทธิ์ไม่สำเร็จ"); return; }
      navigateTop(j.auth_url);
    } catch { toast.error("เริ่มขอสิทธิ์ไม่สำเร็จ — เช็กอินเทอร์เน็ตแล้วลองใหม่"); }
    finally { setBusy(null); }
  };
  const subscribe = async (brandId: string) => {
    setBusy(brandId);
    try {
      const r = await apiFetch("/api/chat/meta", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ brand_id: brandId, action: "subscribe" }) });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string | null };
      if (j.ok) { toast.success("เพจส่งแชทเข้า ERP แล้ว"); void load(); } else toast.error(j.error || "สมัครไม่สำเร็จ");
    } catch { toast.error("สมัครไม่สำเร็จ — เช็กอินเทอร์เน็ตแล้วลองใหม่"); }
    finally { setBusy(null); }
  };

  const btn = "inline-flex h-7 items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 text-xs text-indigo-800 hover:bg-indigo-100 disabled:opacity-50";

  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold text-slate-800"><Icon value="i:messages" /> Facebook Messenger + Instagram DM</h3>
      <p className="mb-2 text-xs text-slate-500">
        ใช้เพจที่เชื่อมไว้ที่หน้า บัญชีแพลตฟอร์ม · ต้องได้ &quot;สิทธิ์แชท&quot; (กดขอ แล้วล็อกอิน Facebook อนุญาตเอง) และ <b>Meta ต้องอนุมัติแอป (App Review)</b> ก่อน ลูกค้าทั่วไปถึงจะทักเข้ามาได้ —
        ระหว่างรอ ใช้ได้เฉพาะบัญชีที่เป็นผู้ดูแล/ผู้ทดสอบของแอป · ตอบได้ภายใน 24 ชม. หลังลูกค้าทักล่าสุด (กติกา Meta)
      </p>
      {err && !res ? <p className="text-xs text-rose-700">{err} <button type="button" onClick={() => void load()} className="underline">ลองใหม่</button></p>
        : !res ? <p className="text-xs text-slate-400">กำลังเช็กเพจ…</p>
          : !res.configured ? <p className="text-xs text-amber-800">ยังไม่ได้ตั้งแอป Meta ในระบบ (META_APP_ID / META_APP_SECRET)</p>
            : res.pages.length === 0 ? <p className="text-xs text-slate-400">ยังไม่มีแบรนด์ที่เชื่อมเพจ Facebook — เชื่อมที่หน้า บัญชีแพลตฟอร์ม ก่อน</p>
              : (
                <div className="space-y-2">
                  {res.pages.map((p) => {
                    const cur = draft.meta_pages[p.brand_id] ?? { facebook: false, instagram: false };
                    return (
                      <div key={p.brand_id} className="rounded-lg border border-slate-200 p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-medium text-slate-800">{p.brand_name ?? "แบรนด์"} · เพจ {p.page_name ?? p.page_id}</div>
                            <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                              <Status v={p.chat_scopes} yes="ได้สิทธิ์แชทแล้ว" no="ยังไม่ได้สิทธิ์แชท" />
                              <Status v={p.subscribed} yes="เพจส่งแชทเข้า ERP แล้ว" no="เพจยังไม่ส่งแชทเข้า ERP" />
                              {!p.has_ig && <span className="rounded bg-slate-100 px-1.5 text-slate-600">เพจนี้ไม่ได้ผูก Instagram</span>}
                            </div>
                          </div>
                          <ToggleSwitch on={cur.facebook} onChange={(v) => setPage(p.brand_id, { facebook: v })} label="รับแชท Facebook" size="sm" />
                          <ToggleSwitch on={cur.instagram} onChange={(v) => setPage(p.brand_id, { instagram: v })} label="รับแชท IG" size="sm" disabled={!p.has_ig && !cur.instagram} />
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {p.chat_scopes !== true && (
                            <button type="button" disabled={busy === p.brand_id} onClick={() => void askScopes(p.brand_id)} className={btn}>
                              <Icon value="i:key" /> ขอสิทธิ์แชท (เชื่อมเพจใหม่)
                            </button>
                          )}
                          {p.chat_scopes === true && p.subscribed !== true && (
                            <button type="button" disabled={busy === p.brand_id} onClick={() => void subscribe(p.brand_id)} className={btn}>
                              <Icon value="i:plug" /> ให้เพจส่งแชทเข้า ERP
                            </button>
                          )}
                        </div>
                        {p.chat_scopes === false && p.missing_scopes.length > 0 && (
                          <p className="mt-1 text-[11px] text-slate-500">สิทธิ์ที่ยังขาด: {p.missing_scopes.join(", ")} — กดขอ แล้วเลือกเพจเดิม ติ๊กอนุญาตทุกข้อ</p>
                        )}
                      </div>
                    );
                  })}
                  <div className="rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-600">
                    <div className="mb-1 font-medium text-slate-700">ตั้งครั้งเดียวใน Meta App Dashboard › Webhooks (ทั้ง Page และ Instagram)</div>
                    <div className="flex flex-wrap items-center gap-1">Callback URL: <code className="rounded bg-white px-1">{res.webhook_url}</code><CopyButton value={res.webhook_url} title="คัดลอก Callback URL" /></div>
                    <div className="mt-1 flex flex-wrap items-center gap-1">Verify token: <code className="rounded bg-white px-1">{res.verify_token || "—"}</code>{res.verify_token && <CopyButton value={res.verify_token} title="คัดลอก Verify token" />}</div>
                    <div className="mt-1">ช่องที่ติ๊ก: Page = messages, message_echoes, message_reads, messaging_postbacks · Instagram = messages, messaging_postbacks</div>
                  </div>
                </div>
              )}
    </section>
  );
}
