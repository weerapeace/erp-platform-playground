# ย่อโมเดลดิบ + ทำภาพผิวจากสีจริง (rig.js rigTex): blender.exe -b --python dectex.py -- <ตัว-ท่า> <out.json> <สามเหลี่ยม> <ภาพ px> [ขยายช่วงหัว]
# ผล: json แบบเดียวกับ dec.py + uv ต่อจุด · ภาพผิวดิบ <out>.rgb (px*px*3)
import bpy, sys, json, struct, os, time
import numpy as np
from mathutils.bvhtree import BVHTree
a = sys.argv[sys.argv.index("--") + 1:]; t0 = time.time()
raw = open(a[0] + ".bin", "rb").read(); n = struct.unpack("<I", raw[:4])[0]
H = json.loads(raw[4:4 + n]); base = 4 + n; want = int(a[2]); PX = int(a[3]); HEAD = float(a[4]) if len(a) > 4 else 2.2; WELD = float(a[5]) if len(a) > 5 else 5000; BIG = float(os.environ.get("BIG", 40)); PUSH = float(os.environ.get("PUSH", .18))
get = lambda r, t: np.frombuffer(raw, dtype=t, count=r[1], offset=base + r[0])
tr = open(a[0] + ".tex", "rb").read(); n = struct.unpack("<I", tr[:4])[0]; TH = json.loads(tr[4:4 + n]); o = 4 + n; TW = TH["W"]; CELL = []
for c in TH["n"]: CELL.append(np.frombuffer(tr, dtype="<u2", count=c, offset=o).reshape(-1, 3).astype(int)); o += c * 2
ATLAS = np.frombuffer(tr, dtype="u1", count=TW * TW * 4, offset=o).reshape(TW, TW, 4)
bpy.ops.wm.read_factory_settings(use_empty=True)
P = []
for pi, p in enumerate(H["parts"]):
    pos = get(p["pos"], "<f4").reshape(-1, 4); col = get(p["col"], "<f4").reshape(-1, 4)
    si = get(p["si"], "<u2").reshape(-1, 4); sw = get(p["sw"], "<f4").reshape(-1, 4); tri = get(p["idx"], "<u4").reshape(-1, 3)
    ok = (pos[:, 3] > .5) & np.isfinite(pos).all(axis=1) & np.isfinite(col).all(axis=1)
    if p["tr"]: ok = ok & (col[:, 3] > .35)
    keep = np.nonzero(ok[tri].all(axis=1))[0]
    if len(keep): P.append((p, pos, si, sw, tri[keep], CELL[pi][keep]))
# ผมเส้นเยอะ (>3 แสน): หน้าตุ๊กตากดหนังศีรษะลงใต้ผมตอนวาด แต่ตำแหน่งจริงนูนพ้นผม → กดลงเองก่อนย่อ ไม่งั้นกลางหัวล้าน
hair = next((x for x in P if len(x[4]) > 300000), None); SCALP = {}   # ชิ้น → (จุดที่อยู่ใต้ผม, สีผม) ใช้ทาหนังศีรษะ
if hair:
    hv = hair[1][hair[4].ravel(), :3]; C0 = hv[hv[:, 1] > 7.5].mean(0); top = hv[:, 1].max()
    for i, (p, pos, si, sw, tri, cell) in enumerate(P):
        u = np.unique(tri)
        if p is hair[0] or len(tri) < 100000 or pos[u, 1].max() < top - .3: continue
        pos = pos.copy(); d = pos[u, :3] - C0; r_ = np.linalg.norm(d, axis=1); back = np.clip((pos[u, 1] - 7.95) / .25, 0, 1); back = np.maximum(back, np.clip((-.05 - d[:, 2]) / .2, 0, 1) * np.clip((pos[u, 1] - 7.45) / .3, 0, 1))
        pos[u, :3] = C0 + d * (1 - PUSH * back)[:, None]; P[i] = (p, pos, si, sw, tri, cell)
        hc = hair[5][::97]; hc = ATLAS[hc[:, 1] + 1, hc[:, 0] + 1]; un = np.zeros(len(pos), bool); un[u] = back > .6; SCALP[i] = (un, hc[hc[:, 3] > 90][:, :3].mean(0) * .8); print("SCALP", i, int((back > 0).sum()))
