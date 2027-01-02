/**
 * ตรรกะกลางของส่วนเสริม (ไม่แตะหน้าเว็บ ทดสอบได้ด้วย node)
 * ใช้ร่วมกัน: content.js · background.js · popup.js
 */
(() => {
  const TEXT = {
    download: ["โหลด", "Download"],
    working: ["กำลังหา…", "Finding…"],
    done: ["เสร็จแล้ว", "Done"],
    failed: ["ไม่สำเร็จ", "Failed"],
    notFound: ["หาไฟล์ของพินนี้ไม่เจอ ลองเปิดพินแล้วกดใหม่", "No file found for this Pin. Open the Pin and try again."],
    embedded: ["วิดีโอนี้ฝังมาจากเว็บอื่น โหลดจากที่นี่ไม่ได้", "This video is embedded from another site and can't be saved here."],
    streamOnly: ["วิดีโอนี้ไม่มีไฟล์ MP4 ให้โหลด", "This video has no MP4 file to download."],
    reload: ["ส่วนเสริมเพิ่งอัปเดต กรุณารีเฟรชหน้านี้", "The extension was updated. Please refresh this page."],
    downloadError: ["โหลดไฟล์ไม่สำเร็จ ลองใหม่อีกครั้ง", "The download failed. Please try again."],
    history: ["ประวัติการโหลด", "Download history"],
    empty: ["ยังไม่มีไฟล์ เปิด Pinterest แล้วกด \"โหลด\" บนพิน", "Nothing yet. Open Pinterest and press \"Download\" on a Pin."],
    source: ["เปิดพินต้นทาง", "Open source Pin"],
    folder: ["เปิดโฟลเดอร์", "Show in folder"],
    remove: ["ลบไฟล์", "Delete file"],
    confirmRemove: ["ยืนยันลบ", "Confirm"],
    cancel: ["ยกเลิก", "Cancel"],
    redo: ["โหลดกลับ", "Download again"],
    forget: ["เอาออกจากประวัติ", "Remove from history"],
    deleted: ["ลบไฟล์แล้ว", "File deleted"],
    missing: ["ไม่พบไฟล์ในเครื่อง", "File no longer on this computer"],
    running: ["กำลังโหลด", "Downloading"],
    by: ["โดย", "by"],
    clear: ["ล้างรายการที่ลบแล้ว", "Clear deleted items"],
    rights: ["ผลงานเป็นของเจ้าของพิน ขออนุญาตก่อนนำไปโพสต์หรือทำโฆษณา", "Work belongs to its creator. Ask permission before posting or advertising with it."],
  };
  const text = (lang, key) => (TEXT[key] ?? [key, key])[lang === "en" ? 1 : 0];

  const isPinimg = (u) => {
    try { const x = new URL(u); return x.protocol === "https:" && (x.hostname === "pinimg.com" || x.hostname.endsWith(".pinimg.com")); } catch { return false; }
  };

  const extOf = (u) => (new URL(u).pathname.match(/\.([a-z0-9]{2,4})$/i)?.[1] ?? "jpg").toLowerCase();

  /** ชื่อไฟล์ที่ Windows รับได้ */
  const safeName = (raw, fallback) => {
    let s = String(raw ?? "").normalize("NFC")
      .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, " ")
      .replace(/[\\/:*?"<>|~%]/g, " ")
      .replace(/\s+/g, " ").trim();
    s = Array.from(s).slice(0, 80).join("").replace(/^[. ]+|[. ]+$/g, "");
    if (!s || /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(s)) s = fallback;
    return s;
  };

  /** คำอธิบายรูปที่ Pinterest ใส่ให้เอง ตัดคำนำที่ไม่มีความหมายออก */
  const cleanAlt = (s) => String(s ?? "").replace(/^this may contain:?\s*/i, "").replace(/^(pin|image|video)$/i, "").trim();

  const pinIdFrom = (href) => String(href ?? "").match(/\/pin\/(?:[^/?#]*--)?(\d{5,})(?:[/?#]|$)/)?.[1] ?? null;

  /** รหัสไฟล์วิดีโอจากรูปปกหรือลิงก์ m3u8 → ลิงก์ MP4 ที่เป็นไปได้ */
  const mp4Guesses = (u) => {
    const m = String(u ?? "").match(/\/videos\/.*?\/([0-9a-f]{2})\/([0-9a-f]{2})\/([0-9a-f]{2})\/([0-9a-f]{32})/i);
    if (!m) return [];
    const p = `${m[1]}/${m[2]}/${m[3]}/${m[4]}`;
    const base = "https://v1.pinimg.com/videos";
    return [`${base}/iht/expMp4/${p}_720w.mp4`, `${base}/iht/720p/${p}.mp4`, `${base}/mc/720p/${p}.mp4`, `${base}/iht/expMp4/${p}_t2.mp4`, `${base}/mc/expMp4/${p}_t1.mp4`];
  };

  /** รูปย่อ → รูปต้นฉบับ (นามสกุลจริงอาจไม่ใช่ jpg จึงลองหลายแบบ) */
  const imageGuesses = (u) => {
    if (!isPinimg(u)) return [];
    const m = new URL(u).pathname.match(/^\/[^/]+\/([0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{32})\.\w+$/i);
    if (!m) return [];
    return [...["jpg", "png", "gif", "webp"].map((e) => `https://i.pinimg.com/originals/${m[1]}.${e}`), u];
  };

  /** วิดีโอหนึ่งตัว → ไฟล์ MP4 ที่ใหญ่สุด หรือรายการให้ลอง */
  const fromVideo = (video) => {
    const list = Object.values(video?.video_list ?? {}).filter((v) => isPinimg(v?.url));
    if (!list.length) return null;
    const mp4 = list.filter((v) => extOf(v.url) === "mp4").sort((a, b) => (b.width || 0) * (b.height || 0) - (a.width || 0) * (a.height || 0));
    const urls = [...new Set([...mp4.map((v) => v.url), ...list.flatMap((v) => mp4Guesses(v.url))])];
    return { kind: "video", urls, thumb: list.find((v) => isPinimg(v.thumbnail))?.thumbnail ?? null };
  };
  const fromImages = (images) => {
    const u = images?.orig?.url ?? images?.originals?.url;
    return isPinimg(u) ? { kind: "image", urls: [u], thumb: images["236x"]?.url ?? u } : null;
  };

  /** ข้อมูลพินจาก Pinterest → รายการไฟล์ */
  const mediaFromPin = (d) => {
    const meta = {
      pinId: String(d.id ?? ""),
      title: [d.title, d.grid_title, d.seo_title, d.auto_alt_text].map(cleanAlt).find(Boolean) ?? "",
      owner: d.pinner?.username ?? "",
    };
    const cover = fromImages(d.images);
    const finish = (media) => ({ ...meta, media: media.map((m) => ({ ...m, thumb: m.thumb ?? cover?.thumb ?? null })) });

    const main = fromVideo(d.videos);
    if (main) return finish([main]);

    const pages = (d.story_pin_data?.pages ?? []).flatMap((p) => {
      const blocks = p.blocks ?? [];
      const found = blocks.map((b) => fromVideo(b.video)).find(Boolean) ?? blocks.map((b) => fromImages(b.image?.images)).find(Boolean);
      return found ? [found] : [];
    });
    if (pages.length) return finish(pages);

    const slides = (d.carousel_data?.carousel_slots ?? []).map((s) => fromVideo(s.videos) ?? fromImages(s.images)).filter(Boolean);
    if (slides.length) return finish(slides);

    if (d.embed?.src && d.embed.type !== "gif" && !isPinimg(d.embed.src)) return { ...meta, media: [], error: "embedded" };
    return cover ? finish([cover]) : { ...meta, media: [], error: "notFound" };
  };

  globalThis.PinCore = { text, isPinimg, extOf, safeName, cleanAlt, pinIdFrom, mp4Guesses, imageGuesses, mediaFromPin };
})();
