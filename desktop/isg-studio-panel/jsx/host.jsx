/* ISG Studio — Photoshop side (ExtendScript). Creative Studio รอบ 4.
   The panel (js/panel.js) calls these through CSInterface.evalScript with JSON-literal arguments
   and gets a JSON string back. Spec = PsSpec from the ERP (lib/creative-studio-ps.ts): every
   number is already in pixels; layers are bottom → top.
   isgVersion() must match WANT_HOST in js/panel.js (the panel reloads this file when it differs). */

function isgVersion() { return "16"; }

/* ---------- tiny JSON writer (ExtendScript has no JSON) ---------- */
function isgJson(v) {
  if (v === null || v === undefined) return "null";
  var t = typeof v;
  if (t === "number") return isFinite(v) ? String(v) : "null";
  if (t === "boolean") return v ? "true" : "false";
  if (t === "string") {
    return '"' + v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r/g, "\\r").replace(/\n/g, "\\n").replace(/\t/g, "\\t") + '"';
  }
  var out = [], k;
  if (v instanceof Array) { for (k = 0; k < v.length; k++) out.push(isgJson(v[k])); return "[" + out.join(",") + "]"; }
  for (k in v) if (v.hasOwnProperty(k)) out.push(isgJson(String(k)) + ":" + isgJson(v[k]));
  return "{" + out.join(",") + "}";
}

function cid(s) { return charIDToTypeID(s); }
function sid(s) { return stringIDToTypeID(s); }
function isgColor(hex) { var c = new SolidColor(); c.rgb.hexValue = String(hex || "#000000").replace("#", ""); return c; }
function px(u) { return typeof u === "number" ? u : u.as("px"); }

/* ---------- fonts (ข้อ 5) ---------- */
var ISG_FONT_INDEX = null;
function isgFontIndex() {
  if (ISG_FONT_INDEX) return ISG_FONT_INDEX;
  var idx = {}, fonts = app.fonts, i, f, fam;
  for (i = 0; i < fonts.length; i++) {
    f = fonts[i];
    try { fam = String(f.family).toLowerCase(); } catch (e) { continue; }
    if (!idx[fam]) idx[fam] = [];
    idx[fam].push({ ps: f.postScriptName, style: String(f.style) });
  }
  ISG_FONT_INDEX = idx;
  return idx;
}
/** families = ["Kanit", ...] → { missing: [...], found: [...] } */
function isgCheckFonts(families) {
  var idx = isgFontIndex(), missing = [], found = [], i;
  for (i = 0; i < families.length; i++) (idx[String(families[i]).toLowerCase()] ? found : missing).push(families[i]);
  return isgJson({ missing: missing, found: found });
}
/** PostScript name for family + bold/italic, or null. faux = no real bold/italic face → use faux styles. */
function isgPickFont(family, bold, italic) {
  var list = isgFontIndex()[String(family).toLowerCase()];
  if (!list || !list.length) return null;
  function score(st) {
    var s = st.toLowerCase(), b = /bold|black|heavy/.test(s) && !/semi|demi/.test(s), it = /italic|oblique/.test(s), sc = 0;
    if (b === !!bold) sc += 2;
    if (it === !!italic) sc += 2;
    if (/regular|normal|book|roman/.test(s) || s === "") sc += 1;
    if (/thin|light|extra|ultra/.test(s)) sc -= 1;
    return { sc: sc, b: b, it: it };
  }
  var best = null, bs = -99, i, r;
  for (i = 0; i < list.length; i++) { r = score(list[i].style); if (r.sc > bs) { bs = r.sc; best = { ps: list[i].ps, fauxBold: !!bold && !r.b, fauxItalic: !!italic && !r.it }; } }
  return best;
}

/* ---------- layer builders ---------- */
function isgShape(doc, kind, x, y, w, h, radius, fillHex) {
  var d = new ActionDescriptor(), ref = new ActionReference();
  ref.putClass(sid("contentLayer")); d.putReference(cid("null"), ref);
  var lay = new ActionDescriptor(), type = new ActionDescriptor(), clr = new ActionDescriptor(), c = isgColor(fillHex || "#cccccc");
  clr.putDouble(cid("Rd  "), c.rgb.red); clr.putDouble(cid("Grn "), c.rgb.green); clr.putDouble(cid("Bl  "), c.rgb.blue);
  type.putObject(cid("Clr "), cid("RGBC"), clr);
  lay.putObject(cid("Type"), sid("solidColorLayer"), type);
  var shp = new ActionDescriptor();
  shp.putUnitDouble(cid("Top "), cid("#Pxl"), y); shp.putUnitDouble(cid("Left"), cid("#Pxl"), x);
  shp.putUnitDouble(cid("Btom"), cid("#Pxl"), y + Math.max(1, h)); shp.putUnitDouble(cid("Rght"), cid("#Pxl"), x + Math.max(1, w));
  if (kind !== "ellipse" && radius > 0) {
    shp.putUnitDouble(cid("Rds "), cid("#Pxl"), Math.min(radius, w / 2, h / 2));
  }
  lay.putObject(cid("Shp "), kind === "ellipse" ? cid("Elps") : cid("Rctn"), shp);
  d.putObject(cid("Usng"), sid("contentLayer"), lay);
  executeAction(cid("Mk  "), d, DialogModes.NO);
  return doc.activeLayer;
}

/** layer style: stroke inside (เส้นขอบเหมือนตัวออกแบบ) */
function isgStroke(size, hex) {
  var d = new ActionDescriptor(), r = new ActionReference();
  r.putProperty(cid("Prpr"), cid("Lefx")); r.putEnumerated(cid("Lyr "), cid("Ordn"), cid("Trgt")); d.putReference(cid("null"), r);
  var fx = new ActionDescriptor(); fx.putUnitDouble(cid("Scl "), cid("#Prc"), 100);
  var st = new ActionDescriptor(); st.putBoolean(cid("enab"), true); st.putEnumerated(cid("Styl"), cid("FStl"), cid("InsF"));
  st.putEnumerated(cid("PntT"), cid("FrFl"), cid("SClr")); st.putEnumerated(cid("Md  "), cid("BlnM"), cid("Nrml"));
  st.putUnitDouble(cid("Opct"), cid("#Prc"), 100); st.putUnitDouble(cid("Sz  "), cid("#Pxl"), Math.max(1, size));
  var c = new ActionDescriptor(), sc = isgColor(hex); c.putDouble(cid("Rd  "), sc.rgb.red); c.putDouble(cid("Grn "), sc.rgb.green); c.putDouble(cid("Bl  "), sc.rgb.blue);
  st.putObject(cid("Clr "), cid("RGBC"), c);
  fx.putObject(cid("FrFX"), cid("FrFX"), st); d.putObject(cid("T   "), cid("Lefx"), fx);
  executeAction(cid("setd"), d, DialogModes.NO);
}

function isgRgb(hex) { var c = new ActionDescriptor(), sc = isgColor(hex); c.putDouble(cid("Rd  "), sc.rgb.red); c.putDouble(cid("Grn "), sc.rgb.green); c.putDouble(cid("Bl  "), sc.rgb.blue); return c; }
function isgHas(list, k) { for (var i = 0; i < list.length; i++) if (list[i] === k) return true; return false; }
/** รอบ 9: เอฟเฟกต์ตัวอักษร (L.fx) → Layer Style · เลเยอร์ข้อความต้องเป็นเลเยอร์ที่เลือกอยู่ */
function isgTextFx(lay, L, warn) {
  var fx = L.fx; if (!fx || !fx.length) return;
  var sz = Math.max(1, L.sizePx), le = new ActionDescriptor(), any = false;
  le.putUnitDouble(cid("Scl "), cid("#Prc"), 100);
  if (isgHas(fx, "shadow")) {
    var ds = new ActionDescriptor(); ds.putBoolean(cid("enab"), true); ds.putEnumerated(cid("Md  "), cid("BlnM"), cid("Mltp"));
    ds.putObject(cid("Clr "), cid("RGBC"), isgRgb("#000000")); ds.putUnitDouble(cid("Opct"), cid("#Prc"), 45);
    ds.putBoolean(cid("uglg"), false); ds.putUnitDouble(cid("lagl"), cid("#Ang"), 120);
    ds.putUnitDouble(cid("Dstn"), cid("#Pxl"), Math.round(sz * 0.06)); ds.putUnitDouble(cid("Ckmt"), cid("#Pxl"), 0); ds.putUnitDouble(cid("blur"), cid("#Pxl"), Math.round(sz * 0.12));
    le.putObject(cid("DrSh"), cid("DrSh"), ds); any = true;
  }
  if (isgHas(fx, "glow")) {
    var og = new ActionDescriptor(); og.putBoolean(cid("enab"), true); og.putEnumerated(cid("Md  "), cid("BlnM"), cid("Scrn"));
    og.putObject(cid("Clr "), cid("RGBC"), isgRgb(L.color)); og.putUnitDouble(cid("Opct"), cid("#Prc"), 75);
    og.putEnumerated(cid("GlwT"), cid("BETE"), cid("SfBL")); og.putUnitDouble(cid("Ckmt"), cid("#Pxl"), 0); og.putUnitDouble(cid("blur"), cid("#Pxl"), Math.round(sz * 0.25));
    le.putObject(cid("OrGl"), cid("OrGl"), og); any = true;
  }
  if (isgHas(fx, "outline")) {
    var st = new ActionDescriptor(); st.putBoolean(cid("enab"), true); st.putEnumerated(cid("Styl"), cid("FStl"), cid("OutF"));
    st.putEnumerated(cid("PntT"), cid("FrFl"), cid("SClr")); st.putEnumerated(cid("Md  "), cid("BlnM"), cid("Nrml"));
    st.putUnitDouble(cid("Opct"), cid("#Prc"), 100); st.putUnitDouble(cid("Sz  "), cid("#Pxl"), Math.max(1, Math.round(sz * 0.035)));
    st.putObject(cid("Clr "), cid("RGBC"), isgRgb(L.color));
    le.putObject(cid("FrFX"), cid("FrFX"), st); any = true;
  }
  if (isgHas(fx, "gradient")) {
    var gr = new ActionDescriptor(), g = new ActionDescriptor(), cl = new ActionList(), tr = new ActionList(), cols = [L.color, "#ffffff"];
    for (var i = 0; i < 2; i++) {
      var cs = new ActionDescriptor(); cs.putObject(cid("Clr "), cid("RGBC"), isgRgb(cols[i])); cs.putEnumerated(cid("Type"), cid("Clry"), cid("UsrS"));
      cs.putInteger(cid("Lctn"), i ? 4096 : 0); cs.putInteger(cid("Mdpn"), 50); cl.putObject(cid("Clrt"), cs);
      var ts = new ActionDescriptor(); ts.putUnitDouble(cid("Opct"), cid("#Prc"), 100); ts.putInteger(cid("Lctn"), i ? 4096 : 0); ts.putInteger(cid("Mdpn"), 50); tr.putObject(cid("TrnS"), ts);
    }
    g.putString(cid("Nm  "), "ISG"); g.putEnumerated(cid("GrdF"), cid("GrdF"), cid("CstS")); g.putDouble(cid("Intr"), 4096);
    g.putList(cid("Clrs"), cl); g.putList(cid("Trns"), tr);
    gr.putBoolean(cid("enab"), true); gr.putEnumerated(cid("Md  "), cid("BlnM"), cid("Nrml")); gr.putUnitDouble(cid("Opct"), cid("#Prc"), 100);
    gr.putObject(cid("Grad"), cid("Grdn"), g); gr.putUnitDouble(cid("Angl"), cid("#Ang"), 90); gr.putEnumerated(cid("Type"), cid("GrdT"), cid("Lnr "));
    gr.putBoolean(cid("Algn"), true); gr.putUnitDouble(cid("Scl "), cid("#Prc"), 100);
    le.putObject(cid("GrFl"), cid("GrFl"), gr); any = true;
  }
  if (any) {
    try {
      var d = new ActionDescriptor(), r = new ActionReference();
      r.putProperty(cid("Prpr"), cid("Lefx")); r.putEnumerated(cid("Lyr "), cid("Ordn"), cid("Trgt")); d.putReference(cid("null"), r);
      d.putObject(cid("T   "), cid("Lefx"), le); executeAction(cid("setd"), d, DialogModes.NO);
    } catch (e) { warn.push("fx " + e.message); }
  }
  // ขอบอย่างเดียว = ตัวโปร่ง เห็นแต่เส้น (เหมือนในเว็บ)
  if (isgHas(fx, "outline") && !isgHas(fx, "gradient")) { try { lay.fillOpacity = 0; } catch (e) { } }
  if (isgHas(fx, "curve")) { try { lay.textItem.warpStyle = WarpStyle.ARC; lay.textItem.warpBend = 25; } catch (e) { warn.push("curve"); } }
  if (isgHas(fx, "flip")) { try { lay.resize(-100, 100, AnchorPosition.MIDDLECENTER); } catch (e) { warn.push("flip"); } }
}

