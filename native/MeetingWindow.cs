using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Windows.Forms;

namespace DshCaptions
{
    // Layered top-level surfaces keep the text independent from the backdrop.
    internal abstract class MeetingPanel : Form
    {
        protected readonly float ScaleFactor;
        protected readonly Font Heading, Small;
        protected Font Body;
        private Point _grab;
        private Rectangle _origin;
        private AnchorStyles _edge;
        private bool _pressed;
        protected bool Adjusting { get; private set; }
        protected virtual bool Resizable { get { return false; } }
        protected virtual int TitleRight { get { return Width - Px(90); } }
        protected virtual bool ActionAt(Point p) { return false; }
        protected virtual void SaveBounds() { }

        protected int Px(int value) { return (int)Math.Round(value * ScaleFactor); }
        protected override bool ShowWithoutActivation { get { return true; } }
        protected override CreateParams CreateParams
        {
            get
            {
                var cp = base.CreateParams;
                cp.ExStyle |= Win32.WS_EX_NOACTIVATE | Win32.WS_EX_TOOLWINDOW | Win32.WS_EX_LAYERED;
                return cp;
            }
        }

        protected MeetingPanel(int w, int h)
        {
            AutoScaleMode = AutoScaleMode.None;
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            TopMost = true;
            SetStyle(ControlStyles.Opaque | ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint, true);
            StartPosition = FormStartPosition.Manual;
            var area = Screen.PrimaryScreen.WorkingArea;
            Location = area.Location;
            ScaleFactor = Win32.GetDpiScale(Handle);
            if (ScaleFactor < .5f) ScaleFactor = 1f;
            Heading = new Font("Microsoft YaHei UI", Px(14), FontStyle.Bold, GraphicsUnit.Pixel);
            Body = new Font("Microsoft YaHei UI", Px(14), GraphicsUnit.Pixel);
            Small = new Font("Microsoft YaHei UI", Px(12), GraphicsUnit.Pixel);
            int gap = Px(32);
            Size = new Size(Math.Min(Px(w), area.Width - 2 * gap), Math.Min(Px(h), area.Height - 2 * gap));
            Location = new Point(area.Right - Width - gap, area.Top + gap);
        }

        private Bitmap _surface;
        private bool _queued, _painting;
        private Point _hot = new Point(-1, -1);
        protected bool Hot(Rectangle rect) { return rect.Contains(_hot); }
        protected abstract void DrawSurface(Graphics g);

        // Coalesce streaming text and pointer updates. Moving an unchanged panel needs no new bitmap.
        protected void QueueFrame()
        {
            if (_queued || !Visible || !IsHandleCreated || IsDisposed || Disposing) return;
            _queued = true;
            BeginInvoke((MethodInvoker)delegate { _queued = false; RenderFrame(); });
        }

        protected virtual Rectangle FrameBounds { get { return Bounds; } }

        protected void RenderFrame()
        {
            if (_painting || !Visible || IsDisposed || Disposing || !IsHandleCreated || Width < 2 || Height < 2) return;
            _painting = true;
            try
            {
                Rectangle frame = FrameBounds;
                if (_surface == null || _surface.Size != frame.Size)
                {
                    if (_surface != null) _surface.Dispose();
                    _surface = new Bitmap(frame.Width, frame.Height, PixelFormat.Format32bppPArgb);
                }
                using (var g = Graphics.FromImage(_surface))
                {
                    g.Clear(Color.Transparent);
                    g.SmoothingMode = SmoothingMode.AntiAlias;
                    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    g.TextRenderingHint = TextRenderingHint.AntiAlias;
                    DrawSurface(g);
                }
                if (!UiDraw.Publish(Handle, _surface, frame.X, frame.Y))
                    throw new System.ComponentModel.Win32Exception();
            }
            finally { _painting = false; }
        }

        protected override void OnVisibleChanged(EventArgs e)
        {
            base.OnVisibleChanged(e);
            if (Visible) RenderFrame();
        }