w = [len(x[4]) ** .72 for x in P]; k = want / sum(w)
obs, bvh = [], []
for i, (p, pos, si, sw, tri, cell) in enumerate(P):
    bvh.append(BVHTree.FromPolygons(pos[:, :3].tolist(), tri.tolist()))
    used, inv = np.unique(tri, return_inverse=True); T = inv.reshape(-1, 3)
    T0 = T; goal = max(12, k * w[i])
    for wd in [x for x in (5000, 1200, 400, 160, 80, 40, 24, 16, 11, 8) if x <= (BIG if len(tri) > 300000 else WELD)]:   # ชิ้นที่เป็นเศษแยกกัน (เส้นผม/ผ้าลาย) ลดไม่ลง → รวมจุดหยาบขึ้นทีละขั้นจนลงถึงเป้า
        q = np.round(pos[used, :3] * wd).astype(np.int64); _, first, back = np.unique(q, axis=0, return_index=True, return_inverse=True)
        T = back.reshape(-1)[T0]; T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]; _, u1 = np.unique(np.sort(T, axis=1), axis=0, return_index=True); T = T[np.sort(u1)]; ids = used[first]
        if len(T) == 0: break
        me = bpy.data.meshes.new("t"); me.from_pydata(pos[ids, :3].tolist(), [], T.tolist()); me.update(); ob = bpy.data.objects.new("t", me); bpy.context.collection.objects.link(ob)
        m = ob.modifiers.new("d", "DECIMATE"); m.ratio = min(1, goal / len(T)); bpy.context.view_layer.update()
        got = len(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.polygons); bpy.data.objects.remove(ob)
        if got <= goal * 1.25: break
    if len(T) == 0: continue
    print("PART", i, len(T0), "goal", int(goal), "weld", wd, "->", got)
    me = bpy.data.meshes.new(f"m{i}"); me.from_pydata(pos[ids, :3].tolist(), [], T.tolist()); me.update()
    ob = bpy.data.objects.new(f"m{i}", me); bpy.context.collection.objects.link(ob)
    vg = [ob.vertex_groups.new(name=str(b)) for b in range(len(H["bind"]))]
    for v, d in enumerate(ids):
        for j in range(4):
            if sw[d, j] > .001: vg[si[d, j]].add([v], float(sw[d, j]), "ADD")
    m = ob.modifiers.new("d", "DECIMATE"); m.ratio = min(1, k * w[i] / max(1, len(T)))
    bpy.context.view_layer.objects.active = ob; bpy.ops.object.modifier_apply(modifier="d")
    at = ob.data.attributes.new("part", "INT", "FACE"); at.data.foreach_set("value", np.full(len(ob.data.polygons), i, "i4"))
    at = ob.data.attributes.new("near", "FLOAT", "FACE")
    obs.append(ob)
print("DEC", round(time.time() - t0, 1))
for ob in obs: ob.select_set(True)
bpy.context.view_layer.objects.active = obs[0]; bpy.ops.object.join(); ob = obs[0]; me = ob.data
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0, scale_to_bounds=False)
bpy.ops.object.mode_set(mode="OBJECT")
nl = len(me.loops); uv = np.empty(nl * 2, "f4"); me.uv_layers.active.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
V = np.empty(len(me.vertices) * 3, "f4"); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3)
I = np.empty(nl, "i4"); me.loops.foreach_get("vertex_index", I); F = I.reshape(-1, 3); part = np.empty(len(F), "i4"); me.attributes["part"].data.foreach_get("value", part)
# แต่ละเกาะ: ขนาดตามผิวจริง (หัวใหญ่กว่า) แล้วจัดลงแผ่นใหม่
par = list(range(nl))
def fd(x):
    while par[x] != x: par[x] = par[par[x]]; x = par[x]
    return x
key = {}
for l in range(nl):
    c = (int(I[l]), round(float(uv[l, 0]), 5), round(float(uv[l, 1]), 5))
    if c in key: par[fd(l)] = fd(key[c])
    else: key[c] = l
