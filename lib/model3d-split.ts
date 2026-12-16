/**
 * คลังโมเดล 3D กลาง — อ่านไฟล์โมเดลในเบราว์เซอร์ → แยกชิ้น → ย่อรูปพื้นผิว → เขียน .glb ทีละชิ้น + รูปตัวอย่าง (รอบ 1 · 2026-12-11)
 *   ข้อเสนอ 1: ไฟล์ชุดหลายชิ้น (เช่น ต้นไม้ 4 · พุ่ม 4 · หิน 4 ในไฟล์เดียว) แยกตามลูกระดับบนของฉาก · เลือก "รวมเป็นชุดเดียว" ได้
 *   ข้อเสนอ 2: ย่อรูปพื้นผิวสูงสุด 1k (M3D_TEX_MAX) · รูปตัวอย่าง = รูปนิ่ง .webp (หน้าคลังไม่ต้องโหลดโมเดล)
 *   ใช้ three r128 จาก public/vendor (lib/three-loader) · ตัวเขียนไฟล์ = lib/glb-writer (เขียนเอง)
 *   ใช้ในเบราว์เซอร์เท่านั้น
 */
import { loadFbxLoader, loadGltfLoader, type Three } from "@/lib/three-loader";
import { cleanExtras, mergeExtras, writeGlb, type GlbImage, type GlbMaterial, type GlbMesh } from "@/lib/glb-writer";
import { M3D_TEX_MAX } from "@/lib/models3d";
import { baseName, parseMtl, parseObj, type ObjMaterial } from "@/lib/obj-reader";

export type ModelPiece = { key: string; rawName: string; object: Three; size: { x: number; y: number; z: number }; tris: number };
export type ModelFileInfo = { T: Three; pieces: ModelPiece[]; root: Three; bigTextures: number; maxTexture: number; textures: number; /** ไฟล์ประกอบที่ไฟล์อ้างถึงแต่ไม่ได้ลากมาด้วย (.bin / .mtl / รูป) */ missing: string[] };

const hasMesh = (o: Three) => { let f = false; o.traverse((c: Three) => { if (c.isMesh) f = true; }); return f; };
function trisOf(o: Three) {
  let n = 0;
  o.traverse((c: Three) => { if (!c.isMesh || !c.geometry) return; const g = c.geometry; n += Math.round((g.index ? g.index.count : g.attributes.position?.count ?? 0) / 3); });
  return n;
}

/** ลูกระดับบนที่เป็นชิ้นจริง — ข้ามชั้นห่อที่มีลูกตัวเดียว (Scene → RootNode → ชิ้น ๆ) */
export function splitTargets(scene: Three): Three[] {
  let root = scene;
  while (root.children.length === 1 && !root.children[0].isMesh && root.children[0].children.length > 0) root = root.children[0];
  const kids = root.children.filter(hasMesh);
  return kids.length ? kids : [scene];
}

/** อ่านไฟล์ .glb จากเครื่อง → รายการชิ้น */
/** ไฟล์โมเดลที่อ่านได้ (ไฟล์อื่นที่ลากมาพร้อมกัน เช่น .bin / .mtl / รูป = ไฟล์ประกอบ) */
export const MODEL_EXT_RE = /\.(glb|gltf|obj|fbx)$/i;
export const isModelFile = (f: File) => MODEL_EXT_RE.test(f.name);
/** ไฟล์ประกอบที่รับ (คู่กับ .gltf / .obj / .fbx) */
export const isSideFile = (f: File) => /\.(bin|mtl|png|jpe?g|webp|bmp|tga|ktx2?)$/i.test(f.name);

/** ลิงก์ชั่วคราวของไฟล์ประกอบตามชื่อไฟล์ (ตัวพิมพ์เล็ก) — คืนฟังก์ชันปิดลิงก์ */
function sideUrls(extra: File[]) {
  const map = new Map<string, string>();
  for (const f of extra) map.set(f.name.toLowerCase(), URL.createObjectURL(f));
  return { get: (p: string) => map.get(baseName(p)) ?? null, done: () => map.forEach((u) => URL.revokeObjectURL(u)) };
}

