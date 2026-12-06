"use client";

/**
 * 🔑 หน้าอนุญาต "ให้ Claude เข้าถึง ERP ของคุณ" (OAuth authorize) — เปิดจากแอป Claude / Claude Code / Codex / ChatGPT ตอนกด Connect (ชื่อแอปมาจาก clientLabel)
 *   ยังไม่ล็อกอิน → พาไปหน้า /login แล้วพากลับมาหน้านี้ · โชว์ระดับของบัญชี + ภาษา (ข้อเสนอ 1) · ติ๊ก "ให้ดูอย่างเดียว" ได้ (ข้อเสนอ 2)
 *   อยู่ใต้ /auth = ไม่มีเมนู ERP + เปิดได้แม้ถูกล็อกแอป (lib/chromeless-routes · lib/app-lock)
 * หลังบ้าน /api/oauth/authorize · เอกสาร docs/ai-connect.md
 */
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import { AI_CONNECT_MODES, type AiConnectLang, type AiConnectMode } from "@/lib/ai-connect";
import { AUTHORIZE_KEYS } from "@/lib/ai-connect-oauth";

type Info = {
  client: { label: string; name: string; kind: string };
  me: { name: string; role: string };
  mode: AiConnectMode; lang: AiConnectLang; redirect_host: string;
};
const MODE_LINE: Record<AiConnectMode, string> = {
  direct: "บันทึกลงสินค้าได้เลยหลังคุณยืนยันในแชต (ย้อนกลับได้ในประวัติเวอร์ชัน)",
  draft: "บันทึกได้แค่ร่าง — หัวหน้าตรวจก่อนขึ้นสินค้าจริง",
  read: "ดูข้อมูลได้อย่างเดียว บันทึกไม่ได้",
  off: "บัญชีนี้ยังไม่ได้เปิดให้ใช้",
};
const MODE_TONE: Record<AiConnectMode, string> = {
  direct: "bg-emerald-50 text-emerald-700 border-emerald-200", draft: "bg-amber-50 text-amber-800 border-amber-200",
  read: "bg-slate-50 text-slate-600 border-slate-200", off: "bg-rose-50 text-rose-700 border-rose-200",
};

function Card({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh items-start justify-center bg-slate-100 px-4 py-8 sm:items-center">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">{children}</div>
    </main>
  );
}