function isgPlace(doc, file) {
  var d = new ActionDescriptor();
  d.putPath(cid("null"), new File(file));
  d.putEnumerated(cid("FTcs"), cid("QCSt"), cid("Qcsa"));
  var off = new ActionDescriptor(); off.putUnitDouble(cid("Hrzn"), cid("#Pxl"), 0); off.putUnitDouble(cid("Vrtc"), cid("#Pxl"), 0);
  d.putObject(cid("Ofst"), cid("Ofst"), off);
  executeAction(cid("Plc "), d, DialogModes.NO);
  return doc.activeLayer;
}

/** ย่อ/ขยายเลเยอร์ให้ลงกล่อง (contain = อยู่ในกล่องทั้งรูป · cover = เต็มกล่อง) แล้ววางกลางกล่อง */
function isgFit(layer, x, y, w, h, fit, flipX) {
  var b = layer.bounds, bw = px(b[2]) - px(b[0]), bh = px(b[3]) - px(b[1]);
  if (bw <= 0 || bh <= 0) return;
  var k = fit === "cover" ? Math.max(w / bw, h / bh) : Math.min(w / bw, h / bh);
  layer.resize(k * 100 * (flipX ? -1 : 1), k * 100, AnchorPosition.MIDDLECENTER);
  b = layer.bounds;
  layer.translate((x + w / 2) - (px(b[0]) + px(b[2])) / 2, (y + h / 2) - (px(b[1]) + px(b[3])) / 2);
}

function isgText(doc, L, warn) {
  var lay = doc.artLayers.add();
  lay.kind = LayerKind.TEXT;
  var t = lay.textItem, lines = String(L.text).split("\n").length;
  t.kind = TextType.PARAGRAPHTEXT;
  // ไม่มีจัดกลางแนวตั้งในกล่องข้อความ Photoshop → เลื่อนกล่องเองตามความสูงข้อความโดยประมาณ
  var blockH = lines * L.leadingPx, top = L.y;
  if (L.valign === "middle") top = L.y + (L.h - blockH) / 2;
  else if (L.valign === "bottom") top = L.y + L.h - blockH;
  // ลำดับสำคัญ: ขนาดกล่อง → ตำแหน่ง → เนื้อหา
  t.width = new UnitValue(Math.max(4, L.w), "px");
  t.height = new UnitValue(Math.max(blockH, top === L.y ? L.h : 0) + L.sizePx * 0.6, "px");
  t.position = [new UnitValue(L.x, "px"), new UnitValue(top, "px")];
  t.contents = String(L.text).replace(/\r?\n/g, "\r") || " ";
  var f = isgPickFont(L.font.family, L.font.bold, L.font.italic) || isgPickFont(L.fallback, L.font.bold, L.font.italic);
  if (f) { try { t.font = f.ps; } catch (e) { warn.push("font " + L.font.family); } if (f.fauxBold) t.fauxBold = true; if (f.fauxItalic) t.fauxItalic = true; }
  t.size = new UnitValue(Math.max(1, L.sizePx), "px");
  t.color = isgColor(L.color);
  // ⚠️ ExtendScript ประมวล ?: ซ้อนกันผิด (ได้ RIGHT แทน CENTER) → ใช้ if/else เท่านั้น
  if (L.align === "center") t.justification = Justification.CENTER;
  else if (L.align === "right") t.justification = Justification.RIGHT;
  else t.justification = Justification.LEFT;
  t.useAutoLeading = false;
  t.leading = new UnitValue(Math.max(1, L.leadingPx), "px");
  if (L.tracking) t.tracking = L.tracking;
  if (L.underline) t.underline = UnderlineType.UNDERLINELEFT;
  try { t.language = Language.ENGLISHUSA; } catch (e) { /* ตัวเลขไทย (บทเรียนรอบ 0) */ }
  return lay;
}

function isgFinish(layer, L) {
  try { layer.name = L.name; } catch (e) { }
  if (L.rot) { try { layer.rotate(L.rot, AnchorPosition.MIDDLECENTER); } catch (e) { } }
  if (L.opacity !== undefined && L.opacity < 100) layer.opacity = Math.max(0, L.opacity);
  if (L.visible === false) layer.visible = false;
}

/* ---------- ชุดสี (Creative Studio รอบ 12) ---------- */
/** ช่องสี 1 ช่องในแผง Swatches (อยู่ในเครื่อง ไม่อยู่ใน PSD) */
function isgAddSwatch(name, hex) {
  var d = new ActionDescriptor(), r = new ActionReference();
  r.putClass(cid("Clrs")); d.putReference(cid("null"), r);
  var s = new ActionDescriptor(); s.putString(cid("Nm  "), name); s.putObject(cid("Clr "), cid("RGBC"), isgRgb(hex));
  d.putObject(cid("Usng"), cid("Clrs"), s);
  executeAction(cid("Mk  "), d, DialogModes.NO);
}
/** ลบช่องสีตามชื่อ (ใช้ในเทสต์ · คืน true ถ้าลบได้) */
function isgRemoveSwatch(name) {
  try { var d = new ActionDescriptor(), r = new ActionReference(); r.putName(cid("Clrs"), name); d.putReference(cid("null"), r); executeAction(cid("Dlt "), d, DialogModes.NO); return true; } catch (e) { return false; }
}
/** Gradient Map ตัดตามชั้นที่เลือกอยู่ (stops = สีมืด → สว่าง) · ความแรง = ความทึบของชั้น */
function isgGradientMap(doc, stops, opacity) {
  var d = new ActionDescriptor(), r = new ActionReference();
  r.putClass(cid("AdjL")); d.putReference(cid("null"), r);
  var l = new ActionDescriptor(); l.putBoolean(cid("Grup"), true);
  var gm = new ActionDescriptor(), g = new ActionDescriptor();
  g.putString(cid("Nm  "), "ISG Palette"); g.putEnumerated(cid("GrdF"), cid("GrdF"), cid("CstS")); g.putDouble(cid("Intr"), 4096);
  var cl = new ActionList(), n = stops.length;
  for (var i = 0; i < n; i++) {
    var s = new ActionDescriptor();
    s.putObject(cid("Clr "), cid("RGBC"), isgRgb(stops[i])); s.putEnumerated(cid("Type"), cid("Clry"), cid("UsrS"));
    s.putInteger(cid("Lctn"), n === 1 ? 0 : Math.round(4096 * i / (n - 1))); s.putInteger(cid("Mdpn"), 50);
    cl.putObject(cid("Clrt"), s);
  }
  g.putList(cid("Clrs"), cl);
  var tl = new ActionList();
  for (var k = 0; k < 2; k++) { var t = new ActionDescriptor(); t.putUnitDouble(cid("Opct"), cid("#Prc"), 100); t.putInteger(cid("Lctn"), k * 4096); t.putInteger(cid("Mdpn"), 50); tl.putObject(cid("TrnS"), t); }
  g.putList(cid("Trns"), tl);
  gm.putObject(cid("Grad"), cid("Grdn"), g);
  l.putObject(cid("Type"), cid("GdMp"), gm);
  d.putObject(cid("Usng"), cid("AdjL"), l);
  executeAction(cid("Mk  "), d, DialogModes.NO);
  var adj = doc.activeLayer; adj.name = "ปรับโทนตามชุดสี (Gradient Map)"; adj.opacity = Math.max(1, Math.min(100, opacity));
  return adj;
}
/** P = spec.palette · imgs = ชั้นรูปที่สร้าง → { swatches, bar, toned } */
function isgPalette(doc, P, imgs, warn) {
  var out = { swatches: 0, bar: false, toned: 0 };
  if (P.tone && P.stops && P.stops.length >= 2) {
    for (var i = 0; i < imgs.length; i++) {
      try { doc.activeLayer = imgs[i]; isgGradientMap(doc, P.stops, P.tone); out.toned++; } catch (e) { warn.push("ปรับโทนรูป: " + e.message); }
    }
  }
  if (P.bar && P.swatches.length) {
    try {
      var W = px(doc.width), H = px(doc.height), sq = Math.max(24, Math.round(Math.min(W, H) * 0.045)), gap = Math.round(sq / 4), m = Math.round(sq / 2);
      var set = doc.layerSets.add(); set.name = "Palette";
      for (var j = 0; j < P.swatches.length; j++) {
        var c = P.swatches[j];
        var sh = isgShape(doc, "rect", m + j * (sq + gap), m, sq, sq, Math.round(sq / 6), c.hex);
        sh.name = c.name + " " + c.hex; sh.move(set, ElementPlacement.INSIDE);
      }
      try { set.move(doc, ElementPlacement.PLACEATBEGINNING); } catch (e2) { }
      out.bar = true;
    } catch (e) { warn.push("แถบสี: " + e.message); }
  }
  if (P.addSwatches) {
    for (var s = 0; s < P.swatches.length; s++) {
      try { isgAddSwatch(P.swatches[s].name, P.swatches[s].hex); out.swatches++; } catch (e) { warn.push("Swatches: " + e.message); break; }
    }
  }
  return out;
}

/**
 * spec = PsSpec · files = { url: localPath } (panel downloaded the images) · outPath = where to save the PSD
 * Builds a new document, saves it as PSD and leaves it open for the designer.
 */
