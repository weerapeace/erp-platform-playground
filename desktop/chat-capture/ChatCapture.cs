// ============================================================
// แคปแชท ERP (Chat Capture) — แอปปุ่มลัดบนเครื่องพนักงาน · คู่มือ docs/chat-capture.md
// กดปุ่มลัด → ลากเลือกส่วนของจอ (แชท Shopee/TikTok/Lazada/LINE) → ส่งรูปเข้า ERP → เปิดหน้าตรวจคำสั่งพิเศษ
// กติกาจากสเปก: คนกดเองทุกครั้ง ทีละครั้ง · ไม่แคปเอง · ไม่อ่านหน้าเว็บของแพลตฟอร์ม · เห็นแค่ภาพที่คนเลือก
// เข้าสู่ระบบ: หน้า /desktop-link ของ ERP (เบราว์เซอร์ที่ล็อกอินอยู่ กด "อนุญาต") · เก็บการเข้าสู่ระบบแบบเข้ารหัส (DPAPI) เฉพาะบัญชี Windows นี้
// สร้างไฟล์: build.bat (ใช้ตัวคอมไพล์ C# ที่มากับ Windows · .NET Framework 4)
// ============================================================
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: System.Reflection.AssemblyTitle("แคปแชท ERP")]
[assembly: System.Reflection.AssemblyProduct("Chat Capture")]
[assembly: System.Reflection.AssemblyVersion("1.0.0.0")]

namespace ChatCapture
{
    static class Program
    {
        public const string Version = "1.0.0";
        public const string AppName = "Chat Capture";

        [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

        [STAThread]
        static void Main(string[] args)
        {
            bool created;
            using (var mutex = new Mutex(true, "ERP-ChatCapture-1", out created))
            {
                if (!created) { MessageBox.Show("แคปแชท ERP เปิดอยู่แล้ว — ดูไอคอนกล้องที่มุมขวาล่างของจอ", "แคปแชท ERP"); return; }
                try { SetProcessDPIAware(); } catch { }
                ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                if (args.Length > 0 && args[0] == "--self-check") { File.WriteAllText(Path.Combine(Path.GetTempPath(), "ChatCapture-selfcheck.txt"), "SELF-CHECK {\"started\":true,\"version\":\"" + Version + "\",\"icon\":" + (TrayApp.SelfCheckIcon() ? "true" : "false") + "}"); return; }
                Application.Run(new TrayApp());
            }
        }
    }

    // ---------- ค่าตั้ง + การเข้าสู่ระบบ (เก็บใน %APPDATA%\ChatCapture) ----------
    class Store
    {
        public static string Dir { get { var d = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "ChatCapture"); Directory.CreateDirectory(d); return d; } }
        static string SettingsFile { get { return Path.Combine(Dir, "settings.json"); } }
        static string SessionFile { get { return Path.Combine(Dir, "session.dat"); } }
        static readonly JavaScriptSerializer Json = new JavaScriptSerializer();

        public static Dictionary<string, object> LoadSettings()
        {
            try { if (File.Exists(SettingsFile)) return Json.Deserialize<Dictionary<string, object>>(File.ReadAllText(SettingsFile, Encoding.UTF8)) ?? new Dictionary<string, object>(); }
            catch { }
            return new Dictionary<string, object>();
        }
        public static void SaveSettings(Dictionary<string, object> s) { File.WriteAllText(SettingsFile, Json.Serialize(s), Encoding.UTF8); }
        public static string Get(Dictionary<string, object> s, string k, string def) { object v; return s.TryGetValue(k, out v) && v != null && v.ToString() != "" ? v.ToString() : def; }

        public static Dictionary<string, string> LoadSession()
        {
            try
            {
                if (!File.Exists(SessionFile)) return null;
                var raw = ProtectedData.Unprotect(File.ReadAllBytes(SessionFile), Encoding.UTF8.GetBytes("erp-chat-capture"), DataProtectionScope.CurrentUser);
                return Json.Deserialize<Dictionary<string, string>>(Encoding.UTF8.GetString(raw));
            }
            catch { return null; }
        }
        public static void SaveSession(Dictionary<string, string> s)
        {
            var raw = Encoding.UTF8.GetBytes(Json.Serialize(s));
            File.WriteAllBytes(SessionFile, ProtectedData.Protect(raw, Encoding.UTF8.GetBytes("erp-chat-capture"), DataProtectionScope.CurrentUser));
        }
        public static void ClearSession() { try { File.Delete(SessionFile); } catch { } }
    }

