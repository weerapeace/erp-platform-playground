// ============================================================
// แคปแชท ERP (Chat Capture) — แอปปุ่มลัดบนเครื่องพนักงาน · คู่มือ docs/chat-capture.md
// กดปุ่มลัด (ค่าเริ่ม Ctrl+Shift+X ตั้งเองได้) → แคปหน้าต่างแชทที่เปิดอยู่ทันที → ส่งรูปเข้า ERP → เปิดป๊อปตรวจคำสั่งพิเศษ
// แชทยาว: ปุ่มเพิ่มรูป (ค่าเริ่ม Ctrl+Shift+A) ต่อเข้าชุดล่าสุดที่ยังไม่บันทึก · อัปเดตตัวเองจาก /downloads/chat-capture.json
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
[assembly: System.Reflection.AssemblyVersion("1.1.0.0")]

namespace ChatCapture
{
    static class Program
    {
        public const string Version = "1.1.0";
        public const string AppName = "Chat Capture";

        [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

        [STAThread]
        static void Main(string[] args)
        {
            // โหมดตรวจ (ตอน build) ไม่แตะตัวที่เปิดใช้อยู่ ไม่จองปุ่มลัด
            if (args.Length > 0 && (args[0] == "--self-check" || args[0] == "--render" || args[0] == "--check-update"))
            {
                try { SetProcessDPIAware(); } catch { }
                Application.EnableVisualStyles();
                if (args[0] == "--self-check") SelfCheck.Run();
                else if (args[0] == "--check-update" && args.Length > 1)
                {
                    ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
                    bool r; string res; try { res = Updater.Run(new ErpClient(args[1]), out r, "1.0.0", true); } catch (Exception ex) { res = "ERROR " + ex.Message; }
                    File.WriteAllText(Path.Combine(Path.GetTempPath(), "ChatCapture-update-check.txt"), res ?? "null", Encoding.UTF8);
                }
                else if (args.Length > 1) SelfCheck.Render(args[1]);
                return;
            }
            bool created;
            using (var mutex = new Mutex(true, "ERP-ChatCapture-1", out created))
            {
                if (!created && args.Length > 0 && args[0] == "--updated")
                {
                    // รุ่นใหม่ที่เพิ่งสลับไฟล์: รอรุ่นเก่าปิดก่อน
                    try { created = mutex.WaitOne(20000); } catch (AbandonedMutexException) { created = true; }
                }
                if (!created) { MessageBox.Show("แคปแชท ERP เปิดอยู่แล้ว — ดูไอคอนกล้องที่มุมขวาล่างของจอ", "แคปแชท ERP"); return; }
                try { SetProcessDPIAware(); } catch { }
                ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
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

        /// ส่งรูป → { id, count, appended, url } · คืน null + error เมื่อไม่สำเร็จ · addOnly = ต่อชุดเดิมเท่านั้น (ต่อไม่ได้ = 409)
        public Dictionary<string, object> Upload(Dictionary<string, string> sess, byte[] img, string mime, string appendTo, bool addOnly, out string error, out int status)
        {
            error = null;
            if (NearExpiry(sess)) Refresh(sess);
            string url = BaseUrl + "/api/order-ops/chat-capture?source=desktop" + (string.IsNullOrEmpty(appendTo) ? "" : "&capture=" + appendTo) + (addOnly ? "&mode=add" : "");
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
    // ปุ่มหลัก (ค่าเริ่ม Ctrl+Shift+X) = แคป → ส่ง → เปิดป๊อปตรวจใน ERP ทันที · เป็นชุดใหม่ทุกครั้ง
    // ปุ่มเพิ่มรูป (ค่าเริ่ม Ctrl+Shift+A) = แชทยาว: ต่อรูปเข้าชุดล่าสุดที่ยังไม่บันทึก (ERP ไม่สร้างชุดใหม่ให้)
    class TrayApp : Form
    {
        [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr hWnd, int id, uint mods, uint vk);
        [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr hWnd, int id);
        const int HK_NEW = 1, HK_ADD = 2, WM_HOTKEY = 0x0312;

        readonly NotifyIcon tray = new NotifyIcon();
        readonly ToolStripMenuItem miNew = new ToolStripMenuItem();
        readonly ToolStripMenuItem miAdd = new ToolStripMenuItem();
        readonly ToolStripMenuItem miAccount = new ToolStripMenuItem();
        readonly ToolStripMenuItem miAuto = new ToolStripMenuItem("เปิดพร้อมเครื่อง");
        readonly System.Windows.Forms.Timer updTimer = new System.Windows.Forms.Timer();
        Dictionary<string, object> settings;
        ErpClient erp;
        HotkeySpec hkNew, hkAdd;
        bool okNew, okAdd;
        string lastId;
        bool busy;

        public TrayApp()
        {
            ShowInTaskbar = false; WindowState = FormWindowState.Minimized; FormBorderStyle = FormBorderStyle.FixedToolWindow; Opacity = 0;
            settings = Store.LoadSettings();
            erp = new ErpClient(Store.Get(settings, "erp_url", "https://erp-platform-playground.vercel.app"));

            var menu = new ContextMenuStrip();
            menu.Items.Add(miNew); miNew.Click += delegate { DoCapture(false); };
            menu.Items.Add(miAdd); miAdd.Click += delegate { DoCapture(true); };
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("เปิดหน้าคำสั่งพิเศษ", null, delegate { Process.Start(erp.BaseUrl + "/order-ops/instructions"); });
            menu.Items.Add("ตั้งค่า (ปุ่มลัด / แคปอะไร)…", null, delegate { OpenSettings(); });
            menu.Items.Add("วิธีใช้", null, delegate { ShowTour(); });
            menu.Items.Add(miAccount);
            miAccount.Click += delegate { if (Store.LoadSession() == null) Link(); else Unlink(); };
            miAuto.Click += delegate { SetAutoStart(!miAuto.Checked); };
            menu.Items.Add(miAuto);
            menu.Items.Add("ตรวจหารุ่นใหม่", null, delegate { CheckUpdate(true); });
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("ออก", null, delegate { tray.Visible = false; Application.Exit(); });
            menu.Opening += delegate { RefreshMenu(); };
            tray.ContextMenuStrip = menu;
            tray.Icon = MakeIcon();
            tray.Visible = true;
            tray.DoubleClick += delegate { DoCapture(false); };
            tray.BalloonTipClicked += delegate { if (lastId != null) Process.Start(erp.BaseUrl + "/order-ops/instructions?capture=" + lastId); };
            updTimer.Interval = 6 * 3600 * 1000;
            updTimer.Tick += delegate { CheckUpdate(false); };
        }

        protected override void OnLoad(EventArgs e)
        {
            base.OnLoad(e);
            Hide();
            Updater.CleanupOld();
            ApplyHotkeys();
            string upd = Store.Get(settings, "just_updated", "");
            if (upd != "") { settings.Remove("just_updated"); Store.SaveSettings(settings); Balloon("อัปเดตเป็นรุ่น " + Program.Version + " แล้ว", "ใช้งานต่อได้เลย · ปุ่มลัด " + hkNew.Text, ToolTipIcon.Info); }
            else if (Store.Get(settings, "tour_done", "") != "1") ShowTour();
            else if (Store.LoadSession() == null) Balloon("แคปแชท ERP", "ยังไม่ได้เชื่อมบัญชี ERP — คลิกขวาที่ไอคอนกล้อง › เชื่อมบัญชี ERP", ToolTipIcon.Info);
            else if (!okNew) Balloon("ปุ่มลัดชนกับโปรแกรมอื่น", hkNew.Text + " ใช้ไม่ได้ — คลิกขวาไอคอนกล้อง › ตั้งค่า เพื่อเปลี่ยนปุ่ม", ToolTipIcon.Warning);
            updTimer.Start();
            var t = new System.Windows.Forms.Timer { Interval = 15000 };
            t.Tick += delegate { t.Stop(); t.Dispose(); CheckUpdate(false); };
            t.Start();
        }

        /// จองปุ่มลัดตามค่าตั้ง (ล้างของเดิมก่อน) · คืนว่าจองได้ไหม
        void ApplyHotkeys()
        {
            UnregisterHotKey(Handle, HK_NEW); UnregisterHotKey(Handle, HK_ADD);
            hkNew = HotkeySpec.Parse(Store.Get(settings, "hk_new", HotkeySpec.DefaultNew));
            hkAdd = HotkeySpec.Parse(Store.Get(settings, "hk_add", HotkeySpec.DefaultAdd));
            okNew = hkNew.Key != Keys.None && RegisterHotKey(Handle, HK_NEW, hkNew.Mods | HotkeySpec.MOD_NOREPEAT, (uint)hkNew.Key);
            okAdd = hkAdd.Key != Keys.None && RegisterHotKey(Handle, HK_ADD, hkAdd.Mods | HotkeySpec.MOD_NOREPEAT, (uint)hkAdd.Key);
            tray.Text = Trim63("แคปแชท ERP " + Program.Version + " · " + (okNew ? hkNew.Text : "ปุ่มลัดใช้ไม่ได้"));
        }

        /// ทดสอบว่าปุ่มนี้จองได้ไหม (ใช้ในหน้าตั้งค่า) — ปล่อยของตัวเองชั่วคราวก่อนลอง
        public bool TestHotkey(HotkeySpec h)
        {
            if (h.Key == Keys.None) return false;
            // เรียกตอนหน้าตั้งค่าเปิดอยู่ = ปุ่มของแอปเองถูกปล่อยไว้แล้ว จึงไม่ชนตัวเอง
            bool ok = RegisterHotKey(Handle, 99, h.Mods | HotkeySpec.MOD_NOREPEAT, (uint)h.Key);
            if (ok) UnregisterHotKey(Handle, 99);
            return ok;
        }

        static string Trim63(string s) { return s.Length > 63 ? s.Substring(0, 63) : s; }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == WM_HOTKEY) { int id = m.WParam.ToInt32(); if (id == HK_NEW) DoCapture(false); else if (id == HK_ADD) DoCapture(true); return; }
            base.WndProc(ref m);
        }

        protected override void OnFormClosing(FormClosingEventArgs e) { UnregisterHotKey(Handle, HK_NEW); UnregisterHotKey(Handle, HK_ADD); tray.Visible = false; base.OnFormClosing(e); }

        void RefreshMenu()
        {
            miNew.Text = "แคปแชท" + (okNew ? "  (" + hkNew.Text + ")" : "");
            miAdd.Text = "เพิ่มรูปให้ชุดล่าสุด — แชทยาว" + (okAdd ? "  (" + hkAdd.Text + ")" : "");
            var s = Store.LoadSession();
            string who; miAccount.Text = s == null ? "เชื่อมบัญชี ERP…" : "เลิกเชื่อม (" + (s.TryGetValue("email", out who) ? who : "บัญชีนี้") + ")";
            miAuto.Checked = IsAutoStart();
        }

        void Balloon(string title, string text, ToolTipIcon icon) { tray.BalloonTipTitle = title; tray.BalloonTipText = text; tray.BalloonTipIcon = icon; tray.ShowBalloonTip(6000); }

        void OpenSettings()
        {
            // ปล่อยปุ่มลัดระหว่างตั้งค่า (ไม่งั้นกดปุ่มเดิมในช่องตั้งค่า = แคปจอแทน)
            UnregisterHotKey(Handle, HK_NEW); UnregisterHotKey(Handle, HK_ADD);
            bool saved = false;
            try
            {
                using (var f = new SettingsForm(this, settings, IsAutoStart()))
                {
                    if (f.ShowDialog() == DialogResult.OK) { saved = true; Store.SaveSettings(settings); SetAutoStart(f.AutoStart); }
                }
            }
            finally { ApplyHotkeys(); }
            if (saved)
            {
                Balloon("บันทึกค่าตั้งแล้ว", "แคปแชท " + (okNew ? hkNew.Text : "(ปุ่มใช้ไม่ได้)") + " · เพิ่มรูป " + (okAdd ? hkAdd.Text : "(ปุ่มใช้ไม่ได้)"), okNew && okAdd ? ToolTipIcon.Info : ToolTipIcon.Warning);
            }
        }

        void ShowTour()
        {
            using (var f = new TourForm(hkNew.Text, hkAdd.Text, Store.LoadSession() != null))
            {
                f.ShowDialog();
                settings["tour_done"] = "1"; Store.SaveSettings(settings);
                if (f.Next == "link") Link();
                else if (f.Next == "settings") OpenSettings();
            }
        }

        void Link()
        {
            Balloon("เชื่อมบัญชี ERP", "เบราว์เซอร์จะเปิดหน้า ERP — กด \"อนุญาต\" (ต้องล็อกอิน ERP ในเบราว์เซอร์ก่อน)", ToolTipIcon.Info);
            ThreadPool.QueueUserWorkItem(delegate
            {
                string err = null; Dictionary<string, string> sess = null;
                try { sess = LinkServer.Run(erp.BaseUrl, out err); } catch (Exception ex) { err = ex.Message; }
                BeginInvoke((MethodInvoker)delegate
                {
                    if (sess != null) { Store.SaveSession(sess); string em; Balloon("เชื่อมแล้ว", (sess.TryGetValue("email", out em) ? em + " · " : "") + "เปิดแชทลูกค้าแล้วกด " + hkNew.Text, ToolTipIcon.Info); }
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

        /// add=false: ชุดใหม่ + เปิดป๊อปตรวจ · add=true: ต่อรูปเข้าชุดล่าสุดที่ยังไม่บันทึก
        void DoCapture(bool add)
        {
            if (busy) return;
            var sess = Store.LoadSession();
            if (sess == null) { Link(); return; }
            busy = true;
            Bitmap img = null; Rectangle area = Rectangle.Empty;
            string mode = Store.Get(settings, "capture_mode", "window");
            try
            {
                if (mode == "region")
                {
                    using (var snip = new SnipForm()) { if (snip.ShowDialog() == DialogResult.OK) img = snip.Result; }
                }
                else img = Shot.Take(mode == "screen", Handle, out area);
            }
            catch (Exception ex) { busy = false; Balloon("แคปไม่สำเร็จ", ex.Message, ToolTipIcon.Error); return; }
            if (img == null) { busy = false; return; }
            if (Store.Get(settings, "shutter", "1") == "1") { Shot.PlayShutter(); if (!area.IsEmpty) FlashForm.Flash(area); }

            string mime; byte[] bytes = Encode(img, out mime);
            img.Dispose();
            string appendTo = add ? lastId : null;
            ThreadPool.QueueUserWorkItem(delegate
            {
                string err = null; int status = 0; Dictionary<string, object> res = null;
                try { res = erp.Upload(sess, bytes, mime, appendTo, add, out err, out status); } catch (Exception ex) { err = "ต่อ ERP ไม่ได้ — เช็กอินเทอร์เน็ต (" + ex.Message + ")"; }
                BeginInvoke((MethodInvoker)delegate
                {
                    busy = false;
                    if (res == null)
                    {
                        if (status == 401) { Store.ClearSession(); Balloon("ต้องเชื่อมบัญชีใหม่", "การเข้าสู่ระบบหมดอายุ — คลิกขวาไอคอนกล้อง › เชื่อมบัญชี ERP", ToolTipIcon.Warning); }
                        else if (status == 403) Balloon("ไม่มีสิทธิ์", "บัญชีนี้ยังไม่มีสิทธิ์ทำคำสั่งพิเศษ (order_ops.edit) — ขอหัวหน้า", ToolTipIcon.Warning);
                        else if (status == 409) Balloon("เพิ่มรูปไม่ได้", (err ?? "") + " (" + hkNew.Text + ")", ToolTipIcon.Warning);
                        else Balloon("ส่งรูปไม่สำเร็จ", err ?? "ลองใหม่", ToolTipIcon.Error);
                        return;
                    }
                    string id = Convert.ToString(res["id"]); int count = Convert.ToInt32(res["count"]);
                    lastId = id;
                    if (add) Balloon("เพิ่มเป็นรูปที่ " + count + " แล้ว", "ในหน้าตรวจกด \"อ่านใหม่\" ให้ AI อ่านรวมทุกรูป", ToolTipIcon.Info);
                    else Process.Start(erp.BaseUrl + Convert.ToString(res["url"]));
                });
            });
        }

        void CheckUpdate(bool manual)
        {
            ThreadPool.QueueUserWorkItem(delegate
            {
                string msg = null; bool restarting = false;
                try { msg = Updater.Run(erp, out restarting); } catch (Exception ex) { msg = manual ? "ตรวจไม่สำเร็จ: " + ex.Message : null; }
                BeginInvoke((MethodInvoker)delegate
                {
                    if (restarting) { tray.Visible = false; Application.Exit(); return; }
                    if (msg != null && (manual || msg.StartsWith("มีรุ่นใหม่"))) Balloon("แคปแชท ERP", msg, ToolTipIcon.Info);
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

    // ---------- ปุ่มลัด: เก็บเป็นข้อความ "Ctrl+Shift+X" ใน settings.json ----------
    class HotkeySpec
    {
        public const uint MOD_ALT = 1, MOD_CONTROL = 2, MOD_SHIFT = 4, MOD_WIN = 8, MOD_NOREPEAT = 0x4000;
        public const string DefaultNew = "Ctrl+Shift+X", DefaultAdd = "Ctrl+Shift+A";
        public uint Mods; public Keys Key = Keys.None;

        public string Text { get { return Key == Keys.None ? "(ยังไม่ได้ตั้ง)" : Format(Mods, Key); } }
        public string Saved { get { return Key == Keys.None ? "" : Format(Mods, Key); } }
        public bool SameAs(HotkeySpec o) { return o != null && o.Mods == Mods && o.Key == Key; }

        /// ใช้ได้ = มีปุ่มหลัก และกดคู่ Ctrl/Alt/Win (ปุ่ม F1-F24 / PrtScn / Pause ใช้เดี่ยวได้)
        public bool Valid
        {
            get
            {
                if (Key == Keys.None) return false;
                if ((Mods & (MOD_CONTROL | MOD_ALT | MOD_WIN)) != 0) return true;
                return (Key >= Keys.F1 && Key <= Keys.F24) || Key == Keys.PrintScreen || Key == Keys.Pause;
            }
        }

        public static HotkeySpec Parse(string s)
        {
            var h = new HotkeySpec();
            foreach (var part in (s ?? "").Split('+'))
            {
                string t = part.Trim();
                if (t == "") continue;
                if (t.Equals("Ctrl", StringComparison.OrdinalIgnoreCase)) h.Mods |= MOD_CONTROL;
                else if (t.Equals("Alt", StringComparison.OrdinalIgnoreCase)) h.Mods |= MOD_ALT;
                else if (t.Equals("Shift", StringComparison.OrdinalIgnoreCase)) h.Mods |= MOD_SHIFT;
                else if (t.Equals("Win", StringComparison.OrdinalIgnoreCase)) h.Mods |= MOD_WIN;
                else if (t.Equals("PrtScn", StringComparison.OrdinalIgnoreCase)) h.Key = Keys.PrintScreen;
                else if (t.Length == 1 && char.IsDigit(t[0])) h.Key = Keys.D0 + (t[0] - '0');
                else
                {
                    Keys k;
                    bool numeric = true; foreach (char c in t) if (!char.IsDigit(c)) numeric = false;
                    if (!numeric && Enum.TryParse(t, true, out k)) h.Key = k;
                }
            }
            return h;
        }

        public static string Format(uint mods, Keys k)
        {
            var sb = new StringBuilder();
            if ((mods & MOD_CONTROL) != 0) sb.Append("Ctrl+");
            if ((mods & MOD_ALT) != 0) sb.Append("Alt+");
            if ((mods & MOD_SHIFT) != 0) sb.Append("Shift+");
            if ((mods & MOD_WIN) != 0) sb.Append("Win+");
            if (k == Keys.PrintScreen) sb.Append("PrtScn");
            else if (k >= Keys.D0 && k <= Keys.D9) sb.Append((char)('0' + (k - Keys.D0)));
            else sb.Append(k.ToString());
            return sb.ToString();
        }

        /// จากการกดปุ่มในช่องตั้งค่า · กดแค่ Ctrl/Shift/Alt อย่างเดียว = ยังไม่ครบ (คืน Key = None)
        public static HotkeySpec FromKeys(Keys data)
        {
            var h = new HotkeySpec();
            if ((data & Keys.Control) != 0) h.Mods |= MOD_CONTROL;
            if ((data & Keys.Alt) != 0) h.Mods |= MOD_ALT;
            if ((data & Keys.Shift) != 0) h.Mods |= MOD_SHIFT;
            Keys k = data & Keys.KeyCode;
            if (k == Keys.LWin || k == Keys.RWin || k == Keys.ControlKey || k == Keys.ShiftKey || k == Keys.Menu || k == Keys.LControlKey || k == Keys.RControlKey || k == Keys.LShiftKey || k == Keys.RShiftKey || k == Keys.LMenu || k == Keys.RMenu) k = Keys.None;
            h.Key = k;
            return h;
        }
    }

    // ---------- แคปทันที (หน้าต่างที่เปิดอยู่ / ทั้งจอ) + เสียงแชะ ----------
    static class Shot
    {
        [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flags);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
        [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
        [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, out RECT r, int size);

        static string ClassOf(IntPtr h) { var sb = new StringBuilder(128); GetClassName(h, sb, 128); return sb.ToString(); }

        /// screen=false: หน้าต่างที่ใช้อยู่ (เดสก์ท็อป/แถบงาน/ย่ออยู่ = ทั้งจอที่เมาส์อยู่แทน)
        public static Bitmap Take(bool screen, IntPtr own, out Rectangle area)
        {
            Rectangle r = Rectangle.Empty;
            if (!screen)
            {
                IntPtr h = GetForegroundWindow();
                if (h != IntPtr.Zero) h = GetAncestor(h, 2);
                string cls = h == IntPtr.Zero ? "" : ClassOf(h);
                bool skip = h == IntPtr.Zero || h == own || IsIconic(h) || cls == "Shell_TrayWnd" || cls == "Shell_SecondaryTrayWnd" || cls == "Progman" || cls == "WorkerW";
                if (!skip)
                {
                    RECT rc;
                    if (DwmGetWindowAttribute(h, 9, out rc, Marshal.SizeOf(typeof(RECT))) != 0) GetWindowRect(h, out rc);
                    r = Rectangle.FromLTRB(rc.L, rc.T, rc.R, rc.B);
                }
            }
            if (r.Width < 80 || r.Height < 80) r = Screen.FromPoint(Cursor.Position).Bounds;
            r = Rectangle.Intersect(r, SystemInformation.VirtualScreen);
            if (r.Width < 10 || r.Height < 10) r = Screen.PrimaryScreen.Bounds;
            var bmp = new Bitmap(r.Width, r.Height, PixelFormat.Format32bppArgb);
            using (var g = Graphics.FromImage(bmp)) g.CopyFromScreen(r.Left, r.Top, 0, 0, r.Size);
            area = r;
            return bmp;
        }

        static System.Media.SoundPlayer player;
        public static void PlayShutter()
        {
            try
            {
                if (player == null) player = new System.Media.SoundPlayer(new MemoryStream(MakeShutter()));
                player.Stream.Position = 0;
                player.Play();
            }
            catch { }
        }

        /// เสียงชัตเตอร์สั้น ๆ สร้างเอง (ไม่ต้องแนบไฟล์เสียง): เสียงซ่า 2 ครั้งที่จางเร็ว
        static byte[] MakeShutter()
        {
            const int rate = 22050; int n = rate * 16 / 100;
            var rnd = new Random(7);
            var samples = new short[n];
            for (int i = 0; i < n; i++)
            {
                double t = (double)i / rate, v = 0;
                if (t < 0.03) v = (rnd.NextDouble() * 2 - 1) * Math.Exp(-t * 160);
                else if (t >= 0.07 && t < 0.12) v = (rnd.NextDouble() * 2 - 1) * Math.Exp(-(t - 0.07) * 120) * 0.8;
                samples[i] = (short)(v * 12000);
            }
            using (var ms = new MemoryStream())
            using (var w = new BinaryWriter(ms))
            {
                w.Write(Encoding.ASCII.GetBytes("RIFF")); w.Write(36 + n * 2); w.Write(Encoding.ASCII.GetBytes("WAVEfmt "));
                w.Write(16); w.Write((short)1); w.Write((short)1); w.Write(rate); w.Write(rate * 2); w.Write((short)2); w.Write((short)16);
                w.Write(Encoding.ASCII.GetBytes("data")); w.Write(n * 2);
                foreach (var s in samples) w.Write(s);
                w.Flush();
                return ms.ToArray();
            }
        }
    }

    /// จอกะพริบขาวตรงส่วนที่แคป (ไม่แย่งโฟกัส ไม่รับคลิก)
    class FlashForm : Form
    {
        System.Windows.Forms.Timer timer;
        protected override bool ShowWithoutActivation { get { return true; } }
        protected override CreateParams CreateParams
        {
            get { var cp = base.CreateParams; cp.ExStyle |= 0x80 | 0x20 | 0x08000000; return cp; }
        }
        public static void Flash(Rectangle r)
        {
            try
            {
                var f = new FlashForm();
                f.FormBorderStyle = FormBorderStyle.None; f.StartPosition = FormStartPosition.Manual; f.ShowInTaskbar = false;
                f.BackColor = Color.White; f.Opacity = 0.55; f.TopMost = true; f.Bounds = r;
                f.Show(); f.Bounds = r;
                f.timer = new System.Windows.Forms.Timer { Interval = 20 };
                f.timer.Tick += delegate { f.Opacity -= 0.08; if (f.Opacity <= 0.06) { f.timer.Stop(); f.timer.Dispose(); f.Close(); f.Dispose(); } };
                f.timer.Start();
            }
            catch { }
        }
    }

    static class Ui
    {
        static float scale = 0;
        /// ระยะในหน้าต่าง (เขียนเป็นพิกเซลที่จอ 100%) → ขยายตามขนาดจอจริง (125% / 150%)
        public static int Px(int v) { if (scale == 0) { using (var g = Graphics.FromHwnd(IntPtr.Zero)) scale = g.DpiX / 96f; } return (int)Math.Round(v * scale); }
        public static Font Font(float size, bool bold) { return new Font("Leelawadee UI", size, bold ? FontStyle.Bold : FontStyle.Regular); }
        public static Label Text(string s, float size, bool bold, Color c, int maxW)
        {
            return new Label { Text = s, AutoSize = true, Font = Font(size, bold), ForeColor = c, MaximumSize = new Size(Px(maxW), 0), Margin = new Padding(0, 2, 0, 2) };
        }
        public static readonly Color Muted = Color.FromArgb(100, 116, 139), Ok = Color.FromArgb(4, 120, 87), Bad = Color.FromArgb(185, 28, 28), Accent = Color.FromArgb(2, 132, 199);
        public static FlowLayoutPanel Column() { return new FlowLayoutPanel { FlowDirection = FlowDirection.TopDown, WrapContents = false, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink }; }
        public static FlowLayoutPanel Row() { return new FlowLayoutPanel { FlowDirection = FlowDirection.LeftToRight, WrapContents = false, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Margin = new Padding(0) }; }
        public static void Dialog(Form f, string title)
        {
            f.Text = title; f.Font = Font(10, false); f.FormBorderStyle = FormBorderStyle.FixedDialog; f.MaximizeBox = false; f.MinimizeBox = false;
            f.StartPosition = FormStartPosition.CenterScreen; f.AutoSize = true; f.AutoSizeMode = AutoSizeMode.GrowAndShrink; f.Padding = new Padding(16); f.TopMost = true; f.ShowInTaskbar = true;
        }
    }

    // ---------- หน้าต่างตั้งค่า: ตั้งปุ่มลัด 2 ปุ่ม + แคปอะไร + เสียง ----------
    class SettingsForm : Form
    {
        readonly TrayApp app; readonly Dictionary<string, object> settings;
        readonly TextBox boxNew = new TextBox(), boxAdd = new TextBox();
        readonly Label msgNew = new Label(), msgAdd = new Label();
        readonly RadioButton rbWindow = new RadioButton(), rbScreen = new RadioButton(), rbRegion = new RadioButton();
        readonly CheckBox cbShutter = new CheckBox(), cbAuto = new CheckBox();
        HotkeySpec hNew, hAdd;
        public bool AutoStart { get { return cbAuto.Checked; } }

        public SettingsForm(TrayApp app, Dictionary<string, object> settings, bool autoStart)
        {
            this.app = app; this.settings = settings;
            Ui.Dialog(this, "ตั้งค่า แคปแชท ERP " + Program.Version);
            hNew = HotkeySpec.Parse(Store.Get(settings, "hk_new", HotkeySpec.DefaultNew));
            hAdd = HotkeySpec.Parse(Store.Get(settings, "hk_add", HotkeySpec.DefaultAdd));
            var col = Ui.Column();
            col.Controls.Add(Ui.Text("ปุ่มลัด แคปแชท (ชุดใหม่ทุกครั้ง)", 10, true, Color.Black, 440));
            col.Controls.Add(KeyRow(boxNew, msgNew, true));
            col.Controls.Add(Ui.Text("ปุ่มลัด เพิ่มรูปให้ชุดล่าสุด (แชทยาวเกินจอ)", 10, true, Color.Black, 440));
            col.Controls.Add(KeyRow(boxAdd, msgAdd, false));
            col.Controls.Add(Ui.Text("คลิกที่ช่อง แล้วกดปุ่มที่อยากใช้ เช่น Ctrl+Shift+X", 9, false, Ui.Muted, 440));
            col.Controls.Add(Ui.Text("กดปุ่มลัดแล้วแคปอะไร", 10, true, Color.Black, 440));
            rbWindow.Text = "หน้าต่างที่เปิดอยู่ — ทันที ไม่ต้องลาก (แนะนำ)"; rbScreen.Text = "ทั้งจอ (จอที่เมาส์อยู่)"; rbRegion.Text = "ลากเลือกเอง (แบบเดิม)";
            foreach (var rb in new[] { rbWindow, rbScreen, rbRegion }) { rb.AutoSize = true; rb.Margin = new Padding(8, 1, 0, 1); col.Controls.Add(rb); }
            string mode = Store.Get(settings, "capture_mode", "window");
            (mode == "screen" ? rbScreen : mode == "region" ? rbRegion : rbWindow).Checked = true;
            cbShutter.Text = "เสียงแชะ + จอกะพริบตอนแคป"; cbShutter.AutoSize = true; cbShutter.Checked = Store.Get(settings, "shutter", "1") == "1"; cbShutter.Margin = new Padding(0, 10, 0, 1);
            cbAuto.Text = "เปิดพร้อมเครื่อง"; cbAuto.AutoSize = true; cbAuto.Checked = autoStart;
            col.Controls.Add(cbShutter); col.Controls.Add(cbAuto);

            var btns = Ui.Row(); btns.Margin = new Padding(0, 14, 0, 0);
            var bReset = new Button { Text = "คืนค่าเริ่มต้น", AutoSize = true };
            var bCancel = new Button { Text = "ยกเลิก", AutoSize = true, DialogResult = DialogResult.Cancel };
            var bSave = new Button { Text = "บันทึก", AutoSize = true };
            bReset.Click += delegate { hNew = HotkeySpec.Parse(HotkeySpec.DefaultNew); hAdd = HotkeySpec.Parse(HotkeySpec.DefaultAdd); rbWindow.Checked = true; cbShutter.Checked = true; Check(); };
            bSave.Click += delegate { Save(); };
            btns.Controls.Add(bReset); btns.Controls.Add(bCancel); btns.Controls.Add(bSave);
            col.Controls.Add(btns);
            Controls.Add(col);
            AcceptButton = bSave; CancelButton = bCancel;
            Shown += delegate { ActiveControl = bSave; };
            Check();
        }

        Control KeyRow(TextBox box, Label msg, bool isNew)
        {
            var c = Ui.Column(); c.Margin = new Padding(0, 2, 0, 8);
            box.ReadOnly = true; box.Width = Ui.Px(300); box.ShortcutsEnabled = false; box.Cursor = Cursors.Hand; box.BackColor = Color.White; box.Font = Ui.Font(11, false);
            box.Enter += delegate { box.Text = "กดปุ่มที่อยากใช้…"; box.BackColor = Color.FromArgb(224, 242, 254); };
            box.Leave += delegate { box.BackColor = Color.White; Check(); };
            box.PreviewKeyDown += delegate (object s, PreviewKeyDownEventArgs e) { e.IsInputKey = true; };
            KeyEventHandler take = delegate (object s, KeyEventArgs e)
            {
                e.Handled = true; e.SuppressKeyPress = true;
                if (e.KeyCode == Keys.Escape) { ActiveControl = null; Check(); return; }
                var h = HotkeySpec.FromKeys(e.KeyData);
                if (h.Key == Keys.None) { box.Text = HotkeySpec.Format(h.Mods, Keys.None).Replace("None", "") + "…"; return; }
                if (isNew) hNew = h; else hAdd = h;
                Check();
            };
            box.KeyDown += take;
            box.KeyUp += delegate (object s, KeyEventArgs e) { if (e.KeyCode == Keys.PrintScreen) take(s, e); };
            msg.AutoSize = true; msg.Font = Ui.Font(9, false); msg.MaximumSize = new Size(Ui.Px(440), 0);
            c.Controls.Add(box); c.Controls.Add(msg);
            return c;
        }

        /// เช็กทั้ง 2 ปุ่ม: ครบไหม · ซ้ำกันไหม · โปรแกรมอื่นจองไว้ไหม · คืน true ถ้าบันทึกได้
        bool Check()
        {
            boxNew.Text = hNew.Text; boxAdd.Text = hAdd.Text;
            bool a = One(hNew, msgNew, null), b = One(hAdd, msgAdd, hNew);
            return a && b;
        }

        bool One(HotkeySpec h, Label msg, HotkeySpec other)
        {
            string bad = null;
            if (!h.Valid) bad = "ต้องกดคู่กับ Ctrl หรือ Alt (หรือใช้ปุ่ม F1–F12 / PrtScn เดี่ยว ๆ)";
            else if (other != null && h.SameAs(other)) bad = "ซ้ำกับปุ่มแคปแชท — เลือกปุ่มอื่น";
            else if (!app.TestHotkey(h)) bad = h.Key == Keys.PrintScreen ? "Windows ใช้ปุ่มนี้เปิด Snipping Tool อยู่ — เลือกปุ่มอื่น หรือปิดที่ Settings › Accessibility › Keyboard" : "มีโปรแกรมอื่นใช้ปุ่มนี้อยู่ — เลือกปุ่มอื่น";
            msg.Text = bad ?? "ใช้ได้ ไม่ชนโปรแกรมอื่น";
            msg.ForeColor = bad == null ? Ui.Ok : Ui.Bad;
            return bad == null;
        }

        void Save()
        {
            if (!Check()) { MessageBox.Show(this, "ยังมีปุ่มลัดที่ใช้ไม่ได้ (ตัวแดง) — แก้ก่อนบันทึก", "แคปแชท ERP", MessageBoxButtons.OK, MessageBoxIcon.Warning); return; }
            settings["hk_new"] = hNew.Saved; settings["hk_add"] = hAdd.Saved;
            settings["capture_mode"] = rbScreen.Checked ? "screen" : rbRegion.Checked ? "region" : "window";
            settings["shutter"] = cbShutter.Checked ? "1" : "0";
            DialogResult = DialogResult.OK; Close();
        }
    }

    // ---------- หน้าสอนใช้ (เปิดเองครั้งแรก · เมนู "วิธีใช้") ----------
    class TourForm : Form
    {
        public string Next = "";
        public TourForm(string keyNew, string keyAdd, bool linked)
        {
            Ui.Dialog(this, "เริ่มใช้ แคปแชท ERP");
            var col = Ui.Column();
            col.Controls.Add(Ui.Text("แคปแชทลูกค้า ให้ ERP อ่าน แล้วตรวจและบันทึกเป็นคำสั่งพิเศษ", 12, true, Color.Black, 480));
            col.Controls.Add(Step("1", "เชื่อมบัญชี ERP (ครั้งเดียว)", linked ? "เชื่อมแล้ว ✓" : "กดปุ่ม \"เชื่อมบัญชี ERP\" ด้านล่าง เบราว์เซอร์จะเปิด ERP แล้วกด \"อนุญาต\""));
            col.Controls.Add(Step("2", "เปิดแชทลูกค้า แล้วกด  " + keyNew, "แอปแคปหน้าต่างแชท (แชะ!) ส่งเข้า ERP และเปิดหน้าตรวจให้เอง ดูชื่อ/ข้อความเทียบกับรูป ติ๊ก \"ตรวจแล้ว\" แล้วกดบันทึก · ลูกค้าคนถัดไปก็กดปุ่มเดิม"));
            col.Controls.Add(Step("3", "แชทยาวเกินจอ (นาน ๆ ครั้ง)", "เลื่อนแชทต่อ แล้วกด  " + keyAdd + "  รูปจะต่อเข้าชุดเดิม · ในหน้าตรวจกด \"อ่านใหม่\""));
            col.Controls.Add(Ui.Text("เปลี่ยนปุ่มลัด / ดูวิธีใช้อีกครั้ง: คลิกขวาที่ไอคอนกล้องมุมขวาล่างของจอ", 9, false, Ui.Muted, 480));
            var btns = Ui.Row(); btns.Margin = new Padding(0, 14, 0, 0);
            if (!linked) { var bl = new Button { Text = "เชื่อมบัญชี ERP", AutoSize = true }; bl.Click += delegate { Next = "link"; Close(); }; btns.Controls.Add(bl); }
            var bs = new Button { Text = "ตั้งปุ่มลัด", AutoSize = true }; bs.Click += delegate { Next = "settings"; Close(); };
            var bo = new Button { Text = "เริ่มใช้งาน", AutoSize = true }; bo.Click += delegate { Close(); };
            btns.Controls.Add(bs); btns.Controls.Add(bo);
            col.Controls.Add(btns);
            Controls.Add(col);
            AcceptButton = linked ? bo : (IButtonControl)btns.Controls[0];
        }

        static Control Step(string n, string head, string body)
        {
            var r = Ui.Row(); r.Margin = new Padding(0, 10, 0, 0);
            var num = new Label { Text = n, Font = Ui.Font(12, true), ForeColor = Color.White, BackColor = Ui.Accent, Size = new Size(Ui.Px(26), Ui.Px(26)), TextAlign = ContentAlignment.MiddleCenter, Margin = new Padding(0, 2, 10, 0) };
            var c = Ui.Column(); c.Margin = new Padding(0);
            c.Controls.Add(Ui.Text(head, 10.5f, true, Color.Black, 430));
            c.Controls.Add(Ui.Text(body, 9.5f, false, Color.FromArgb(51, 65, 85), 430));
            r.Controls.Add(num); r.Controls.Add(c);
            return r;
        }
    }

    // ---------- อัปเดตตัวเอง: /downloads/chat-capture.json { version, exe, sha256 } ----------
    static class Updater
    {
        public static void CleanupOld() { try { var p = Application.ExecutablePath + ".old"; if (File.Exists(p)) File.Delete(p); } catch { } }

        /// คืนข้อความบอกผล · restarting=true = สลับไฟล์แล้ว เปิดรุ่นใหม่แล้ว ตัวนี้ต้องปิด
        public static string Run(ErpClient erp, out bool restarting) { return Run(erp, out restarting, null, false); }

        /// testVersion = แกล้งเป็นรุ่นนี้ (ตรวจตอน build) · dryRun = โหลด+เช็ก sha แต่ไม่สลับไฟล์
        public static string Run(ErpClient erp, out bool restarting, string testVersion, bool dryRun)
        {
            restarting = false; int st;
            var j = erp.Parse(ErpClient.Http("GET", erp.BaseUrl + "/downloads/chat-capture.json?t=" + DateTime.UtcNow.Ticks, null, null, null, out st));
            if (st != 200 || !j.ContainsKey("version")) return "ตรวจรุ่นใหม่ไม่สำเร็จ (รหัส " + st + ")";
            Version latest, cur = new Version(testVersion ?? Program.Version);
            try { latest = new Version(Convert.ToString(j["version"])); } catch { return "ตรวจรุ่นใหม่ไม่สำเร็จ"; }
            if (latest <= cur) return "เป็นรุ่นล่าสุดแล้ว (" + Program.Version + ")";
            string exeUrl = j.ContainsKey("exe") ? Convert.ToString(j["exe"]) : "";
            string sha = j.ContainsKey("sha256") ? Convert.ToString(j["sha256"]).ToLowerInvariant() : "";
            if (!exeUrl.StartsWith("/") || sha.Length != 64) return "มีรุ่นใหม่ " + latest + " — ดาวน์โหลดใหม่จากหน้าคำสั่งพิเศษ";
            byte[] data = GetBytes(erp.BaseUrl + exeUrl);
            string got;
            using (var h = SHA256.Create()) got = BitConverter.ToString(h.ComputeHash(data)).Replace("-", "").ToLowerInvariant();
            if (got != sha) return "มีรุ่นใหม่ " + latest + " แต่โหลดไฟล์ไม่ครบ — จะลองใหม่ภายหลัง";
            if (dryRun) return "DRYRUN-OK " + latest + " " + data.Length;
            string exe = Application.ExecutablePath, old = exe + ".old", tmp = exe + ".new";
            try
            {
                File.WriteAllBytes(tmp, data);
                if (File.Exists(old)) File.Delete(old);
                File.Move(exe, old);
                File.Move(tmp, exe);
            }
            catch (Exception ex)
            {
                try { if (!File.Exists(exe) && File.Exists(old)) File.Move(old, exe); } catch { }
                try { File.Delete(tmp); } catch { }
                return "มีรุ่นใหม่ " + latest + " — อัปเดตเองไม่ได้ (" + ex.Message + ") ดาวน์โหลดใหม่จากหน้าคำสั่งพิเศษ";
            }
            var s = Store.LoadSettings(); s["just_updated"] = "1"; Store.SaveSettings(s);
            Process.Start(exe, "--updated");
            restarting = true;
            return null;
        }

        static byte[] GetBytes(string url)
        {
            var req = (HttpWebRequest)WebRequest.Create(url);
            req.Timeout = 60000; req.UserAgent = "ERP-ChatCapture/" + Program.Version;
            using (var res = (HttpWebResponse)req.GetResponse())
            using (var s = res.GetResponseStream())
            using (var ms = new MemoryStream()) { s.CopyTo(ms); return ms.ToArray(); }
        }
    }


    // ---------- ตรวจตัวเองโดยไม่ต้องเปิดใช้จริง (ใช้ตอน build) ----------
    static class SelfCheck
    {
        public static void Run()
        {
            var rt = HotkeySpec.Parse(HotkeySpec.Format(HotkeySpec.MOD_CONTROL | HotkeySpec.MOD_SHIFT, Keys.X)).Saved;
            var d1 = HotkeySpec.Parse("Ctrl+Alt+1").Saved; var bad = HotkeySpec.Parse("X").Valid; var prt = HotkeySpec.Parse("PrtScn").Valid;
            Rectangle area; int w = 0; try { using (var b = Shot.Take(true, IntPtr.Zero, out area)) w = b.Width; } catch { }
            File.WriteAllText(Path.Combine(Path.GetTempPath(), "ChatCapture-selfcheck.txt"), "SELF-CHECK {\"started\":true,\"version\":\"" + Program.Version + "\",\"icon\":" + (TrayApp.SelfCheckIcon() ? "true" : "false") + ",\"hotkey\":\"" + rt + "|" + d1 + "|" + bad + "|" + prt + "\",\"shot_w\":" + w + "}");
        }
        public static void Render(string dir)
        {
            Directory.CreateDirectory(dir);
            var s = new Dictionary<string, object>();
            Save(new TourForm("Ctrl+Shift+X", "Ctrl+Shift+A", false), Path.Combine(dir, "tour.png"));
            using (var app = new TrayApp()) { var h = app.Handle; Save(new SettingsForm(app, s, true), Path.Combine(dir, "settings.png")); }
        }
        static void Save(Form f, string path)
        {
            f.StartPosition = FormStartPosition.Manual; f.Location = new Point(-4000, -4000); f.Show(); Application.DoEvents();
            using (var b = new Bitmap(f.Width, f.Height)) { f.DrawToBitmap(b, new Rectangle(0, 0, f.Width, f.Height)); b.Save(path, ImageFormat.Png); }
            f.Close(); f.Dispose();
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
