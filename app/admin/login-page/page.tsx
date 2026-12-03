"use client";

/**
 * Admin — "หน้าเข้าสู่ระบบ": เปลี่ยนรูปพื้นหลัง + ข้อความบนหน้า /login เอง (ไม่ต้องแก้โค้ด)
 *   เก็บ ui_config key admin_login_page (PATCH /api/ui-config · admin.users · มี audit setting_change)
 *   สี/ฟอนต์มาจากธีมบริษัท (/admin/themes) · ตัวอย่างสดใช้กรอบเดียวกับหน้าจริง (components/login-screen)
 *   บันทึกแล้วย้อนกลับได้ (ปุ่มในแจ้งผล) · "ค่าเริ่มต้น" = ล้างกลับแบบเดิม (ยังต้องกดบันทึก)
 *   docs/login-page.md
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { LoadingState } from "@/components/state-views";
import { SaveButton } from "@/components/save-button";
import { ImageAttachKeys } from "@/components/image-attach";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { LoginFrame } from "@/components/login-screen";
import { apiFetch } from "@/lib/api";
import {
  DEFAULT_LOGIN_PAGE, DEFAULT_LOGIN_THEME, LOGIN_PAGE_KEY, LOGIN_TEXT_MAX,
  normalizeLoginPageConfig, type LoginPageConfig, type LoginTheme,
} from "@/lib/login-page-config";

const FIELDS: { key: keyof typeof LOGIN_TEXT_MAX; label: string; hint: string }[] = [
  { key: "title", label: "ชื่อบนหน้า", hint: "ตัวใหญ่ด้านซ้าย (จอคอม) / ด้านบน (มือถือ)" },
  { key: "subtitle", label: "คำโปรยใต้ชื่อ", hint: "เว้นว่างได้" },
  { key: "welcome", label: "หัวการ์ดเข้าสู่ระบบ", hint: "เช่น ยินดีต้อนรับ" },
  { key: "note", label: "ข้อความใต้ฟอร์ม", hint: "เช่น ลืม PIN ติดต่อใคร · เว้นว่างได้" },
];

const same = (a: LoginPageConfig, b: LoginPageConfig) => JSON.stringify(a) === JSON.stringify(b);

export default function LoginPageSettings() {
  const canEdit = usePermission("admin.users");
  const toast = useToast();
  const [saved, setSaved] = useState<LoginPageConfig | null>(null);
  const [draft, setDraft] = useState<LoginPageConfig>(DEFAULT_LOGIN_PAGE);
  const [theme, setTheme] = useState<LoginTheme>(DEFAULT_LOGIN_THEME);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const [cfg, pub] = await Promise.all([
        apiFetch(`/api/ui-config?key=${LOGIN_PAGE_KEY}`).then((r) => r.json()),
        fetch("/api/public/login-page").then((r) => r.json()).catch(() => null),
      ]);
      if (cfg.error) throw new Error(cfg.error);
      const v = cfg.value && Object.keys(cfg.value).length ? normalizeLoginPageConfig(cfg.value) : DEFAULT_LOGIN_PAGE;
      setSaved(v); setDraft(v);
      if (pub?.theme?.primary) setTheme(pub.theme as LoginTheme);
    } catch (e) { setErr((e as Error).message || "โหลดค่าตั้งไม่สำเร็จ"); }
  }, []);
  useEffect(() => { if (canEdit) void load(); }, [canEdit, load]);

  const dirty = !!saved && !same(saved, draft);
  const clean = useMemo(() => normalizeLoginPageConfig(draft), [draft]);

  const write = async (value: LoginPageConfig) => {
    const r = await apiFetch("/api/ui-config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: LOGIN_PAGE_KEY, value }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
  };

  const save = async () => {
    if (!saved) return;
    const before = saved;
    try {
      await write(clean);
      setSaved(clean); setDraft(clean);
      toast.undo("บันทึกหน้าเข้าสู่ระบบแล้ว (หน้าจริงเปลี่ยนภายใน ~1 นาที)", async () => {
        try { await write(before); setSaved(before); setDraft(before); toast.success("ย้อนกลับแล้ว"); }
        catch (e) { toast.error((e as Error).message); }
      }, { ms: 10000 });
    } catch (e) { toast.error((e as Error).message); }
  };

  if (!canEdit) return <PlaygroundShell><AccessDenied message="หน้านี้สำหรับแอดมิน (สิทธิ์จัดการผู้ใช้)" /></PlaygroundShell>;

  return (
    <PlaygroundShell>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2"><Icon name="lock" />หน้าเข้าสู่ระบบ</h1>
            <p className="text-sm text-slate-500 mt-1">เปลี่ยนรูปพื้นหลังและข้อความบนหน้า login ที่ทุกคนเห็นก่อนเข้าระบบ</p>
          </div>
          <div className="flex items-center gap-2">
            <a href="/login" target="_blank" rel="noreferrer" className="h-9 px-3 inline-flex items-center gap-1.5 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50">
              <Icon name="external-link" />เปิดหน้าจริง
            </a>
            <SaveButton onSave={save} disabled={!dirty} />
          </div>
        </div>

        {err ? (
          <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 flex items-center gap-3">
            <Icon name="alert-circle" />{err}
            <button type="button" onClick={() => void load()} className="ml-auto underline">ลองใหม่</button>
          </div>
        ) : !saved ? <LoadingState /> : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
            <div className="space-y-5">
              <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
                <h2 className="text-sm font-semibold text-slate-800">ข้อความ</h2>
                {FIELDS.map((f) => (
                  <div key={f.key}>
                    <div className="flex items-baseline justify-between">
                      <label htmlFor={`lp-${f.key}`} className="text-xs font-medium text-slate-600">{f.label}</label>
                      <span className="text-[11px] text-slate-400">{draft[f.key].length}/{LOGIN_TEXT_MAX[f.key]}</span>
                    </div>
                    {f.key === "note" ? (
                      <textarea id={`lp-${f.key}`} rows={2} maxLength={LOGIN_TEXT_MAX[f.key]} value={draft[f.key]}
                        onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                        className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
                    ) : (
                      <input id={`lp-${f.key}`} type="text" maxLength={LOGIN_TEXT_MAX[f.key]} value={draft[f.key]}
                        onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                        className="mt-1 w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
                    )}
                    <p className="text-[11px] text-slate-400 mt-1">{f.hint}{f.key === "title" && !draft.title.trim() ? " · ว่าง = ใช้ชื่อเริ่มต้น" : ""}</p>
                  </div>
                ))}
              </section>

              <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-800">รูปพื้นหลัง</h2>
                  {draft.bgImage && (
                    <button type="button" onClick={() => setDraft((d) => ({ ...d, bgImage: null }))} className="inline-flex items-center gap-1 text-xs text-red-600 hover:underline">
                      <Icon name="trash" />เอารูปออก
                    </button>
                  )}
                </div>
                <ImageAttachKeys folder="login-bg" maxSize={1920}
                  value={draft.bgImage ? [draft.bgImage] : []}
                  onChange={(keys) => setDraft((d) => ({ ...d, bgImage: keys.length ? keys[keys.length - 1] : null }))} />
                <p className="text-[11px] text-slate-400">ใช้รูปแนวนอน กว้างอย่างน้อย 1600 px · ไม่มีรูป = พื้นสีตามธีม · ระบบใส่ม่านเข้มให้ตัวหนังสืออ่านออกเอง</p>
              </section>

              <section className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-600 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="w-4 h-4 rounded" style={{ background: theme.primary }} />
                  <span className="w-4 h-4 rounded" style={{ background: theme.accent }} />
                  <span>สีและฟอนต์มาจากธีมบริษัท</span>
                </div>
                <Link href="/admin/themes" className="inline-flex items-center gap-1 text-blue-600 hover:underline"><Icon name="settings" />ตั้งธีมบริษัท</Link>
              </section>

              <div className="flex items-center gap-3">
                <button type="button" onClick={() => setDraft(DEFAULT_LOGIN_PAGE)} disabled={same(draft, DEFAULT_LOGIN_PAGE)}
                  className="h-9 px-3 inline-flex items-center gap-1.5 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40">
                  <Icon name="refresh" />ค่าเริ่มต้น
                </button>
                {dirty && (
                  <button type="button" onClick={() => setDraft(saved)} className="text-sm text-slate-500 hover:text-slate-800">ยกเลิกที่แก้</button>
                )}
              </div>
            </div>

            {/* ตัวอย่างสด — กรอบเดียวกับหน้าจริง */}
            <div>
              <div className="text-xs text-slate-500 mb-2">ตัวอย่าง (จอคอม){dirty ? " · ยังไม่ได้บันทึก" : ""}</div>
              <div className="h-[460px] rounded-xl overflow-hidden border border-slate-200 pointer-events-none select-none">
                <LoginFrame config={clean} theme={theme} preview>
                  <div className="bg-white/95 text-slate-900 rounded-2xl shadow-xl p-6">
                    <div className="text-lg font-semibold">{clean.welcome || "เข้าสู่ระบบ"}</div>
                    <div className="text-xs text-slate-500 mb-4">เข้าสู่ระบบ {clean.title}</div>
                    <div className="flex bg-slate-100 rounded-xl p-1 mb-4 text-sm">
                      <div className="flex-1 h-8 bg-white rounded-lg shadow-sm flex items-center justify-center font-medium">รหัสพนักงาน</div>
                      <div className="flex-1 h-8 flex items-center justify-center text-slate-500">อีเมล</div>
                    </div>
                    <div className="h-10 border border-slate-200 rounded-lg mb-3" />
                    <div className="flex gap-2 mb-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="flex-1 h-10 border border-slate-200 rounded-lg" />)}</div>
                    <div className="h-10 rounded-lg" style={{ background: theme.primary }} />
                    {clean.note && <p className="mt-3 text-xs text-slate-500 text-center">{clean.note}</p>}
                  </div>
                </LoginFrame>
              </div>
            </div>
          </div>
        )}
      </div>
    </PlaygroundShell>
  );
}
