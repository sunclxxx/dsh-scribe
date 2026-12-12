using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Automation;
using System.Windows.Forms;
using System.Web.Script.Serialization;

namespace DshCaptions
{
    internal sealed class MeetingPrompt : MeetingPanel
    {
        private readonly Rectangle _yes, _no;
        private string _notice;
        private bool _dark;
        public MeetingPrompt(string notice, bool dark) : base(378, 178)
        {
            Text = "听译助手 · 入会提醒";
            _notice = notice;
            _dark = dark;
            _yes = new Rectangle(Width - Px(128), Px(126), Px(110), Px(34));
            _no = new Rectangle(Width - Px(234), Px(126), Px(96), Px(34));
        }

        public void UpdateNotice(string notice, bool dark)
        {
            _notice = notice;
            _dark = dark;
            QueueFrame();
        }

        protected override bool ActionAt(Point p) { return _yes.Contains(p) || _no.Contains(p); }

        protected override void ClickAt(Point p)
        {
            if (_yes.Contains(p)) IpcOut.SendSimple("meeting_accept");
            if (_yes.Contains(p) || _no.Contains(p)) Close();
        }

        protected override void DrawSurface(Graphics g)
        {
            var t = ScribeTheme.For(_dark);
            t.Panel(g, new RectangleF(1, 1, Width - 2, Height - 2), ScaleFactor, 100, false);
            UiDraw.DrawBrandIcon(g, Px(18), Px(16), Px(22), _dark, 1);
            LabelText(g, "听译助手  ·  腾讯会议", Small, t.Muted, new Rectangle(Px(48), Px(14), Width - Px(60), Px(25)));
            LabelText(g, "已进入会议，开启会议纪要？", Heading, t.Ink, new Rectangle(Px(18), Px(45), Width - Px(36), Px(25)));
            LabelText(g, _notice, Small, t.Secondary, new Rectangle(Px(18), Px(74), Width - Px(36), Px(48)), true);
            ScribeTheme.Button(g, _yes, ScaleFactor, Body, "开始记录", Hot(_yes) ? t.AccentHover : t.Accent, Color.White);
            ScribeTheme.Button(g, _no, ScaleFactor, Body, "暂不开启", Hot(_no) ? t.Hover : t.Field, t.Secondary);
        }
    }