for f in range(len(F)): par[fd(f * 3)] = fd(f * 3 + 1); par[fd(f * 3 + 1)] = fd(f * 3 + 2)
root = np.array([fd(l) for l in range(nl)]); _, isl = np.unique(root, return_inverse=True); fi = isl[::3]
A3 = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1); u = uv.reshape(-1, 3, 2); e1, e2 = u[:, 1] - u[:, 0], u[:, 2] - u[:, 0]; A2 = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0])
cy = V[F][:, :, 1].mean(axis=1); ni = isl.max() + 1; sa = np.bincount(fi, A3, ni); s2 = np.bincount(fi, A2, ni); hy = np.bincount(fi, cy * A3, ni) / np.maximum(sa, 1e-9)
sc = np.sqrt(sa / np.maximum(s2, 1e-12)) * np.where(hy > 6.6, HEAD, 1); uv = uv * sc[isl][:, None]
print("ISLANDS", ni, "FACES", len(F), round(time.time() - t0, 1))
me.uv_layers.active.data.foreach_set("uv", uv.astype("f4").ravel()); me.update()
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.select_all(action="SELECT"); bpy.ops.uv.pack_islands(rotate=True, margin_method="FRACTION", margin=2.0 / PX, shape_method="CONVEX")
bpy.ops.object.mode_set(mode="OBJECT"); uv = np.empty(nl * 2, "f4"); me.uv_layers.active.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
print("PACK", round(time.time() - t0, 1), "fill", round(float(sum(A2 * 0 + 1) > 0), 1), uv.min(0), uv.max(0))
# วาดสามเหลี่ยมลงภาพ: จุดภาพ → จุดบนผิว → หาสามเหลี่ยมเดิมที่ใกล้สุด → สีจริง
S = 2; N = PX * S; img = np.zeros((N, N, 3), "f4"); hit = np.zeros((N, N), bool)
def shade(pt, i):
    loc, no, ix, dist = bvh[i].find_nearest(pt)
    if ix is None: return None
    p, pos, _, _, tri, cell = P[i]
    if i in SCALP and SCALP[i][0][tri[ix]].all(): return SCALP[i][1]
    A, B, C = pos[tri[ix], :3]; v0, v1, v2 = B - A, C - A, np.array(loc) - A
    d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1; D = d00 * d11 - d01 * d01
    if abs(D) < 1e-14: b1 = b2 = .33
    else: b1 = min(1, max(0, (d11 * d20 - d01 * d21) / D)); b2 = min(1 - b1, max(0, (d00 * d21 - d01 * d20) / D))
    x, y, z = cell[ix]; g = z - 2
    for q in (.96, .7, .3, 0):
        c = ATLAS[int(y + .5 + (b2 * q + .3 * (1 - q)) * g), int(x + .5 + (b1 * q + .3 * (1 - q)) * g)]
        if c[3] > 90 or (c[3] and not p["tr"]): return c[:3]
    return None
W2 = uv.reshape(-1, 3, 2) * N - .5; cnt = 0
for f in range(len(F)):
    a_, b_, c_ = W2[f]; lo = np.maximum(np.floor(W2[f].min(0)).astype(int), 0); hi = np.minimum(np.ceil(W2[f].max(0)).astype(int), N - 1); D = (b_[0] - a_[0]) * (c_[1] - a_[1]) - (c_[0] - a_[0]) * (b_[1] - a_[1])
    if abs(D) < 1e-9: continue
    X, Y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1)); dx, dy = X - a_[0], Y - a_[1]
    l1 = (dx * (c_[1] - a_[1]) - (c_[0] - a_[0]) * dy) / D; l2 = ((b_[0] - a_[0]) * dy - dx * (b_[1] - a_[1])) / D; ok = (l1 >= -.02) & (l2 >= -.02) & (l1 + l2 <= 1.02) & ~hit[Y, X]
    if not ok.any(): continue
    A, B, C = V[F[f]]; i = int(part[f])
    for x, y, p1, p2 in zip(X[ok], Y[ok], l1[ok], l2[ok]):
        c = shade(A + (B - A) * p1 + (C - A) * p2, i); cnt += 1
        if c is not None: img[y, x] = c; hit[y, x] = True
print("TEXELS", cnt, round(time.time() - t0, 1), "cover", round(float(hit.mean()), 2))
m = hit.reshape(PX, S, PX, S).sum(axis=(1, 3)); im = img.reshape(PX, S, PX, S, 3).sum(axis=(1, 3)) / np.maximum(m, 1)[..., None]; hv = m > 0
for _ in range(12):   # แผ่ขอบกันรอยต่อขาว
    s = np.zeros_like(im); c = np.zeros(hv.shape)
    for d in ((0, 1), (0, -1), (1, 0), (-1, 0)): s += np.roll(im * hv[..., None], d, (0, 1)); c += np.roll(hv, d, (0, 1))
    g = ~hv & (c > 0); im[g] = s[g] / c[g][:, None]; hv |= g
im[~hv] = im[hv].mean(axis=0); np.clip(im[::-1], 0, 255).astype("u1").tofile(a[1] + ".rgb")
vb = []
for v in me.vertices:
    g = sorted(((x.weight, int(ob.vertex_groups[x.group].name)) for x in v.groups), reverse=True)[:4]; s = sum(x[0] for x in g) or 1; vb.append([(x[0] / s, x[1]) for x in g] + [(0, 0)] * (4 - len(g)))
out = dict(side=2, pos=[round(float(x), 4) for x in V[I].ravel()], uv=[round(float(x), 5) for x in np.c_[uv[:, 0], 1 - uv[:, 1]].ravel()], bi=[x[1] for v in I for x in vb[v]], bw=[round(x[0], 4) for v in I for x in vb[v]], idx=list(range(nl)))
json.dump(dict(look=H["look"], clip=H["clip"], T=H["T"], N=H["N"], par=H["par"], bind=H["bind"], frames=H["frames"], px=PX, parts=[out]), open(a[1], "w")); print("DONE", round(time.time() - t0, 1))