    // ---------- คุยกับ ERP ----------
    class ErpClient
    {
        public string BaseUrl;
        readonly JavaScriptSerializer json = new JavaScriptSerializer();
        public ErpClient(string baseUrl) { BaseUrl = baseUrl.TrimEnd('/'); }

        public static string Http(string method, string url, byte[] body, string contentType, Dictionary<string, string> headers, out int status)
        {
            var req = (HttpWebRequest)WebRequest.Create(url);
            req.Method = method;
            req.Timeout = 60000;
            req.UserAgent = "ERP-ChatCapture/" + Program.Version;
            if (headers != null) foreach (var h in headers) req.Headers[h.Key] = h.Value;
            if (body != null)
            {
                req.ContentType = contentType;
                req.ContentLength = body.Length;
                using (var s = req.GetRequestStream()) s.Write(body, 0, body.Length);
            }
            HttpWebResponse res;
            try { res = (HttpWebResponse)req.GetResponse(); }
            catch (WebException e) { res = e.Response as HttpWebResponse; if (res == null) throw; }
            using (res)
            {
                status = (int)res.StatusCode;
                using (var r = new StreamReader(res.GetResponseStream(), Encoding.UTF8)) return r.ReadToEnd();
            }
        }

        public Dictionary<string, object> Parse(string s) { try { return json.Deserialize<Dictionary<string, object>>(s) ?? new Dictionary<string, object>(); } catch { return new Dictionary<string, object>(); } }

        /// ต่ออายุการเข้าสู่ระบบด้วย refresh token ของแอปเอง (ค่า supabase_url / anon_key สาธารณะ จาก GET /api/desktop-link)
        public bool Refresh(Dictionary<string, string> sess)
        {
            string rt; if (sess == null || !sess.TryGetValue("rt", out rt) || string.IsNullOrEmpty(rt)) return false;
            int st;
            var cfg = Parse(Http("GET", BaseUrl + "/api/desktop-link", null, null, null, out st));
            var data = cfg.ContainsKey("data") ? cfg["data"] as Dictionary<string, object> : null;
            if (data == null) return false;
            string sb = Convert.ToString(data["supabase_url"]), anon = Convert.ToString(data["anon_key"]);
            if (sb == "" || anon == "") return false;
            var body = Encoding.UTF8.GetBytes(json.Serialize(new Dictionary<string, string> { { "refresh_token", rt } }));
            var res = Parse(Http("POST", sb.TrimEnd('/') + "/auth/v1/token?grant_type=refresh_token", body, "application/json", new Dictionary<string, string> { { "apikey", anon } }, out st));
            if (st != 200 || !res.ContainsKey("access_token")) return false;
            sess["at"] = Convert.ToString(res["access_token"]);
            sess["rt"] = Convert.ToString(res["refresh_token"]);
            if (res.ContainsKey("expires_at")) sess["exp"] = Convert.ToString(res["expires_at"]);
            Store.SaveSession(sess);
            return true;
        }

        static long Now() { return (long)(DateTime.UtcNow - new DateTime(1970, 1, 1)).TotalSeconds; }
        public bool NearExpiry(Dictionary<string, string> sess)
        {
            string e; long exp;
            return !sess.TryGetValue("exp", out e) || !long.TryParse(e, out exp) || exp - Now() < 120;
        }

        /// ส่งรูป → { id, count, appended, url } · คืน null + error เมื่อไม่สำเร็จ
        public Dictionary<string, object> Upload(Dictionary<string, string> sess, byte[] img, string mime, string appendTo, out string error, out int status)
        {
            error = null;
            if (NearExpiry(sess)) Refresh(sess);
            string url = BaseUrl + "/api/order-ops/chat-capture?source=desktop" + (string.IsNullOrEmpty(appendTo) ? "" : "&capture=" + appendTo);
            string txt = Http("POST", url, img, mime, new Dictionary<string, string> { { "Authorization", "Bearer " + sess["at"] } }, out status);
            if (status == 401 && Refresh(sess))
                txt = Http("POST", url, img, mime, new Dictionary<string, string> { { "Authorization", "Bearer " + sess["at"] } }, out status);
            var j = Parse(txt);
            if (status == 200 && j.ContainsKey("id")) return j;
            error = j.ContainsKey("error") ? Convert.ToString(j["error"]) : ("ส่งรูปไม่สำเร็จ (รหัส " + status + ")");
            return null;
        }
    }