async function readScene(T: Three, file: File, extra: File[]): Promise<{ scene: Three; missing: string[] }> {
  const missing: string[] = [];
  if (/\.glb$/i.test(file.name)) {
    const buf = await file.arrayBuffer();
    const gltf = await new Promise<Three>((res, rej) => new T.GLTFLoader().parse(buf, "", res, rej));
    return { scene: gltf.scene, missing };
  }
  const side = sideUrls(extra);
  try {
    if (/\.fbx$/i.test(file.name)) {
      // .fbx (เจ้าของอนุญาตโหลดตัวอ่าน 2026-12-11) — รูปพื้นผิวฝังในไฟล์ = ใช้ได้เลย · อ้างไฟล์รูปข้างนอก = จับคู่จากไฟล์ที่ลากมาด้วย
      const manager = new T.LoadingManager();
      manager.setURLModifier((u: string) => {
        if (/^(data|blob):/.test(u)) return u;
        const hit = side.get(u); if (!hit) missing.push(baseName(u));
        return hit ?? u;
      });
      let started = false;
      const loaded = new Promise<void>((res) => { manager.onStart = () => { started = true; }; manager.onLoad = () => res(); });
      const buf = await file.arrayBuffer();
      let scene: Three;
      try { scene = new T.FBXLoader(manager).parse(buf, ""); } catch { throw new Error("อ่านไฟล์ .fbx ไม่ได้ (ไฟล์เสีย หรือเป็น FBX แบบเก่ากว่า 7.0)"); }
      if (started) await Promise.race([loaded, new Promise((r) => setTimeout(r, 15000))]);   // รอรูปพื้นผิวโหลดก่อนปิดลิงก์
      // ไฟล์ที่ไม่มีทิศผิว (normal) → แสงไม่ตก ภาพดำ → คำนวณให้
      scene.traverse((o: Three) => { if (o.isMesh && o.geometry?.attributes?.position && !o.geometry.attributes.normal) o.geometry.computeVertexNormals(); });
      return { scene, missing };
    }
    if (/\.gltf$/i.test(file.name)) {
      const manager = new T.LoadingManager();
      manager.setURLModifier((u: string) => {
        if (/^(data|blob):/.test(u)) return u;
        const hit = side.get(u); if (!hit) missing.push(baseName(u));
        return hit ?? u;
      });
      const text = await file.text();
      const gltf = await new Promise<Three>((res, rej) => new T.GLTFLoader(manager).parse(text, "", res, rej));
      return { scene: gltf.scene, missing };
    }
    // .obj (+ .mtl + รูป)
    const { objects, mtllibs } = parseObj(await file.text());
    let mats: Record<string, ObjMaterial> = {};
    for (const lib of mtllibs) {
      const f = extra.find((x) => x.name.toLowerCase() === baseName(lib));
      if (f) mats = { ...mats, ...parseMtl(await f.text()) }; else missing.push(baseName(lib));
    }
    const texLoader = new T.TextureLoader();
    const texCache = new Map<string, Three>();
    const tex = async (p: string | null, color: boolean) => {
      if (!p) return null;
      const u = side.get(p); if (!u) { missing.push(baseName(p)); return null; }
      if (!texCache.has(u)) texCache.set(u, await new Promise<Three>((res) => texLoader.load(u, res, undefined, () => res(null))));
      const t = texCache.get(u); if (t && color) t.encoding = T.sRGBEncoding;
      return t;
    };
    const matCache = new Map<string, Three>();
    const material = async (name: string) => {
      if (matCache.has(name)) return matCache.get(name);
      const m = mats[name];
      const mm = new T.MeshStandardMaterial({ color: new T.Color().setRGB(...(m?.color ?? [0.8, 0.8, 0.8])), roughness: 0.8, metalness: 0 });
      mm.name = name || "default";
      if (m && m.opacity < 1) { mm.transparent = true; mm.opacity = m.opacity; }
      const map = await tex(m?.map ?? null, true); if (map) { mm.map = map; mm.color.setRGB(1, 1, 1); }
      const nm = await tex(m?.normalMap ?? null, false); if (nm) mm.normalMap = nm;
      matCache.set(name, mm); return mm;
    };
    const scene = new T.Group();
    for (const o of objects) {
      const g = new T.BufferGeometry();
      const cat = (arr: (Float32Array | null)[]) => { const o2 = new Float32Array(arr.reduce((n, x) => n + (x?.length ?? 0), 0)); let at = 0; for (const x of arr) if (x) { o2.set(x, at); at += x.length; } return o2; };
      const allN = o.groups.every((x) => x.normals), allU = o.groups.every((x) => x.uvs);
      const list: Three[] = [];
      let start = 0;
      for (let i = 0; i < o.groups.length; i++) {
        const x = o.groups[i];
        const n = x.positions.length / 3; g.addGroup(start, n, i); start += n;
        list.push(await material(x.material));
      }
      g.setAttribute("position", new T.BufferAttribute(cat(o.groups.map((x) => x.positions)), 3));
      if (allN) g.setAttribute("normal", new T.BufferAttribute(cat(o.groups.map((x) => x.normals)), 3)); else g.computeVertexNormals();
      if (allU) g.setAttribute("uv", new T.BufferAttribute(cat(o.groups.map((x) => x.uvs)), 2));
      const mesh = new T.Mesh(g, list.length === 1 ? list[0] : list);
      mesh.name = o.name; scene.add(mesh);
    }
    return { scene, missing };
  } finally {
    // รอให้รูปโหลดเสร็จก่อนปิดลิงก์ (TextureLoader รอแล้วข้างบน · .gltf อ่านจบใน parse)
    side.done();
  }
}