function isgBuild(spec, files, outPath) {
  var oldRU = app.preferences.rulerUnits, oldTU = app.preferences.typeUnits, oldDlg = app.displayDialogs;
  app.preferences.rulerUnits = Units.PIXELS; app.preferences.typeUnits = TypeUnits.PIXELS; app.displayDialogs = DialogModes.NO;
  var warn = [], made = 0, doc, imgs = [], pal = null;
  try {
    doc = app.documents.add(spec.width, spec.height, 72, spec.name, NewDocumentMode.RGB, DocumentFill.TRANSPARENT);
    var bg = doc.activeLayer; bg.name = "พื้นหลัง";
    doc.selection.selectAll(); doc.selection.fill(isgColor(spec.bg.color)); doc.selection.deselect();
    if (spec.bg.url && files[spec.bg.url]) {
      try { var bgi = isgPlace(doc, files[spec.bg.url]); isgFit(bgi, 0, 0, spec.width, spec.height, spec.bg.fit, false); bgi.name = "รูปพื้นหลัง"; } catch (e) { warn.push("bg " + e.message); }
    }
    for (var i = 0; i < spec.layers.length; i++) {
      var L = spec.layers[i], lay = null;
      try {
        if (L.t === "shape") {
          lay = isgShape(doc, L.shape, L.x, L.y, L.w, L.h, L.radiusPx, L.fill || L.stroke || "#000000");
          if (L.stroke && L.strokePx > 0) isgStroke(L.strokePx, L.stroke);
          if (!L.fill) lay.fillOpacity = 0;
          isgFinish(lay, L);
        } else if (L.t === "text") {
          L.fallback = spec.fallbackFont;
          lay = isgText(doc, L, warn);
          isgTextFx(lay, L, warn);
          isgFinish(lay, L);
        } else if (L.t === "frame") {
          // ข้อ 2: กรอบตัดรูป = กล่อง (ฐาน) + ชั้น "วางรูปที่นี่" ตัดตามกล่อง → เลือกชั้นนั้นแล้ว File > Place = รูปถูกตัดตามกรอบเอง
          var set = doc.layerSets.add(); set.name = L.name;
          var base = isgShape(doc, "rect", L.x, L.y, L.w, L.h, L.radiusPx, L.fill);
          base.name = "กรอบ"; base.move(set, ElementPlacement.INSIDE);
          if (L.stroke && L.strokePx > 0) { doc.activeLayer = base; isgStroke(L.strokePx, L.stroke); }
          var hold = doc.artLayers.add(); hold.name = "วางรูปที่นี่ (เลือกชั้นนี้แล้ว File > Place)";
          hold.move(base, ElementPlacement.PLACEBEFORE); hold.grouped = true;
          var lab = isgText(doc, { text: L.label, font: { family: spec.fallbackFont, bold: false, italic: false }, fallback: spec.fallbackFont, sizePx: Math.max(14, Math.min(L.w, L.h) * 0.08), color: "#64748b", align: "center", valign: "middle", leadingPx: Math.max(18, Math.min(L.w, L.h) * 0.1), tracking: 0, underline: false, x: L.x, y: L.y, w: L.w, h: L.h }, warn);
          lab.name = "ป้าย " + L.label; lab.move(hold, ElementPlacement.PLACEBEFORE); lab.grouped = true;
          isgFinish(set, { name: L.name, rot: L.rot, opacity: L.opacity, visible: L.visible });
          lay = set;
        } else if (L.t === "image") {
          if (!files[L.url]) { warn.push("รูปโหลดไม่ได้: " + L.name); continue; }
          if (L.fit === "cover") {
            var set2 = doc.layerSets.add(); set2.name = L.name;
            var b2 = isgShape(doc, "rect", L.x, L.y, L.w, L.h, 0, "#e2e8f0"); b2.name = "กรอบรูป"; b2.move(set2, ElementPlacement.INSIDE);
            var im = isgPlace(doc, files[L.url]); isgFit(im, L.x, L.y, L.w, L.h, "cover", L.flipX); im.name = L.name;
            im.move(b2, ElementPlacement.PLACEBEFORE); im.grouped = true; imgs.push(im);
            isgFinish(set2, { name: L.name, rot: L.rot, opacity: L.opacity, visible: L.visible });
            lay = set2;
          } else {
            lay = isgPlace(doc, files[L.url]); isgFit(lay, L.x, L.y, L.w, L.h, "contain", L.flipX);
            isgFinish(lay, L); imgs.push(lay);
          }
        }
        // ทุกชิ้นขึ้นบนสุดของเอกสาร (กันชิ้นถัดไปไปอยู่ในกลุ่มกรอบ/รูปที่เพิ่งสร้าง)
        if (lay) {
          try { lay.move(doc, ElementPlacement.PLACEATBEGINNING); } catch (em) { /* อยู่บนสุดอยู่แล้ว */ }
          doc.activeLayer = lay; made++;
        }
      } catch (e) { warn.push((L.name || L.t) + ": " + e.message); }
    }
    if (spec.palette) pal = isgPalette(doc, spec.palette, imgs, warn);
    var f = new File(outPath);
    if (!f.parent.exists) f.parent.create();
    var o = new PhotoshopSaveOptions(); o.layers = true; o.embedColorProfile = true;
    doc.saveAs(f, o, false);
    return isgJson({ ok: true, layers: made, path: doc.fullName.fsName, warnings: warn, palette: pal });
  } catch (e) {
    return isgJson({ ok: false, error: String(e.message || e), line: e.line || null, layers: made, warnings: warn });
  } finally {
    app.preferences.rulerUnits = oldRU; app.preferences.typeUnits = oldTU; app.displayDialogs = oldDlg;
  }
}

/* ---------- Freepik เข้า Photoshop ตรง (Creative Studio รอบ 13) ---------- */
/** วางไฟล์เป็นเลเยอร์ในเอกสารที่เปิดอยู่ — ใหญ่เกิน 40% ของด้านสั้นย่อลง · วางกลางงาน · ตั้งชื่อเลเยอร์ */
function isgPlaceElement(file, name) {
  if (!app.documents.length) return isgJson({ ok: false, error: "ยังไม่ได้เปิดงานใน Photoshop — เปิดไฟล์งานก่อนแล้วกดวางอีกครั้ง" });
  var oldRU = app.preferences.rulerUnits, oldDlg = app.displayDialogs;
  app.preferences.rulerUnits = Units.PIXELS; app.displayDialogs = DialogModes.NO;
  try {
    var doc = app.activeDocument;
    var lay = isgPlace(doc, file);
    var W = px(doc.width), H = px(doc.height), b = lay.bounds, bw = px(b[2]) - px(b[0]), bh = px(b[3]) - px(b[1]);
    var max = Math.min(W, H) * 0.4;
    if (bw > 0 && bh > 0 && Math.max(bw, bh) > max) { var k = max / Math.max(bw, bh); lay.resize(k * 100, k * 100, AnchorPosition.MIDDLECENTER); }
    b = lay.bounds;
    lay.translate(W / 2 - (px(b[0]) + px(b[2])) / 2, H / 2 - (px(b[1]) + px(b[3])) / 2);
    try { lay.name = name; } catch (e) { }
    return isgJson({ ok: true, doc: doc.name, layer: lay.name });
  } catch (e) {
    return isgJson({ ok: false, error: String(e.message || e) });
  } finally {
    app.preferences.rulerUnits = oldRU; app.displayDialogs = oldDlg;
  }
}

/** เอกสารที่เปิดอยู่ตอนนี้ → { open, name, path, saved } */
function isgActiveInfo() {
  if (!app.documents.length) return isgJson({ open: false });
  var d = app.activeDocument, p = null;
  try { p = d.fullName.fsName; } catch (e) { p = null; }
  return isgJson({ open: true, name: d.name, path: p, saved: d.saved });
}

/** เปิดไฟล์ PSD (ถ้าเปิดอยู่แล้ว = สลับไปหน้านั้น) */
function isgOpen(path) {
  var f = new File(path);
  if (!f.exists) return isgJson({ ok: false, error: "ไม่พบไฟล์ในเครื่อง" });
  for (var i = 0; i < app.documents.length; i++) {
    try { if (app.documents[i].fullName.fsName === f.fsName) { app.activeDocument = app.documents[i]; return isgJson({ ok: true }); } } catch (e) { }
  }
  app.open(f);
  return isgJson({ ok: true });
}

/** บันทึกเอกสารที่ path นี้ (ต้องเปิดอยู่) → { ok, path } */
function isgSave(path) {
  var f = new File(path);
  for (var i = 0; i < app.documents.length; i++) {
    var d = app.documents[i];
    try {
      if (d.fullName.fsName === f.fsName) {
        if (!d.saved) d.save();
        return isgJson({ ok: true, path: d.fullName.fsName });
      }
    } catch (e) { }
  }
  return isgJson({ ok: true, path: f.fsName, closed: true });
}

/** PNG ของเอกสารที่ path นี้ (ทั้งภาพ รวมทุกชั้น) → outPng */
function isgExportPng(path, outPng) {
  var f = new File(path), d = null, opened = false;
  for (var i = 0; i < app.documents.length; i++) { try { if (app.documents[i].fullName.fsName === f.fsName) d = app.documents[i]; } catch (e) { } }
  var keep = app.documents.length ? app.activeDocument : null;
  try {
    if (!d) { if (!f.exists) return isgJson({ ok: false, error: "ไม่พบไฟล์ PSD ในเครื่อง" }); d = app.open(f); opened = true; }
    var o = new PNGSaveOptions(); o.compression = 6; o.interlaced = false;
    d.saveAs(new File(outPng), o, true, Extension.LOWERCASE);
    return isgJson({ ok: true, path: outPng });
  } catch (e) {
    return isgJson({ ok: false, error: String(e.message || e) });
  } finally {
    if (opened && d) d.close(SaveOptions.DONOTSAVECHANGES);
    if (keep) { try { app.activeDocument = keep; } catch (e) { } }
  }
}

/* ---------- เทมเพลต Photoshop: โยนรูปลงแบบ (คลังเทมเพลต Creative Studio · 2027-01-01) ----------
   TP = ตัวเดียวกับสคริปต์ "ISG-โยนรูป.jsx" (ต้นฉบับ photoshop-templates/src/throw.jsx) — แก้ที่ต้นฉบับแล้วก๊อปมา */
