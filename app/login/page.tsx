"use client";

/**
 * หน้าเข้าสู่ระบบ (/login) — แบบ C "รูปเต็มจอ" (เจ้าของเลือก 2026-12-03 · docs/login-page.md)
 *   วิธีเข้า: รหัสพนักงาน (username + PIN · แท็บแรก) · อีเมล (ลิงก์เข้าอีเมล / รหัสผ่าน + ลืมรหัส) · Google
 *   จำชื่อผู้ใช้ในเครื่องนี้ (ไม่จำ PIN) · ปุ่มตัวเลขบนจอสำหรับมือถือ · สี/ฟอนต์ตามธีมบริษัท
 *   หน้าตา (ชื่อ/ข้อความ/รูปพื้นหลัง) แอดมินแก้ที่ /admin/login-page → อ่านผ่าน /api/public/login-page
 *   ?next=/path = กลับไปหน้าที่ตั้งใจเปิดหลังเข้าระบบ (รับเฉพาะ path ในเว็บ)
 */
import { useState, useEffect, useRef, useCallback, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/auth";
import { Icon } from "@/components/icon";
import { LoginFrame } from "@/components/login-screen";
import { internalEmail } from "@/lib/internal-users";
import {
  DEFAULT_LOGIN_PAGE, DEFAULT_LOGIN_THEME, LAST_METHOD_KEY, REMEMBER_USER_KEY,
  cleanRememberedUser, normalizeLoginPageConfig, safeNextPath, type LoginPageConfig, type LoginTheme,
} from "@/lib/login-page-config";

const LOOK_CACHE = "erp_login_look";   // จำหน้าตาล่าสุดในเครื่อง → เปิดครั้งหน้าไม่กระพริบ
const PIN_LEN = 6;
const INVALID = ["อีเมลหรือรหัสผ่านไม่ถูกต้อง", "Incorrect email or password"];

type Look = { config: LoginPageConfig; theme: LoginTheme };
function readCachedLook(): Look {
  try {
    const j = JSON.parse(localStorage.getItem(LOOK_CACHE) ?? "null") as Look | null;
    if (j?.config && j?.theme?.primary) return { config: normalizeLoginPageConfig(j.config), theme: j.theme };
  } catch { /* ไม่มี/เพี้ยน = ค่าเริ่มต้น */ }
  return { config: DEFAULT_LOGIN_PAGE, theme: DEFAULT_LOGIN_THEME };
}

/** จอสัมผัสขนาดมือถือ → ใช้ปุ่มตัวเลขบนจอแทนแป้นของเครื่อง */
function useTouchPhone(): boolean {
  const [v, setV] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse) and (max-width: 767px)");
    const on = () => setV(mq.matches);
    on(); mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return v;
}

const inputCls = "w-full h-11 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--lp)] focus:border-transparent";
const primaryBtn = "w-full h-11 inline-flex items-center justify-center gap-2 text-sm font-medium rounded-lg bg-[var(--lp)] text-[color:var(--lp-on)] hover:brightness-95 disabled:opacity-50 transition";