export async function readModelFile(file: File, extra: File[] = []): Promise<ModelFileInfo> {
  const T = await loadGltfLoader();
  if (/\.fbx$/i.test(file.name)) await loadFbxLoader();
  const { scene, missing } = await readScene(T, file, extra);
  scene.updateMatrixWorld(true);
  const targets = splitTargets(scene);
  const texSeen = new Set<unknown>();
  let big = 0, maxT = 0;
  scene.traverse((o: Three) => {
    if (!o.isMesh) return;
    for (const m of [o.material].flat()) for (const k of ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap"]) {
      const img = m?.[k]?.image; if (!img || texSeen.has(img)) continue;
      texSeen.add(img);
      const side = Math.max(img.width || 0, img.height || 0); maxT = Math.max(maxT, side); if (side > M3D_TEX_MAX) big++;
    }
  });
  const pieces = targets.map((o, i) => {
    const s = new T.Vector3(); new T.Box3().setFromObject(o).getSize(s);
    return { key: `p${i}`, rawName: o.name || `${file.name.replace(/\.[a-z0-9]+$/i, "")} ${i + 1}`, object: o, size: { x: s.x, y: s.y, z: s.z }, tris: trisOf(o) };
  });
  return { T, pieces, root: targets.length > 1 ? targets[0].parent ?? scene : scene, bigTextures: big, maxTexture: maxT, textures: texSeen.size, missing: [...new Set(missing)] };
}

function floats(attr: Three, size: number): Float32Array {
  const out = new Float32Array(attr.count * size);
  const get = [attr.getX, attr.getY, attr.getZ, attr.getW];
  for (let i = 0; i < attr.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = get[k].call(attr, i);
  return out;
}

async function imageBytes(img: CanvasImageSource & { width: number; height: number }, alpha: boolean): Promise<GlbImage | null> {
  const w0 = img.width || 0, h0 = img.height || 0;
  if (!w0 || !h0) return null;
  const k = Math.min(1, M3D_TEX_MAX / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d"); if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);
  const mime = alpha ? "image/png" : "image/jpeg";
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, mime, 0.86));
  return blob ? { bytes: new Uint8Array(await blob.arrayBuffer()), mime } : null;
}