    // ---------- เชื่อมบัญชีผ่านเบราว์เซอร์ (/desktop-link) — รอรับที่ http://127.0.0.1:<port>/erp-linked ----------
    class LinkServer
    {
        public static Dictionary<string, string> Run(string baseUrl, out string error)
        {
            error = null;
            var listener = new TcpListener(IPAddress.Loopback, 0);
            listener.Start();
            int port = ((IPEndPoint)listener.LocalEndpoint).Port;
            string state = Guid.NewGuid().ToString("N");
            string ret = "http://127.0.0.1:" + port + "/erp-linked";
            Process.Start(baseUrl + "/desktop-link?app=" + Uri.EscapeDataString(Program.AppName) + "&return=" + Uri.EscapeDataString(ret) + "&state=" + state);
            var deadline = DateTime.UtcNow.AddMinutes(10);
            try
            {
                while (DateTime.UtcNow < deadline)
                {
                    if (!listener.Pending()) { Thread.Sleep(200); continue; }
                    using (var client = listener.AcceptTcpClient())
                    using (var stream = client.GetStream())
                    {
                        stream.ReadTimeout = 5000;
                        string head = ReadRequest(stream);
                        string line = head.Split('\n')[0];
                        if (line.StartsWith("GET /erp-linked"))
                        {
                            // ส่วน # ไม่ถูกส่งมาที่นี่ → หน้าเล็กอ่าน # แล้วส่งกลับมาเอง (ไม่ผ่านเซิร์ฟเวอร์อื่น)
                            Reply(stream, "text/html; charset=utf-8", "<!doctype html><meta charset=utf-8><title>แคปแชท ERP</title><body style='font-family:sans-serif;padding:40px'><p id=m>กำลังเชื่อม…</p><script>var h=location.hash.slice(1);history.replaceState(null,'','/erp-linked');fetch('/erp-token?'+h).then(function(r){return r.text()}).then(function(t){document.getElementById('m').textContent=t})</script>");
                            continue;
                        }
                        if (line.StartsWith("GET /erp-token?"))
                        {
                            string q = line.Substring("GET /erp-token?".Length).Split(' ')[0];
                            var p = ParseQuery(q);
                            string st; p.TryGetValue("state", out st);
                            if (st != state) { Reply(stream, "text/plain; charset=utf-8", "ลิงก์ไม่ตรงกับที่แอปขอ — ลองกดเชื่อมใหม่ในแอป"); continue; }
                            if (p.ContainsKey("denied")) { Reply(stream, "text/plain; charset=utf-8", "ไม่อนุญาต — ปิดหน้านี้ได้"); error = "ไม่ได้อนุญาตให้เชื่อม"; return null; }
                            if (!p.ContainsKey("at") || !p.ContainsKey("rt")) { Reply(stream, "text/plain; charset=utf-8", "ข้อมูลไม่ครบ — ลองใหม่"); continue; }
                            Reply(stream, "text/plain; charset=utf-8", "เชื่อมแล้ว ✓ ปิดหน้านี้ได้เลย แล้วกดปุ่มลัดเพื่อแคปแชท");
                            var sess = new Dictionary<string, string>();
                            foreach (var k in new[] { "at", "rt", "exp", "email", "name" }) { string v; if (p.TryGetValue(k, out v)) sess[k] = v; }
                            return sess;
                        }
                        Reply(stream, "text/plain; charset=utf-8", "");
                    }
                }
                error = "หมดเวลารอ (10 นาที) — กดเชื่อมใหม่";
                return null;
            }
            finally { listener.Stop(); }
        }

        static string ReadRequest(NetworkStream s)
        {
            var buf = new byte[8192]; var sb = new StringBuilder();
            try { do { int n = s.Read(buf, 0, buf.Length); if (n <= 0) break; sb.Append(Encoding.ASCII.GetString(buf, 0, n)); } while (s.DataAvailable && sb.Length < 65536); } catch { }
            return sb.ToString();
        }
        static void Reply(NetworkStream s, string type, string body)
        {
            var b = Encoding.UTF8.GetBytes(body);
            var h = Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nContent-Type: " + type + "\r\nContent-Length: " + b.Length + "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n");
            s.Write(h, 0, h.Length); s.Write(b, 0, b.Length);
        }
        static Dictionary<string, string> ParseQuery(string q)
        {
            var d = new Dictionary<string, string>();
            foreach (var part in q.Split('&'))
            {
                int i = part.IndexOf('='); if (i <= 0) continue;
                d[Uri.UnescapeDataString(part.Substring(0, i).Replace('+', ' '))] = Uri.UnescapeDataString(part.Substring(i + 1).Replace('+', ' '));
            }
            return d;
        }
    }

