/**
 * 🧊 ตัวโหลดไลบรารี 3D (three.js r128 · MIT) — วางเป็นไฟล์สำเร็จรูปใน public/vendor ไม่ผ่านขั้น build
 *   เหตุผล: ไลบรารีหนัก (~600KB) ถ้าลงเป็นแพ็กเกจ ขั้น build บน Vercel เสี่ยงหน่วยความจำหมด (เคยเกิดกับ heic2any 2026-11-01)
 *   โหลดครั้งเดียวตอนมีคนเปิดภาพ 3D จริง → หน้าอื่นไม่หนักขึ้น
 *   ไฟล์: public/vendor/three-r128.min.js (จาก cdnjs · ตรวจ sha512 ตรงกับที่ cdnjs ประกาศแล้ว 2026-11-10)
 *
 * ใช้ที่: components/pattern-3d · components/lesson-anim/studio-3d (+ loadGltfLoader อ่านไฟล์ .glb) · คู่มือ: docs/pattern-studio.md
 */
// three.js ไม่มีไฟล์ชนิดข้อมูลในโปรเจกต์ (ไม่ได้ลงเป็นแพ็กเกจ) → ใช้ any เฉพาะจุดนี้
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Three = any;

const THREE_SRC = "/vendor/three-r128.min.js";
let loader: Promise<Three> | null = null;

export function loadThree(): Promise<Three> {
  const w = window as unknown as { THREE?: Three };
  if (w.THREE) return Promise.resolve(w.THREE);
  loader ??= new Promise<Three>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = THREE_SRC;
    s.async = true;
    s.onload = () => (w.THREE ? resolve(w.THREE) : reject(new Error("three not found")));
    s.onerror = () => reject(new Error("load three failed"));
    document.head.appendChild(s);
  }).catch((e) => { loader = null; throw e; });   // โหลดพลาด = ครั้งหน้าลองใหม่
  return loader;
}

const GLTF_SRC = "/vendor/three-r128-gltfloader.js";
let gltfLoader: Promise<Three> | null = null;

/** ตัวอ่านไฟล์โมเดล .glb (GLTFLoader ของ three r128) — โหลดเฉพาะตอนต้องใช้โมเดลสำเร็จรูป · คืน THREE ที่มี THREE.GLTFLoader แล้ว */
export function loadGltfLoader(): Promise<Three> {
  gltfLoader ??= loadThree().then((T) => {
    if (T.GLTFLoader) return T;
    return new Promise<Three>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = GLTF_SRC;
      s.async = true;
      s.onload = () => (T.GLTFLoader ? resolve(T) : reject(new Error("GLTFLoader not found")));
      s.onerror = () => reject(new Error("load GLTFLoader failed"));
      document.head.appendChild(s);
    });
  }).catch((e) => { gltfLoader = null; throw e; });
  return gltfLoader;
}

/** โหลดไฟล์สคริปต์ 1 ไฟล์ (ทีละไฟล์ตามลำดับ) */
function addScript(src: string, ok: () => boolean): Promise<void> {
  if (ok()) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = () => (ok() ? resolve() : reject(new Error(`${src} not ready`)));
    s.onerror = () => reject(new Error(`load ${src} failed`));
    document.head.appendChild(s);
  });
}

let fbxLoader: Promise<Three> | null = null;
/** ตัวอ่านไฟล์ .fbx (FBXLoader ของ three r128 + fflate + NURBS) — ใช้ตอนอัปโหลดเข้าคลังโมเดล 3D เท่านั้น (แปลงเป็น .glb ก่อนเก็บ)
 *  ไฟล์ใน public/vendor (ดาวน์โหลด 2026-12-11 · ที่มา + sha256 ใน three-r128-fbxloader.LICENSE.md) */
export function loadFbxLoader(): Promise<Three> {
  fbxLoader ??= loadThree().then(async (T) => {
    const w = window as unknown as { fflate?: unknown };
    await addScript("/vendor/fflate-0.6.9.min.js", () => !!w.fflate);
    await addScript("/vendor/three-r128-nurbs-utils.js", () => !!T.NURBSUtils);
    await addScript("/vendor/three-r128-nurbs-curve.js", () => !!T.NURBSCurve);
    await addScript("/vendor/three-r128-fbxloader.js", () => !!T.FBXLoader);
    return T;
  }).catch((e) => { fbxLoader = null; throw e; });
  return fbxLoader;
}