function LoginInner() {
  const { login, loginWithMagicLink, loginWithGoogle, resetPassword, loginError, user, ready } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const nextPath = safeNextPath(params.get("next"));
  const callbackFailed = params.get("error") === "callback";
  const touch = useTouchPhone();

  const [look, setLook] = useState<Look>({ config: DEFAULT_LOGIN_PAGE, theme: DEFAULT_LOGIN_THEME });
  const [tab, setTab] = useState<"pin" | "email">("pin");
  const [emailMode, setEmailMode] = useState<"magic" | "password">("magic");
  const [remembered, setRemembered] = useState<string | null>(null);
  const [uname, setUname] = useState("");
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [magicSent, setMagicSent] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [tried, setTried] = useState(false);   // กดเข้าแล้วอย่างน้อย 1 ครั้ง → ค่อยโชว์ข้อผิดพลาด
  const pinRef = useRef<HTMLInputElement>(null);
  const unameRef = useRef<HTMLInputElement>(null);

  // หน้าตา: ใช้ค่าที่จำไว้ก่อน (ไม่กระพริบ) แล้วโหลดค่าล่าสุด
  useEffect(() => {
    setLook(readCachedLook());
    const u = cleanRememberedUser(localStorage.getItem(REMEMBER_USER_KEY));
    setRemembered(u);
    if (localStorage.getItem(LAST_METHOD_KEY) === "email") setTab("email");
    fetch("/api/public/login-page").then((r) => r.json()).then((j: Look) => {
      if (!j?.config || !j?.theme) return;
      const next = { config: normalizeLoginPageConfig(j.config), theme: j.theme };
      setLook(next);
      try { localStorage.setItem(LOOK_CACHE, JSON.stringify(next)); } catch { /* เต็ม = ข้าม */ }
    }).catch(() => { /* ใช้ค่าเดิม */ });
  }, []);

  // ฟอนต์ของธีมบริษัท (ถ้ามี) — โหลดเฉพาะหน้านี้
  useEffect(() => {
    const href = look.theme.fontHref;
    if (!href || document.querySelector(`link[data-login-font][href="${href}"]`)) return;
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = href; l.setAttribute("data-login-font", "");
    document.head.appendChild(l);
  }, [look.theme.fontHref]);

  // เข้าระบบอยู่แล้ว → ไปหน้าที่ตั้งใจเปิด (ไม่มี = /apps)
  useEffect(() => { if (ready && user) router.replace(nextPath); }, [ready, user, router, nextPath]);

  const pinUser = remembered ?? uname.trim().toLowerCase();

  const submitPin = useCallback(async (pinValue: string) => {
    if (loading || !pinUser || pinValue.length < PIN_LEN) return;
    setLoading(true); setTried(true);
    const ok = await login(internalEmail(pinUser), pinValue);
    setLoading(false);
    if (ok) {
      try { localStorage.setItem(REMEMBER_USER_KEY, pinUser); localStorage.setItem(LAST_METHOD_KEY, "pin"); } catch { /* ข้าม */ }
      router.push(nextPath);
    } else {
      setPin("");
      pinRef.current?.focus();
    }
  }, [loading, pinUser, login, router, nextPath]);

  const setPinValue = (v: string) => {
    const digits = v.replace(/\D/g, "").slice(0, PIN_LEN);
    setPin(digits);
    if (digits.length === PIN_LEN) void submitPin(digits);   // ครบ 6 หลัก = เข้าเลย
  };

  const forgetMe = () => {
    try { localStorage.removeItem(REMEMBER_USER_KEY); } catch { /* ข้าม */ }
    setRemembered(null); setUname(""); setPin(""); setTried(false);
    setTimeout(() => unameRef.current?.focus(), 0);
  };

  const submitMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true); setTried(true);
    sessionStorage.setItem("login_next", nextPath);
    const ok = await loginWithMagicLink(email.trim());
    setLoading(false);
    if (ok) { setMagicSent(true); try { localStorage.setItem(LAST_METHOD_KEY, "email"); } catch { /* ข้าม */ } }
  };

  const submitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true); setTried(true);
    const ok = await login(email.trim(), password);
    setLoading(false);
    if (ok) { try { localStorage.setItem(LAST_METHOD_KEY, "email"); } catch { /* ข้าม */ } router.push(nextPath); }
  };

  const handleForgot = async () => {
    if (!email.trim()) return;
    setLoading(true); setTried(true);
    const ok = await resetPassword(email.trim());
    setLoading(false);
    if (ok) setResetSent(true);
  };

  const handleGoogle = async () => {
    setLoading(true);
    sessionStorage.setItem("login_next", nextPath);
    await loginWithGoogle();   // Supabase พาไปหน้า Google เอง
  };

  const switchTab = (t: "pin" | "email") => { setTab(t); setTried(false); setResetSent(false); };

  const errorText = callbackFailed && !tried
    ? "เข้าสู่ระบบไม่สำเร็จ ลองใหม่อีกครั้ง"
    : tried && loginError
      ? (tab === "pin" && INVALID.includes(loginError) ? "ชื่อผู้ใช้หรือ PIN ไม่ถูกต้อง" : loginError)
      : null;
  const errorBox = errorText && (
    <div role="alert" className="flex items-start gap-2 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
      <Icon name="alert-circle" className="mt-0.5 shrink-0" />{errorText}
    </div>
  );

  const checking = !ready || !!user;   // กำลังเช็กว่าเข้าระบบอยู่ไหม / กำลังพาไปหน้าถัดไป

  return (
    <LoginFrame config={look.config} theme={look.theme}>
      <div className="bg-white/95 text-slate-900 rounded-2xl shadow-xl p-5 sm:p-6">
        {checking ? (
          <div className="py-12 flex flex-col items-center gap-3 text-sm text-slate-500" aria-live="polite">
            <span className="w-7 h-7 border-[3px] border-slate-200 border-t-[var(--lp)] rounded-full animate-spin" />
            {user ? "กำลังเข้าสู่ระบบ…" : "กำลังโหลด…"}
          </div>
        ) : magicSent ? (
          <div className="text-center py-6">
            <div className="w-14 h-14 mx-auto bg-emerald-100 text-emerald-700 rounded-full flex items-center justify-center mb-3"><Icon name="mail" size={26} /></div>
            <h2 className="font-semibold">ส่งลิงก์ไปที่อีเมลแล้ว</h2>
            <p className="text-sm text-slate-600 mt-1">เปิดอีเมล <strong className="break-all">{email}</strong><br />แล้วกดลิงก์ในอีเมลเพื่อเข้าสู่ระบบ</p>
            <button type="button" onClick={() => { setMagicSent(false); setTried(false); }} className="mt-4 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
              <Icon name="arrow-left" />กลับไปหน้าเข้าสู่ระบบ
            </button>
          </div>
        ) : (
          <>
            <h2 className="text-lg font-semibold">{look.config.welcome || "เข้าสู่ระบบ"}</h2>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">เข้าสู่ระบบ {look.config.title}</p>

            {/* แท็บวิธีเข้า — รหัสพนักงานก่อน (คนส่วนใหญ่ใช้) */}
            <div role="tablist" className="flex bg-slate-100 rounded-xl p-1 mb-4">
              {([["pin", "รหัสพนักงาน", "id-badge-2"], ["email", "อีเมล", "mail"]] as const).map(([k, label, icon]) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => switchTab(k)}
                  className={`flex-1 h-9 inline-flex items-center justify-center gap-1.5 text-sm rounded-lg transition ${tab === k ? "bg-white text-slate-900 font-medium shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>
                  <Icon name={icon} />{label}
                </button>
              ))}
            </div>

            {tab === "pin" ? (
              <form onSubmit={(e) => { e.preventDefault(); void submitPin(pin); }} className="space-y-3">
                <div>
                  <label htmlFor="lp-user" className="block text-xs font-medium text-slate-600 mb-1.5">ชื่อผู้ใช้</label>
                  {remembered ? (
                    <div className="flex items-center gap-2 h-11 px-3 border border-slate-200 rounded-lg bg-white">
                      <span className="w-7 h-7 rounded-full bg-[var(--lp)] text-[color:var(--lp-on)] text-xs font-semibold flex items-center justify-center">{remembered.charAt(0).toUpperCase()}</span>
                      <span className="text-sm font-medium truncate">{remembered}</span>
                      <button type="button" onClick={forgetMe} className="ml-auto text-xs text-slate-500 hover:text-slate-900 underline-offset-2 hover:underline">ไม่ใช่ฉัน</button>
                    </div>
                  ) : (
                    <input id="lp-user" ref={unameRef} type="text" value={uname} onChange={(e) => setUname(e.target.value)}
                      required placeholder="เช่น somchai" autoComplete="username" autoCapitalize="none" spellCheck={false} className={inputCls} />
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="lp-pin" className="text-xs font-medium text-slate-600">PIN {PIN_LEN} หลัก</label>
                    <button type="button" onClick={() => setShowPin((s) => !s)} className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
                      <Icon name={showPin ? "eye-off" : "eye"} />{showPin ? "ซ่อน" : "แสดง"}
                    </button>
                  </div>
                  {/* ช่องจริงช่องเดียว (โปร่งใส) วางทับกล่อง 6 ช่อง — วาง/พิมพ์/จำรหัสของเบราว์เซอร์ใช้ได้ตามปกติ */}
                  <div className="relative" onClick={() => pinRef.current?.focus()}>
                    <div className="flex gap-2" aria-hidden>
                      {Array.from({ length: PIN_LEN }, (_, i) => (
                        <div key={i} className={`flex-1 h-12 rounded-lg border bg-white flex items-center justify-center text-lg font-semibold ${i < pin.length ? "border-[var(--lp)]" : i === pin.length ? "border-slate-400" : "border-slate-200"}`}>
                          {i < pin.length ? (showPin ? pin[i] : "•") : ""}
                        </div>
                      ))}
                    </div>
                    <input id="lp-pin" ref={pinRef} type={showPin ? "text" : "password"} value={pin}
                      inputMode={touch ? "none" : "numeric"} readOnly={touch} pattern="\d*" maxLength={PIN_LEN}
                      autoComplete="current-password" aria-label={`PIN ${PIN_LEN} หลัก`}
                      onChange={(e) => setPinValue(e.target.value)}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
                  </div>
                </div>

                {/* ปุ่มตัวเลขบนจอ — มือถือจอสัมผัสเท่านั้น */}
                {touch && (
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map((k, i) => k === "" ? <span key={i} /> : (
                      <button key={i} type="button" disabled={loading} aria-label={k === "del" ? "ลบตัวเลข" : k}
                        onClick={() => setPinValue(k === "del" ? pin.slice(0, -1) : pin + k)}
                        className="h-12 rounded-xl bg-slate-100 active:bg-slate-200 text-lg font-medium text-slate-900 flex items-center justify-center disabled:opacity-50">
                        {k === "del" ? <Icon name="arrow-left" size={20} /> : k}
                      </button>
                    ))}
                  </div>
                )}

                {errorBox}

                <button type="submit" disabled={loading || !pinUser || pin.length < PIN_LEN} className={primaryBtn}>
                  {loading ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
                </button>
              </form>
            ) : emailMode === "magic" ? (
              <form onSubmit={submitMagicLink} className="space-y-3">
                <div>
                  <label htmlFor="lp-email" className="block text-xs font-medium text-slate-600 mb-1.5">อีเมล</label>
                  <input id="lp-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                    required placeholder="name@company.com" autoComplete="email" className={inputCls} />
                </div>
                {errorBox}
                <button type="submit" disabled={loading || !email} className={primaryBtn}>
                  <Icon name="send" />{loading ? "กำลังส่ง…" : "ส่งลิงก์เข้าสู่ระบบไปที่อีเมล"}
                </button>
                <button type="button" onClick={() => { setEmailMode("password"); setTried(false); }} className="w-full text-xs text-slate-500 hover:text-slate-800">
                  ใช้รหัสผ่านแทน
                </button>
              </form>
            ) : (
              <form onSubmit={submitPassword} className="space-y-3">
                <div>
                  <label htmlFor="lp-email2" className="block text-xs font-medium text-slate-600 mb-1.5">อีเมล</label>
                  <input id="lp-email2" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                    required placeholder="name@company.com" autoComplete="email" className={inputCls} />
                </div>
                <div>
                  <label htmlFor="lp-pass" className="block text-xs font-medium text-slate-600 mb-1.5">รหัสผ่าน</label>
                  <input id="lp-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                    required placeholder="••••••••" autoComplete="current-password" className={inputCls} />
                </div>
                {errorBox}
                <button type="submit" disabled={loading || !email || !password} className={primaryBtn}>
                  {loading ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
                </button>
                {resetSent ? (
                  <div className="flex items-start gap-2 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-700">
                    <Icon name="mail" className="mt-0.5 shrink-0" />ส่งลิงก์ตั้งรหัสผ่านใหม่ไปที่ <strong className="break-all">{email}</strong> แล้ว
                  </div>
                ) : (
                  <button type="button" onClick={handleForgot} disabled={loading || !email} className="w-full text-xs text-slate-500 hover:text-slate-800 disabled:text-slate-300">
                    ลืมรหัสผ่าน? (กรอกอีเมลด้านบนก่อน)
                  </button>
                )}
                <button type="button" onClick={() => { setEmailMode("magic"); setTried(false); }} className="w-full inline-flex items-center justify-center gap-1 text-xs text-slate-500 hover:text-slate-800">
                  <Icon name="arrow-left" />ใช้ลิงก์เข้าอีเมลแทน
                </button>
              </form>
            )}

            <div className="flex items-center gap-3 my-4 text-xs text-slate-400">
              <div className="flex-1 h-px bg-slate-200" />หรือ<div className="flex-1 h-px bg-slate-200" />
            </div>
            <button type="button" onClick={handleGoogle} disabled={loading}
              className="w-full h-11 flex items-center justify-center gap-3 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors">
              {/* โลโก้ Google (เครื่องหมายการค้าของเขา — ต้องใช้สีตามแบบ) */}
              <svg width="18" height="18" viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg" aria-hidden>
                <path d="M16.51 8H8.98v3h4.3c-.18 1-.74 1.48-1.6 2.04v2.01h2.6a7.8 7.8 0 0 0 2.38-5.88c0-.57-.05-.66-.15-1.18z" fill="#4285F4" />
                <path d="M8.98 17c2.16 0 3.97-.72 5.3-1.94l-2.6-2a4.8 4.8 0 0 1-7.18-2.54H1.83v2.07A8 8 0 0 0 8.98 17z" fill="#34A853" />
                <path d="M4.5 10.52a4.8 4.8 0 0 1 0-3.04V5.41H1.83a8 8 0 0 0 0 7.18l2.67-2.07z" fill="#FBBC05" />
                <path d="M8.98 4.18c1.17 0 2.23.4 3.06 1.2l2.3-2.3A8 8 0 0 0 1.83 5.4L4.5 7.49a4.77 4.77 0 0 1 4.48-3.3z" fill="#EA4335" />
              </svg>
              เข้าด้วย Google
            </button>

            {look.config.note && <p className="mt-4 text-xs text-slate-500 text-center">{look.config.note}</p>}
          </>
        )}
      </div>
    </LoginFrame>
  );
}

export default function LoginPage() {
  return <Suspense fallback={null}><LoginInner /></Suspense>;
}