var TP=(function(){
 function c(s){return charIDToTypeID(s)} function s(x){return stringIDToTypeID(x)}
 function px(u){return typeof u==="number"?u:u.as("px")}
 function B(l){var b=l.bounds;return [px(b[0]),px(b[1]),px(b[2]),px(b[3])]}
 function col(h){var k=new SolidColor();k.rgb.hexValue=h.replace("#","");return k}
 function rgb(h){var k=col(h).rgb,d=new ActionDescriptor();d.putDouble(c("Rd  "),k.red);d.putDouble(c("Grn "),k.green);d.putDouble(c("Bl  "),k.blue);return d}
 function walk(o,f){for(var i=0;i<o.layers.length;i++){var l=o.layers[i];if(l.typename==="LayerSet")walk(l,f);else f(l)}}
 function scan(doc){var r={slots:{},texts:[],main:[],ink:[],color:null,missing:[]};walk(doc,function(l){var m=/^\[รูป (\d)\]/.exec(l.name);if(m&&!r.slots[m[1]])r.slots[m[1]]=l;
  if(l.kind===LayerKind.TEXT&&/^\[ข้อความ\]/.test(l.name))r.texts.push(l);if(l.name.indexOf("{ตัดพื้น}")>=0)r.ink.push(l);if(l.name.indexOf("{สีหลัก}")>=0){r.main.push(l);if(!r.color&&l.kind===LayerKind.TEXT)try{r.color="#"+l.textItem.color.rgb.hexValue}catch(e){}}});
  function rank(l){if(/หัวเรื่อง/.test(l.name))return 0;if(/คำกลาง|สติกเกอร์/.test(l.name))return 1;return 2} var a=[[],[],[]];for(var i=0;i<r.texts.length;i++)a[rank(r.texts[i])].push(r.texts[i]);r.texts=a[0].concat(a[1],a[2]);return r}
 function fonts(r){var have={},i,o=[],seen={};for(i=0;i<app.fonts.length;i++)have[app.fonts[i].postScriptName]=1;for(i=0;i<r.texts.length;i++){var f="";try{f=r.texts[i].textItem.font}catch(e){}if(f&&!have[f]&&!seen[f]){seen[f]=1;o.push(f)}}return o}
 // รูป → เลเยอร์พิกเซลเต็มเอกสาร (ตัดขอบ) ในเอกสารแยก แล้วค่อยก๊อปเข้า
 // ห้ามกลับไปใช้ Place + resize + rasterize: Photoshop 2027 ทำรูปเสียเป็นแผ่น 1024 px (ดำ/ชมพู/เหลือง) เจอ 2027-01-01
 function putPhoto(doc,file){var W=px(doc.width),H=px(doc.height),n=app.documents.length,src=app.open(new File(file)),mine=app.documents.length>n,t=null,l;
  try{app.activeDocument=src;t=src.duplicate("slot-photo",true);if(t.mode!==DocumentMode.RGB)t.changeMode(ChangeMode.RGB);if(t.bitsPerChannel!==BitsPerChannelType.EIGHT)t.bitsPerChannel=BitsPerChannelType.EIGHT;
   try{t.convertProfile("sRGB IEC61966-2.1",Intent.RELATIVECOLORIMETRIC,true,true)}catch(x){}t.flatten();
   var w=px(t.width),h=px(t.height),k=Math.max(W/w,H/h);t.resizeImage(new UnitValue(Math.max(W,Math.round(w*k)),"px"),new UnitValue(Math.max(H,Math.round(h*k)),"px"),72,ResampleMethod.BICUBIC);t.resizeCanvas(new UnitValue(W,"px"),new UnitValue(H,"px"),AnchorPosition.MIDDLECENTER);
   l=t.activeLayer.duplicate(doc,ElementPlacement.PLACEATBEGINNING)}finally{if(t)t.close(SaveOptions.DONOTSAVECHANGES);if(mine)src.close(SaveOptions.DONOTSAVECHANGES)}
  app.activeDocument=doc;l=doc.layers[0];l.name="รูปที่โยนเข้ามา";var b=B(l);if(b[0]!==0||b[1]!==0)l.translate(-b[0],-b[1]);return l}
 // ─── ช่องไดคัต (ชื่อเลเยอร์มี "(ไดคัต เบลอ n)"): รูปพื้นใส วางเต็มความสูง ชิดล่าง + เบลอเคลื่อนไหวแนวนอน · ตัวเลขต้องตรงกับ drawCut ใน album-render.ts ───
 var MOT="เบลอเคลื่อนไหว",CUTW=0.66,CUTH=0.8,BLURW=0.13;
 function cutOf(n){var m=/\(ไดคัต เบลอ (\d+)\)/.exec(n);return m?Number(m[1]):null}
 function putCut(doc,file,zoom){var W=px(doc.width),H=px(doc.height),n=app.documents.length,src=app.open(new File(file)),mine=app.documents.length>n,t=null,l;
  try{app.activeDocument=src;t=src.duplicate("slot-cut",true);if(t.mode!==DocumentMode.RGB)t.changeMode(ChangeMode.RGB);if(t.bitsPerChannel!==BitsPerChannelType.EIGHT)t.bitsPerChannel=BitsPerChannelType.EIGHT;
   if(t.activeLayer.isBackgroundLayer)t.activeLayer.isBackgroundLayer=false;try{t.convertProfile("sRGB IEC61966-2.1",Intent.RELATIVECOLORIMETRIC,true,true)}catch(x){}try{t.trim(TrimType.TRANSPARENT)}catch(x){}
   var w=px(t.width),h=px(t.height),k=Math.min(W*CUTW/w,H*CUTH/h)*(zoom||100)/100;t.resizeImage(new UnitValue(Math.max(1,Math.round(w*k)),"px"),new UnitValue(Math.max(1,Math.round(h*k)),"px"),72,ResampleMethod.BICUBIC);
   l=t.activeLayer.duplicate(doc,ElementPlacement.PLACEATBEGINNING)}finally{if(t)t.close(SaveOptions.DONOTSAVECHANGES);if(mine)src.close(SaveOptions.DONOTSAVECHANGES)}
  app.activeDocument=doc;l=doc.layers[0];l.name="รูปที่โยนเข้ามา";var b=B(l);l.translate((W-b[0]-b[2])/2,H-b[3]);return l}
 function motion(so,a){var l=photoOf(so);if(!l)return;l.opacity=100;a=Math.max(0,Math.min(100,a))/100;if(a<0.02)return;var m=l.duplicate();m.name=MOT;m.move(l,ElementPlacement.PLACEAFTER);so.activeLayer=m;m.applyMotionBlur(0,Math.max(1,Math.min(999,Math.round(a*BLURW*px(so.width)))));l.opacity=Math.round(100-75*a)}
 // ตรวจรูปเสียเป็นแผ่น (Photoshop 2027): เทียบสัดส่วนสีของช่องรูปข้างใน กับภาพที่ไฟล์หลักเก็บไว้ · 0 = เหมือน · เกิน BADPIC = เสีย
 var BADPIC=0.05;
 function bins(d){var o=[],i,j,n=0;for(i=0;i<3;i++){var g=d.channels[i].histogram,q=[],m=0;for(j=0;j<16;j++)q.push(0);for(j=0;j<256;j++){q[j>>4]+=g[j];m+=g[j]}var v=[];for(j=0;j<16;j++)v.push((q[Math.max(0,j-1)]+2*q[j]+q[Math.min(15,j+1)])/4/Math.max(1,m));/* เกลี่ยช่องข้างเคียง: ลายหนังละเอียดที่ถูกย่อ/หมุนไม่นับเป็นรูปเสีย */o.push(v)}return o}
 function small(d){var k=480/px(d.width);d.resizeImage(new UnitValue(480,"px"),new UnitValue(Math.max(1,Math.round(px(d.height)*k)),"px"),72,ResampleMethod.NEARESTNEIGHBOR)}
 function selAlpha(d){var e=new ActionDescriptor(),r=new ActionReference(),q=new ActionReference();r.putProperty(c("Chnl"),c("fsel"));e.putReference(c("null"),r);q.putEnumerated(c("Chnl"),c("Chnl"),c("Trsp"));e.putReference(c("T   "),q);d.activeLayer=d.layers[0];executeAction(c("setd"),e,DialogModes.NO)}
 function binsOfSlot(so){var d=so.duplicate("slot-chk",true);try{small(d);if(!d.activeLayer.isBackgroundLayer)selAlpha(d);return bins(d)}finally{d.close(SaveOptions.DONOTSAVECHANGES);app.activeDocument=so}}
 function binsOfLayer(doc,layer){var d=app.documents.add(doc.width,doc.height,72,"slot-chk",NewDocumentMode.RGB,DocumentFill.TRANSPARENT);try{app.activeDocument=doc;var l=layer.duplicate(d,ElementPlacement.PLACEATBEGINNING);app.activeDocument=d;if(l.grouped)l.grouped=false;l.visible=true;l.opacity=100;l.rasterize(RasterizeType.ENTIRELAYER);d.revealAll();small(d);selAlpha(d);return bins(d)}finally{d.close(SaveOptions.DONOTSAVECHANGES);app.activeDocument=doc}}
 function diff(a,b){var w=0;for(var i=0;i<3;i++){var x=0;for(var j=0;j<16;j++)x+=Math.abs(a[i][j]-b[i][j]);w=Math.max(w,x/2)}return w}
 // ใส่รูปลง Smart Object — ทุกจุดที่ใช้รูปเดียวกันเปลี่ยนพร้อมกัน ตำแหน่ง/เกรดสี/เอฟเฟกต์อยู่ครบ
 function fill(doc,layer,file,th,cut){for(var go=0;go<3;go++){var want=fillOnce(doc,layer,go?null:file,th,cut),bad=diff(want,binsOfLayer(doc,layer));if(bad<=BADPIC)return bad}throw new Error("Photoshop แสดงรูปในช่องเพี้ยน ลองปิดเปิด Photoshop แล้วทำใหม่: "+layer.name)}
 function fillOnce(doc,layer,file,th,cut){var want,dflt=cutOf(layer.name),isCut=dflt!==null;cut=cut||{};app.activeDocument=doc;doc.activeLayer=layer;var n=app.documents.length;executeAction(s("placedLayerEditContents"),new ActionDescriptor(),DialogModes.NO);var so=app.activeDocument;
  if(app.documents.length===n||so===doc)throw new Error("เปิดช่องรูปไม่ได้: "+layer.name);
  try{var hold=null;if(file&&isCut){hold=so.artLayers.add();hold.name="_ที่วาง"}for(var i=so.layers.length-1;i>=0;i--){var nm=so.layers[i].name;if((file&&nm==="รูปที่โยนเข้ามา")||nm===MOT||nm===TONE||nm===SATN||(file&&nm===ORIG))so.layers[i].remove()}
   if(!file){var og=null;for(i=0;i<so.layers.length;i++)if(so.layers[i].name===ORIG)og=so.layers[i];if(og){var old=photoOf(so);if(old)old.remove();og.name="รูปที่โยนเข้ามา";og.visible=true}}
   if(file){if(isCut){putCut(so,file,cut.zoom);hold.remove()}else putPhoto(so,file)}if(th)tone(so,th);if(isCut)motion(so,cut.blur===undefined||cut.blur===null?dflt:cut.blur);want=binsOfSlot(so);
   so.close(SaveOptions.SAVECHANGES)}catch(e){try{so.close(SaveOptions.DONOTSAVECHANGES)}catch(x){}throw e}
  app.activeDocument=doc;return want}
 // fx = { ps, track } ฟอนต์ของธีม (ไม่มี = ฟอนต์ของแบบ) · กติกาย่อ/ขยายต้องตรงกับ drawText ใน preview-render.ts
 // ตัวจีน/ไทยในฟอนต์ที่ไม่มีตัวนั้น → ใช้ฟอนต์สำรองตัวเดียวกับเว็บ (ไม่มีในเครื่อง = ปล่อยให้ Photoshop เลือกเอง)
 function hasFont(p){for(var i=0;i<app.fonts.length;i++)if(app.fonts[i].postScriptName===p)return true;return false}
 function safeFont(t,v){var f="",p=null;try{f=t.font}catch(e){}if(/[\u3400-\u9fff]/.test(v)&&!/SerifSC|SansSC|MaShan|CJK/i.test(f))p="NotoSerifSC-SemiBold";else if(/[\u0e01-\u0e5b]/.test(v)&&!/Thai|Kanit|Prompt|Charm|Itim|Sarabun|Mitr|Trirong|Sriracha|Mali|Chonburi|Pridi|Athiti|Taviraj|Maitree|Bai|K2D|Krub|Niramit|Srisakdi|Chakra|Anuphan|Leelawadee|Tahoma/i.test(f))p="Kanit-Medium";if(p&&hasFont(p))t.font=p}
 // หัวเรื่องชิดซ้าย 2 บรรทัด: ยาวได้เท่าบรรทัดที่ยาวที่สุดของแบบ ไม่ขยาย และยึดขอบซ้าย (PvText.max ในเว็บ)
 function leftHead(l){if(!/หัวเรื่อง/.test(l.name)||!/\{(ตัดพื้น|ตัวอ่อน)\}/.test(l.name))return false;try{return l.textItem.justification!==Justification.CENTER}catch(e){return true}}
 function setText(l,str,fx,max){var t=l.textItem,v=str===undefined?t.contents:str.replace(/\r\n|\n/g,"\r"),same=t.contents===v;if(same&&!fx)return;var a=B(l);
  if(fx){if(fx.ps){t.font=fx.ps;try{t.fauxItalic=false;t.fauxBold=false}catch(x){}}if(fx.track){var tk=0;try{tk=t.tracking}catch(x){}t.tracking=tk+fx.track}}if(!same){t.contents=v;safeFont(t,v)}
  var b=B(l),w=a[2]-a[0],nw=b[2]-b[0],h=a[3]-a[1],nh=b[3]-b[1];
  if(max&&nw>0){var kk=Math.min(max/nw,1);if(kk<1)l.resize(kk*100,kk*100,AnchorPosition.MIDDLECENTER);b=B(l);l.translate(a[0]-b[0],/บน/.test(l.name)?a[3]-b[3]:a[1]-b[1])}
  else if(/หัวเรื่อง|สติกเกอร์/.test(l.name)&&nw>0){var k=Math.min(w/nw,1.35);if(k<1||/หัวเรื่อง/.test(l.name))l.resize(k*100,k*100,AnchorPosition.MIDDLECENTER);b=B(l);l.translate((a[0]+a[2]-b[0]-b[2])/2,/บน/.test(l.name)?a[3]-b[3]:a[1]-b[1])}
  else if(fx&&same){var long0=/แนวตั้ง/.test(l.name)?h:w,long1=/แนวตั้ง/.test(l.name)?nh:nw;if(long1>long0*1.12){var q=long0*1.12/long1,an=AnchorPosition.MIDDLECENTER;if(!/แนวตั้ง/.test(l.name))try{if(t.justification===Justification.LEFT)an=AnchorPosition.MIDDLELEFT;else if(t.justification===Justification.RIGHT)an=AnchorPosition.MIDDLERIGHT}catch(x){}l.resize(q*100,q*100,an)}}}
 // ─── ธีมประจำ (lib/studio-themes.ts: fontRole · colorRole · toneCurves ต้องตรงกัน) ───
 var TONE="ธีม: โทนแสง",SATN="ธีม: ความสดสี",ORIG="รูปต้นฉบับ (ก่อนใส่โทนธีม)";
 function photoOf(so){for(var i=0;i<so.layers.length;i++)if(so.layers[i].name==="รูปที่โยนเข้ามา"||so.layers[i].name==="ภาพตัวอย่าง")return so.layers[i];return null}
 function fontRole(n,f){if(/เมนู|ตัวเส้น|จีน/.test(n))return null;return /คำกลาง|ลายมือ/.test(n)||/script|yellowtail|vibes|caveat|pacifico|allura|sacramento|brush|hand/i.test(f)?"script":"head"}
 function colorRole(n){if(/คำกลาง/.test(n))return "mid";if(n.indexOf("{สีหลัก}")<0)return null;return /^\[ข้อความ\]/.test(n)&&!/หัวเรื่อง/.test(n)?"second":"main"}
 function styleWeight(n){n=n.toLowerCase().replace(/[ -]/g,"");if(/thin|hairline/.test(n))return 100;if(/extralight|ultralight/.test(n))return 200;if(/light/.test(n))return 300;if(/medium/.test(n))return 500;if(/semibold|demibold/.test(n))return 600;if(/extrabold|ultrabold/.test(n))return 800;if(/bold/.test(n))return 700;if(/black|heavy/.test(n))return 900;return 400}
 function findFont(f){function z(x){return String(x).toLowerCase().replace(/[ _-]/g,"")}var want=z(f.family),best=null,bd=999;for(var i=0;i<app.fonts.length;i++){var x=app.fonts[i];if(z(x.family)!==want&&z(x.postScriptName)!==want)continue;if(/italic|oblique/i.test(x.style))continue;var d=Math.abs(styleWeight(x.style)-(f.weight||400));if(d<bd){bd=d;best=x.postScriptName}}return bd<=200?best:null}
 function adj(so,kind,body,name){if(!$.global.ISG_LIVE_TONE){executeAction(c(kind),body,DialogModes.NO);return}so.activeLayer=so.layers[0];var d=new ActionDescriptor(),r=new ActionReference(),u=new ActionDescriptor();r.putClass(c("AdjL"));d.putReference(c("null"),r);u.putObject(c("Type"),c(kind),body);d.putObject(c("Usng"),c("AdjL"),u);executeAction(c("Mk  "),d,DialogModes.NO);so.activeLayer.name=name}
 // ชั้นปรับแสงอยู่ในช่องรูป เหนือรูป → สีตัวหนังสือไม่เพี้ยน และดับเบิลคลิกแก้ต่อได้
 function tone(so,th){if(!$.global.ISG_LIVE_TONE){var ph=photoOf(so);if(!ph)return;var bk=ph.duplicate();bk.name=ORIG;bk.move(ph,ElementPlacement.PLACEAFTER);bk.visible=false;ph.visible=true;so.activeLayer=ph}var P=toneParts(th);for(var i=0;i<P.length;i++)adj(so,P[i].kind,P[i].body,P[i].name)}
 // ค่าของชั้นปรับ: โทนจากคลัง (Channel Mixer + Curves = bakeLut/lutCurves ใน lib/photo-lut.ts) แล้วปรับเอง (Curves + Hue/Saturation) ใช้ทั้งในช่องรูป และทั้งภาพใน isgTone ของ host.jsx
 function curveBody(cv){var i,k,flat=true,ch=[["Rd  ",cv.r],["Grn ",cv.g],["Bl  ",cv.b]],L=new ActionList(),d=new ActionDescriptor();
  for(k=0;k<3;k++){var a=new ActionDescriptor(),r=new ActionReference(),P=new ActionList();r.putEnumerated(c("Chnl"),c("Chnl"),c(ch[k][0]));a.putReference(c("Chnl"),r);for(i=0;i<ch[k][1].length;i++){var p=new ActionDescriptor(),v=ch[k][1][i];if(v[0]!==v[1])flat=false;p.putDouble(c("Hrzn"),v[0]);p.putDouble(c("Vrtc"),v[1]);P.putObject(c("Pnt "),p)}a.putList(c("Crv "),P);L.putObject(c("CrvA"),a)}
  if(flat)return null;d.putEnumerated(s("presetKind"),s("presetKindType"),s("presetKindCustom"));d.putList(c("Adjs"),L);return d}
 function mixBody(m){var i,k,flat=true,d=new ActionDescriptor(),n=["Rd  ","Grn ","Bl  "];d.putEnumerated(s("presetKind"),s("presetKindType"),s("presetKindCustom"));
  for(k=0;k<3;k++){var x=new ActionDescriptor();for(i=0;i<4;i++){var v=Math.round(m[k*4+i]*100);if(v!==(i===k?100:0))flat=false;x.putUnitDouble(c(i<3?n[i]:"Cnst"),c("#Prc"),v)}d.putObject(c(n[k]),c("ChMx"),x)}return flat?null:d}
 function toneParts(th){var out=[],b;
  if(th.lut){b=mixBody(th.lut.m);if(b)out.push({kind:"ChnM",body:b,name:"ธีม: ผสมสี"});b=curveBody(th.lut.curves);if(b)out.push({kind:"Crvs",body:b,name:"ธีม: โทนสี"})}
  b=curveBody(th.curves);if(b)out.push({kind:"Crvs",body:b,name:TONE});
  if(th.sat){var n=th.sat<0?th.sat*1.8:(1-1/(1+th.sat/50*0.8))*100,h=new ActionDescriptor(),hl=new ActionList(),e=new ActionDescriptor();h.putBoolean(c("Clrz"),false);e.putInteger(c("H   "),0);e.putInteger(c("Strt"),Math.round(n));e.putInteger(c("Lght"),0);hl.putObject(c("Hst2"),e);h.putList(c("Adjs"),hl);out.push({kind:"HStr",body:h,name:SATN})}return out}
 // ต้องตรงกับ sceneInk ใน lib/studio-themes.ts
 function inkOf(h){var k=col(h).rgb;return 0.299*k.red+0.587*k.green+0.114*k.blue>140?"#8e1016":"#f7ddb0"}
 function setColor(doc,ls,h){for(var i=0;i<ls.length;i++){var l=ls[i];if(l.kind===LayerKind.TEXT){l.textItem.color=col(h);continue}doc.activeLayer=l;var r=new ActionReference(),d=new ActionDescriptor(),t=new ActionDescriptor();
   if(l.kind===LayerKind.SOLIDFILL){r.putEnumerated(s("contentLayer"),c("Ordn"),c("Trgt"));d.putReference(c("null"),r);t.putObject(c("Clr "),c("RGBC"),rgb(h));d.putObject(c("T   "),s("solidColorLayer"),t)}
   else{r.putProperty(c("Prpr"),c("Lefx"));r.putEnumerated(c("Lyr "),c("Ordn"),c("Trgt"));d.putReference(c("null"),r);t.putUnitDouble(c("Scl "),c("#Prc"),100);var f=new ActionDescriptor();f.putBoolean(c("enab"),true);f.putEnumerated(c("Md  "),c("BlnM"),c("Nrml"));f.putUnitDouble(c("Opct"),c("#Prc"),100);f.putObject(c("Clr "),c("RGBC"),rgb(h));t.putObject(c("SoFi"),c("SoFi"),f);d.putObject(c("T   "),c("Lefx"),t)}
   executeAction(c("setd"),d,DialogModes.NO)}}
 function jpg(doc,f){var o=new JPEGSaveOptions();o.quality=11;doc.saveAs(new File(f),o,true,Extension.LOWERCASE)}
 function build(doc,r){var w=new Window("dialog","ISG โยนรูป"),files={},k;w.alignChildren="fill";
  var miss=fonts(r);if(miss.length){var m=w.add("statictext",undefined,"เครื่องนี้ไม่มีฟอนต์: "+miss.join(", ")+" (ตัวหนังสือจะหน้าตาเปลี่ยน)",{multiline:true});m.preferredSize=[520,36]}
  var p=w.add("panel",undefined,"1. เลือกรูป");p.alignChildren="left";for(k in r.slots)(function(n){var g=p.add("group"),b=g.add("button",undefined,"รูป "+n+"…"),t=g.add("statictext",undefined,"ยังไม่เลือก (ใช้รูปเดิม)");t.preferredSize.width=380;b.onClick=function(){var f=File.openDialog("เลือกรูป "+n,"รูป:*.jpg;*.jpeg;*.png;*.psd;*.tif;*.tiff;*.webp");if(f){files[n]=f;t.text=decodeURI(f.name)}}})(k);
  var q=w.add("panel",undefined,"2. แก้คำ (ไม่แก้ก็ได้)"),ed=[];q.alignChildren="left";var cols=q.add("group"),L=[cols.add("group"),cols.add("group")];cols.alignChildren=["left","top"];L[0].orientation=L[1].orientation="column";
  for(var i=0;i<r.texts.length;i++){var g=L[i<Math.ceil(r.texts.length/2)?0:1].add("group"),n=r.texts[i].name.replace("[ข้อความ] ","").replace(/ \{(สีหลัก|ตัดพื้น|ตัวอ่อน)\}/g,"");var s1=g.add("statictext",undefined,n);s1.preferredSize.width=150;var e=g.add("edittext",undefined,r.texts[i].textItem.contents.replace(/\r/g," / "));e.preferredSize.width=170;ed.push(e)}
  var z=w.add("panel",undefined,"3. สีหลัก (รหัสสี)");z.orientation="row";var hx=z.add("edittext",undefined,r.color||"#4a12ff");hx.preferredSize.width=100;z.add("statictext",undefined,"เช่น #4a12ff ม่วง · #1e6fe0 ฟ้า · #c8102e แดง");
  var ck=w.add("checkbox",undefined,"บันทึก JPG ให้เลยหลังใส่รูป");ck.value=true;var a=w.add("group");a.alignment="right";a.add("button",undefined,"ยกเลิก",{name:"cancel"});a.add("button",undefined,"ใส่ลงแบบ",{name:"ok"});
  return {win:w,read:function(){var t=[];for(var i=0;i<ed.length;i++)t.push(ed[i].text.replace(/ ?\/ ?/g,"\r"));return {files:files,texts:t,color:hx.text,jpg:ck.value}}}}
 // ฟอนต์/ระยะตัวอักษรที่ตั้งเองต่อคำ (ชนะฟอนต์ของธีม) · ต้องใส่พร้อมคำ เพราะกติกาย่อ/ขยายดูความกว้างหลังเปลี่ยนฟอนต์
 function ownFx(n,lk,f,no){var x=lk&&lk.hasOwnProperty(n)?lk[n]:null;if(!x||(!x.font&&x.track===undefined))return f;var o={ps:f?f.ps:null,track:x.track===undefined?(f?f.track:0):x.track*10};if(x.font){var ps=findFont(x.font);if(ps)o.ps=ps;else no.push("เครื่องนี้ไม่มีฟอนต์ "+x.font.family+" (ใช้ฟอนต์เดิมแทน)")}return o}
 function apply(doc,r,v){var k,i,th=v.theme||null,fx={},no=[],l,role,isHex=/^#?[0-9a-f]{6}$/i;
  if(th)for(k in {head:1,script:1}){var ps=findFont(th[k]);if(ps)fx[k]={ps:ps,track:k==="head"?(th.spacing||0)*10:0};else no.push("เครื่องนี้ไม่มีฟอนต์ของธีม: "+th[k].family+" (ใช้ฟอนต์ของแบบแทน)")}
  var mx=0;for(i=0;i<r.texts.length;i++)if(leftHead(r.texts[i])){var hb=B(r.texts[i]);mx=Math.max(mx,hb[2]-hb[0])}
  for(i=0;i<r.texts.length;i++){l=r.texts[i];var of="";try{of=l.textItem.font}catch(e){}role=th?fontRole(l.name,of):null;setText(l,v.texts?v.texts[i]:undefined,ownFx(l.name,v.look,role?fx[role]:null,no),mx&&leftHead(l)?mx:0)}
  if(th){var g={second:[],mid:[],main:[]},all=r.main.slice(0);for(i=0;i<r.texts.length;i++)if(colorRole(r.texts[i].name)==="mid")all.push(r.texts[i]);for(i=0;i<all.length;i++){role=colorRole(all[i].name);if(role)g[role].push(all[i])}
   setColor(doc,g.main,isHex.test(v.color||"")?v.color:th.colors.main);setColor(doc,g.second,th.colors.second);setColor(doc,g.mid,th.colors.mid);if(r.ink.length)setColor(doc,r.ink,inkOf(isHex.test(v.color||"")?v.color:th.colors.main))}
  else if(v.color&&isHex.test(v.color)&&(!r.color||v.color.replace("#","").toLowerCase()!==r.color.replace("#","").toLowerCase())){setColor(doc,r.main,v.color);if(r.ink.length)setColor(doc,r.ink,inkOf(v.color))}
  var pt=v.photoTone||th; /* โทนเฉพาะรูป ใช้แทนโทนของธีม */
  for(k in r.slots)if((v.files&&v.files[k])||pt)fill(doc,r.slots[k],v.files?v.files[k]:null,pt,v.cuts?v.cuts[k]:null);
  return no}
 // ใส่ตามชื่อเลเยอร์ (แผง ISG Studio / คิวจากเว็บ): words = { "<ชื่อเลเยอร์>": "คำ" }
 function applyNamed(doc,r,v){var i,k,w=[],no=[];for(i=0;i<r.texts.length;i++){w.push(undefined);if(v.words&&v.words.hasOwnProperty(r.texts[i].name))w[i]=v.words[r.texts[i].name]}
  for(k in v.files)if(!r.slots[k])no.push("ไม่มีช่องรูป "+k);return no.concat(apply(doc,r,{texts:w,color:v.color,files:v.files,theme:v.theme,cuts:v.cuts,look:v.look,photoTone:v.photoTone||null}))}
 return {toneParts:toneParts,putCut:putCut,motion:motion,check:function(doc,layer){app.activeDocument=doc;doc.activeLayer=layer;executeAction(s("placedLayerEditContents"),new ActionDescriptor(),DialogModes.NO);var so=app.activeDocument,w;try{w=binsOfSlot(so)}finally{so.close(SaveOptions.DONOTSAVECHANGES);app.activeDocument=doc}return diff(w,binsOfLayer(doc,layer))},putPhoto:putPhoto,applyNamed:applyNamed,scan:scan,fonts:fonts,fill:fill,build:build,apply:apply,jpg:jpg}})();
