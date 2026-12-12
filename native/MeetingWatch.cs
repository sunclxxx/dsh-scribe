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
        public MeetingPrompt(string notice, bool dark) : base(342, 158)
        {
            Text = "听译助手 · 入会提醒";
            _notice = notice;
            _dark = dark;
            _yes = new Rectangle(Width - Px(104), Px(114), Px(90), Px(30));
            _no = new Rectangle(Width - Px(194), Px(114), Px(82), Px(30));
            // Only a visible prompt needs an expiry timer.
            var expiry = new System.Windows.Forms.Timer { Interval = 40000 };
            expiry.Tick += delegate { Close(); };
            Shown += delegate { if (!IsDisposed) expiry.Start(); };
            Disposed += delegate { expiry.Dispose(); };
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
            UiDraw.DrawBrandIcon(g, Px(14), Px(12), Px(20), _dark, 1);
            LabelText(g, "听译助手  ·  腾讯会议", Small, t.Muted, new Rectangle(Px(41), Px(10), Width - Px(54), Px(23)));
            LabelText(g, "开始记录这场会议？", Heading, t.Ink, new Rectangle(Px(15), Px(37), Width - Px(30), Px(24)));
            LabelText(g, _notice, Small, t.Secondary, new Rectangle(Px(15), Px(63), Width - Px(30), Px(48)), true);
            ScribeTheme.Button(g, _yes, ScaleFactor, Small, "开始记录", Hot(_yes) ? t.AccentHover : t.Accent, t.OnAccent);
            ScribeTheme.Button(g, _no, ScaleFactor, Small, "暂不开启", Hot(_no) ? t.Hover : t.Tint, t.Secondary);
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
            _prompt = new MeetingPrompt(_notice, _dark);
            _prompt.Show();
        }

        public static void Run()
        {
            using (var dispatcher = new Control())
            {
                var handle = dispatcher.Handle;
                bool ready = false;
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
                                    !state.ContainsKey("notice")) continue;
                                dispatcher.BeginInvoke((MethodInvoker)delegate {
                                    _active = Object.Equals(state["active"], true);
                                    _monitor = Object.Equals(state["monitor"], true);
                                    _notice = state["notice"] as string;
                                    object mode;
                                    var config = new OverlayConfig();
                                    if (state.TryGetValue("theme", out mode)) config.dshThemeMode = mode as string;
                                    _dark = config.ResolveDark();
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
