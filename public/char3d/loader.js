/**
 * ตัวโหลดหน้าปั้นตัวละคร 3D (ในกรอบของ /misc/characters) — โหลดไฟล์ข้อมูล → เก็บไว้ในเครื่อง → คลาย → เริ่ม app.js
 *   หน้าแม่เรียก contentWindow.char3dOpen(host) · host = { slug, character, version, bytes, partSize, part(i), pet { key, version, load() }, look, changed, save, shot, progress, setup, heavy, ready, fail }
 *   รูปแบบไฟล์ = scripts/char3d-pack.mjs · คู่มือ docs/characters-3d.md
 */
(() => {
  const STORE = "char3d-v1", PET_CODE = typeof document === "undefined" ? "" : document.documentElement.dataset.pet ?? "";
  /** คลายไฟล์ข้อมูล (ตรงต้นฉบับทุกไบต์) */
  window.char3dUnpack = (buf, who) => {
    const n = new DataView(buf).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n;
    const glb = (m) => {
      const src = new Uint8Array(buf, base + m.bin[0], m.bin[1]), out = new Uint8Array(m.head[1] + m.bin[1]), o0 = m.head[1];
      out.set(new Uint8Array(buf, base + m.head[0], m.head[1]), 0); out.set(src, o0);
      for (const [o, st, c] of m.acc) { let p = o; for (let k = 0; k < st; k++) { let v = 0; for (let i = 0, q = o0 + o + k; i < c; i++, q += st) { v = (v + src[p++]) & 255; out[q] = v; } } }
      return out.buffer;
    };
    const TEX = {};
    for (const k in H.tex) { const [type, o, l] = H.tex[k]; TEX[k] = URL.createObjectURL(new Blob([new Uint8Array(buf, base + o, l)], { type })); }
    // กระเป๋าพลิ้ว (2026-12-31): รายการเตรียมวาดในไฟล์ใหญ่เก็บก่อนแก้โค้ดกระเป๋า → แปลงให้ตรงตรงนี้ ทุกคนจึงไม่ต้องโหลด 53 MB ใหม่ · แพ็กจากรายการที่เก็บใหม่แล้วบรรทัดนี้ไม่ทำอะไร
    for (const e of H.warm?.s ?? []) if (e[1].includes("pq=position;vN=normal;u=uv;vA=uv2.x")) for (const [x, y] of [["attribute vec2 uv2;", "attribute vec2 uv2;attribute vec3 p0;uniform vec3 gw;"], ["pq=position;", "pq=p0;"], ["n3(position*85.),n3(position*85.+9.),n3(position*85.+17.)", "n3(p0*85.),n3(p0*85.+9.),n3(p0*85.+17.)"], ["viewMatrix*vec4(SK(fp),1.);", "viewMatrix*vec4(SK(fp)+gw*fL*fL,1.);"]]) e[1] = e[1].replace(x, y);
    return { warm: H.warm, START: H.STARTS?.[who] ?? H.START, ICO: H.ICO, THUMB: H.THUMB, BONES: H.BONES, RIG: H.RIG, FACEMAP: H.FACEMAP, TEX, GLB: glb(H.model), BAGG: glb(H.bag) };
  };

  /**
   * Windows เตรียมโปรแกรมวาด (~110 ชุดต่อตัว) ทีละชุด = เปิดครั้งแรกจอค้างเกินนาที → สั่งเตรียมพร้อมกันทุกชุดก่อน (เบราว์เซอร์เก็บผลไว้ให้ตัวจริงหยิบใช้)
   * เครื่องอื่นเร็วอยู่แล้ว / ไม่รองรับ = ข้าม · พลาดตรงไหนก็แค่ช้าเท่าเดิม
   */
  const warmUp = async (w, list, step) => {
    if (!w || !list?.length || !/Windows/.test(navigator.userAgent)) return;
    const gl = document.createElement("canvas").getContext("webgl2", { antialias: true, alpha: true }), ext = gl?.getExtension("KHR_parallel_shader_compile");
    if (!ext) return;
    const sh = new Map(), get = (i) => { if (!sh.has(i)) { const [type, src] = w.s[i], x = gl.createShader(type ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER); gl.shaderSource(x, src); gl.compileShader(x); sh.set(i, x); } return sh.get(i); };
    const ps = list.map((k) => { const [a, b] = w.p[k], p = gl.createProgram(); gl.attachShader(p, get(a)); gl.attachShader(p, get(b)); gl.linkProgram(p); return p; });
    const t = performance.now(); let n = 0;
    while (n < ps.length && performance.now() - t < 90_000) { await new Promise((r) => setTimeout(r, 120)); n = ps.filter((p) => gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR)).length; step(n / ps.length); }
    ps.forEach((p) => gl.deleteProgram(p)); sh.forEach((x) => gl.deleteShader(x)); gl.getExtension("WEBGL_lose_context")?.loseContext();
  };

  window.char3dWarm = warmUp;   // แมวก็ใช้ (ข้อมูลอยู่ในไฟล์แมว)

  /**
   * จังหวะการวาด (app.js ถามทุกเฟรม · true = ข้ามเฟรมนี้) — กันการ์ดจอทำงานเต็มตลอดเวลาที่เปิดค้างไว้ · ความละเอียดภาพไม่เปลี่ยน
   *   กำลังจับ/เพิ่งจับ ≤2.5 วิ = ไม่เกิน 60 ภาพ/วิ · ไม่ได้จับ = ~17 · ไปทำโปรแกรมอื่นหรือทิ้งไว้เกิน 1 นาที = ~8
   */
  let touched = 0, drawn = 0, held = 0;
  const touch = () => { touched = performance.now(); };
  for (const n of ["pointerdown", "pointerup", "pointercancel", "wheel", "keydown", "input", "click"]) window.addEventListener?.(n, (e) => { if (n === "pointerdown") held = 1; else if (n !== "wheel" && n !== "keydown" && n !== "input") held = 0; touch(e); }, { capture: true, passive: true });
  window.addEventListener?.("pointermove", (e) => { if (e.buttons) touch(); else held = 0; }, { capture: true, passive: true });
  /** 🐱 ไฟล์แมว: โค้ด + โมเดล โหลดครั้งแรกที่เลือกแมว แล้วเก็บในเครื่อง (app.js เรียก window.char3dPet) */
  const petLoad = async (pet) => {
    const script = window.petCat ? null : new Promise((ok, no) => { const s = document.createElement("script"); s.src = `../${pet.key}.js?v=${pet.version}-${PET_CODE}`; s.onload = ok; s.onerror = () => { s.remove(); no(new Error("script")); }; document.head.append(s); });
    const get = async () => {
      const key = `/char3d/${pet.key}/${pet.version}.bin`; let store = null;
      try { store = await caches.open(STORE); const hit = await store.match(key); if (hit) return await hit.blob(); } catch { /* เก็บในเครื่องไม่ได้ */ }
      const blob = new Blob([await pet.load()]);
      try { for (const r of await store.keys()) if (r.url.includes(`/char3d/${pet.key}/`)) await store.delete(r); await store.put(key, new Response(blob)); } catch { /* ที่ว่างไม่พอ */ }
      return blob;
    };
    const [blob] = await Promise.all([get(), script]);
    return new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  };
  /** ของตัวอื่นในคลัง: เตรียมเบื้องหลังทีละนิดหลังเปิดเสร็จ (สลับชุดครั้งแรกจะได้ไม่ค้าง) · ทำครั้งเดียวต่อรุ่นต่อเครื่อง */
  const warmRest = async (w, mine, version) => {
    const flag = "char3d-warm", done = () => { try { return localStorage.getItem(flag); } catch { return version; } };
    if (!w || done() === version) return;
    const rest = w.p.map((_, i) => i).filter((i) => !mine.includes(i));
    for (let i = 0; i < rest.length; i += 10) { await new Promise((r) => setTimeout(r, 1500)); while (document.hidden) await new Promise((r) => setTimeout(r, 3000)); await warmUp(w, rest.slice(i, i + 10), () => {}); }
    try { localStorage.setItem(flag, version); } catch { /* ที่เก็บปิดไว้ */ }
  };
  window.char3dSkip = (moving) => {
    if (window.char3dRec) return false;   // กำลังอัดวิดีโอ = วาดทุกเฟรม
    const now = performance.now(), rest = now - touched;
    let away = false; try { away = !window.parent.document.hasFocus(); } catch { /* เปิดนอก ERP */ }
    const gap = moving || held || rest < 2500 ? 1000 / 60 : away || rest > 60_000 ? 120 : window.petLive?.() ? 1000 / 30 : 60;   // แมวกำลังวิ่ง/เดิน = 30 ภาพ/วิ ไม่งั้นดูกระตุก
    if (now - drawn < gap - 4) return true;   // เผื่อ 4 มิลลิวินาที ให้ตรงจังหวะจอ
    drawn = now; return false;
  };

  const download = async (host) => {
    const key = `/char3d/${host.slug}/${host.version}.bin`;
    let store = null;
    try { store = await caches.open(STORE); const hit = await store.match(key); if (hit) return await hit.blob(); } catch { /* เก็บในเครื่องไม่ได้ = โหลดใหม่ทุกครั้ง */ }
    // ขอทีละก้อน (หน้าแม่ส่งสิทธิ์ให้) พร้อมกัน 3 ก้อน · ก้อนไหนพลาดลองใหม่ได้โดยไม่เริ่มใหม่ทั้งไฟล์
    const n = Math.ceil(host.bytes / host.partSize), parts = new Array(n); let next = 0, got = 0;
    const one = async (i) => { for (let k = 0; ; k++) { try { return await host.part(i); } catch (e) { if (k >= 2) throw e; await new Promise((r) => setTimeout(r, 800 * (k + 1))); } } };
    await Promise.all([0, 1, 2].map(async () => { while (next < n) { const i = next++; const b = await one(i); parts[i] = b; got += b.byteLength; host.progress(Math.min(1, got / host.bytes)); } }));
    if (got !== host.bytes) throw new Error("incomplete");
    const blob = new Blob(parts);
    try { for (const r of await store.keys()) if (!r.url.includes("/char3d/pet-")) await store.delete(r);   // รุ่นเก่า (รวมไฟล์แยกตัวก่อนรวมคลัง)
      await store.put(key, new Response(blob)); } catch { /* ที่ว่างไม่พอ */ }
    return blob;
  };

  window.char3dOpen = async (host) => {
    if (host.pet) window.char3dPet = () => petLoad(host.pet);
    window.char3dShot = host.shot;   // รูป/วิดีโอจากห้องถ่าย → หน้าแม่เปิดหน้าต่างดูผล
    try {
      const blob = await download(host); host.progress(1);
      const buf = await new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
      await new Promise((r) => setTimeout(r, 30));   // ให้หน้าจอวาดแถบความคืบหน้าก่อนงานหนัก
      const data = window.char3dUnpack(buf, host.character), mine = data.warm?.by?.[host.character] ?? [];
      const wait = new MutationObserver(() => { if (document.body.dataset.ready) { wait.disconnect(); touch(); host.ready(window.char3d); void warmRest(data.warm, mine, host.version).catch(() => {}); } });
      wait.observe(document.body, { attributes: true, attributeFilter: ["data-ready"] });
      await warmUp(data.warm, mine, host.setup ?? (() => {})).catch(() => {});
      if (host.heavy) { host.heavy(); await new Promise((r) => setTimeout(r, 120)); }   // ช่วงต่อไปเครื่องทำงานหนัก — ให้หน้าแม่เตรียมภาพเคลื่อนไหวก่อน
      await window.char3dApp(host, data);
    } catch (e) { host.fail(e instanceof Error ? e.message : String(e)); }
  };
  window.addEventListener?.("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.code === "KeyS") { e.preventDefault(); document.getElementById("shsv")?.click(); } });
})();