        protected override void OnSizeChanged(EventArgs e)
        {
            base.OnSizeChanged(e);
            QueueFrame();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            if (_surface != null) e.Graphics.DrawImageUnscaled(_surface, 0, 0);
        }

        private void Track(Point p)
        {
            if (ActionAt(_hot) || ActionAt(p))
            {
                bool changed = ActionAt(_hot) != ActionAt(p) || Math.Abs(_hot.X - p.X) > Px(10) || Math.Abs(_hot.Y - p.Y) > Px(10);
                _hot = p;
                if (changed) QueueFrame();
            }
        }
        protected override void OnMouseLeave(EventArgs e) { Track(new Point(-1, -1)); base.OnMouseLeave(e); }

        private AnchorStyles HitEdge(Point p)
        {
            if (!Resizable) return AnchorStyles.None;
            int strip = Px(6);
            var edge = AnchorStyles.None;
            if (p.X < strip) edge |= AnchorStyles.Left;
            if (p.X >= Width - strip) edge |= AnchorStyles.Right;
            if (p.Y < strip) edge |= AnchorStyles.Top;
            if (p.Y >= Height - strip) edge |= AnchorStyles.Bottom;
            if (p.X >= Width - Px(17) && p.Y >= Height - Px(17)) edge = AnchorStyles.Right | AnchorStyles.Bottom;
            return edge;
        }

        private Cursor CursorAt(Point p)
        {
            switch (HitEdge(p))
            {
                case AnchorStyles.Left: case AnchorStyles.Right: return Cursors.SizeWE;
                case AnchorStyles.Top: case AnchorStyles.Bottom: return Cursors.SizeNS;
                case AnchorStyles.Left | AnchorStyles.Bottom:
                case AnchorStyles.Right | AnchorStyles.Top: return Cursors.SizeNESW;
                case AnchorStyles.Left | AnchorStyles.Top:
                case AnchorStyles.Right | AnchorStyles.Bottom: return Cursors.SizeNWSE;
                default: return ActionAt(p) ? Cursors.Hand : p.Y < Px(44) && p.X < TitleRight ? Cursors.SizeAll : Cursors.Default;
            }
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            if (e.Button != MouseButtons.Left) return;
            _edge = HitEdge(e.Location);
            _pressed = _edge == AnchorStyles.None && ActionAt(e.Location);
            _grab = PointToScreen(e.Location);
            _origin = Bounds;
            Adjusting = !_pressed && (_edge != AnchorStyles.None || (e.Y <= Px(44) && e.X < TitleRight));
            if (Adjusting || _pressed) Capture = true;
        }

        internal Rectangle ResizeFrom(Rectangle origin, AnchorStyles edge, int dx, int dy, Rectangle area)
        {
            bool left = (edge & AnchorStyles.Left) != 0;
            bool top = (edge & AnchorStyles.Top) != 0;
            int width = origin.Width, height = origin.Height;
            if (left || (edge & AnchorStyles.Right) != 0)
                width = Math.Min(left ? origin.Right - area.Left : area.Right - origin.Left,
                    Math.Max(Px(320), Math.Min(Px(1200), width + (left ? -dx : dx))));
            if (top || (edge & AnchorStyles.Bottom) != 0)
                height = Math.Min(top ? origin.Bottom - area.Top : area.Bottom - origin.Top,
                    Math.Max(Px(220), Math.Min(Px(960), height + (top ? -dy : dy))));
            return new Rectangle(left ? origin.Right - width : origin.Left, top ? origin.Bottom - height : origin.Top, width, height);
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            if (!Adjusting || !Capture) { Cursor = CursorAt(e.Location); Track(e.Location); return; }
            Point cursor = Control.MousePosition;
            int dx = cursor.X - _grab.X, dy = cursor.Y - _grab.Y;
            if (_edge != AnchorStyles.None)
            {
                Bounds = ResizeFrom(_origin, _edge, dx, dy, Screen.FromRectangle(_origin).WorkingArea);
                return;
            }
            var area = Screen.FromPoint(cursor).WorkingArea;
            Location = new Point(Math.Max(area.Left, Math.Min(area.Right - Width, _origin.X + dx)),
                                 Math.Max(area.Top, Math.Min(area.Bottom - Height, _origin.Y + dy)));
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            bool clicked = _pressed && e.Button == MouseButtons.Left && ActionAt(e.Location) &&
                Math.Abs(PointToScreen(e.Location).X - _grab.X) < Px(12) && Math.Abs(PointToScreen(e.Location).Y - _grab.Y) < Px(12);
            FinishDrag();
            Capture = false;
            if (clicked) ClickAt(e.Location);
        }
        protected virtual void ClickAt(Point p) { }
        private void FinishDrag()
        {
            bool changed = Adjusting && Bounds != _origin;
            Adjusting = _pressed = false;
            if (changed && !Disposing && !IsDisposed) SaveBounds();
        }
        protected override void OnMouseCaptureChanged(EventArgs e) { if (!Capture) FinishDrag(); }