/** ชิ้นเดียว (หรือทั้งชุด) → ไบต์ .glb · ตั้งจุดกลางพื้นที่ (0,0,0) = กลางฐานของชิ้น */
export async function pieceToGlb(T: Three, obj: Three, name: string): Promise<{ bytes: Uint8Array; tris: number }> {
  obj.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(obj);
  const c = new T.Vector3(); box.getCenter(c);
  const toOrigin = new T.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z);
  const meshes: GlbMesh[] = [], materials: GlbMaterial[] = [], images: GlbImage[] = [];
  const matIdx = new Map<unknown, number>(), imgIdx = new Map<unknown, number>();
  let tris = 0;

  const texIndex = async (tex: Three, alpha: boolean): Promise<number | undefined> => {
    const img = tex?.image; if (!img) return undefined;
    const key = `${alpha ? "a" : "o"}:${tex.uuid}`;
    if (imgIdx.has(key)) return imgIdx.get(key);
    const b = await imageBytes(img, alpha); if (!b) return undefined;
    images.push(b); imgIdx.set(key, images.length - 1); return images.length - 1;
  };
  const material = async (m: Three): Promise<number> => {
    if (!m) return -1;
    if (matIdx.has(m.uuid)) return matIdx.get(m.uuid)!;
    const alphaMode: GlbMaterial["alphaMode"] = m.alphaTest > 0 ? "MASK" : m.transparent ? "BLEND" : "OPAQUE";
    const out: GlbMaterial = {
      name: m.name, color: [m.color?.r ?? 1, m.color?.g ?? 1, m.color?.b ?? 1, m.opacity ?? 1],
      metallic: m.metalness ?? 0, roughness: m.roughness ?? 1, alphaMode, alphaCutoff: m.alphaTest || undefined, doubleSided: m.side === T.DoubleSide,
      emissive: m.emissive ? [m.emissive.r, m.emissive.g, m.emissive.b] : undefined,
      extras: cleanExtras(m.userData),
    };
    out.map = await texIndex(m.map, alphaMode !== "OPAQUE");
    out.normalMap = await texIndex(m.normalMap, false);
    materials.push(out); matIdx.set(m.uuid, materials.length - 1);
    return materials.length - 1;
  };

  const list: Three[] = [];
  obj.traverse((o: Three) => { if (o.isMesh && o.visible !== false && o.geometry?.attributes?.position) list.push(o); });
  // ข้อมูลกำกับของชิ้น = รวม userData ของกลุ่มแม่ (ใต้ตัวโมเดล) ลงมาถึงชิ้นนี้ · ชื่อกลุ่มแม่เก็บใน _path (กลุ่มย่อยในไฟล์ไม่หาย)
  const extrasOf = (o: Three) => {
    const chain: Three[] = [];
    for (let p = o; p && p !== obj; p = p.parent) chain.unshift(p);
    const path = chain.slice(0, -1).map((p) => p.name).filter(Boolean).join("/");
    return mergeExtras([...chain.map((p) => p.userData), path ? { _path: path } : null]);
  };
  for (const o of list) {
    const g = o.geometry.clone();
    const extras = extrasOf(o);
    g.applyMatrix4(new T.Matrix4().multiplyMatrices(toOrigin, o.matrixWorld));
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = floats(g.attributes.position, 3);
    const nor = g.attributes.normal ? floats(g.attributes.normal, 3) : undefined;
    const uvBase = g.attributes.uv ? floats(g.attributes.uv, 2) : undefined;
    const col = g.attributes.color ? floats(g.attributes.color, g.attributes.color.itemSize === 4 ? 4 : 3) : undefined;
    const vcount = g.attributes.position.count;
    const mats = [o.material].flat();
    const groups: { start: number; count: number; materialIndex: number }[] = g.groups?.length && Array.isArray(o.material) ? g.groups : [{ start: 0, count: g.index ? g.index.count : vcount, materialIndex: 0 }];
    const fullIndex: number[] | null = g.index ? Array.from(g.index.array as ArrayLike<number>) : null;
    for (const gr of groups) {
      const m = mats[gr.materialIndex] ?? mats[0];
      const mi = await material(m);
      let idx: number[];
      if (fullIndex) idx = fullIndex.slice(gr.start, gr.start + gr.count);
      else { idx = []; for (let i = gr.start; i < Math.min(vcount, gr.start + gr.count); i++) idx.push(i); }
      const whole = groups.length === 1 && !fullIndex;
      tris += Math.round(idx.length / 3);
      // รูปพื้นผิวมีเลื่อน/ซ้ำลาย → อบลงพิกัดรูป (ไฟล์ใหม่ไม่มีค่าเลื่อน)
      let uv = uvBase;
      const t = m?.map;
      if (uvBase && t && (t.repeat?.x !== 1 || t.repeat?.y !== 1 || t.offset?.x || t.offset?.y)) {
        uv = new Float32Array(uvBase.length);
        for (let i = 0; i < uvBase.length; i += 2) { uv[i] = uvBase[i] * t.repeat.x + t.offset.x; uv[i + 1] = uvBase[i + 1] * t.repeat.y + t.offset.y; }
      }
      meshes.push({
        name: o.name || name, positions: pos, normals: nor, uvs: uv, colors: col, colorSize: col && g.attributes.color.itemSize === 4 ? 4 : 3,
        indices: whole ? undefined : vcount < 65536 ? Uint16Array.from(idx) : Uint32Array.from(idx), material: mi, extras,
      });
    }
    g.dispose();
  }
  return { bytes: writeGlb({ name, meshes, materials, images, extras: cleanExtras(obj.userData) }), tris };
}