    internal sealed class ScribeMenuRenderer : ToolStripProfessionalRenderer
    {
        private readonly ScribeTheme _theme;
        public ScribeMenuRenderer(ScribeTheme theme) { _theme = theme; RoundedEdges = false; }
        protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e) { e.Graphics.Clear(_theme.Surface); }
        protected override void OnRenderImageMargin(ToolStripRenderEventArgs e) { }
        protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e)
        {
            using (var p = new Pen(_theme.Border)) e.Graphics.DrawRectangle(p, 0, 0, e.ToolStrip.Width - 1, e.ToolStrip.Height - 1);
        }
        protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e)
        {
            if (!e.Item.Enabled || !e.Item.Selected) return;
            float scale = e.Item.Height / 34f;
            e.Graphics.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
            using (var shape = UiDraw.CreateRounded(new RectangleF(4, 1, e.Item.Width - 8, e.Item.Height - 2), 8 * scale))
            using (var fill = new SolidBrush((string)e.Item.Tag == "quit" ? _theme.DangerTint : _theme.Tint))
                e.Graphics.FillPath(fill, shape);
        }
        protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e)
        {
            e.TextColor = !e.Item.Enabled ? _theme.Muted : (string)e.Item.Tag == "quit" ? _theme.Danger :
                e.Item.Selected ? _theme.AccentText : _theme.Ink;
            base.OnRenderItemText(e);
        }
        protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e)
        {
            using (var p = new Pen(_theme.Divider)) e.Graphics.DrawLine(p, 10, e.Item.Height / 2, e.Item.Width - 10, e.Item.Height / 2);
        }
        protected override void OnRenderItemCheck(ToolStripItemImageRenderEventArgs e)
        {
            var b = e.ImageRectangle;
            e.Graphics.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
            using (var p = new Pen(_theme.AccentText, 2))
                e.Graphics.DrawLines(p, new[] { new PointF(b.Left + b.Width * .2f, b.Top + b.Height * .5f),
                    new PointF(b.Left + b.Width * .43f, b.Top + b.Height * .75f), new PointF(b.Left + b.Width * .9f, b.Top + b.Height * .25f) });
        }
    }

    // This process exists independently of the overlay and never opens the audio bridge.
    internal sealed class StandbyTray : IDisposable
    {
        [DllImport("user32.dll")] private static extern bool DestroyIcon(IntPtr icon);
        private readonly ContextMenuStrip _menu = new ContextMenuStrip();
        private readonly NotifyIcon _tray;
        private readonly Icon _icon;
        private readonly ToolStripMenuItem _bar, _meeting, _monitor, _quit;

        private static Icon TrayIcon()
        {
            using (var bitmap = new Bitmap(32, 32))
            {
                using (var g = Graphics.FromImage(bitmap))
                    UiDraw.DrawBrandIcon(g, 0, 0, 32, false, 1f);
                IntPtr handle = bitmap.GetHicon();
                try { return (Icon)Icon.FromHandle(handle).Clone(); }
                finally { DestroyIcon(handle); }
            }
        }

        private ToolStripMenuItem Item()
        {
            var item = new ToolStripMenuItem { Padding = new Padding(3, 7, 10, 7) };
            item.Click += delegate {
                IpcOut.Send(new Dictionary<string, object> { { "type", "tray_action" }, { "action", item.Tag } });
            };
            _menu.Items.Add(item);
            return item;
        }

        public StandbyTray()
        {
            _icon = TrayIcon();
            _menu.ShowImageMargin = false;
            _menu.ShowCheckMargin = true;
            _menu.Padding = new Padding(1, 5, 1, 5);
            _meeting = Item();
            _bar = Item();
            _menu.Items.Add(new ToolStripSeparator());
            _monitor = Item();
            _quit = Item();
            _tray = new NotifyIcon { Icon = _icon, ContextMenuStrip = _menu };
            _tray.MouseClick += delegate(object sender, MouseEventArgs e) {
                if (e.Button == MouseButtons.Left) _menu.Show(Cursor.Position);
            };
        }

        private bool? _dark;
        public void Sync(bool recording, bool captions, bool monitor, bool dark)
        {
            if (_dark != dark)
            {
                _dark = dark;
                _menu.Renderer = new ScribeMenuRenderer(ScribeTheme.For(dark));
            }
            _tray.Text = "听译助手 · " + (recording ? "会议记录中" : captions ? "字幕已开启" :
                (monitor ? "后台待命，腾讯会议提醒已开" : "后台待命，入会提醒已关"));
            _meeting.Text = recording ? "结束会议记录" : "开始会议纪要";
            _meeting.Tag = recording ? "end_meeting" : "start_meeting";
            _bar.Text = captions ? "关闭字幕栏" : "显示字幕栏";
            _bar.Tag = captions ? "hide" : "show";
            _bar.Enabled = !recording;
            _monitor.Text = "腾讯会议入会提醒";
            _monitor.Checked = monitor;
            _monitor.Tag = monitor ? "monitor_off" : "monitor_on";
            _quit.Text = "关闭字幕并退出待命";
            _quit.Tag = "quit";
            _quit.Enabled = !recording;
            _tray.Visible = true;
        }

        public void Dispose()
        {
            _tray.Visible = false;
            _tray.Dispose();
            _menu.Dispose();
            _icon.Dispose();
        }
    }

    // Separate process so an unresponsive third-party accessibility tree cannot stall captions.
    internal static class MeetingWatch
    {
        private delegate bool Callback(IntPtr hwnd, IntPtr param);
        [DllImport("user32.dll")] private static extern bool EnumWindows(Callback callback, IntPtr param);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int size);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr hwnd, StringBuilder text, int size);

        private static bool Excluded(string title)
        {
            return Regex.IsMatch(title, "预定|预订|预约|入会前|加入会议|会议列表|会议详情|会议设置|历史会议|登录|测试音频|Join Meeting|Settings|Schedule|Pre.?join",
                RegexOptions.IgnoreCase);
        }

        internal static bool LooksLikeMeeting(string title, string cls, bool controls)
        {
            if (Excluded(title)) return false;
            if (controls) return true;
            if (Regex.IsMatch(cls, @"^(?:TX|WeMeet|VooV)?(?:InMeeting|Conference|Meeting)(?:Main)?(?:Window|Wnd|Frame)(?:Class)?$", RegexOptions.IgnoreCase))
                return true;
            return Regex.IsMatch(title, @"会议中(?!心)|会议号\s*[:：]?\s*\d{3}[- ]?\d{3}[- ]?\d{3}|(?:腾讯会议|VooV Meeting).*\d{3}[- ]\d{3}[- ]\d{3}|In Meeting", RegexOptions.IgnoreCase);
        }

        private static bool HasVisibleControl(AutomationElement root, params string[] values)
        {
            var names = new List<Condition>();
            foreach (var name in values)
                names.Add(new PropertyCondition(AutomationElement.NameProperty, name));
            return root.FindFirst(TreeScope.Descendants, new AndCondition(
                new PropertyCondition(AutomationElement.IsOffscreenProperty, false), new OrCondition(names.ToArray()))) != null;
        }

        private static bool HasControls(IntPtr hwnd)
        {
            try
            {
                var root = AutomationElement.FromHandle(hwnd);
                return HasVisibleControl(root, "离开会议", "结束会议", "退出会议", "Leave Meeting", "End Meeting") ||
                    (HasVisibleControl(root, "离开", "结束", "Leave", "End") &&
                     HasVisibleControl(root, "解除静音", "静音", "开启视频", "关闭视频", "共享屏幕", "Mute", "Unmute", "Share Screen"));
            }
            catch { return false; }
        }

        private static IntPtr Detect(IntPtr known)
        {
            var ids = new HashSet<uint>();
            foreach (var p in Process.GetProcessesByName("wemeetapp"))
                using (p) { ids.Add((uint)p.Id); }
            if (ids.Count == 0) return IntPtr.Zero;
            var candidates = new List<IntPtr>();
            EnumWindows(delegate(IntPtr hwnd, IntPtr unused) {
                uint pid;
                Win32.GetWindowThreadProcessId(hwnd, out pid);
                if (ids.Contains(pid) && Win32.IsWindowVisible(hwnd)) candidates.Add(hwnd);
                return true;
            }, IntPtr.Zero);
            if (known != IntPtr.Zero && candidates.Remove(known)) candidates.Insert(0, known);
            foreach (var hwnd in candidates)
            {
                var title = new StringBuilder(256);
                var cls = new StringBuilder(120);
                GetWindowText(hwnd, title, title.Capacity);
                GetClassName(hwnd, cls, cls.Capacity);
                string text = title.ToString();
                if (Excluded(text)) continue;
                if (LooksLikeMeeting(text, cls.ToString(), false) || (text.Length > 0 && HasControls(hwnd))) return hwnd;
            }
            return IntPtr.Zero;
        }

        private static MeetingPrompt _prompt;
        private static bool _active, _notified, _dark;
        private static volatile bool _monitor;
        private static string _notice;
        private static DateTime _expiry;
        private static int _hits, _misses;
        private static void Dismiss()
        {
            if (_prompt != null && !_prompt.IsDisposed) _prompt.Close();
            _prompt = null;
        }

        private static void Observe(bool inCall)
        {
            if (!inCall)
            {
                _hits = 0;
                if (++_misses >= 4) { _notified = false; Dismiss(); }
                return;
            }
            _misses = 0;
            if (++_hits < 2 || _notified || _notice == null) return;
            _notified = true;
            if (_active) return;
            _expiry = DateTime.UtcNow.AddSeconds(40);
            _prompt = new MeetingPrompt(_notice, _dark);
            _prompt.Show();
        }

        public static void Run()
        {
            using (var dispatcher = new Control())
            using (var tray = new StandbyTray())
            using (var timer = new System.Windows.Forms.Timer { Interval = 1000 })
            {
                var handle = dispatcher.Handle;
                bool ready = false;
                timer.Tick += delegate { if (_prompt != null && DateTime.UtcNow > _expiry) Dismiss(); };
                timer.Start();
                var reader = new Thread(delegate() {
                    try
                    {
                        var serializer = new JavaScriptSerializer();
                        using (var stream = new StreamReader(Console.OpenStandardInput(), Encoding.UTF8))
                        {
                            string line;
                            while ((line = stream.ReadLine()) != null)
                            {
                                Dictionary<string, object> state;
                                try { state = serializer.Deserialize<Dictionary<string, object>>(line); }
                                catch { continue; }
                                if (state == null || !state.ContainsKey("active") || !state.ContainsKey("monitor") ||
                                    !state.ContainsKey("captions") || !state.ContainsKey("notice")) continue;
                                dispatcher.BeginInvoke((MethodInvoker)delegate {
                                    _active = Object.Equals(state["active"], true);
                                    _monitor = Object.Equals(state["monitor"], true);
                                    _notice = state["notice"] as string;
                                    object mode;
                                    var config = new OverlayConfig();
                                    if (state.TryGetValue("theme", out mode)) config.dshThemeMode = mode as string;
                                    _dark = config.ResolveDark();
                                    tray.Sync(_active, Object.Equals(state["captions"], true), _monitor, _dark);
                                    if (!_monitor)
                                    {
                                        _hits = _misses = 0;
                                        _notified = false;
                                        Dismiss();
                                    }
                                    else if (_active) { if (_hits > 0) _notified = true; Dismiss(); }
                                    else if (_prompt != null && !_prompt.IsDisposed) _prompt.UpdateNotice(_notice, _dark);
                                    if (!ready) { ready = true; IpcOut.SendSimple("watch_ready"); }
                                });
                            }
                        }
                    }
                    catch { }
                    try { dispatcher.BeginInvoke((MethodInvoker)delegate { Dismiss(); Application.ExitThread(); }); } catch { }
                });
                reader.IsBackground = true;
                reader.Start();
                var scanner = new Thread(delegate() {
                    IntPtr known = IntPtr.Zero;
                    for (;;)
                    {
                        try
                        {
                            if (_monitor)
                            {
                                known = Detect(known);
                                bool found = known != IntPtr.Zero;
                                dispatcher.BeginInvoke((MethodInvoker)delegate { if (_monitor) Observe(found); });
                            }
                            else known = IntPtr.Zero;
                        }
                        catch { }
                        Thread.Sleep(3000);
                    }
                });
                scanner.SetApartmentState(ApartmentState.MTA);
                scanner.IsBackground = true;
                scanner.Start();
                Application.Run();
            }
        }
    }
}