/** ตัวหนังสือแต่ง (PNG พื้นใสจากเว็บ) แทนหัวเรื่อง: วางเหนือหัวเรื่องบนสุด (หรือหน้าสุด) ตามสัดส่วนที่เว็บคำนวณ แล้วซ่อนคำเดิมไว้ (ไม่ลบ)
    l = { path, name, rect: {x,y,w,h} 0–1 ของแผ่น, front, hide: [ชื่อเลเยอร์] } · คืนข้อความเตือน หรือ null */
/** ขอบรอบเลเยอร์ (ใช้กับตัวหนังสือแต่งที่จมกับพื้น) — เป็นสไตล์เลเยอร์ ปรับหรือปิดทีหลังได้ */
function isgEdge(doc, layer, size, hex) {
  doc.activeLayer = layer;
  var d = new ActionDescriptor(), r = new ActionReference(), fx = new ActionDescriptor(), s = new ActionDescriptor(), c = new ActionDescriptor();
  r.putProperty(cid("Prpr"), cid("Lefx")); r.putEnumerated(cid("Lyr "), cid("Ordn"), cid("Trgt")); d.putReference(cid("null"), r);
  fx.putUnitDouble(cid("Scl "), cid("#Prc"), 100);
  s.putBoolean(cid("enab"), true); s.putEnumerated(cid("Styl"), cid("FStl"), cid("OutF")); s.putEnumerated(cid("PntT"), cid("FrFl"), cid("SClr")); s.putEnumerated(cid("Md  "), cid("BlnM"), cid("Nrml"));
  s.putUnitDouble(cid("Opct"), cid("#Prc"), 100); s.putUnitDouble(cid("Sz  "), cid("#Pxl"), Math.max(1, Math.round(size)));
  c.putDouble(cid("Rd  "), parseInt(hex.substr(1, 2), 16)); c.putDouble(cid("Grn "), parseInt(hex.substr(3, 2), 16)); c.putDouble(cid("Bl  "), parseInt(hex.substr(5, 2), 16));
  s.putObject(cid("Clr "), cid("RGBC"), c); fx.putObject(cid("FrFX"), cid("FrFX"), s); d.putObject(cid("T   "), cid("Lefx"), fx);
  executeAction(cid("setd"), d, DialogModes.NO);
}
function isgLettering(doc, texts, l) {
  var i, k, top = null, hide = [];
  for (i = 0; i < texts.length; i++) for (k = 0; k < l.hide.length; k++) if (texts[i].name === l.hide[k]) { hide.push(texts[i]); if (!top && /หัวเรื่อง/.test(texts[i].name)) top = texts[i]; }
  if (!top) return "แบบนี้ไม่มีหัวเรื่องให้แทน";
  doc.activeLayer = top;
  var art = isgPlace(doc, l.path), W = px(doc.width), H = px(doc.height), r = l.rect;
  if (art.grouped) art.grouped = false;
  if (l.front) art.move(doc, ElementPlacement.PLACEATBEGINNING); else art.move(top, ElementPlacement.PLACEBEFORE);
  isgFit(art, r.x * W, r.y * H, r.w * W, r.h * H, "contain", false);
  art.name = "ตัวหนังสือแต่ง · " + l.name;
  if (l.edge) isgEdge(doc, art, l.edge.size * Math.min(W, H), l.edge.color);
  for (i = 0; i < hide.length; i++) hide[i].visible = false;
  return null;
}
/** หน้าตาคำที่ตั้งบนเว็บ (ขนาด หนา เอียง สี ขอบ เงา ตำแหน่ง หมุน) — กติกาเดียวกับ drawText ใน preview-render.ts
    ฟอนต์และระยะตัวอักษรใส่ไปแล้วใน TP.applyNamed · was = กรอบเดิมของแบบก่อนเปลี่ยนคำ (เรียงตรงกับ texts) */