/** รูปตัวอย่างนิ่ง 320×320 (.webp · พื้นโปร่ง) — ใช้ตัววาดตัวเดียวทั้งชุด แล้วคืนค่าเมื่อเสร็จ */
export function makeThumbnailer(T: Three) {
  const size = 320;
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(size, size, false); renderer.setClearColor(0x000000, 0);
  if (T.sRGBEncoding) renderer.outputEncoding = T.sRGBEncoding;
  const scene = new T.Scene();
  scene.add(new T.HemisphereLight(0xffffff, 0xb8b2a6, 0.95));
  const sun = new T.DirectionalLight(0xffffff, 0.85); sun.position.set(3, 5, 4); scene.add(sun);
  const cam = new T.PerspectiveCamera(30, 1, 0.01, 10000);
  return {
    async shot(obj: Three): Promise<Blob | null> {
      obj.updateMatrixWorld(true);
      const clone = obj.clone(); clone.matrixAutoUpdate = false; clone.matrix.copy(obj.matrixWorld);
      const pivot = new T.Group(); pivot.add(clone); scene.add(pivot); pivot.updateMatrixWorld(true);
      const box = new T.Box3().setFromObject(pivot), sphere = new T.Sphere(); box.getBoundingSphere(sphere);
      const r = Math.max(sphere.radius, 1e-3), dist = r / Math.sin((cam.fov * Math.PI) / 360) * 1.05;
      const dir = new T.Vector3(1, 0.62, 1.25).normalize();
      cam.position.copy(sphere.center).addScaledVector(dir, dist); cam.near = dist / 100; cam.far = dist * 10; cam.updateProjectionMatrix(); cam.lookAt(sphere.center);
      renderer.render(scene, cam);
      scene.remove(pivot);
      return await new Promise<Blob | null>((res) => renderer.domElement.toBlob((b: Blob | null) => res(b), "image/webp", 0.85));
    },
    dispose() { renderer.dispose(); renderer.forceContextLoss?.(); },
  };
}
