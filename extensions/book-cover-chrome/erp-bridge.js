/**
 * สะพานหน้าเว็บ ERP ↔ ส่วนเสริม
 * - บอกหน้าเว็บว่าติดตั้งแล้ว: <html data-book-cover-ext="เวอร์ชัน">
 * - หน้าเว็บสั่ง "หาด้วยส่วนเสริม": window.postMessage({source:"erp-book-cover", type:"find-series", series})
 * - ส่งความคืบหน้ากลับ: window.postMessage({source:"erp-book-cover-ext", type:"run-progress"|"run-done"|"run-error"|"ack", ...})
 */
(() => {
  const SRC = "erp-book-cover";
  const OUT = "erp-book-cover-ext";
  document.documentElement.dataset.bookCoverExt = chrome.runtime.getManifest().version;

  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== SRC) return;
    if (e.data.type === "find-series" && typeof e.data.series === "string") {
      chrome.runtime.sendMessage({ type: "connected" }, (c) => {
        if (!c?.ok) { window.postMessage({ source: OUT, type: "ack", ok: false, error: "ส่วนเสริมยังไม่ได้เชื่อม ERP — กดไอคอนส่วนเสริมแล้ววางรหัสจับคู่" }, "*"); return; }
        chrome.runtime.sendMessage({ type: "run", series: e.data.series }, (r) => {
          window.postMessage({ source: OUT, type: "ack", ok: !r?.error, error: r?.error ?? null, series: e.data.series }, "*");
        });
      });
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && typeof msg.type === "string" && msg.type.startsWith("run-")) window.postMessage({ source: OUT, ...msg }, "*");
  });
})();
