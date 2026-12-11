"use client";

/**
 * ProfileEditor (ของกลาง) — เนื้อหาแก้โปรไฟล์ตัวเอง (ชื่อ/รูป/ลิงก์ GIF + เปลี่ยนรหัสผ่าน/PIN)
 * ใช้ได้ทั้งในหน้า /profile และในป๊อปอัป (AccountMenu) — ไม่มี shell/หัวข้อในตัว
 */
import { useState, useEffect, useRef } from "react";
import { useAuth, roleLabel, roleColor } from "@/components/auth";
import { useFileUploadAccess } from "@/components/upload-permission";
import { apiFetch } from "@/lib/api";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { ColorInput } from "@/components/color-picker";
import { usePhotoCapture } from "@/components/photo-capture";
import { Icon } from "@/components/icon";
import { AvatarProfileCard } from "@/components/avatar-maker/profile-card";

function avatarSrc(v: string | null): string | null {
  if (!v) return null;
  return v.startsWith("http") ? v : `/api/r2-image?key=${encodeURIComponent(v)}`;
}

export function ProfileEditor() {
  const { user, refreshProfile } = useAuth();
  const [name, setName]       = useState("");
  const [avatar, setAvatar]   = useState<string | null>(null);
  const [color, setColor]     = useState("");   // สีประจำตัว (user_profiles.color) — โชว์บน chip ผู้รับผิดชอบ/อวตาร
  const [busy, setBusy]       = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [msg, setMsg]         = useState<string | null>(null);
  const [error, setError]     = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const seeded = useRef(false);
  const { uploadDisabled, uploadDeniedMessage } = useFileUploadAccess(uploadBusy || busy);

  const isPin = !!user?.email?.endsWith("@pin.local");
  const [pw1, setPw1] = useState("");
  const [pw2, setPw2] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  useEffect(() => {
    if (user && !seeded.current) {
      seeded.current = true;
      setName(user.name ?? "");
      setAvatar(user.avatar ?? null);
      // ดึงสีประจำตัวของตัวเอง
      void supabaseBrowser.from("user_profiles").select("color").eq("id", user.id).maybeSingle()
        .then(({ data }) => setColor(((data as { color?: string | null } | null)?.color) ?? ""));
    }
  }, [user]);

  const changePassword = async () => {
    setPwMsg(null); setPwErr(null);
    if (isPin) { if (!/^\d{6}$/.test(pw1)) { setPwErr("PIN ต้องเป็นตัวเลข 6 หลัก"); return; } }
    else if (pw1.length < 6) { setPwErr("รหัสผ่านอย่างน้อย 6 ตัวอักษร"); return; }
    if (pw1 !== pw2) { setPwErr("ยืนยันไม่ตรงกัน"); return; }
    setPwBusy(true);
    const { error: e } = await supabaseBrowser.auth.updateUser({ password: pw1 });
    if (e) setPwErr(e.message);
    else { setPwMsg(isPin ? "เปลี่ยน PIN แล้ว" : "เปลี่ยนรหัสผ่านแล้ว"); setPw1(""); setPw2(""); }
    setPwBusy(false);
  };

  const uploadAvatar = async (file: File) => {
    if (uploadDisabled) { setError(uploadDeniedMessage ?? "ไม่สามารถอัปโหลดไฟล์ได้"); return; }
    if (!file.type.startsWith("image/")) { setError("ไฟล์ต้องเป็นรูปภาพ"); return; }
    setUploadBusy(true); setError(null); setMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", file); fd.append("folder", "avatars");
      const res = await apiFetch("/api/admin/upload", { method: "POST", body: fd });
      const json = await res.json();
      if (json.error) throw new Error(json.error);
      setAvatar(json.r2_key);
    } catch (err) { setError(err instanceof Error ? err.message : "อัปโหลดรูปไม่สำเร็จ"); }
    finally { setUploadBusy(false); }
  };

  const save = async () => {
    if (!user) return;
    setBusy(true); setError(null); setMsg(null);
    try {
      const res = await apiFetch("/api/admin/users", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: user.id, display_name: name.trim(), avatar_url: avatar ?? "", color: color || null, actor: user.name }),
      });
      const json = await res.json();
      if (json.error) throw new Error(json.error);
      await refreshProfile();
      setMsg("บันทึกแล้ว");
    } catch (err) { setError(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ"); }
    finally { setBusy(false); }
  };

  // มือถือ: ถ่ายรูปโปรไฟล์ด้วยกล้องหน้า (ของกลาง photo-capture · ครอปได้ในถาดตรวจรูป · ย่อ ≤1024px)
  const cap = usePhotoCapture({ onFiles: (fs) => { if (fs[0]) void uploadAvatar(fs[0]); }, multiple: false, maxSide: 1024, facing: "user" });
  if (!user) return <div className="p-6 text-center text-slate-400 text-sm">ยังไม่ได้เข้าสู่ระบบ</div>;
  const src = avatarSrc(avatar);


  return (
    <div className="space-y-5">
      {error && <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">⚠ {error}</div>}
      {msg && <div className="px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-700">✓ {msg}</div>}

      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        {/* รูป */}
        <div className="flex items-center gap-4">
          <div className="relative shrink-0">
            {src
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={src} alt="" className="w-20 h-20 rounded-full object-cover border border-slate-200" />
              : <div className="w-20 h-20 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-2xl font-semibold">{(name || user.email).charAt(0).toUpperCase()}</div>}
            {uploadBusy && <div className="absolute inset-0 rounded-full bg-black/40 flex items-center justify-center text-white text-[10px]">กำลังโหลด</div>}
          </div>
          <div className="flex flex-col gap-1.5">
            <input ref={fileRef} type="file" accept="image/*" className="hidden" disabled={uploadDisabled}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadAvatar(f); e.target.value = ""; }} />
            <button type="button" onClick={() => fileRef.current?.click()} disabled={uploadDisabled}
              className="h-9 px-4 text-sm font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              {uploadBusy ? "กำลังอัปโหลด..." : src ? "เปลี่ยนรูป" : "＋ อัปโหลดรูป"}
            </button>
            {cap.touch && !uploadDisabled && (
              <button type="button" onClick={cap.openCamera} disabled={uploadBusy}
                className="h-9 px-4 text-sm font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                <Icon name="camera" /> ถ่ายรูป
              </button>
            )}
            {cap.ui}
            {uploadDeniedMessage && <div className="text-[11px] text-amber-700">{uploadDeniedMessage}</div>}
            {src && <button type="button" onClick={() => setAvatar(null)} disabled={uploadBusy || busy}
              className="h-7 px-4 text-xs text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-50 text-left">ลบรูป</button>}
          </div>
        </div>

        <label className="block">
          <span className="text-xs font-medium text-slate-600">หรือวางลิงก์รูป (รองรับ GIF)</span>
          <input value={avatar?.startsWith("http") ? avatar : ""} disabled={busy || uploadBusy}
            onChange={(e) => setAvatar(e.target.value.trim() || null)} placeholder="https://…/avatar.gif"
            className="w-full h-9 mt-1 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-60" />
          <span className="block text-[11px] text-slate-400 mt-0.5">วางลิงก์รูป/GIF จากเว็บ — เว้นว่างถ้าใช้รูปที่อัปโหลด</span>
        </label>

        <label className="block">
          <span className="text-xs font-medium text-slate-600">ชื่อแสดงผล</span>
          <input value={name} onChange={(e) => setName(e.target.value)} disabled={busy} placeholder={user.email.split("@")[0]}
            className="w-full h-10 mt-1 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-60" />
        </label>

        {/* สีประจำตัว — โชว์บน chip ผู้รับผิดชอบงาน/อวตาร */}
        <div>
          <span className="text-xs font-medium text-slate-600">สีประจำตัว</span>
          <p className="text-[11px] text-slate-400 mb-1">สีนี้จะโชว์บนป้ายชื่อคุณในงาน (chip ผู้รับผิดชอบ) — เว้นว่าง = ใช้สีเริ่มต้น</p>
          <div className="flex items-center gap-2">
            <div className="flex-1"><ColorInput value={color} onChange={setColor} /></div>
            <span className="inline-flex items-center gap-1.5 text-xs px-2 py-1 rounded-full border" style={{ borderColor: (color || "#cbd5e1") + "55", background: (color || "#e2e8f0") + "22", color: color || "#64748b" }}>
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: color || "#cbd5e1" }} />{name || "ตัวอย่าง"}
            </span>
            {color && <button type="button" onClick={() => setColor("")} className="text-[11px] text-slate-400 hover:text-rose-500">ล้าง</button>}
          </div>
        </div>

        <div className="text-xs text-slate-500 space-y-0.5">
          <div>อีเมล: <span className="text-slate-700">{user.email}</span></div>
          <div>สิทธิ์: <span className={`inline-block text-[10px] px-1.5 rounded-full border ${roleColor(user.role)}`}>{roleLabel(user.role)}</span></div>
        </div>

        <button onClick={save} disabled={busy || uploadBusy}
          className="w-full h-10 text-sm font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">
          {busy ? "กำลังบันทึก..." : "💾 บันทึก"}
        </button>
      </div>

      {/* ตัวละครจิบิ (ของกลาง avatar-maker) — ตั้งเป็นรูปโปรไฟล์ได้ */}
      <AvatarProfileCard userId={user.id} displayName={name.trim() || (user.name ?? "")} currentPhoto={avatar}
        onPhotoChanged={(v) => { setAvatar(v); void refreshProfile(); }} />

      {/* เปลี่ยนรหัสผ่าน / PIN */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="text-sm font-semibold text-slate-800">{isPin ? "🔑 เปลี่ยน PIN" : "🔑 เปลี่ยนรหัสผ่าน"}</div>
        {pwErr && <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">⚠ {pwErr}</div>}
        {pwMsg && <div className="px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-700">✓ {pwMsg}</div>}
        <input type="password" value={pw1} onChange={(e) => setPw1(e.target.value)} disabled={pwBusy}
          inputMode={isPin ? "numeric" : "text"} placeholder={isPin ? "PIN ใหม่ (6 หลัก)" : "รหัสผ่านใหม่ (อย่างน้อย 6 ตัว)"}
          className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-60" />
        <input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} disabled={pwBusy}
          inputMode={isPin ? "numeric" : "text"} placeholder={isPin ? "ยืนยัน PIN ใหม่" : "ยืนยันรหัสผ่านใหม่"}
          className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-60" />
        <button onClick={changePassword} disabled={pwBusy || !pw1 || !pw2}
          className="w-full h-10 text-sm font-semibold bg-slate-700 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50">
          {pwBusy ? "กำลังเปลี่ยน..." : (isPin ? "เปลี่ยน PIN" : "เปลี่ยนรหัสผ่าน")}
        </button>
      </div>
    </div>
  );
}