    // ---------- หน้าจอเลือกส่วนของจอ ----------
    class SnipForm : Form
    {
        readonly Bitmap shot; readonly Rectangle virt;
        Point start; Rectangle sel; bool dragging;
        public Bitmap Result;

        public SnipForm()
        {
            virt = SystemInformation.VirtualScreen;
            shot = new Bitmap(virt.Width, virt.Height, PixelFormat.Format32bppArgb);
            using (var g = Graphics.FromImage(shot)) g.CopyFromScreen(virt.Left, virt.Top, 0, 0, virt.Size);
            FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.Manual; Bounds = virt;
            TopMost = true; ShowInTaskbar = false; Cursor = Cursors.Cross; DoubleBuffered = true; KeyPreview = true;
        }
        protected override void OnShown(EventArgs e) { base.OnShown(e); Activate(); Focus(); }
        protected override void OnKeyDown(KeyEventArgs e)
        {
            if (e.KeyCode == Keys.Escape) { DialogResult = DialogResult.Cancel; Close(); }
            else if (e.KeyCode == Keys.Enter) { var sc = Screen.FromPoint(Cursor.Position).Bounds; Finish(new Rectangle(sc.X - virt.X, sc.Y - virt.Y, sc.Width, sc.Height)); }
        }
        protected override void OnMouseDown(MouseEventArgs e) { if (e.Button == MouseButtons.Left) { dragging = true; start = e.Location; sel = Rectangle.Empty; } else if (e.Button == MouseButtons.Right) { DialogResult = DialogResult.Cancel; Close(); } }
        protected override void OnMouseMove(MouseEventArgs e)
        {
            if (!dragging) return;
            sel = Rectangle.FromLTRB(Math.Min(start.X, e.X), Math.Min(start.Y, e.Y), Math.Max(start.X, e.X), Math.Max(start.Y, e.Y));
            Invalidate();
        }
        protected override void OnMouseUp(MouseEventArgs e)
        {
            if (!dragging) return; dragging = false;
            if (sel.Width < 20 || sel.Height < 20) { sel = Rectangle.Empty; Invalidate(); return; }
            Finish(sel);
        }
        void Finish(Rectangle r)
        {
            r.Intersect(new Rectangle(0, 0, shot.Width, shot.Height));
            Result = shot.Clone(r, PixelFormat.Format24bppRgb);
            DialogResult = DialogResult.OK; Close();
        }
        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.DrawImage(shot, 0, 0);
            using (var dim = new SolidBrush(Color.FromArgb(110, 0, 0, 0)))
            {
                var region = new Region(new Rectangle(0, 0, Width, Height));
                if (!sel.IsEmpty) region.Exclude(sel);
                g.FillRegion(dim, region);
            }
            if (!sel.IsEmpty) using (var pen = new Pen(Color.FromArgb(0, 150, 255), 2)) g.DrawRectangle(pen, sel);
            var tip = "ลากเลือกส่วนแชทที่มีคำสั่งพิเศษ · Enter = ทั้งจอนี้ · Esc / คลิกขวา = ยกเลิก";
            using (var f = new Font("Tahoma", 11f))
            {
                var size = g.MeasureString(tip, f);
                var at = Screen.FromPoint(Cursor.Position).Bounds; var x = at.X - virt.X + 16; var y = at.Y - virt.Y + 16;
                g.FillRectangle(Brushes.White, x - 8, y - 6, size.Width + 16, size.Height + 12);
                g.DrawString(tip, f, Brushes.Black, x, y);
            }
        }
        protected override void Dispose(bool disposing) { if (disposing) shot.Dispose(); base.Dispose(disposing); }
    }

    // ---------- ไอคอนที่มุมจอ + ปุ่มลัด ----------
    class TrayApp : Form
    {
        [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr hWnd, int id, uint mods, uint vk);
        [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr hWnd, int id);
        const uint MOD_ALT = 1, MOD_CONTROL = 2, MOD_SHIFT = 4, MOD_NOREPEAT = 0x4000;
        const uint VK_SNAPSHOT = 0x2C, VK_S = 0x53;
        const int HK_SAME = 1, HK_NEW = 2, WM_HOTKEY = 0x0312;
        const int APPEND_WINDOW_SEC = 120;   // ตรงกับ CAPTURE_APPEND_WINDOW_MS ใน lib/chat-capture.ts

        readonly NotifyIcon tray = new NotifyIcon();
        readonly ToolStripMenuItem miAccount = new ToolStripMenuItem();
        readonly ToolStripMenuItem miAuto = new ToolStripMenuItem("เปิดพร้อมเครื่อง");
        Dictionary<string, object> settings;
        ErpClient erp;
        string keyLabel = "";
        string lastId; DateTime lastAt = DateTime.MinValue;
        bool busy;

        public TrayApp()
        {
            ShowInTaskbar = false; WindowState = FormWindowState.Minimized; FormBorderStyle = FormBorderStyle.FixedToolWindow; Opacity = 0;
            settings = Store.LoadSettings();
            erp = new ErpClient(Store.Get(settings, "erp_url", "https://erp-platform-playground.vercel.app"));

            var menu = new ContextMenuStrip();
            menu.Items.Add("แคปแชท (ต่อชุดเดิม)", null, delegate { DoCapture(false); });
            menu.Items.Add("แคปแชท ชุดใหม่ (ลูกค้าคนใหม่)", null, delegate { DoCapture(true); });
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("เปิดหน้าคำสั่งพิเศษ", null, delegate { Process.Start(erp.BaseUrl + "/order-ops/instructions"); });
            menu.Items.Add(miAccount);
            miAccount.Click += delegate { if (Store.LoadSession() == null) Link(); else Unlink(); };
            miAuto.Click += delegate { SetAutoStart(!miAuto.Checked); };
            menu.Items.Add(miAuto);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("ออก", null, delegate { tray.Visible = false; Application.Exit(); });
            menu.Opening += delegate { RefreshMenu(); };
            tray.ContextMenuStrip = menu;
            tray.Icon = MakeIcon();
            tray.Visible = true;
            tray.DoubleClick += delegate { DoCapture(false); };
            tray.BalloonTipClicked += delegate { if (lastId != null) Process.Start(erp.BaseUrl + "/order-ops/instructions?capture=" + lastId); };
        }

        protected override void OnLoad(EventArgs e)
        {
            base.OnLoad(e);
            Hide();
            // ปุ่มลัด: Print Screen (Shift+Print Screen = ชุดใหม่) · Windows จองไว้ = Ctrl+Alt+S (Ctrl+Alt+Shift+S = ชุดใหม่)
            if (RegisterHotKey(Handle, HK_SAME, MOD_NOREPEAT, VK_SNAPSHOT))
            {
                RegisterHotKey(Handle, HK_NEW, MOD_SHIFT | MOD_NOREPEAT, VK_SNAPSHOT);
                keyLabel = "Print Screen (Shift+Print Screen = ลูกค้าคนใหม่)";
            }
            else if (RegisterHotKey(Handle, HK_SAME, MOD_CONTROL | MOD_ALT | MOD_NOREPEAT, VK_S))
            {
                RegisterHotKey(Handle, HK_NEW, MOD_CONTROL | MOD_ALT | MOD_SHIFT | MOD_NOREPEAT, VK_S);
                keyLabel = "Ctrl+Alt+S (Ctrl+Alt+Shift+S = ลูกค้าคนใหม่)";
            }
            else keyLabel = "ไม่มี — ดับเบิลคลิกไอคอนกล้องแทน";
            tray.Text = Trim63("แคปแชท ERP · ปุ่มลัด " + keyLabel.Split(' ')[0] + (keyLabel.StartsWith("Ctrl") ? "" : ""));
            if (Store.LoadSession() == null)
                Balloon("แคปแชท ERP", "ยังไม่ได้เชื่อมบัญชี ERP — คลิกขวาที่ไอคอนกล้อง › เชื่อมบัญชี ERP", ToolTipIcon.Info);
            else
                Balloon("แคปแชท ERP พร้อมใช้", "กด " + keyLabel + " แล้วลากเลือกส่วนแชท", ToolTipIcon.Info);
        }

        static string Trim63(string s) { return s.Length > 63 ? s.Substring(0, 63) : s; }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == WM_HOTKEY) { int id = m.WParam.ToInt32(); DoCapture(id == HK_NEW); return; }
            base.WndProc(ref m);
        }

        protected override void OnFormClosing(FormClosingEventArgs e) { UnregisterHotKey(Handle, HK_SAME); UnregisterHotKey(Handle, HK_NEW); tray.Visible = false; base.OnFormClosing(e); }

        void RefreshMenu()
        {
            var s = Store.LoadSession();
            string who; miAccount.Text = s == null ? "เชื่อมบัญชี ERP…" : "เลิกเชื่อม (" + (s.TryGetValue("email", out who) ? who : "บัญชีนี้") + ")";
            miAuto.Checked = IsAutoStart();
        }

        void Balloon(string title, string text, ToolTipIcon icon) { tray.BalloonTipTitle = title; tray.BalloonTipText = text; tray.BalloonTipIcon = icon; tray.ShowBalloonTip(6000); }

        void Link()
        {
            Balloon("เชื่อมบัญชี ERP", "เบราว์เซอร์จะเปิดหน้า ERP — กด \"อนุญาต\" (ต้องล็อกอิน ERP ในเบราว์เซอร์ก่อน)", ToolTipIcon.Info);
            ThreadPool.QueueUserWorkItem(delegate
            {
                string err = null; Dictionary<string, string> sess = null;
                try { sess = LinkServer.Run(erp.BaseUrl, out err); } catch (Exception ex) { err = ex.Message; }
                BeginInvoke((MethodInvoker)delegate
                {
                    if (sess != null) { Store.SaveSession(sess); string em; Balloon("เชื่อมแล้ว", (sess.TryGetValue("email", out em) ? em + " · " : "") + "กด " + keyLabel.Split(' ')[0] + " เพื่อแคปแชท", ToolTipIcon.Info); }
                    else Balloon("เชื่อมไม่สำเร็จ", err ?? "ลองใหม่", ToolTipIcon.Warning);
                });
            });
        }

        void Unlink()
        {
            if (MessageBox.Show("เลิกเชื่อมบัญชี ERP บนเครื่องนี้?\nแคปแชทจะส่งรูปไม่ได้จนกว่าจะเชื่อมใหม่", "แคปแชท ERP", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
            Store.ClearSession(); lastId = null;
            Balloon("เลิกเชื่อมแล้ว", "เชื่อมใหม่ได้จากเมนูไอคอนกล้อง", ToolTipIcon.Info);
        }

        void DoCapture(bool newSet)
        {
            if (busy) return;
            var sess = Store.LoadSession();
            if (sess == null) { Link(); return; }
            busy = true;
            Bitmap img = null;
            try
            {
                using (var snip = new SnipForm()) { if (snip.ShowDialog() == DialogResult.OK) img = snip.Result; }
            }
            catch (Exception ex) { busy = false; Balloon("แคปไม่สำเร็จ", ex.Message, ToolTipIcon.Error); return; }
            if (img == null) { busy = false; return; }

            string mime; byte[] bytes = Encode(img, out mime);
            img.Dispose();
            string appendTo = (!newSet && lastId != null && (DateTime.UtcNow - lastAt).TotalSeconds < APPEND_WINDOW_SEC) ? lastId : null;
            ThreadPool.QueueUserWorkItem(delegate
            {
                string err = null; int status = 0; Dictionary<string, object> res = null;
                try { res = erp.Upload(sess, bytes, mime, appendTo, out err, out status); } catch (Exception ex) { err = "ต่อ ERP ไม่ได้ — เช็กอินเทอร์เน็ต (" + ex.Message + ")"; }
                BeginInvoke((MethodInvoker)delegate
                {
                    busy = false;
                    if (res == null)
                    {
                        if (status == 401) { Store.ClearSession(); Balloon("ต้องเชื่อมบัญชีใหม่", "การเข้าสู่ระบบหมดอายุ — คลิกขวาไอคอนกล้อง › เชื่อมบัญชี ERP", ToolTipIcon.Warning); }
                        else if (status == 403) Balloon("ไม่มีสิทธิ์", "บัญชีนี้ยังไม่มีสิทธิ์ทำคำสั่งพิเศษ (order_ops.edit) — ขอหัวหน้า", ToolTipIcon.Warning);
                        else Balloon("ส่งรูปไม่สำเร็จ", err ?? "ลองใหม่", ToolTipIcon.Error);
                        return;
                    }
                    string id = Convert.ToString(res["id"]); int count = Convert.ToInt32(res["count"]); bool appended = Convert.ToBoolean(res["appended"]);
                    lastId = id; lastAt = DateTime.UtcNow;
                    if (appended)
                        Balloon("เพิ่มเป็นรูปที่ " + count + " ของชุดเดิมแล้ว", "ในหน้าตรวจกด \"อ่านใหม่\" ให้ AI อ่านรวม · ลูกค้าคนใหม่ใช้ Shift+ปุ่มลัด", ToolTipIcon.Info);
                    else
                    {
                        if (appendTo != null) Balloon("เริ่มชุดใหม่แล้ว", "ชุดเดิมบันทึก/ทิ้งไปแล้ว หรือครบ 6 รูป", ToolTipIcon.Info);
                        Process.Start(erp.BaseUrl + Convert.ToString(res["url"]));
                    }
                });
            });
        }

        /// PNG ถ้าไม่ใหญ่ · ใหญ่เกิน ~3.6MB = JPEG 90% (ย่อกว้างไม่เกิน 2400) — เว็บรับได้ ~4.5MB
        static byte[] Encode(Bitmap img, out string mime)
        {
            using (var ms = new MemoryStream())
            {
                img.Save(ms, ImageFormat.Png);
                if (ms.Length <= 3600000) { mime = "image/png"; return ms.ToArray(); }
            }
            Bitmap src = img; bool own = false;
            if (img.Width > 2400)
            {
                int h = (int)Math.Round(img.Height * 2400.0 / img.Width);
                src = new Bitmap(2400, h); own = true;
                using (var g = Graphics.FromImage(src)) { g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.DrawImage(img, 0, 0, 2400, h); }
            }
            try
            {
                var codec = Array.Find(ImageCodecInfo.GetImageEncoders(), c => c.MimeType == "image/jpeg");
                foreach (long q in new long[] { 90, 80, 70 })
                {
                    using (var ms = new MemoryStream())
                    {
                        var ps = new EncoderParameters(1); ps.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, q);
                        src.Save(ms, codec, ps);
                        if (ms.Length <= 3600000 || q == 70) { mime = "image/jpeg"; return ms.ToArray(); }
                    }
                }
            }
            finally { if (own) src.Dispose(); }
            mime = "image/jpeg"; return new byte[0];
        }

        const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        static bool IsAutoStart() { using (var k = Registry.CurrentUser.OpenSubKey(RunKey)) return k != null && k.GetValue("ERPChatCapture") != null; }
        static void SetAutoStart(bool on)
        {
            using (var k = Registry.CurrentUser.CreateSubKey(RunKey))
            {
                if (on) k.SetValue("ERPChatCapture", "\"" + Application.ExecutablePath + "\"");
                else k.DeleteValue("ERPChatCapture", false);
            }
        }

        public static bool SelfCheckIcon() { try { using (var i = MakeIcon()) return i.Width > 0; } catch { return false; } }

        static Icon MakeIcon()
        {
            var bmp = new Bitmap(32, 32);
            using (var g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.Clear(Color.Transparent);
                using (var b = new SolidBrush(Color.FromArgb(2, 132, 199))) g.FillRoundedRect(b, new Rectangle(2, 8, 28, 20), 5);
                using (var b = new SolidBrush(Color.FromArgb(2, 132, 199))) g.FillRectangle(b, 10, 4, 12, 6);
                g.FillEllipse(Brushes.White, 10, 11, 13, 13);
                using (var b = new SolidBrush(Color.FromArgb(2, 132, 199))) g.FillEllipse(b, 13, 14, 7, 7);
            }
            return Icon.FromHandle(bmp.GetHicon());
        }
    }

    static class GfxExt
    {
        public static void FillRoundedRect(this Graphics g, Brush b, Rectangle r, int rad)
        {
            using (var p = new GraphicsPath())
            {
                p.AddArc(r.X, r.Y, rad * 2, rad * 2, 180, 90);
                p.AddArc(r.Right - rad * 2, r.Y, rad * 2, rad * 2, 270, 90);
                p.AddArc(r.Right - rad * 2, r.Bottom - rad * 2, rad * 2, rad * 2, 0, 90);
                p.AddArc(r.X, r.Bottom - rad * 2, rad * 2, rad * 2, 90, 90);
                p.CloseFigure();
                g.FillPath(b, p);
            }
        }
    }
}