function isgLook(doc, texts, was, look) {
  var W = px(doc.width), H = px(doc.height), warn = [];
  for (var i = 0; i < texts.length; i++) {
    var l = texts[i], k = look.hasOwnProperty(l.name) ? look[l.name] : null, vis = l.visible;
    if (!k) continue;
    if (k.hide) { l.visible = false; continue; } /* ลบคำนี้บนเว็บ = ปิดตาเลเยอร์ เปิดกลับใน Photoshop ได้ */
    try {
      doc.activeLayer = l; /* เลือกเลเยอร์ที่ซ่อนอยู่ = Photoshop เปิดตาให้เอง จึงคืนค่าตอนจบ */
      var t = l.textItem, a = was[i], just = Justification.LEFT, b;
      try { just = t.justification; } catch (e0) { }
      if (k.color) t.color = isgColor(k.color);
      if (k.bold !== undefined) t.fauxBold = k.bold;
      if (k.italic !== undefined) t.fauxItalic = k.italic;
      if (k.underline !== undefined) t.underline = k.underline ? UnderlineType.UNDERLINELEFT : UnderlineType.UNDERLINEOFF;
      if (k.leading !== undefined && k.leading !== 100) {
        var auto = true, base = 0;
        try { auto = t.useAutoLeading; } catch (e1) { }
        base = auto ? px(t.size) * 1.2 : px(t.leading);
        t.useAutoLeading = false; t.leading = new UnitValue(base * k.leading / 100, "px");
      }
      if (k.align) {
        just = k.align === "center" ? Justification.CENTER : (k.align === "right" ? Justification.RIGHT : Justification.LEFT);
        t.justification = just; b = isgBox(l);
        l.translate(k.align === "left" ? a[0] - b[0] : (k.align === "right" ? a[2] - b[2] : (a[0] + a[2] - b[0] - b[2]) / 2), 0);
      }
      if (k.size && k.size !== 100) l.resize(k.size, k.size, just === Justification.CENTER ? AnchorPosition.MIDDLECENTER : (just === Justification.RIGHT ? AnchorPosition.MIDDLERIGHT : AnchorPosition.MIDDLELEFT));
      if (k.x || k.y) l.translate((k.x || 0) * W, (k.y || 0) * H);
      if (k.rot) l.rotate(k.rot, AnchorPosition.MIDDLECENTER);
      if (k.opacity !== undefined && k.opacity < 100) l.opacity = l.opacity * k.opacity / 100;
      isgLookFx(l, k, W);
    } catch (e) { warn.push("ตั้งหน้าตา " + l.name.replace("[ข้อความ] ", "") + " ไม่ครบ: " + e.message); }
    l.visible = vis;
  }
  return warn;
}
function isgBox(l) { var b = l.bounds; return [px(b[0]), px(b[1]), px(b[2]), px(b[3])]; }
/** ขอบ + เงาของคำ: ต่อจากสไตล์เดิมของเลเยอร์ (ตั้งใหม่ทั้งก้อนแล้วสไตล์เดิมหาย) · คำแบบเส้นโปร่งเปลี่ยนสีที่เส้น */
function isgLookFx(l, k, W) {
  var hollow = l.fillOpacity < 5, edge = k.stroke !== undefined || k.strokeColor || (hollow && k.color), sh = k.shadow !== undefined;
  if (!edge && !sh) return;
  var g = new ActionReference(); g.putProperty(cid("Prpr"), cid("Lefx")); g.putEnumerated(cid("Lyr "), cid("Ordn"), cid("Trgt"));
  var got = executeActionGet(g), fx = got.hasKey(cid("Lefx")) ? got.getObjectValue(cid("Lefx")) : null, had = !!fx, s;
  if (!fx) { fx = new ActionDescriptor(); fx.putUnitDouble(cid("Scl "), cid("#Prc"), 100); }
  if (edge) {
    var old = fx.hasKey(cid("FrFX")) ? fx.getObjectValue(cid("FrFX")) : null;
    if (fx.hasKey(sid("frameFXMulti"))) fx.erase(sid("frameFXMulti"));
    s = old || new ActionDescriptor();
    s.putBoolean(cid("enab"), k.stroke === undefined ? true : k.stroke > 0);
    if (!old) { s.putEnumerated(cid("Styl"), cid("FStl"), cid("OutF")); s.putEnumerated(cid("PntT"), cid("FrFl"), cid("SClr")); s.putEnumerated(cid("Md  "), cid("BlnM"), cid("Nrml")); s.putUnitDouble(cid("Opct"), cid("#Prc"), 100); }
    if (k.stroke !== undefined || !old) s.putUnitDouble(cid("Sz  "), cid("#Pxl"), Math.max(1, Math.round((k.stroke || 0) / 1000 * W)));
    var c = k.strokeColor || (hollow && k.color) || (old ? null : "#ffffff");
    if (c) s.putObject(cid("Clr "), cid("RGBC"), isgRgb(c));
    if (old || k.stroke > 0) fx.putObject(cid("FrFX"), cid("FrFX"), s);
  }
  if (sh) {
    if (fx.hasKey(sid("dropShadowMulti"))) fx.erase(sid("dropShadowMulti"));
    s = new ActionDescriptor(); s.putBoolean(cid("enab"), k.shadow > 0); s.putEnumerated(cid("Md  "), cid("BlnM"), cid("Mltp"));
    s.putObject(cid("Clr "), cid("RGBC"), isgRgb("#000000")); s.putUnitDouble(cid("Opct"), cid("#Prc"), 50);
    s.putBoolean(cid("uglg"), false); s.putUnitDouble(cid("lagl"), cid("#Ang"), 90);
    s.putUnitDouble(cid("Dstn"), cid("#Pxl"), Math.round(k.shadow * 0.5 * W / 720)); s.putUnitDouble(cid("Ckmt"), cid("#Pxl"), 0); s.putUnitDouble(cid("blur"), cid("#Pxl"), Math.round(k.shadow * 1.4 * W / 720));
    if (k.shadow > 0 || fx.hasKey(cid("DrSh"))) fx.putObject(cid("DrSh"), cid("DrSh"), s);
  }
  if (!had && !(k.stroke > 0) && !(k.shadow > 0) && !hollow) return;
  var d = new ActionDescriptor(), r = new ActionReference(); r.putProperty(cid("Prpr"), cid("Lefx")); r.putEnumerated(cid("Lyr "), cid("Ordn"), cid("Trgt")); d.putReference(cid("null"), r);
  d.putObject(cid("T   "), cid("Lefx"), fx); executeAction(cid("setd"), d, DialogModes.NO);
}
/** โทนของทั้งภาพ: ชั้นปรับ Curves + Hue/Saturation บนสุด (ใต้ "ต้นแบบ…" · ชิ้นส่วนที่อยู่หน้าสุดวางทับทีหลังจึงไม่ถูกย้อม เหมือนบนเว็บ) */
function isgTone(doc, tone) {
  var parts = TP.toneParts(tone), ref = null, start = null, i;
  for (i = 0; i < doc.layers.length; i++) { if (!ref && /^ต้นแบบ/.test(doc.layers[i].name)) ref = doc.layers[i]; else if (!start && doc.layers[i].visible) start = doc.layers[i]; }
  for (i = 0; i < parts.length; i++) {
    doc.activeLayer = start;
    var d = new ActionDescriptor(), r = new ActionReference(), u = new ActionDescriptor(); r.putClass(cid("AdjL")); d.putReference(cid("null"), r);
    u.putObject(cid("Type"), cid(parts[i].kind), parts[i].body); d.putObject(cid("Usng"), cid("AdjL"), u); executeAction(cid("Mk  "), d, DialogModes.NO);
    var l = doc.activeLayer; if (l.grouped) l.grouped = false;
    l.name = parts[i].name.replace("ธีม: ", "ทั้งภาพ: "); start = l;
  }
}
/** 🧩 ชิ้นตกแต่งของแบบ (เขา แท่น ดอกไม้ …) ที่ย้าย/ย่อขยาย/ซ่อน/สลับหน้าหลัง/ทำสำเนา บนเว็บ
    p = { defs: [{ id, th, slots, layers: [ชื่อเลเยอร์], anchor: [x, y] }], looks: { "<id>" | "<id>~2": { x, y, size, hide, z, copy } } } · กติกาเดียวกับ arrange ใน lib/studio-tpl-pieces.ts */
