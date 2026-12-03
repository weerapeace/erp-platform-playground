"use client";

// ============================================================
// isgtrading.com/portal — พอร์ทัลลูกค้าบนเว็บ (คอม/มือถือ) ไม่ต้องเปิดในแอป LINE
//   เจ้าของเลือก 2026-12-03: เข้าด้วย "รหัสลูกค้า + รหัสผ่าน 6 หลัก" (พนักงานตั้งให้ที่ /sales/customer-portal)
//   หรือปุ่ม "เข้าด้วย LINE" (ข้อ 6 — บนคอม LINE ให้สแกน QR ด้วยมือถือเพื่อเข้า)
//   เข้าแล้ว = PortalView โหมด web (คุกกี้) · จอกว้าง = เมนูซ้าย
//   API /api/customer-portal/login · กติกา lib/customer-portal-access.ts
// ============================================================
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { liffId } from "@/lib/liff-client";
import { PIN_LENGTH, REMEMBER_DAYS, normalizeLoginCode, normalizePin } from "@/lib/customer-portal-access";
import { PortalView } from "@/app/a/portal-view";

type State = "checking" | "login" | "in";

export default function CustomerPortalWebPage() {
  const [state, setState] = useState<State>("checking");
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    fetch("/api/customer-portal/login", { credentials: "same-origin" }).then((r) => r.json())
      .then((j) => setState(j.logged_in ? "in" : "login"))
      .catch(() => setState("login"));
  }, []);

  const submit = async () => {
    const c = normalizeLoginCode(code); const p = normalizePin(pin);
    if (!c) { setErr("กรอกรหัสลูกค้า"); return; }
    if (p.length !== PIN_LENGTH) { setErr(`กรอกรหัสผ่าน ${PIN_LENGTH} หลัก`); return; }
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/customer-portal/login", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: c, pin: p, remember }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) { setErr(j.error || "เข้าสู่ระบบไม่สำเร็จ"); setPin(""); return; }
      setPin(""); setState("in");
    } catch { setErr("เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่"); }
    finally { setBusy(false); }
  };

  const logout = useCallback(async () => {
    await fetch("/api/customer-portal/login", { method: "DELETE", credentials: "same-origin" }).catch(() => null);
    setState("login");
  }, []);
  const needLogin = useCallback(() => setState("login"), []);

  if (state === "in") return <PortalView web={{ onLogout: () => void logout(), onNeedLogin: needLogin }} />;

  return (
    <main className="flex min-h-screen items-start justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700"><Icon name="building-store" size={28} /></div>
          <h1 className="mt-2 text-lg font-bold text-slate-900">พอร์ทัลลูกค้า ISG</h1>
          <p className="text-xs text-slate-500">ดูสถานะงาน สั่งของ รูปสินค้า งานตัวอย่าง และยอดค้าง</p>
        </div>
        {state === "checking" ? <p className="py-10 text-center text-sm text-slate-400">กำลังโหลด…</p> : (
          <>
            <a href={`https://liff.line.me/${liffId()}?me=portal`} className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#06C755] text-sm font-semibold text-white">
              <Icon name="brand-line" /> เข้าสู่ระบบด้วย LINE
            </a>
            <div className="my-4 flex items-center gap-2 text-[11px] text-slate-400"><span className="h-px flex-1 bg-slate-200" />หรือใช้รหัสลูกค้า<span className="h-px flex-1 bg-slate-200" /></div>
            <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="space-y-3">
              <label className="block">
                <span className="text-xs text-slate-600">รหัสลูกค้า</span>
                <input value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); setErr(""); }} autoComplete="username" inputMode="text" placeholder="C12345"
                  className="mt-1 h-11 w-full rounded-lg border border-slate-200 px-3 text-base tracking-wider" />
              </label>
              <label className="block">
                <span className="text-xs text-slate-600">รหัสผ่าน {PIN_LENGTH} หลัก</span>
                <input value={pin} onChange={(e) => { setPin(normalizePin(e.target.value).slice(0, PIN_LENGTH)); setErr(""); }} type="password" autoComplete="current-password" inputMode="numeric"
                  className="mt-1 h-11 w-full rounded-lg border border-slate-200 px-3 text-base tracking-[0.4em]" />
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> จำเครื่องนี้ {REMEMBER_DAYS} วัน</label>
              {err && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</p>}
              <button type="submit" disabled={busy} className="h-11 w-full rounded-xl bg-slate-900 text-sm font-semibold text-white disabled:opacity-50">{busy ? "กำลังเข้า…" : "เข้าสู่ระบบ"}</button>
            </form>
            <p className="mt-4 text-center text-[11px] text-slate-500">ยังไม่มีรหัส หรือลืมรหัส? ทักแชตไลน์บริษัท พนักงานจะตั้งให้</p>
          </>
        )}
      </div>
    </main>
  );
}
