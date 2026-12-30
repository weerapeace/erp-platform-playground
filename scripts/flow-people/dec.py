# ย่อโมเดลดิบจาก rig.js: blender.exe -b --python dec.py -- <in.bin> <out.json> [สามเหลี่ยมรวม] [ความละเอียดรวมจุด: น้อย = รวมมาก]
# ลดจำนวนสามเหลี่ยมทีละชิ้น โดยเก็บสี (ต่อจุด) + น้ำหนักกระดูกไว้
import bpy, sys, json, struct
import numpy as np
a = sys.argv[sys.argv.index("--") + 1:]
raw = open(a[0], "rb").read(); n = struct.unpack("<I", raw[:4])[0]
H = json.loads(raw[4:4 + n]); base = 4 + n; want = int(a[2]) if len(a) > 2 else 26000; WELD = float(a[3]) if len(a) > 3 else 5000
get = lambda r, t: np.frombuffer(raw, dtype=t, count=r[1], offset=base + r[0])
bpy.ops.wm.read_factory_settings(use_empty=True)
P = []
for p in H["parts"]:
    pos = get(p["pos"], "<f4").reshape(-1, 4); col = get(p["col"], "<f4").reshape(-1, 4)
    si = get(p["si"], "<u2").reshape(-1, 4); sw = get(p["sw"], "<f4").reshape(-1, 4); tri = get(p["idx"], "<u4").reshape(-1, 3)
    ok = (pos[:, 3] > .5) & np.isfinite(pos).all(axis=1) & np.isfinite(col).all(axis=1)
    if p["tr"]: ok = ok & (col[:, 3] > .35)
    tri = tri[ok[tri].all(axis=1)]
    if len(tri): P.append((p, pos, col, si, sw, tri))
tot = sum(len(x[5]) for x in P)
# ชิ้นเล็ก (ตา/ปาก/มือ) ลดน้อยกว่าชิ้นใหญ่
w = [len(x[5]) ** .72 for x in P]; k = want / sum(w)
out = []
for i, (p, pos, col, si, sw, tri) in enumerate(P):
    used, inv = np.unique(tri, return_inverse=True); tri = inv.reshape(-1, 3)
    # รวมจุดซ้ำที่ตำแหน่งเดียวกัน (รอยต่อ uv)
    q = np.round(pos[used, :3] * WELD).astype(np.int64); _, first, back = np.unique(q, axis=0, return_index=True, return_inverse=True); back = back.reshape(-1)
    tri = back[tri]; tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])]; ids = used[first]
    me = bpy.data.meshes.new(f"m{i}"); me.from_pydata(pos[ids, :3].tolist(), [], tri.tolist()); me.update()
    ob = bpy.data.objects.new(f"m{i}", me); bpy.context.collection.objects.link(ob)
    at = me.color_attributes.new("c", "FLOAT_COLOR", "POINT"); at.data.foreach_set("color", np.clip(np.c_[col[ids, :3], np.ones(len(ids))], 0, 1).astype("f4").ravel())
    vg = [ob.vertex_groups.new(name=str(b)) for b in range(len(H["bind"]))]
    for v, o in enumerate(ids):
        for j in range(4):
            if sw[o, j] > .001: vg[si[o, j]].add([v], float(sw[o, j]), "ADD")
    m = ob.modifiers.new("d", "DECIMATE"); m.ratio = min(1, k * w[i] / max(1, len(tri)))
    bpy.context.view_layer.update(); e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    V = np.empty(len(e.vertices) * 3, "f4"); e.vertices.foreach_get("co", V); bad = ~np.isfinite(V)
    if bad.any(): print("NAN", i, int(bad.sum())); V[bad] = 0
    C = np.empty(len(e.vertices) * 4, "f4"); e.color_attributes["c"].data.foreach_get("color", C)
    e.calc_loop_triangles(); I = np.empty(len(e.loop_triangles) * 3, "i4"); e.loop_triangles.foreach_get("vertices", I)
    B, W = [], []
    for v in e.vertices:
        g = sorted(((x.weight, x.group) for x in v.groups), reverse=True)[:4]; s = sum(x[0] for x in g) or 1
        g += [(0, 0)] * (4 - len(g)); W += [round(x[0] / s, 4) for x in g]; B += [x[1] for x in g]
    out.append(dict(side=p["side"], pos=[round(float(x), 4) for x in V], col=[round(float(x), 4) for x in C.reshape(-1, 4)[:, :3].ravel()], bi=B, bw=W, idx=I.tolist()))
print("TRIS", tot, "->", sum(len(o["idx"]) // 3 for o in out), [len(o["idx"]) // 3 for o in out])
json.dump(dict(look=H["look"], clip=H["clip"], T=H["T"], N=H["N"], par=H["par"], bind=H["bind"], frames=H["frames"], parts=out), open(a[1], "w"))