function isgPieces(doc, p) {
  var W = px(doc.width), H = px(doc.height), warn = [], all = [], sets = {}, i, j, k, id, defs = p.defs || [], looks = p.looks || {};
  function walk(set) { for (var q = 0; q < set.layers.length; q++) { var l = set.layers[q]; if (l.typename === "LayerSet") walk(l); else all.push({ l: l, name: l.name, clip: l.grouped, vis: l.visible, set: set }); } }
  walk(doc); /* บน → ล่าง */
  function has(list, v) { for (var q = 0; list && q < list.length; q++) if (list[q] === v) return true; return false; }
  function mid(l) { var b; try { b = l.boundsNoEffects; } catch (e) { b = l.bounds; } return [(px(b[0]) + px(b[2])) / 2, (px(b[1]) + px(b[3])) / 2]; }
  function shift(l, d, k0, size) {
    var s = size && k0.size ? k0.size / 100 : 1, x = (k0.x || 0) * W, y = (k0.y || 0) * H;
    if (s !== 1) {
      var a = mid(l), ax = d.anchor[0] * W, ay = d.anchor[1] * H, b;
      l.resize(s * 100, s * 100, AnchorPosition.MIDDLECENTER); b = mid(l);
      x += ax + (a[0] - ax) * s - b[0]; y += ay + (a[1] - ay) * s - b[1];
    }
    if (x || y) l.translate(x, y);
  }
  function fix(rows) { for (var q = 0; q < rows.length; q++) { try { if (rows[q].l.grouped !== rows[q].clip) rows[q].l.grouped = rows[q].clip; } catch (e) { } } }
  for (i = 0; i < defs.length; i++) { sets[defs[i].id] = []; for (j = 0; j < all.length; j++) if (has(defs[i].layers, all[j].name)) { all[j].piece = defs[i].id; sets[defs[i].id].push(all[j]); } }
  /* ที่ปัก: หลังสุด = ใต้ชิ้นล่างสุดของแบบ · หน้าสุด = เหนือรูปช่องบนสุด (รวมชั้นที่หนีบอยู่บนรูป) ใต้คำ — หาก่อนขยับอะไร */
  var low = null, top = null, back = null, front = null, needB = false, needF = false;
  for (id in looks) if (looks.hasOwnProperty(id) && !looks[id].hide) { if (looks[id].z === 1) needF = true; if (looks[id].z === -1) needB = true; }
  for (i = 0; i < all.length; i++) { if (all[i].piece) low = all[i]; k = all[i].piece ? looks[all[i].piece] : null; if (!top && /^\[รูป \d\]/.test(all[i].name) && all[i].vis && !(k && (k.hide || k.z))) { top = i; while (top > 0 && all[top - 1].clip && all[top - 1].set === all[i].set) top--; top = all[top]; } }
  function peg(name, ref, where) { var m = doc.artLayers.add(); m.name = name; m.move(ref, where); if (m.grouped) m.grouped = false; return m; }
  try {
    if (needB && low) back = peg("_ชิ้นหลัง", low.l, ElementPlacement.PLACEAFTER);
    if (needF && (top || all.length)) front = top ? peg("_ชิ้นหน้า", top.l, ElementPlacement.PLACEBEFORE) : doc.artLayers.add();
    fix(all);
  } catch (e0) { warn.push("สลับหน้า-หลังชิ้นในแบบไม่ได้: " + e0.message); }
  /* ย้ายทั้งชุดไปต่อจากที่ปัก เรียงเดิม: rows บน → ล่าง */
  function stack(rows, m) { for (var q = rows.length - 1; q >= 0; q--) rows[q].l.move(m, ElementPlacement.PLACEAFTER); fix(rows); }
  for (i = 0; i < defs.length; i++) {
    var d = defs[i], rows = sets[d.id], k0 = looks[d.id] || {}, done = [];
    if (!rows.length) { for (id in looks) if (id.split("~")[0] === d.id) { warn.push("ไฟล์นี้ไม่มีชิ้น " + d.th); break; } continue; }
    try {
      var ids = []; for (id in looks) if (looks.hasOwnProperty(id) && id.indexOf("~") > 0 && id.split("~")[0] === d.id && looks[id].copy && !looks[id].hide) ids.push(id);
      ids.sort().reverse(); /* ตัวที่วางทีหลังต้องอยู่เหนือกว่า: ทำจากตัวท้ายมาตัวแรก เพราะทุกตัวแทรกเหนือต้นทางพอดี */
      for (var c0 = 0; c0 < ids.length; c0++) {
        id = ids[c0]; var dup = [], hold = peg("_สำเนา", rows[0].l, ElementPlacement.PLACEBEFORE), no = Number(id.split("~")[1]) - 1;
        for (j = 0; j < rows.length; j++) { var c = rows[j].l.duplicate(); c.move(hold, ElementPlacement.PLACEBEFORE); c.name = rows[j].name.replace(/^\[(รูป|เงา) \d\]/, "$1") + " · สำเนา " + no; dup.push({ l: c, clip: rows[j].clip, vis: rows[j].vis }); }
        hold.remove(); fix(rows); fix(dup); done.unshift({ rows: dup, k: looks[id] });
      }
      done.unshift({ rows: rows, k: k0 });
      for (j = 0; j < done.length; j++) {
        var q0 = done[j], n;
        if (q0.k.x || q0.k.y || q0.k.size) for (n = 0; n < q0.rows.length; n++) shift(q0.rows[n].l, d, q0.k, true);
        if (!q0.k.hide && q0.k.z === 1 && front) stack(q0.rows, front);
        if (!q0.k.hide && q0.k.z === -1 && back) stack(q0.rows, back);
        for (n = 0; n < q0.rows.length; n++) q0.rows[n].l.visible = q0.k.hide ? false : q0.rows[n].vis; /* ซ่อน = ปิดตา เปิดกลับใน Photoshop ได้ */
      }
      /* สินค้าที่วางบนชิ้นนี้ (และเงา) เลื่อนตาม ไม่เปลี่ยนขนาด */
      if (k0.x || k0.y) for (j = 0; j < all.length; j++) { var m0 = /^\[(?:รูป|เงา) (\d)\]/.exec(all[j].name); if (m0 && !all[j].piece && has(d.slots, m0[1])) { shift(all[j].l, d, k0, false); all[j].l.visible = all[j].vis; } }
    } catch (e) { warn.push("ปรับชิ้น " + d.th + " ไม่ครบ: " + e.message); }
  }
  try { if (back) back.remove(); } catch (e1) { }
  try { if (front) front.remove(); } catch (e2) { }
  return warn;
}
/** 💎 เพชรสี "[สี <รหัส>] …" (รูปทรงสีล้วน) → เปลี่ยนสีตามที่ตั้งบนเว็บ · colors = { รหัส: "#rrggbb" } · กติกาใน lib/studio-tpl-swatches.ts */
function isgSwatches(doc, colors) {
  var warn = [], hit = {}, id;
  function walk(set) {
    for (var q = 0; q < set.layers.length; q++) {
      var l = set.layers[q]; if (l.typename === "LayerSet") { walk(l); continue; }
      var m = /^\[สี ([\w\-]+)\]/.exec(l.name); if (!m || !colors.hasOwnProperty(m[1])) continue;
      try {
        var vis = l.visible, h = colors[m[1]], c = new ActionDescriptor(), u = new ActionDescriptor(), d = new ActionDescriptor(), r = new ActionReference();
        c.putDouble(cid("Rd  "), parseInt(h.substr(1, 2), 16)); c.putDouble(cid("Grn "), parseInt(h.substr(3, 2), 16)); c.putDouble(cid("Bl  "), parseInt(h.substr(5, 2), 16));
        u.putObject(cid("Clr "), cid("RGBC"), c); d.putObject(cid("T   "), sid("solidColorLayer"), u);
        doc.activeLayer = l; r = new ActionReference(); r.putEnumerated(sid("contentLayer"), cid("Ordn"), cid("Trgt")); d.putReference(cid("null"), r);
        executeAction(cid("setd"), d, DialogModes.NO); l.visible = vis; hit[m[1]] = true;
      } catch (e) { warn.push("เปลี่ยนสี " + l.name + " ไม่ได้"); hit[m[1]] = true; }
    }
  }
  walk(doc);
  for (id in colors) if (colors.hasOwnProperty(id) && !hit[id]) warn.push("ไฟล์นี้ไม่มีเพชรสี " + id);
  return warn;
}
/** ชิ้นส่วนที่วางบนหน้าเว็บ (เรียงหลัง → หน้า) → เลเยอร์แยกชิ้นละ 1 ขยับ/ลบต่อได้
    e = { path, name, ratio, x, y, w (จุดกลางและความกว้าง เป็นสัดส่วนของแผ่น), rot, opacity, flip, back } · back = ใต้ช่องรูปล่างสุด · กติกาเดียวกับ preview-render.ts */
function isgElements(doc, list) {
  var W = px(doc.width), H = px(doc.height), warn = [], low = null, i, prev = null;
  /* กรอบเต็มของไฟล์ที่วาง รวมขอบใส (layer.bounds ตัดขอบใสทิ้ง ขนาดจะเพี้ยน) */
  function frame(l) {
    var r = new ActionReference(); r.putIdentifier(sid("layer"), l.id);
    var t = executeActionGet(r).getObjectValue(sid("smartObjectMore")).getList(sid("transform")), p = [], q;
    for (q = 0; q < 8; q++) p.push(t.getDouble(q));
    return { cx: (p[0] + p[2] + p[4] + p[6]) / 4, cy: (p[1] + p[3] + p[5] + p[7]) / 4, w: Math.sqrt((p[2] - p[0]) * (p[2] - p[0]) + (p[3] - p[1]) * (p[3] - p[1])) };
  }
  function find(set) { for (var q = 0; q < set.layers.length; q++) { var l = set.layers[q]; if (l.typename === "LayerSet") find(l); else if (/^\[รูป \d\]/.test(l.name)) low = l; } }
  find(doc);
  /* รูปที่ตัดอยู่ในกรอบ (clipping) → วางใต้กรอบ ไม่ใช่แทรกกลาง */
  if (low && low.grouped) { var sibs = low.parent.layers, on = false; for (i = 0; i < sibs.length; i++) { if (sibs[i].id === low.id) on = true; else if (on && !sibs[i].grouped) { low = sibs[i]; break; } } }
  /* ⚠️ เลือกเลเยอร์ที่ซ่อนอยู่ = Photoshop เปิดตาให้เอง (รูปต้นแบบโผล่มาบังทั้งหน้า) → เริ่มจากเลเยอร์ที่เห็นอยู่ · รูปต้นแบบอยู่บนสุดเสมอ */
  var ref = null, start = null;
  for (i = 0; i < doc.layers.length; i++) { if (!ref && /^ต้นแบบ/.test(doc.layers[i].name)) ref = doc.layers[i]; else if (!start && doc.layers[i].visible) start = doc.layers[i]; }
  for (i = 0; i < list.length; i++) {
    var e = list[i], lay = null;
    try {
      if (start) doc.activeLayer = start;
      lay = isgPlace(doc, e.path);
      if (lay.grouped) lay.grouped = false;
      if (e.back && low) { if (prev) lay.move(prev, ElementPlacement.PLACEBEFORE); else lay.move(low, ElementPlacement.PLACEAFTER); prev = lay; }
      else if (ref) lay.move(ref, ElementPlacement.PLACEAFTER);
      else lay.move(doc, ElementPlacement.PLACEATBEGINNING);
      if (lay.grouped) lay.grouped = false;
      var k = (e.w * W * 100) / frame(lay).w, kx = k;
      if (e.flip) kx = -k;
      lay.resize(kx, k, AnchorPosition.MIDDLECENTER);
      if (e.rot) lay.rotate(e.rot, AnchorPosition.MIDDLECENTER);
      var c = frame(lay); lay.translate(e.x * W - c.cx, e.y * H - c.cy);
      if (e.opacity < 100) lay.opacity = e.opacity;
      lay.name = "ชิ้นส่วน · " + e.name;
    } catch (x) { warn.push("วาง " + e.name + " ไม่ได้"); try { if (lay) lay.remove(); } catch (y) { } if (prev === lay) prev = null; }
  }
  return warn;
}
/** เปิด PSD เทมเพลต (สำเนาในเครื่อง) → ใส่รูป/คำ/สี → บันทึกเป็นไฟล์งานใหม่ ค้างเปิดไว้ให้แก้ต่อ
    job = { words: { "<ชื่อเลเยอร์>": "คำ" }, color: "#rrggbb" | null, theme: ค่าธีมจากเว็บ | null } · files = { "1": path } */