function AuthorizeInner() {
  const { user, ready, logout } = useAuth();
  const sp = useSearchParams();
  const [info, setInfo] = useState<Info | null>(null);
  const [fail, setFail] = useState<{ title: string; hint: string } | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const [busy, setBusy] = useState<"allow" | "deny" | null>(null);

  const params = Object.fromEntries(AUTHORIZE_KEYS.map((k) => [k, sp.get(k) ?? ""]));
  const query = new URLSearchParams(params).toString();
  const herePath = `/auth/authorize?${sp.toString()}`;

  useEffect(() => {
    if (!ready) return;
    // ห้ามเปิดหน้านี้ในกรอบของเว็บอื่น (กันหลอกให้กด อนุญาต)
    if (window.top !== window.self) { setFail({ title: "เปิดหน้านี้ในกรอบไม่ได้", hint: "เปิดลิงก์นี้ในแท็บใหม่ของเบราว์เซอร์" }); return; }
    if (!user) { window.location.replace(`/login?next=${encodeURIComponent(herePath)}`); return; }
    let alive = true;
    void (async () => {
      const r = await apiFetch(`/api/oauth/authorize?${query}`);
      const j = await r.json().catch(() => ({}));
      if (!alive) return;
      if (r.status === 401) { window.location.replace(`/login?next=${encodeURIComponent(herePath)}`); return; }
      if (!r.ok) {
        // ผิดแบบส่งกลับได้ (เช่นไม่มี PKCE) → ส่งกลับแอปพร้อม error ตามมาตรฐาน · ผิดแบบส่งกลับไม่ได้ → โชว์บนหน้า
        if (j.redirect) { window.location.replace(j.redirect); return; }
        setFail({ title: "เชื่อมต่อไม่ได้", hint: j.error_description || "คำขอไม่ถูกต้อง — ลองลบการเชื่อมต่อ ERP ในแอป AI (Claude / ChatGPT) แล้วเพิ่มใหม่" });
        return;
      }
      setInfo(j.data as Info);
    })().catch(() => alive && setFail({ title: "โหลดไม่สำเร็จ", hint: "เช็กอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง" }));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user, query]);

  const decide = async (decision: "allow" | "deny") => {
    setBusy(decision);
    try {
      const r = await apiFetch("/api/oauth/authorize", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ params, decision, read_only: readOnly }),
      });
      const j = await r.json().catch(() => ({}));
      if (j.redirect) { window.location.href = j.redirect; return; }
      setFail({ title: "ทำรายการไม่สำเร็จ", hint: j.error_description || "ลองใหม่อีกครั้ง" });
    } catch {
      setFail({ title: "ทำรายการไม่สำเร็จ", hint: "เช็กอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง" });
    }
    setBusy(null);
  };

  const switchUser = async () => {
    await logout();
    window.location.replace(`/login?next=${encodeURIComponent(herePath)}`);
  };

  if (fail) {
    return (
      <Card>
        <div className="flex items-center gap-2 text-base font-semibold text-rose-700"><Icon value="i:alert-triangle" /> {fail.title}</div>
        <p className="mt-2 text-sm text-slate-600">{fail.hint}</p>
        <p className="mt-4 text-xs text-slate-500">ปิดหน้านี้แล้วกลับไปที่แอป AI (Claude / ChatGPT) ได้เลย</p>
      </Card>
    );
  }
  if (!info) {
    return (
      <Card>
        <div className="animate-pulse space-y-3">
          <div className="mx-auto h-10 w-32 rounded-lg bg-slate-100" />
          <div className="mx-auto h-5 w-56 rounded bg-slate-100" />
          <div className="h-24 rounded-lg bg-slate-100" />
          <div className="h-9 rounded-lg bg-slate-100" />
        </div>
      </Card>
    );
  }

  const off = info.mode === "off";
  const modeLabel = AI_CONNECT_MODES.find((m) => m.key === info.mode)?.th ?? info.mode;
  return (
    <Card>
      <div className="mb-4 flex items-center justify-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-100 text-sm font-bold text-violet-700">ERP</div>
        <span className="text-slate-400"><Icon value="i:arrows-exchange" /></span>
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-50 text-orange-600"><Icon value="i:sparkles" /></div>
      </div>
      <h1 className="text-center text-lg font-semibold text-slate-900">ให้ {info.client.label} เข้าถึง ERP ของคุณ</h1>
      <p className="mt-1 text-center text-sm text-slate-500">
        ล็อกอินอยู่ในชื่อ <span className="font-medium text-slate-800">{info.me.name}</span> ·{" "}
        <button type="button" onClick={() => void switchUser()} className="text-violet-700 hover:underline">ไม่ใช่ฉัน</button>
      </p>

      {off ? (
        <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          บัญชีนี้ยังไม่ได้เปิดให้ใช้ Claude/Codex — ขอผู้ดูแลเปิดให้ที่หน้า เชื่อมต่อ Claude/Codex ก่อน
        </div>
      ) : (
        <>
          <ul className="mt-4 space-y-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
            <li className="flex items-start gap-2"><Icon value="i:search" /> ค้นและดูข้อมูลสินค้า + รูป</li>
            {!readOnly && info.mode !== "read" && <li className="flex items-start gap-2"><Icon value="i:pencil" /> เขียนชื่อ/แนะนำ/รายละเอียดสินค้า (ไทย + อังกฤษ)</li>}
            <li className="flex flex-wrap items-center gap-2">
              <Icon value="i:shield-check" /> ระดับของคุณ:
              <span className={`rounded-full border px-2 py-px text-xs font-medium ${MODE_TONE[readOnly ? "read" : info.mode]}`}>{readOnly ? "อ่านอย่างเดียว" : modeLabel}</span>
            </li>
            <li className="pl-6 text-xs text-slate-500">{MODE_LINE[readOnly ? "read" : info.mode]}</li>
            <li className="flex items-center gap-2"><Icon value="i:world" /> ภาษาที่คุยกับ AI: {info.lang === "en" ? "English (แปลไทยกลับให้ดู)" : "ไทย"}</li>
          </ul>
          {info.mode !== "read" && (
            <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={readOnly} onChange={(e) => setReadOnly(e.target.checked)} className="h-4 w-4 accent-violet-600" />
              ให้ดูอย่างเดียว ({info.client.label} บันทึกอะไรไม่ได้)
            </label>
          )}
        </>
      )}

      <p className="mt-3 text-xs leading-relaxed text-slate-500">
        {info.client.label} ทำได้ไม่เกินสิทธิ์ของคุณใน ERP · เพิกถอนได้ทุกเมื่อที่ บัญชี → เชื่อมต่อ Claude/Codex · ไม่ได้ใช้ 90 วัน หลุดเอง
        · กดอนุญาตแล้วจะกลับไปที่ <span className="font-mono text-slate-700">{info.redirect_host}</span>
      </p>

      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" disabled={!!busy} onClick={() => void decide("deny")}
          className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-60">
          {busy === "deny" ? "กำลังกลับ…" : "ไม่อนุญาต"}
        </button>
        {!off && (
          <button type="button" disabled={!!busy} onClick={() => void decide("allow")}
            className="h-10 rounded-lg bg-violet-600 px-5 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-60">
            {busy === "allow" ? "กำลังเชื่อมต่อ…" : "อนุญาต"}
          </button>
        )}
      </div>
    </Card>
  );
}

export default function AuthorizePage() {
  return (
    <Suspense fallback={null}>
      <AuthorizeInner />
    </Suspense>
  );
}
