/* node tests/erp.test.js — the panel's ERP link without a real login: state check, callback server, API refusal */
"use strict";
var path = require("path"), assert = require("assert"), http = require("http");
process.env.APPDATA = path.join(require("os").tmpdir(), "isg-studio-erp-test");
var Erp = require(path.join(__dirname, "..", "js", "erp.js"));
(async function () {
  assert.throws(function () { Erp._linkComplete({ state: "nope", at: "a", rt: "b" }); }, /หมดอายุ/);
  var url = await Erp.linkStart(function () {});
  assert.ok(url.indexOf("/desktop-link?app=ISG%20Studio&return=http%3A%2F%2F127.0.0.1%3A") > 0, url);
  var ret = decodeURIComponent(/return=([^&]+)/.exec(url)[1]), state = decodeURIComponent(/state=([^&]+)/.exec(url)[1]);
  var page = await new Promise(function (ok) { http.get(ret, function (r) { var b = ""; r.on("data", function (c) { b += c; }); r.on("end", function () { ok(b); }); }); });
  assert.ok(page.indexOf("/erp-linked/done") > 0);
  var denied = Erp._linkComplete({ state: state, denied: "1" });
  assert.deepStrictEqual(denied, { denied: true });
  assert.strictEqual(Erp.status().linked, false);
  await assert.rejects(Erp.api("GET", "/api/studio/ps"), /เชื่อม ERP/);
  console.log("ERP LINK TEST OK");
  process.exit(0);
})().catch(function (e) { console.log("FAILED", e.message); process.exit(1); });