function isgTemplate(tplPath, job, files, outPath) {
  var oldRU = app.preferences.rulerUnits, oldTU = app.preferences.typeUnits, oldDlg = app.displayDialogs, doc = null;
  app.preferences.rulerUnits = Units.PIXELS; app.preferences.typeUnits = TypeUnits.PIXELS; app.displayDialogs = DialogModes.NO;
  try {
    var f = new File(tplPath);
    if (!f.exists) return isgJson({ ok: false, error: "ไม่พบไฟล์เทมเพลตในเครื่อง" });
    doc = app.open(f);
    var o = new PhotoshopSaveOptions(); o.layers = true; o.embedColorProfile = true;
    var out = new File(outPath); if (!out.parent.exists) out.parent.create();
    doc.saveAs(out, o, false); /* แยกจากเทมเพลตก่อน กันเขียนทับไฟล์ต้นแบบ */
    var r = TP.scan(doc), n = 0, k;
    for (k in r.slots) n++;
    if (!n) throw new Error("ไฟล์นี้ไม่มีช่องรูป (เลเยอร์ชื่อ [รูป 1])");
    var look = job.look || null, was = [], i;
    for (i = 0; i < r.texts.length; i++) was.push(isgBox(r.texts[i]));
    var warn = TP.applyNamed(doc, r, { words: job.words, color: job.color, theme: job.theme || null, files: files, look: look ? look.texts : null, photoTone: look ? look.photoTone || null : null }), missing = TP.fonts(r);
    if (look) warn = warn.concat(isgLook(doc, r.texts, was, look.texts));
    if (look && look.pieces) warn = warn.concat(isgPieces(doc, look.pieces)); /* ก่อนตัวหนังสือแต่ง โทน และชิ้นส่วนที่วางเพิ่ม */
    if (look && look.swatches) warn = warn.concat(isgSwatches(doc, look.swatches));
    if (job.lettering) { var lw = isgLettering(doc, r.texts, job.lettering); if (lw) warn.push(lw); }
    if (look && look.tone) isgTone(doc, look.tone);
    if (job.elements && job.elements.length) warn = warn.concat(isgElements(doc, job.elements));
    app.activeDocument = doc; doc.save();
    return isgJson({ ok: true, path: doc.fullName.fsName, missing: missing, warnings: warn, slots: n });
  } catch (e) {
    try { if (doc) doc.close(SaveOptions.DONOTSAVECHANGES); } catch (x) { }
    return isgJson({ ok: false, error: String(e.message || e), line: e.line || null });
  } finally {
    app.preferences.rulerUnits = oldRU; app.preferences.typeUnits = oldTU; app.displayDialogs = oldDlg;
  }
}

/* ---------- อัลบั้มหลายแผ่นต่อกัน (2027-01-01) ----------
   แต่ละแผ่น = PSD ของตัวเอง → ใส่คำ/รูป/สี → ก๊อป 3 กลุ่ม (ตัวหนังสือ · คน · พื้น) มาเรียงในผืนยาวผืนเดียว
   รูปที่วางเลยขอบแผ่นจึงไปโผล่แผ่นข้าง ๆ เอง ไม่ว่าจะสลับลำดับแผ่นอย่างไร */
function isgAlbum(job, outPath) {
  var oldRU = app.preferences.rulerUnits, oldTU = app.preferences.typeUnits, oldDlg = app.displayDialogs, doc = null, pg = null, src = null;
  var GROUPS = ["ตัวหนังสือ", "คน", "พื้น"], W = job.w, H = job.h, N = job.pages.length, warn = [], missing = [], i, k, g, hold = {};
  function add(list, more) { for (var j = 0; j < more.length; j++) { var has = false; for (var m = 0; m < list.length; m++) if (list[m] === more[j]) has = true; if (!has) list.push(more[j]); } }
  function byId(id) { var d = new ActionDescriptor(), r = new ActionReference(); r.putIdentifier(cid("Lyr "), id); d.putReference(cid("null"), r); d.putBoolean(cid("MkVs"), false); executeAction(cid("slct"), d, DialogModes.NO); }
  /* ขอบของ 4 มุมไฟล์ฝัง (ไม่ขึ้นกับว่ามองเห็นแค่ไหน) ใช้เป็นหมุดจัดตำแหน่ง */
  function corner(l) { var r = new ActionReference(); r.putIdentifier(sid("layer"), l.id); var t = executeActionGet(r).getObjectValue(sid("smartObjectMore")).getList(sid("transform")); return [t.getDouble(0), t.getDouble(1)]; }
  function first(set, test) { for (var q = 0; q < set.layers.length; q++) { var l = set.layers[q], f = l.typename === "LayerSet" ? first(l, test) : test(l) ? l : null; if (f) return f; } return null; }
  function mark(set) { var so = first(set, function (l) { return l.kind === LayerKind.SMARTOBJECT; }); if (so) return corner(so); var b = first(set, function () { return true; }).bounds; return [px(b[0]), px(b[1])]; }
  try {
    app.preferences.rulerUnits = Units.PIXELS; app.preferences.typeUnits = TypeUnits.PIXELS; app.displayDialogs = DialogModes.NO;
    if (!N || W * N > 30000) return isgJson({ ok: false, error: "จำนวนแผ่นไม่ถูกต้อง" });
    doc = app.documents.add(new UnitValue(W * N, "px"), new UnitValue(H, "px"), 72, "ISG album", NewDocumentMode.RGB, DocumentFill.WHITE);
    for (g = 2; g >= 0; g--) { var set = doc.layerSets.add(); set.name = GROUPS[g]; var z = set.artLayers.add(); z.name = "_ที่วาง"; hold[GROUPS[g]] = z.id; }
    for (i = 0; i < N; i++) {
      var p = job.pages[i], f = new File(p.tpl);
      if (!f.exists) throw new Error("ไม่พบไฟล์ของแผ่น " + (i + 1));
      src = app.open(f); pg = src.duplicate("ISG page " + (i + 1), false); src.close(SaveOptions.DONOTSAVECHANGES); src = null; app.activeDocument = pg;
      var r = TP.scan(pg);
      add(warn, TP.applyNamed(pg, r, { words: p.words || {}, color: job.color, theme: job.theme || null, files: p.photos || {}, cuts: p.cuts || {} }));
      add(missing, TP.fonts(r));
      if (p.lettering) { var lw = isgLettering(pg, r.texts, p.lettering); if (lw) add(warn, [lw]); }
      /* แบบแผ่นเดียวกันใช้ซ้ำได้: แยกไฟล์ฝังให้เป็นคนละชิ้น ไม่งั้นแก้แผ่นหนึ่งแล้วอีกแผ่นเปลี่ยนตาม */
      for (k in r.slots) { if (!r.slots[k] || !r.slots[k].id) continue; var so = r.slots[k], nm = so.name; byId(so.id); executeAction(sid("placedLayerMakeCopy"), undefined, DialogModes.NO); pg.activeLayer.name = nm; so.remove(); }
      for (g = 2; g >= 0; g--) {
        app.activeDocument = pg; var s1 = pg.layerSets.getByName(GROUPS[g]), want = mark(s1);
        app.activeDocument = doc; byId(hold[GROUPS[g]]); app.activeDocument = pg; byId(s1.id);
        var d = new ActionDescriptor(), a = new ActionReference(), b = new ActionReference();
        a.putEnumerated(cid("Lyr "), cid("Ordn"), cid("Trgt")); d.putReference(cid("null"), a); b.putName(cid("Dcmn"), doc.name); d.putReference(cid("T   "), b); d.putInteger(cid("Vrsn"), 5);
        executeAction(cid("Dplc"), d, DialogModes.NO);
        app.activeDocument = doc; var c1 = doc.activeLayer, got = mark(c1);
        if (c1.parent.name !== GROUPS[g]) throw new Error("วางแผ่นผิดกลุ่ม");
        c1.translate(want[0] + W * i - got[0], want[1] - got[1]); c1.name = "แผ่น " + (i + 1);
      }
      pg.close(SaveOptions.DONOTSAVECHANGES); pg = null;
    }
    app.activeDocument = doc;
    for (g = 0; g < 3; g++) { byId(hold[GROUPS[g]]); doc.activeLayer.remove(); }
    for (i = doc.layers.length - 1; i >= 0; i--) if (doc.layers[i].typename !== "LayerSet") { if (doc.layers[i].isBackgroundLayer) doc.layers[i].isBackgroundLayer = false; doc.layers[i].remove(); }
    for (i = 1; i < N; i++) doc.guides.add(Direction.VERTICAL, new UnitValue(W * i, "px"));
    var o = new PhotoshopSaveOptions(); o.layers = true; o.embedColorProfile = true;
    var out = new File(outPath); if (!out.parent.exists) out.parent.create();
    doc.saveAs(out, o, false);
    return isgJson({ ok: true, path: doc.fullName.fsName, missing: missing, warnings: warn, pages: N });
  } catch (e) {
    try { if (src) src.close(SaveOptions.DONOTSAVECHANGES); } catch (x1) { }
    try { if (pg) pg.close(SaveOptions.DONOTSAVECHANGES); } catch (x2) { }
    try { if (doc) doc.close(SaveOptions.DONOTSAVECHANGES); } catch (x3) { }
    return isgJson({ ok: false, error: String(e.message || e), line: e.line || null });
  } finally {
    app.preferences.rulerUnits = oldRU; app.preferences.typeUnits = oldTU; app.displayDialogs = oldDlg;
  }
}

/** ตัดผืนยาวเป็น PNG ทีละแผ่น → outBase-1.png … */
function isgExportPages(path, outBase, pageW) {
  var f = new File(path), d = null, opened = false, flat = null, list = [], oldRU = app.preferences.rulerUnits, keep = app.documents.length ? app.activeDocument : null;
  for (var i = 0; i < app.documents.length; i++) { try { if (app.documents[i].fullName.fsName === f.fsName) d = app.documents[i]; } catch (e) { } }
  try {
    app.preferences.rulerUnits = Units.PIXELS;
    if (!d) { if (!f.exists) return isgJson({ ok: false, error: "ไม่พบไฟล์ PSD ในเครื่อง" }); d = app.open(f); opened = true; }
    app.activeDocument = d; flat = d.duplicate("ISG export", true); app.activeDocument = flat; flat.flatten();
    var n = Math.round(px(flat.width) / pageW), h = px(flat.height);
    if (Math.abs(px(flat.width) - n * pageW) > 1) return isgJson({ ok: false, error: "ความกว้างของไฟล์เปลี่ยนไป ตัดแผ่นไม่ได้ (ห้าม Crop ผืนยาว)" });
    for (i = 0; i < n; i++) {
      app.activeDocument = flat; var one = flat.duplicate("ISG export page", true);
      try { one.crop([new UnitValue(pageW * i, "px"), new UnitValue(0, "px"), new UnitValue(pageW * (i + 1), "px"), new UnitValue(h, "px")]); var o = new PNGSaveOptions(); o.compression = 6; o.interlaced = false; one.saveAs(new File(outBase + "-" + (i + 1) + ".png"), o, true, Extension.LOWERCASE); list.push(outBase + "-" + (i + 1) + ".png"); }
      finally { one.close(SaveOptions.DONOTSAVECHANGES); }
    }
    return isgJson({ ok: true, files: list });
  } catch (e) { return isgJson({ ok: false, error: String(e.message || e) }); }
  finally {
    if (flat) flat.close(SaveOptions.DONOTSAVECHANGES); if (opened && d) d.close(SaveOptions.DONOTSAVECHANGES);
    if (keep) { try { app.activeDocument = keep; } catch (e) { } } app.preferences.rulerUnits = oldRU;
  }
}
