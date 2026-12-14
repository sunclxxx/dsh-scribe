using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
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
        private readonly System.Windows.Forms.Timer _motion = new System.Windows.Forms.Timer { Interval = 16 };
        private readonly System.Windows.Forms.Timer _expiry = new System.Windows.Forms.Timer();
        private readonly System.Windows.Forms.Timer _hideDelay = new System.Windows.Forms.Timer { Interval = 3000 };
        private readonly Stopwatch _time = new Stopwatch();
        private enum Target { None, Orb, Body, Accept, Decline, Error }
        private Target _pressed;
        private Point _anchor, _grab, _origin;
        private bool _dark, _orb, _resume, _dragging, _left, _hover;
        private string _edge = "";
        private string _notice = "", _error = "";
        // A single animation runs from -1 (half hidden) through 0 (ball) to 1 (prompt).
        private double _fraction, _from, _to;
        private int _opacity = 88, _size = 48;
        private Rectangle _yes, _no;
        private int Diameter { get { return Px(_size); } }
        public bool Asking { get; private set; }

        public MeetingPrompt() : base(48, 48)
        {
            Text = "听译助手 · 悬浮球";
            _anchor = Location;
            _motion.Tick += delegate {
                double duration = (_to > 0 || _from > 0) ? 230.0 : 160.0;
                double t = Math.Min(1, _time.Elapsed.TotalMilliseconds / duration);
                _fraction = _from + (_to - _from) * (1 - Math.Pow(1 - t, 3));
                if (t >= 1) { _motion.Stop(); _fraction = _to; }
                Reflow();
            };
            _expiry.Tick += delegate { Dismiss(); };
            _hideDelay.Tick += delegate {
                _hideDelay.Stop();
                if (CanTuck) Animate(-1);
            };
        }

        private bool CanTuck
        {
            get { return Visible && _orb && !_hover && !_dragging && _pressed == Target.None &&
                !_motion.Enabled && _to == 0 && _fraction == 0; }
        }

        private void ScheduleHide()
        {
            if (CanTuck) _hideDelay.Start();
            else _hideDelay.Stop();
        }

        public void Configure(bool orb, bool resume, string notice, bool dark, int opacity, int size, int x, int y, string edge = "")
        {
            if ((!orb || size != _size) && _to <= 0 && (_to < 0 || _fraction < 0))
            {
                _motion.Stop();
                _fraction = _to = 0;
            }
            _orb = orb;
            _resume = resume;
            _notice = notice;
            _dark = dark;
            _opacity = Math.Max(20, Math.Min(100, opacity));
            _size = Math.Max(36, Math.Min(80, size));
            if (_pressed == Target.None)
            {
                var area = Screen.PrimaryScreen.WorkingArea;
                bool initial = x == -1 && y == -1 && String.IsNullOrEmpty(edge);
                _anchor = initial ? new Point(area.Right - Diameter, area.Top + (area.Height - Diameter) / 2) : new Point(x, y);
                _edge = initial ? "right" : edge;
            }
            Reflow();
        }

        private Point ClampOrb(Point p, Rectangle area)
        {
            return new Point(Math.Max(area.Left, Math.Min(area.Right - Diameter, p.X)),
                Math.Max(area.Top, Math.Min(area.Bottom - Diameter, p.Y)));
        }

        // Keep the saved anchor at the full ball's top-left, independent of animation.
        private void DockOrb(Rectangle area, string edge)
        {
            _anchor = ClampOrb(_anchor, area);
            int right = area.Right - Diameter, bottom = area.Bottom - Diameter;
            if (edge != "left" && edge != "right" && edge != "top" && edge != "bottom")
            {
                int l = _anchor.X - area.Left, r = right - _anchor.X;
                int t = _anchor.Y - area.Top, b = bottom - _anchor.Y;
                int nearest = Math.Min(Math.Min(l, r), Math.Min(t, b));
                edge = nearest == l ? "left" : nearest == r ? "right" : nearest == t ? "top" : "bottom";
            }
            _edge = edge;
            if (edge == "left") _anchor.X = area.Left;
            else if (edge == "right") _anchor.X = right;
            else if (edge == "top") _anchor.Y = area.Top;
            else _anchor.Y = bottom;
        }

        private void Reflow()
        {
            var area = Screen.FromPoint(_anchor).WorkingArea;
            if (!_dragging) DockOrb(area, _edge);
            int d = Diameter, left = _anchor.X - area.Left, right = area.Right - _anchor.X - d;
            _left = left > right;
            // Limit the extension, never shift the fish to make the prompt fit.
            int room = Math.Max(0, Math.Max(left, right));
            int extra = Math.Min(room, Px(252) + Math.Max(0, d - Px(48)) / 2);
            int extension = (int)Math.Round(extra * Math.Max(0, _fraction));
            _frame = new Rectangle(_anchor.X - (_left ? extension : 0), _anchor.Y, d + extension, d);

            // Crop the native surface itself. The concealed portion must not intercept
            // clicks on the taskbar or bleed onto the next monitor at a shared edge.
            if (_fraction < 0)
            {
                int cut = (int)Math.Floor(-_fraction * d / 2);
                if (_edge == "left" || _edge == "right") _frame.Width -= cut;
                else _frame.Height -= cut;
                if (_edge == "right") _frame.X += cut;
                if (_edge == "bottom") _frame.Y += cut;
            }
            if (!_orb && !_dragging && _fraction <= 0 && _to <= 0)
            {
                _hideDelay.Stop();
                _hover = false;
                Hide();
                return;
            }
            if (!Visible) { Bounds = _frame; Show(); }
            else { RenderFrame(); if (Bounds != _frame) UpdateBounds(); }
            ScheduleHide();
        }

        private Rectangle _frame;
        protected override Rectangle FrameBounds { get { return _frame; } }

        protected override void WndProc(ref Message m)
        {
            base.WndProc(ref m);
            // Re-anchor an idle button after a display is removed or the work area changes.
            if ((m.Msg == 0x007E || m.Msg == 0x001A) && IsHandleCreated && Visible && !IsDisposed)
                BeginInvoke((MethodInvoker)delegate { if (!IsDisposed && !Disposing) Reflow(); });
        }

        public void Expand(string error = "")
        {
            _error = error ?? "";
            Asking = _error.Length == 0;
            _expiry.Stop();
            _expiry.Interval = Asking ? 40000 : 5200;
            if (!_dragging) _expiry.Start();
            Animate(1);
        }
        public void Dismiss()
        {
            _expiry.Stop();
            Asking = false;
            if (_to > 0) Animate(0);
        }
        private void Animate(double target)
        {
            _hideDelay.Stop();
            _to = target;
            if (_dragging) return;
            _from = _fraction;
            _time.Restart();
            _motion.Start();
            Reflow();
        }

        private Target Hit(Point p)
        {
            if (!ClientRectangle.Contains(p)) return Target.None;
            if (_fraction <= 0 && _to <= 0) return Target.Orb;
            if (_motion.Enabled) return Target.Body;
            if (!Asking) return Target.Error;
            if (_yes.Contains(p)) return Target.Accept;
            if (_no.Contains(p)) return Target.Decline;
            return Target.Body;
        }

        protected override void OnMouseEnter(EventArgs e)
        {
            base.OnMouseEnter(e);
            _hover = true;
            _hideDelay.Stop();
            if (_to < 0) Animate(0);
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            _hover = false;
            ScheduleHide();
        }

        protected override bool ActionAt(Point p) { return ClientRectangle.Contains(p); }
        protected override void OnMouseDown(MouseEventArgs e)
        {
            if (e.Button != MouseButtons.Left) return;
            _pressed = Hit(e.Location);
            if (_pressed == Target.None) return;
            _hideDelay.Stop();
            _origin = _anchor;
            _grab = PointToScreen(e.Location);
            Capture = true;
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            if (_pressed == Target.None || !Capture) { base.OnMouseMove(e); return; }
            var cursor = PointToScreen(e.Location);
            int dx = cursor.X - _grab.X, dy = cursor.Y - _grab.Y;
            if (!_dragging && Math.Abs(dx) + Math.Abs(dy) <= Px(4)) return;

            // Keep the grip on the fish. A drag from the text brings the ball to the pointer.
            int offset = _grab.X - _origin.X;
            if (offset < 0 || offset >= Diameter) offset = Diameter / 2;
            _anchor = ClampOrb(new Point(cursor.X - offset, _origin.Y + dy), Screen.FromPoint(cursor).WorkingArea);
            if (!_dragging)
            {
                _dragging = true;
                Cursor = Cursors.SizeAll;
                _motion.Stop();
                _expiry.Stop();
                if (_to < 0) _to = 0;
                _fraction = 0;
                Reflow();
            }
            else if (_frame.Location != _anchor) _frame.Location = Location = _anchor;
        }

        private void FinishPress()
        {
            _pressed = Target.None;
            Capture = false;
            if (Disposing || IsDisposed) return;
            if (!_dragging) { ScheduleHide(); return; }
            _dragging = false;
            Cursor = Cursors.Hand;
            string previous = _edge;
            DockOrb(Screen.FromPoint(_anchor).WorkingArea, "");
            _hover = new Rectangle(_anchor, new Size(Diameter, Diameter)).Contains(MousePosition);
            if (_anchor != _origin || _edge != previous) IpcOut.Send(new Dictionary<string, object> {
                { "type", "orb_moved" }, { "x", _anchor.X }, { "y", _anchor.Y }, { "edge", _edge } });
            // Detection may have been dismissed or newly triggered while the user was dragging.
            if (_to > 0) { _expiry.Start(); Animate(1); }
            else Reflow();
        }

        protected override void OnMouseCaptureChanged(EventArgs e)
        {
            if (!Capture && _pressed != Target.None) FinishPress();
            base.OnMouseCaptureChanged(e);
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            if (_pressed == Target.None || e.Button != MouseButtons.Left) return;
            Target clicked = !_dragging && Hit(e.Location) == _pressed ? _pressed : Target.None;
            FinishPress();
            if (clicked == Target.Orb) IpcOut.SendSimple("orb_open");
            else if (clicked == Target.Accept || clicked == Target.Decline || clicked == Target.Error)
            {
                if (clicked == Target.Accept) IpcOut.SendSimple("meeting_accept");
                Dismiss();
            }
        }

        private void Choice(Graphics g, Rectangle r, bool yes)
        {
            Color c = yes ? (_dark ? Color.FromArgb(70, 222, 148) : Color.FromArgb(0, 142, 82))
                : (_dark ? Color.FromArgb(255, 110, 114) : Color.FromArgb(220, 49, 62));
            float mid = r.Width / 2f, x = r.Left + mid, y = r.Top + mid;
            using (var ink = new SolidBrush(Color.FromArgb(Hot(r) ? 54 : 14, c)))
                g.FillEllipse(ink, r);
            using (var p = new Pen(c, 1.6f * ScaleFactor))
            {
                p.StartCap = p.EndCap = LineCap.Round;
                p.LineJoin = LineJoin.Round;
                g.DrawEllipse(p, r);
                float s = mid * .37f;
                p.Width = 2.2f * ScaleFactor;
                if (yes) g.DrawLines(p, new [] { new PointF(x - s, y), new PointF(x - .25f*s, y + .7f*s), new PointF(x + s, y - .65f*s) });
                else {
                    g.DrawLine(p, x-s*.8f, y-s*.8f, x+s*.8f, y+s*.8f);
                    g.DrawLine(p, x-s*.8f, y+s*.8f, x+s*.8f, y-s*.8f);
                }
            }
        }

        protected override void DrawSurface(Graphics g)
        {
            int h = Diameter, w = Math.Max(h, _frame.Width), a = (int)Math.Round(255 * _opacity / 100.0);
            if (_fraction < 0 && (_edge == "left" || _edge == "top"))
                g.TranslateTransform(_frame.Width - h, _frame.Height - h);
            var theme = ScribeTheme.For(_dark);
            using (var shape = UiDraw.CreatePill(new RectangleF(1, 1, w - 2, h - 2)))
            using (var bg = new SolidBrush(Color.FromArgb(a, theme.Surface)))
            using (var outline = new Pen(Color.FromArgb(a / 4, theme.Ink), ScaleFactor))
            {
                g.FillPath(bg, shape);
                g.DrawPath(outline, shape);
                g.SetClip(shape);
            }
            int icon = _left ? w - h : 0;
            int art = Math.Max(Px(28), (h * 3 + 2) / 4);
            int inset = (h - art) / 2;
            UiDraw.DrawBrandIcon(g, icon + inset, inset, art, _dark, 1f);
            if (_fraction <= 0) return;
            // Slide the contents out from behind the stationary fish.
            int start = _left ? 0 : h, end = _left ? w - h : w;
            if (end <= start) return;
            g.SetClip(new Rectangle(start, 0, end-start, h), System.Drawing.Drawing2D.CombineMode.Intersect);
            int x = start + (_left ? Math.Max(Px(18), h / 3) : Px(4));
            if (!String.IsNullOrEmpty(_error))
            {
                int height = Math.Min(Px(36), h - Px(4));
                LabelText(g, _error, Small, theme.Ink, new Rectangle(x, (h-height)/2, end-x-Px(12), height), true);
                return;
            }
            int button = Math.Min(h - Px(10), Math.Min(Px(34), Math.Max(Px(30), h / 2)));
            int margin = _left ? Px(5) : Math.Max(Px(11), (h - button) / 2);
            int bx = end - margin - 2 * button - Px(9);
            _yes = new Rectangle(bx, (h - button) / 2, button, button);
            _no = new Rectangle(bx + button + Px(9), _yes.Y, button, button);
            int top = Math.Max(0, (h - Px(40)) / 2);
            int mid = h / 2 + Px(1);
            int width = bx - x - Px(5);
            LabelText(g, _resume ? "继续会议记录？" : "记录腾讯会议？", Heading, theme.Ink, new Rectangle(x, top, width, mid-top));
            LabelText(g, _notice, Small, theme.Secondary, new Rectangle(x, mid, width, h-top-mid));
            Choice(g, _yes, true);
            Choice(g, _no, false);
        }
        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; Dismiss(); }
            base.OnFormClosing(e);
        }
        protected override void Dispose(bool disposing)
        {
            if (disposing) { _motion.Dispose(); _expiry.Dispose(); _hideDelay.Dispose(); }
            base.Dispose(disposing);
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

        // Qt 6 can expose an entire in-call view with unnamed buttons. Match
        // independent room features, never the Qt shell or an arbitrary title.
        internal static bool HasRoomLayout(IEnumerable<string> classes)
        {
            bool stage = false, participants = false, chat = false, room = false;
            foreach (var cls in classes)
            {
                switch (cls)
                {
                    case "schedule_meeting::HomeMeetingListWidget":
                    case "schedule_meeting::HomeMeetingListExtensionQTView": return false;
                    case "AudioLayoutWidget": case "AudioDiffableGridWidget":
                    case "VideoLayoutWidget": case "VideoDiffableGridWidget": stage = true; break;
                    case "AudioItemWidget": case "VideoItemWidget":
                    case "QtView::PureAudioSpeakingMembersTipsExtensionWidget": participants = true; break;
                    case "chat::InMeetingBulletDesktopContentExtensionQTView": chat = true; break;
                    case "join_meeting::InMeetingWaitingRoomExtensionQTView": room = true; break;
                }
            }
            return (stage && participants && (chat || room)) || (chat && room);
        }

        private static IEnumerable<string> RoomClasses(AutomationElement root)
        {
            var cache = new CacheRequest();
            cache.Add(AutomationElement.ClassNameProperty);
            cache.AutomationElementMode = AutomationElementMode.None;
            AutomationElementCollection children;
            using (cache.Activate()) children = root.FindAll(TreeScope.Descendants, Condition.TrueCondition);
            foreach (AutomationElement child in children) yield return child.Cached.ClassName;
        }

        private static bool HasControls(IntPtr hwnd)
        {
            try
            {
                var root = AutomationElement.FromHandle(hwnd);
                return HasRoomLayout(RoomClasses(root)) ||
                    HasVisibleControl(root, "离开会议", "结束会议", "退出会议", "Leave Meeting", "End Meeting") ||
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
                string windowClass = cls.ToString();
                if (LooksLikeMeeting(text, windowClass, false)) return hwnd;
                if ((text.Length > 0 || windowClass.StartsWith("Qt", StringComparison.Ordinal)) && HasControls(hwnd)) return hwnd;
            }
            return IntPtr.Zero;
        }

        private static MeetingPrompt _prompt;
        private static bool _active, _notified, _dark, _inRoom;
        private static volatile bool _monitor;
        private static readonly ManualResetEvent Scan = new ManualResetEvent(false);
        private static string _notice;
        private static int _hits, _misses;
        private static void Dismiss()
        {
            if (_prompt != null && !_prompt.IsDisposed && _prompt.Asking) _prompt.Dismiss();
        }

        private static IntPtr _room;
        private static void ObserveWindow(IntPtr hwnd)
        {
            // A rapid rejoin can replace the meeting window before the usual
            // four missed polls. Require two hits on the new window as well.
            if (hwnd != IntPtr.Zero && _room != hwnd)
            {
                _room = hwnd;
                _hits = 0;
                _notified = false;
                Dismiss();
            }
            Observe(hwnd != IntPtr.Zero);
        }

        private static void ReportRoom(bool present)
        {
            if (present == _inRoom) return;
            _inRoom = present;
            IpcOut.SendSimple(present ? "meeting_present" : "meeting_left");
        }

        private static void Observe(bool inCall)
        {
            if (!inCall)
            {
                _hits = 0;
                if (++_misses >= 4) { _notified = false; ReportRoom(false); Dismiss(); }
                return;
            }
            _misses = 0;
            if (++_hits < 2) return;
            ReportRoom(true);
            if (_notified || _notice == null) return;
            _notified = true;
            if (_active) return;
            if (_prompt == null) _prompt = new MeetingPrompt();
            _prompt.Expand();
        }

        private static int Number(Dictionary<string, object> config, string key, int fallback)
        {
            object value;
            return config.TryGetValue(key, out value) && value is int ? (int)value : fallback;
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
                                    if (_prompt == null) _prompt = new MeetingPrompt();
                                    _prompt.Configure(state.TryGetValue("orb", out mode) && Object.Equals(mode, true),
                                        state.TryGetValue("resume", out mode) && Object.Equals(mode, true),
                                        _notice, _dark, Number(state, "opacity", 88), Number(state, "size", 48),
                                        Number(state, "x", -1), Number(state, "y", -1),
                                        state.TryGetValue("edge", out mode) ? mode as string : "");
                                    if (_monitor) Scan.Set(); else Scan.Reset();
                                    if (!_monitor)
                                    {
                                        _hits = _misses = 0;
                                        ReportRoom(false);
                                        _notified = false;
                                        Dismiss();
                                    }
                                    else if (_active) { if (_hits > 0) _notified = true; Dismiss(); }
                                    if (state.TryGetValue("error", out mode) && !String.IsNullOrEmpty(mode as string))
                                        _prompt.Expand((string)mode);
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
                            Scan.WaitOne();
                            if (_monitor)
                            {
                                known = Detect(known);
                                IntPtr found = known;
                                dispatcher.BeginInvoke((MethodInvoker)delegate { if (_monitor) ObserveWindow(found); });
                            }
                            else known = IntPtr.Zero;
                        }
                        catch { }
                        Thread.Sleep(1800);
                    }
                });
                scanner.SetApartmentState(ApartmentState.MTA);
                scanner.IsBackground = true;
                scanner.Start();
                try { Application.Run(); }
                finally { if (_prompt != null) _prompt.Dispose(); }
            }
        }
    }
}