        protected void LabelText(Graphics g, string value, Font font, Color color, Rectangle rect,
            bool wrap = false, Color outline = default(Color), float stroke = 0)
        {
            if (rect.Width <= 0 || rect.Height <= 0 || String.IsNullOrEmpty(value)) return;
            using (var format = new StringFormat(StringFormat.GenericTypographic))
            using (var ink = new SolidBrush(color))
            {
                format.Trimming = StringTrimming.EllipsisCharacter;
                format.FormatFlags = wrap ? StringFormatFlags.LineLimit : StringFormatFlags.NoWrap;
                format.LineAlignment = wrap ? StringAlignment.Near : StringAlignment.Center;
                SubtitleText.Draw(g, value, font, ink, rect, format, outline, stroke);
            }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                if (_surface != null) { _surface.Dispose(); _surface = null; }
                Heading.Dispose();
                Body.Dispose();
                Small.Dispose();
            }
            base.Dispose(disposing);
        }
    }

    // A layered, non-activating window cannot host an IME text control directly.
    // This narrow owned editor occupies only the input rail while it has focus.
    internal sealed class NoteEditor : Form
    {
        private sealed class PasteBox : TextBox
        {
            public Action PasteContent;
            protected override void WndProc(ref Message m)
            {
                if (m.Msg == 0x302) { PasteContent(); return; }
                base.WndProc(ref m);
            }
        }
        private readonly PasteBox _text = new PasteBox();
        private readonly Button _add = new Button(), _clip = new Button();
        private readonly PictureBox _thumb = new PictureBox();
        private readonly float _scale;
        private readonly string _id;
        private readonly Action<string> _message;
        private bool _sending;
        private int D(int v) { return (int)Math.Round(v * _scale); }
        public bool HasDraft { get { return _thumb.Image != null || !String.IsNullOrWhiteSpace(_text.Text); } }
        public bool Busy { get { return _sending; } }

        public NoteEditor(float scale, string id, Action<string> message)
        {
            _scale = scale;
            _id = id;
            _message = message;
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            AutoScaleMode = AutoScaleMode.None;
            ShowInTaskbar = false;
            TopMost = true;
            Text = "会议补记";
            Font = new Font("Microsoft YaHei UI", D(12), GraphicsUnit.Pixel);
            _text.BorderStyle = BorderStyle.None;
            _text.Multiline = true;
            _text.MaxLength = 4000;
            _text.AccessibleName = "粘贴文字或图片";
            _text.PasteContent = Paste;
            _text.KeyDown += delegate(object sender, KeyEventArgs e) {
                if ((e.Control && e.KeyCode == Keys.V) || (e.Shift && e.KeyCode == Keys.Insert))
                { e.SuppressKeyPress = true; Paste(); }
                else if (e.KeyCode == Keys.Escape) { e.SuppressKeyPress = true; Hide(); }
                else if (e.KeyCode == Keys.Enter && !e.Shift) { e.SuppressKeyPress = true; Submit(); }
            };
            _thumb.SizeMode = PictureBoxSizeMode.Zoom;
            _thumb.AccessibleName = "点击移除图片";
            _thumb.Cursor = Cursors.Hand;
            _thumb.Click += delegate { Attach(null); _text.Focus(); };
            foreach (var b in new [] { _add, _clip })
            {
                b.FlatStyle = FlatStyle.Flat;
                b.FlatAppearance.BorderSize = 0;
                b.Cursor = Cursors.Hand;
                b.Padding = Padding.Empty;
            }
            _clip.Text = "粘贴";
            _clip.Click += delegate { Paste(); _text.Focus(); };
            _add.Text = "添加";
            _add.Click += delegate { Submit(); };
            Controls.AddRange(new Control[] { _text, _clip, _thumb, _add });
            Deactivate += delegate { if (!IsDisposed && !Disposing) Hide(); };
            VisibleChanged += delegate { if (!IsDisposed && !Disposing) _message(""); };
        }

        public void Place(Rectangle bounds, bool dark)
        {
            var skin = ScribeTheme.For(dark);
            BackColor = _text.BackColor = skin.Field;
            _text.ForeColor = _clip.ForeColor = skin.Ink;
            _clip.BackColor = skin.Tint;
            _add.ForeColor = skin.OnAccent;
            _add.BackColor = skin.Accent;
            _add.FlatAppearance.MouseOverBackColor = skin.AccentHover;
            bool reshape = Size != bounds.Size;
            Bounds = bounds;
            Arrange();
            if (reshape)
            {
                foreach (Control c in new Control[] { this, _clip, _add })
                    using (var path = UiDraw.CreateRounded(c.ClientRectangle, D(6))) c.Region = new Region(path);
            }
        }

        private void Arrange()
        {
            _thumb.Visible = _thumb.Image != null;
            _thumb.Bounds = new Rectangle(D(4), D(5), D(36), Height - D(10));
            int left = D(_thumb.Image == null ? 8 : 45);
            _text.Bounds = new Rectangle(left, D(6), Width - left - D(102), Height - D(10));
            _add.Bounds = new Rectangle(Width - D(47), D(7), D(42), Height - D(14));
            _clip.Bounds = new Rectangle(Width - D(94), D(7), D(43), Height - D(14));
        }
        protected override void OnShown(EventArgs e) { base.OnShown(e); _text.Focus(); }
        public void FocusInput() { Activate(); _text.Focus(); }

        public void Attach(Image image)
        {
            Image prev = _thumb.Image;
            if (image == null) _thumb.Image = null;
            else
            {
                double scale = Math.Min(1, 1440.0 / Math.Max(image.Width, image.Height));
                var copy = new Bitmap(Math.Max(1,(int)(scale*image.Width)), Math.Max(1,(int)(scale*image.Height)));
                using (Graphics g = Graphics.FromImage(copy))
                {
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    g.DrawImage(image, 0, 0, copy.Width, copy.Height);
                }
                _thumb.Image = copy;
            }
            if (prev != null) prev.Dispose();
            Arrange();
        }
        private void Paste()
        {
            if (_sending) return;
            try { PasteData(Clipboard.GetDataObject()); }
            catch { _message("无法粘贴，请重试"); }
        }
        // Inspect clipboard data only on a paste action. Browsers can offer PNG
        // without a Windows bitmap, while desktop clients may offer only DIB.
        internal void PasteData(IDataObject data)
        {
            if (data == null) { _message("请复制文字或图片"); return; }
            using (var png = data.GetData("PNG", false) as System.IO.Stream)
            {
                if (png != null)
                {
                    if (png.CanSeek) png.Position = 0;
                    using (var image = Image.FromStream(png)) Attach(image);
                    _message("点击缩略图移除图片");
                    return;
                }
            }
            using (var image = data.GetData(DataFormats.Bitmap, true) as Image)
            {
                if (image != null) { Attach(image); _message("点击缩略图移除图片"); return; }
            }
            var text = data.GetData(DataFormats.UnicodeText, true) as string;
            if (String.IsNullOrEmpty(text)) { _message("请复制文字或图片"); return; }
            if (_text.TextLength - _text.SelectionLength + text.Length > 4000) { _message("每条最多 4000 字，请分次添加"); return; }
            _text.SelectedText = text;
        }
        private string Encode()
        {
            if (_thumb.Image == null) return "";
            using (var stream = new System.IO.MemoryStream())
            {
                _thumb.Image.Save(stream, ImageFormat.Png);
                if (stream.Length > 2000000)
                {
                    stream.SetLength(0);
                    using (var small = new Bitmap(_thumb.Image, Math.Max(1, _thumb.Image.Width * 4 / 9),
                        Math.Max(1, _thumb.Image.Height * 4 / 9))) small.Save(stream, ImageFormat.Png);
                }
                return Convert.ToBase64String(stream.GetBuffer(), 0, (int)stream.Length);
            }
        }
        public void Submit()
        {
            if (_sending || !HasDraft) return;
            try
            {
                string image = Encode();
                _sending = true;
                _text.ReadOnly = true;
                _thumb.Enabled = _add.Enabled = _clip.Enabled = false;
                IpcOut.Send(new Dictionary<string, object> { { "type", "meeting_note" }, { "id", _id },
                    { "text", _text.Text.Trim() }, { "image", image } });
            }
            catch { Result("图片处理失败，请缩小后重试"); }
        }
        public void Result(string error)
        {
            _sending = false;
            _text.ReadOnly = false;
            _thumb.Enabled = _add.Enabled = _clip.Enabled = true;
            if (!String.IsNullOrEmpty(error)) { _message(error); return; }
            _text.Clear();
            Attach(null);
            Hide();
            _message("已添加补记");
        }
        protected override void Dispose(bool disposing)
        {
            if (disposing && _thumb.Image != null) { _thumb.Image.Dispose(); _thumb.Image = null; }
            base.Dispose(disposing);
        }
    }

    internal sealed class MeetingWindow : MeetingPanel
    {
        private readonly Timer _clock = new Timer { Interval = 1000 };
        private IList<RenderItem> _items = new List<RenderItem>();
        private string _title, _hint, _badge;
        private long _started;
        private OverlayConfig _config;
        private bool _captionsVisible, _paused;
        private string _meetingId, _message;
        private NoteEditor _editor;
        private readonly Timer _feedback = new Timer { Interval = 3200 };
        public bool Editing { get { return _editor != null && (_editor.Visible || _editor.Busy); } }
        private Rectangle PlayButton { get { return new Rectangle(Width - Px(118), Px(7), Px(28), Px(28)); } }
        private Rectangle NoteButton { get { return new Rectangle(Px(12), Height - Px(74), Width - Px(24), Px(31)); } }
        private void Notify(string message)
        {
            if (Disposing || IsDisposed) return;
            _message = message;
            _feedback.Stop();
            if (!String.IsNullOrEmpty(message)) _feedback.Start();
            QueueFrame();
        }
        private void PlaceEditor()
        {
            if (_editor == null || _editor.IsDisposed) return;
            var r = NoteButton;
            r.Y -= Px(19);
            r.Height += Px(19);
            _editor.Place(RectangleToScreen(r), _dark);
        }
        public void SetListening(string id, bool paused)
        {
            _meetingId = id;
            _paused = paused;
            _clock.Enabled = !paused;
        }
        public void NoteResult(string error)
        {
            if (_editor != null) _editor.Result(error);
        }
        private void EditNote()
        {
            _discardUntil = DateTime.MinValue;
            if (_editor == null || _editor.IsDisposed) _editor = new NoteEditor(ScaleFactor, _meetingId, Notify);
            PlaceEditor();
            if (!_editor.Visible) _editor.Show(this);
            _editor.FocusInput();
            Notify("回车添加 · Shift + 回车换行");
        }
        private Font _speakerFont;
        private bool _dark;
        protected override bool Resizable { get { return true; } }
        protected override int TitleRight { get { return Width - Px(122); } }
        private Rectangle EndButton { get { return new Rectangle(Width - Px(84), Px(8), Px(73), Px(26)); } }
        private Rectangle CaptionButton { get { return new Rectangle(Width - Px(109), Height - Px(32), Px(88), Px(26)); } }

        public MeetingWindow(OverlayConfig config) : base(360, 256)
        {
            Text = "DSH 会议纪要";
            Configure(config);
            LocationChanged += delegate { if (Editing) PlaceEditor(); };
            SizeChanged += delegate { if (Editing) PlaceEditor(); };
            _feedback.Tick += delegate { Notify(""); };
            _clock.Tick += delegate { QueueFrame(); };
            _clock.Start();
        }

        public void Configure(OverlayConfig next)
        {
            var old = _config;
            _config = next.Clone();
            if (!Adjusting && (old == null || old.meetingWidth != next.meetingWidth || old.meetingHeight != next.meetingHeight ||
                old.meetingX != next.meetingX || old.meetingY != next.meetingY))
            {
                bool auto = next.meetingX == -1 && next.meetingY == -1;
                var target = new Rectangle(next.meetingX, next.meetingY, Px(next.meetingWidth), Px(next.meetingHeight));
                var area = (auto ? Screen.PrimaryScreen : Screen.FromRectangle(target)).WorkingArea;
                int gap = auto ? Px(32) : 0;
                int width = Math.Min(target.Width, area.Width - 2 * gap), height = Math.Min(target.Height, area.Height - 2 * gap);
                int x = auto ? area.Right - width - gap : Math.Max(area.Left, Math.Min(area.Right - width, target.X));
                int y = auto ? area.Top + gap : Math.Max(area.Top, Math.Min(area.Bottom - height, target.Y));
                Bounds = new Rectangle(x, y, width, height);
            }
            if (old == null || old.meetingFontSize != next.meetingFontSize || old.meetingFontFamily != next.meetingFontFamily ||
                old.meetingFontBold != next.meetingFontBold || old.meetingSpeakerBold != next.meetingSpeakerBold)
            {
                string family, secondary;
                FontStyle style;
                FontResolver.Resolve(next.meetingFontFamily, out family, out style, out secondary);
                var replacement = new Font(family, Px(next.meetingFontSize),
                    next.meetingFontBold ? FontStyle.Bold : FontStyle.Regular, GraphicsUnit.Pixel);
                if (_speakerFont != null) _speakerFont.Dispose();
                _speakerFont = new Font(family, Px(12), next.meetingSpeakerBold ? FontStyle.Bold : FontStyle.Regular, GraphicsUnit.Pixel);
                Body.Dispose();
                Body = replacement;
            }
            var theme = next.Clone();
            theme.overlayTheme = next.meetingTheme;
            bool dark = theme.ResolveDark();
            if (old == null || _dark != dark) SetTheme(dark);
            QueueFrame();
        }

        protected override void SaveBounds()
        {
            var patch = new Dictionary<string, object> {
                { "meetingX", Left }, { "meetingY", Top },
                { "meetingWidth", (int)Math.Round(Width / ScaleFactor) },
                { "meetingHeight", (int)Math.Round(Height / ScaleFactor) }
            };
            _config.ApplyDict(patch);
            IpcOut.SendPatch(patch);
        }

        public void SetTheme(bool dark)
        {
            _dark = dark;
            if (Editing) PlaceEditor();
            QueueFrame();
        }

        public void Display(IList<RenderItem> entries, string hint, string title, string badge, long started, bool captionsVisible)
        {
            _captionsVisible = captionsVisible;
            _items = entries;
            _hint = hint;
            _title = String.IsNullOrWhiteSpace(title) ? "会议纪要" : title;
            _badge = badge;
            _started = started;
            QueueFrame();
        }

        protected override bool ActionAt(Point p)
        {
            return EndButton.Contains(p) || CaptionButton.Contains(p) || PlayButton.Contains(p) || NoteButton.Contains(p);
        }

        private DateTime _discardUntil;
        private void RequestEnd()
        {
            if (_editor != null && _editor.Busy) { Notify("正在保存补记…"); return; }
            if (_editor != null && _editor.HasDraft && DateTime.UtcNow > _discardUntil)
            {
                _discardUntil = DateTime.UtcNow.AddSeconds(3);
                Notify("有未保存的补记 · 再点结束将放弃");
                return;
            }
            IpcOut.SendSimple("request_end_meeting");
        }

        protected override void ClickAt(Point p)
        {
            if (NoteButton.Contains(p)) EditNote();
            else if (PlayButton.Contains(p)) IpcOut.Send(new Dictionary<string, object> {
                { "type", "pause_meeting" }, { "id", _meetingId } });
            else if (EndButton.Contains(p)) RequestEnd();
            else if (CaptionButton.Contains(p))
                IpcOut.SendSimple(_captionsVisible ? "request_stop" : "request_show_captions");
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                RequestEnd();
            }
            base.OnFormClosing(e);
        }

        protected override void DrawSurface(Graphics g)
        {
            var t = ScribeTheme.For(_dark);
            t.Panel(g, new RectangleF(1, 1, Width - 2, Height - 2), ScaleFactor, _config.meetingOpacity, _config.meetingTheme == "cinema");
            int x = Px(14), w = Width - 2 * x, bottom = Height - Px(37);
            float stroke = _config.meetingOutlineWidth * ScaleFactor;
            int inset = (int)Math.Ceiling(stroke);
            int lineGap = Math.Max(Px(4), 2 * inset);
            Color fill = _config.meetingFontColor;
            if (_config.meetingOpacity < 60)
            {
                // Keep drag, resize and action targets usable while the
                // transcript area itself can be completely transparent.
                t.Panel(g, new RectangleF(1, 1, Width - 2, Px(41)), ScaleFactor, 94, false);
                t.Panel(g, new RectangleF(1, bottom, Width - 2, Height - bottom - 1), ScaleFactor, 94, false);
                if (_config.meetingOpacity == 0)
                {
                    SubtitleText.Grip(g, t, 0, Height / 2, ScaleFactor, 6);
                    SubtitleText.Grip(g, t, Width - Px(6), Height / 2, ScaleFactor, 6);
                }
            }
            using (var pen = new Pen(Color.FromArgb(_dark ? 50 : 36, t.Secondary), Math.Max(1, Px(1))))
            {
                if (_config.meetingOpacity >= 60)
                {
                    g.DrawLine(pen, x, Px(42), Width - x, Px(42));
                    g.DrawLine(pen, x, bottom, Width - x, bottom);
                }
                for (int n = 7; n <= 15; n += 4)
                    g.DrawLine(pen, Width - Px(n + 3), Height - Px(6), Width - Px(6), Height - Px(n + 3));
            }
            UiDraw.DrawBrandIcon(g, Px(13), Px(11), Px(20), _dark, 1);
            var elapsed = TimeSpan.FromMilliseconds(_started > 0 ?
                Math.Max(0, (DateTime.UtcNow.Ticks - 621355968000000000L) / 10000 - _started) : 0);
            int clock = Width - Px(191);
            LabelText(g, _title, Heading, t.Ink, new Rectangle(Px(39), 0, clock - Px(44), Px(42)));
            UiDraw.DrawPlayback(g, PlayButton, _paused, Hot(PlayButton));
            using (var brush = new SolidBrush(_paused ? Color.OrangeRed : t.Ink)) g.FillEllipse(brush, clock, Px(18), Px(6), Px(6));
            LabelText(g, _paused ? "已暂停" : elapsed.ToString(@"hh\:mm\:ss"), Small, t.Secondary, new Rectangle(clock + Px(10), 0, Px(61), Px(42)));
            ScribeTheme.Button(g, EndButton, ScaleFactor, Small, "结束记录",
                Hot(EndButton) ? t.AccentHover : t.Accent, t.OnAccent);
            ScribeTheme.Button(g, CaptionButton, ScaleFactor, Small, _captionsVisible ? "隐藏字幕栏" : "打开字幕栏",
                Hot(CaptionButton) ? t.Hover : t.Field, t.Ink);
            LabelText(g, String.IsNullOrEmpty(_message) ? _badge : _message, Small, t.Muted, new Rectangle(x, bottom, Width - Px(135), Height - bottom));
            var note = NoteButton;
            ScribeTheme.Button(g, note, ScaleFactor, Small, "", Hot(note) ? t.Hover : t.Field, t.Secondary);
            LabelText(g, _editor != null && _editor.HasDraft ? "继续编辑补记…" : "＋  粘贴文字或图片…", Small, t.Secondary,
                new Rectangle(note.X + Px(9), note.Y, note.Width - Px(20), note.Height));
            bottom = note.Y - Px(2);
            int y = Px(50);
            if (_items.Count == 0)
            {
                string hint = String.IsNullOrEmpty(_hint) ? "等待会议发言…" : _hint;
                LabelText(g, hint, Body, fill.IsEmpty ? t.Muted : fill, new Rectangle(x, y, w, bottom - y), true,
                    _config.meetingOutlineColor, stroke);
            }

            // Latest utterance stays at a fixed reading position, older lines fill the remaining space.
            for (int i = _items.Count - 1; i >= 0 && bottom - y >= Body.Height + Px(28); i--)
            {
                var row = _items[i];
                bool latest = i == _items.Count - 1;
                string name = String.IsNullOrEmpty(row.speaker) ? (row.isLive ? "正在听写" : "发言") : row.speaker;
                if (row.pending) name += "  ·  翻译中";
                if (!String.IsNullOrEmpty(row.error)) name += "  ·  翻译失败";
                Color nameInk = fill.IsEmpty ? (latest ? t.Ink : t.Secondary) : fill;
                using (var dot = new SolidBrush(fill.IsEmpty && !latest ? t.Track : nameInk))
                    g.FillEllipse(dot, x, y + Px(7), Px(6), Px(6));
                LabelText(g, name, String.IsNullOrEmpty(row.speaker) ? Small : _speakerFont, nameInk,
                    new Rectangle(x + Px(12), y, w - Px(12), Px(20)), false, _config.meetingOutlineColor, stroke);
                y += Px(21) + inset;
                string src = row.sourceText, tr = row.translatedText;
                string mode = _config.meetingDisplayMode;
                if (mode == "source-only") tr = "";
                if (mode == "translation-only" && !String.IsNullOrEmpty(tr)) src = "";
                bool translatedFirst = mode == "bilingual-trans-first";
                var lines = translatedFirst ? new [] { tr, src } : new [] { src, tr };
                for (int j = 0; j < lines.Length; j++)
                {
                    string s = lines[j];
                    if (String.IsNullOrEmpty(s) || bottom - y < Body.Height) continue;
                    int available = bottom - y - Math.Max(Px(3), inset);
                    if (j == 0 && !String.IsNullOrEmpty(lines[1]) && available >= Body.Height * 2 + lineGap)
                        available -= Body.Height + lineGap;
                    int height;
                    using (var sf = new StringFormat(StringFormat.GenericTypographic))
                    {
                        sf.FormatFlags = StringFormatFlags.LineLimit;
                        height = (int)Math.Ceiling(g.MeasureString(s, Body, w, sf).Height);
                    }
                    int limit = latest ? Math.Max(1, available / Body.Height) : 1;
                    height = Math.Min(Math.Min(height, Body.Height * limit), available);
                    Color textInk = fill.IsEmpty ? (!latest ? t.Muted : (j == 0 ? t.Ink : t.Secondary)) : fill;
                    LabelText(g, s, Body, textInk, new Rectangle(x, y, w, height), true,
                        _config.meetingOutlineColor, stroke);
                    y += height + lineGap;
                }
                y += Px(9);
            }
        }
        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                if (_editor != null) { _editor.Dispose(); _editor = null; }
                _feedback.Dispose();
                _clock.Dispose();
                if (_speakerFont != null) _speakerFont.Dispose();
            }
            base.Dispose(disposing);
        }
    }
}
