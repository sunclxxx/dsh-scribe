using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Automation;
using System.Windows.Forms;
using Microsoft.Win32;

namespace DshCaptions
{
    internal static class Win32
    {
        public const int GWL_EXSTYLE = -20;
        public const int WS_EX_LAYERED = 0x00080000;
        public const int WS_EX_TRANSPARENT = 0x00000020;
        public const int WS_EX_TOOLWINDOW = 0x00000080;
        public const int WS_EX_APPWINDOW = 0x00040000;
        public const int WS_EX_TOPMOST = 0x00000008;
        public const int WS_EX_NOACTIVATE = 0x08000000;

        public const uint SWP_NOSIZE = 0x0001;
        public const uint SWP_NOMOVE = 0x0002;
        public const uint SWP_NOZORDER = 0x0004;
        public const uint SWP_NOACTIVATE = 0x0010;
        public const uint SWP_FRAMECHANGED = 0x0020;
        public const uint SWP_SHOWWINDOW = 0x0040;

        public const int SW_RESTORE = 9;
        public const int SW_SHOWNOACTIVATE = 4;

        public const byte AC_SRC_OVER = 0x00;
        public const byte AC_SRC_ALPHA = 0x01;
        public const int ULW_ALPHA = 0x00000002;
        public const uint LWA_ALPHA = 0x00000002;

        public const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
        public const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
        public const int DWMWA_BORDER_COLOR = 34;
        public const int DWMWCP_ROUND = 2;

        public const int WM_PAINT = 0x000F;
        public const int WM_ERASEBKGND = 0x0014;
        public const int WM_MOUSEACTIVATE = 0x0021;
        public const int WM_NCPAINT = 0x0085;
        public const int WM_DPICHANGED = 0x02E0;
        public const int WM_PRINT = 0x0317;
        public const int WM_PRINTCLIENT = 0x0318;
        public const int MA_NOACTIVATE = 3;

        public static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);

        [StructLayout(LayoutKind.Sequential)]
        public struct POINT
        {
            public int x;
            public int y;
            public POINT(int x, int y) { this.x = x; this.y = y; }
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct SIZE
        {
            public int cx;
            public int cy;
            public SIZE(int cx, int cy) { this.cx = cx; this.cy = cy; }
        }

        [StructLayout(LayoutKind.Sequential, Pack = 1)]
        public struct BLENDFUNCTION
        {
            public byte BlendOp;
            public byte BlendFlags;
            public byte SourceConstantAlpha;
            public byte AlphaFormat;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct RECT
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        public static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool GetCursorPos(out POINT lpPoint);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool IsWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);

        [DllImport("user32.dll")]
        public static extern bool IsIconic(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool SetLayeredWindowAttributes(IntPtr hWnd, uint crKey, byte bAlpha, uint dwFlags);

        [DllImport("user32.dll")]
        public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        public static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

        [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW", SetLastError = true)]
        public static extern IntPtr GetWindowLongPtr(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW", SetLastError = true)]
        public static extern IntPtr SetWindowLongPtr(IntPtr hWnd, int nIndex, IntPtr dwNewLong);

        [DllImport("user32.dll", ExactSpelling = true, SetLastError = true)]
        public static extern bool UpdateLayeredWindow(
            IntPtr hwnd,
            IntPtr hdcDst,
            ref POINT pptDst,
            ref SIZE psize,
            IntPtr hdcSrc,
            ref POINT pptSrc,
            uint crKey,
            ref BLENDFUNCTION pblend,
            int dwFlags);

        [DllImport("user32.dll", ExactSpelling = true, SetLastError = true)]
        public static extern IntPtr GetDC(IntPtr hWnd);

        [DllImport("user32.dll", ExactSpelling = true, SetLastError = true)]
        public static extern IntPtr GetWindowDC(IntPtr hWnd);

        [DllImport("user32.dll", ExactSpelling = true, SetLastError = true)]
        public static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);

        [DllImport("gdi32.dll", ExactSpelling = true, SetLastError = true)]
        public static extern IntPtr CreateCompatibleDC(IntPtr hDC);

        [DllImport("gdi32.dll", ExactSpelling = true, SetLastError = true)]
        public static extern bool DeleteDC(IntPtr hdc);

        [DllImport("gdi32.dll", ExactSpelling = true, SetLastError = true)]
        public static extern IntPtr SelectObject(IntPtr hDC, IntPtr hObject);

        [DllImport("gdi32.dll", ExactSpelling = true, SetLastError = true)]
        public static extern bool DeleteObject(IntPtr hObject);

        [DllImport("user32.dll")]
        public static extern bool SetProcessDpiAwarenessContext(IntPtr dpiContext);

        [DllImport("shcore.dll")]
        public static extern int SetProcessDpiAwareness(int awareness);

        [DllImport("user32.dll")]
        public static extern bool SetProcessDPIAware();

        [DllImport("user32.dll")]
        public static extern uint GetDpiForWindow(IntPtr hwnd);

        [DllImport("user32.dll")]
        public static extern uint GetDpiForSystem();

        [DllImport("dwmapi.dll")]
        public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        public static void EnableDpiAwareness()
        {
            try
            {
                // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
                if (SetProcessDpiAwarenessContext((IntPtr)(-4))) return;
            }
            catch { }
            try
            {
                if (SetProcessDpiAwareness(2) == 0) return;
            }
            catch { }
            try { SetProcessDPIAware(); } catch { }
        }

        public static float GetDpiScale(IntPtr hwnd)
        {
            try
            {
                uint dpi = hwnd != IntPtr.Zero ? GetDpiForWindow(hwnd) : GetDpiForSystem();
                if (dpi >= 96 && dpi <= 480) return dpi / 96.0f;
            }
            catch { }
            return 1.0f;
        }

        public static int ToColorRef(Color c)
        {
            return c.R | (c.G << 8) | (c.B << 16);
        }

        public static void ApplyWin11PopupStyle(IntPtr hwnd, bool dark, Color borderColor)
        {
            try
            {
                int pref = DWMWCP_ROUND;
                DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, ref pref, sizeof(int));
                int dm = dark ? 1 : 0;
                DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, ref dm, sizeof(int));
                int border = ToColorRef(borderColor);
                DwmSetWindowAttribute(hwnd, DWMWA_BORDER_COLOR, ref border, sizeof(int));
            }
            catch { }
        }

        private static bool _systemDark = true;
        private static DateTime _themeExpiry;
        public static bool IsSystemDarkMode()
        {
            DateTime now = DateTime.UtcNow;
            if (now < _themeExpiry) return _systemDark;
            _themeExpiry = now.AddSeconds(2);
            try
            {
                using (var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"))
                {
                    if (key != null)
                    {
                        object val = key.GetValue("AppsUseLightTheme");
                        if (val is int) _systemDark = ((int)val) == 0;
                    }
                }
            }
            catch { }
            return _systemDark;
        }
    }

    internal static class FontResolver
    {
        private static HashSet<string> _installed;

        private static bool HasFont(string name)
        {
            if (_installed == null)
            {
                _installed = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                try
                {
                    using (var fc = new InstalledFontCollection())
                    {
                        for (int i = 0; i < fc.Families.Length; i++)
                        {
                            _installed.Add(fc.Families[i].Name);
                        }
                    }
                }
                catch { }
            }
            return _installed.Contains(name);
        }

        public static void Resolve(string pref, out string primaryFamily, out FontStyle primaryStyle, out string secondaryFamily)
        {
            string p = (pref ?? "auto").ToLowerInvariant();
            if (p == "serif")
            {
                if (HasFont("Noto Serif SC SemiBold")) { primaryFamily = "Noto Serif SC SemiBold"; primaryStyle = FontStyle.Regular; secondaryFamily = HasFont("Noto Serif SC") ? "Noto Serif SC" : "Microsoft YaHei UI"; return; }
                if (HasFont("Noto Serif SC")) { primaryFamily = "Noto Serif SC"; primaryStyle = FontStyle.Bold; secondaryFamily = "Noto Serif SC"; return; }
            }
            if (p == "noto")
            {
                if (HasFont("Noto Sans SC Medium")) { primaryFamily = "Noto Sans SC Medium"; primaryStyle = FontStyle.Regular; secondaryFamily = HasFont("Noto Sans SC") ? "Noto Sans SC" : "Microsoft YaHei UI"; return; }
                if (HasFont("Noto Sans SC")) { primaryFamily = "Noto Sans SC"; primaryStyle = FontStyle.Regular; secondaryFamily = "Noto Sans SC"; return; }
            }
            if (p == "harmony")
            {
                if (HasFont("HarmonyOS Sans SC")) { primaryFamily = "HarmonyOS Sans SC"; primaryStyle = FontStyle.Regular; secondaryFamily = "HarmonyOS Sans SC"; return; }
            }
            if (p == "yahei")
            {
                primaryFamily = "Microsoft YaHei UI";
                primaryStyle = FontStyle.Bold;
                secondaryFamily = "Microsoft YaHei UI";
                return;
            }

            // "auto": pick crispest modern CJK+Latin sans font installed on this PC
            if (HasFont("HarmonyOS Sans SC"))
            {
                primaryFamily = "HarmonyOS Sans SC";
                primaryStyle = FontStyle.Bold;
                secondaryFamily = "HarmonyOS Sans SC";
                return;
            }
            if (HasFont("MiSans"))
            {
                primaryFamily = "MiSans";
                primaryStyle = FontStyle.Regular;
                secondaryFamily = "MiSans";
                return;
            }
            if (HasFont("Noto Sans SC Medium"))
            {
                primaryFamily = "Noto Sans SC Medium";
                primaryStyle = FontStyle.Regular;
                secondaryFamily = HasFont("Noto Sans SC") ? "Noto Sans SC" : "Microsoft YaHei UI";
                return;
            }
            primaryFamily = "Microsoft YaHei UI";
            primaryStyle = FontStyle.Bold;
            secondaryFamily = "Microsoft YaHei UI";
        }
    }

    internal sealed class EffortOption
    {
        public string id = "";
        public string name = "";
    }

    internal sealed class ModelEntry
    {
        public string provider = "";
        public string providerName = "";
        public string id = "";
        public string name = "";
        public List<EffortOption> efforts = new List<EffortOption>();
        public string defaultEffort = "";
    }

    internal sealed class LangEntry
    {
        public string code = "";
        public string label = "";
    }

    internal sealed class CatalogState
    {
        public List<ModelEntry> models = new List<ModelEntry>();
        public List<LangEntry> languages = new List<LangEntry>();
        public string activeProvider = "";
        public string activeProviderName = "";
        public string activeModel = "";
        public string activeModelName = "";
        public string activeEffectiveEffort = "";
        public List<EffortOption> activeEfforts = new List<EffortOption>();
        public string activeDefaultEffort = "";

        public CatalogState()
        {
            languages.Add(new LangEntry { code = "zh-CN", label = "简体中文" });
            languages.Add(new LangEntry { code = "zh-TW", label = "繁體中文" });
            languages.Add(new LangEntry { code = "en", label = "English" });
            languages.Add(new LangEntry { code = "ja", label = "日本語" });
            languages.Add(new LangEntry { code = "ko", label = "한국어" });
            languages.Add(new LangEntry { code = "fr", label = "Français" });
            languages.Add(new LangEntry { code = "de", label = "Deutsch" });
            languages.Add(new LangEntry { code = "es", label = "Español" });
            languages.Add(new LangEntry { code = "ru", label = "Русский" });
        }

        public void ApplyDict(Dictionary<string, object> msg)
        {
            if (msg == null) return;
            object v;

            if (msg.TryGetValue("providers", out v) && v is IEnumerable)
            {
                var nextModels = new List<ModelEntry>();
                foreach (object po in (IEnumerable)v)
                {
                    var pd = po as Dictionary<string, object>;
                    if (pd == null) continue;
                    string pid = GetStr(pd, "id");
                    string pname = GetStr(pd, "name");
                    if (string.IsNullOrEmpty(pname)) pname = pid;
                    object mv;
                    if (pd.TryGetValue("models", out mv) && mv is IEnumerable)
                    {
                        foreach (object mo in (IEnumerable)mv)
                        {
                            var md = mo as Dictionary<string, object>;
                            if (md == null) continue;
                            var me = new ModelEntry();
                            me.provider = pid;
                            me.providerName = pname;
                            me.id = GetStr(md, "id");
                            me.name = GetStr(md, "name");
                            if (string.IsNullOrEmpty(me.name)) me.name = me.id;
                            object rv;
                            if (md.TryGetValue("reasoning", out rv) && rv is Dictionary<string, object>)
                            {
                                ParseReasoning((Dictionary<string, object>)rv, me.efforts, out me.defaultEffort);
                            }
                            nextModels.Add(me);
                        }
                    }
                }
                models = nextModels;
            }

            if (msg.TryGetValue("languages", out v) && v is IEnumerable)
            {
                var nextLangs = new List<LangEntry>();
                foreach (object lo in (IEnumerable)v)
                {
                    var ld = lo as Dictionary<string, object>;
                    if (ld == null) continue;
                    string code = GetStr(ld, "code");
                    string label = GetStr(ld, "label");
                    if (!string.IsNullOrEmpty(code))
                    {
                        nextLangs.Add(new LangEntry { code = code, label = string.IsNullOrEmpty(label) ? code : label });
                    }
                }
                if (nextLangs.Count > 0) languages = nextLangs;
            }

            if (msg.TryGetValue("activeRoute", out v))
            {
                var rd = v as Dictionary<string, object>;
                activeEfforts = new List<EffortOption>();
                activeDefaultEffort = "";
                if (rd != null)
                {
                    activeProvider = GetStr(rd, "provider");
                    activeProviderName = GetStr(rd, "providerName");
                    activeModel = GetStr(rd, "model");
                    activeModelName = GetStr(rd, "modelName");
                    activeEffectiveEffort = GetStr(rd, "effectiveReasoningEffort");
                    object rv;
                    if (rd.TryGetValue("reasoning", out rv) && rv is Dictionary<string, object>)
                    {
                        ParseReasoning((Dictionary<string, object>)rv, activeEfforts, out activeDefaultEffort);
                    }
                }
                else
                {
                    activeProvider = "";
                    activeProviderName = "";
                    activeModel = "";
                    activeModelName = "";
                    activeEffectiveEffort = "";
                }
            }
        }

        private static void ParseReasoning(Dictionary<string, object> rd, List<EffortOption> target, out string defEffort)
        {
            defEffort = GetStr(rd, "defaultEffort");
            object ev;
            if (rd.TryGetValue("efforts", out ev) && ev is IEnumerable)
            {
                foreach (object eo in (IEnumerable)ev)
                {
                    var ed = eo as Dictionary<string, object>;
                    if (ed == null) continue;
                    string id = GetStr(ed, "id");
                    string name = GetStr(ed, "name");
                    if (!string.IsNullOrEmpty(id))
                    {
                        target.Add(new EffortOption { id = id, name = string.IsNullOrEmpty(name) ? id : name });
                    }
                }
            }
        }

        private static string GetStr(Dictionary<string, object> d, string key)
        {
            object v;
            return d.TryGetValue(key, out v) && v is string ? (string)v : "";
        }

        public List<EffortOption> FindEffortsFor(string modelMode, string provider, string model, out string defEffort)
        {
            defEffort = activeDefaultEffort;
            if (modelMode == "manual" && !string.IsNullOrEmpty(provider) && !string.IsNullOrEmpty(model))
            {
                for (int i = 0; i < models.Count; i++)
                {
                    if (models[i].provider == provider && models[i].id == model)
                    {
                        defEffort = models[i].defaultEffort;
                        return models[i].efforts;
                    }
                }
            }
            return activeEfforts;
        }
    }

    internal sealed class OverlayConfig
    {
        public bool translationEnabled = true;
        public string modelMode = "auto";
        public string provider = "";
        public string model = "";
        public string reasoningEffort = "auto";
        public string sourceLanguage = "auto";
        public string targetLanguage = "zh-CN";
        public bool translateLiveDraft = true;
        public bool prioritizeLive = false;
        public bool hideSystemCaptions = true;
        public string displayMode = "bilingual-trans-first";
        public bool clickThrough = false;
        public string overlayTheme = "dsh";
        public string fontFamily = "auto";
        public bool fontBold, meetingFontBold, meetingSpeakerBold = true;
        public Color fontColor = Color.Empty, outlineColor = Color.Black;
        public Color meetingFontColor = Color.Empty, meetingOutlineColor = Color.Black;
        public float outlineWidth, meetingOutlineWidth;
        public bool orbEnabled = true, backgroundEnabled = true;
        public string dshThemeMode = "system";
        public int fontSize = 21;
        public double secondaryFontScale = 0.74;
        public int opacity = 84;
        public int overlayWidth = 720;
        public int maxLines = 2;
        public int overlayX = -1;
        public int overlayY = -1;
        public int meetingWidth = 360, meetingHeight = 256, meetingX = -1, meetingY = -1;
        public int meetingFontSize = 14, meetingOpacity = 96;
        public string meetingFontFamily = "auto", meetingTheme = "dsh", meetingDisplayMode = "bilingual-source-first";

        public OverlayConfig Clone()
        {
            return (OverlayConfig)MemberwiseClone();
        }

        public void ApplyDict(Dictionary<string, object> d)
        {
            if (d == null) return;
            object v;
            if (d.TryGetValue("translationEnabled", out v) && v is bool) translationEnabled = (bool)v;
            if (d.TryGetValue("modelMode", out v) && v is string) modelMode = (string)v;
            if (d.TryGetValue("provider", out v) && v is string) provider = (string)v;
            if (d.TryGetValue("model", out v) && v is string) model = (string)v;
            if (d.TryGetValue("reasoningEffort", out v) && v is string) reasoningEffort = (string)v;
            if (d.TryGetValue("sourceLanguage", out v) && v is string) sourceLanguage = (string)v;
            if (d.TryGetValue("targetLanguage", out v) && v is string) targetLanguage = (string)v;
            if (d.TryGetValue("translateLiveDraft", out v) && v is bool) translateLiveDraft = (bool)v;
            if (d.TryGetValue("prioritizeLive", out v) && v is bool) prioritizeLive = (bool)v;
            if (d.TryGetValue("hideSystemCaptions", out v) && v is bool) hideSystemCaptions = (bool)v;
            if (d.TryGetValue("displayMode", out v) && v is string) displayMode = (string)v;
            if (d.TryGetValue("clickThrough", out v) && v is bool) clickThrough = (bool)v;
            if (d.TryGetValue("overlayTheme", out v) && v is string) overlayTheme = (string)v;
            if (d.TryGetValue("fontBold", out v) && v is bool) fontBold = (bool)v;
            if (d.TryGetValue("meetingFontBold", out v) && v is bool) meetingFontBold = (bool)v;
            if (d.TryGetValue("orbEnabled", out v) && v is bool) orbEnabled = (bool)v;
            if (d.TryGetValue("backgroundEnabled", out v) && v is bool) backgroundEnabled = (bool)v;
            if (d.TryGetValue("meetingSpeakerBold", out v) && v is bool) meetingSpeakerBold = (bool)v;
            if (d.TryGetValue("fontFamily", out v) && v is string) fontFamily = (string)v;
            if (d.TryGetValue("dshThemeMode", out v) && v is string) dshThemeMode = (string)v;
            int iv;
            if (d.TryGetValue("fontSize", out v) && TryInt(v, out iv)) fontSize = Clamp(iv, 13, 42);
            if (d.TryGetValue("opacity", out v) && TryInt(v, out iv)) opacity = Clamp(iv, 0, 100);
            if (d.TryGetValue("overlayWidth", out v) && TryInt(v, out iv)) overlayWidth = Clamp(iv, 420, 1600);
            if (d.TryGetValue("maxLines", out v) && TryInt(v, out iv)) maxLines = Clamp(iv, 1, 4);
            if (d.TryGetValue("overlayX", out v) && TryInt(v, out iv)) overlayX = iv;
            if (d.TryGetValue("overlayY", out v) && TryInt(v, out iv)) overlayY = iv;
            if (d.TryGetValue("meetingWidth", out v) && TryInt(v, out iv)) meetingWidth = Clamp(iv, 320, 1200);
            if (d.TryGetValue("meetingHeight", out v) && TryInt(v, out iv)) meetingHeight = Clamp(iv, 220, 960);
            if (d.TryGetValue("meetingX", out v) && TryInt(v, out iv)) meetingX = Clamp(iv, -20000, 20000);
            if (d.TryGetValue("meetingY", out v) && TryInt(v, out iv)) meetingY = Clamp(iv, -20000, 20000);
            if (d.TryGetValue("meetingOpacity", out v) && TryInt(v, out iv)) meetingOpacity = Clamp(iv, 0, 100);
            if (d.TryGetValue("meetingFontSize", out v) && TryInt(v, out iv)) meetingFontSize = Clamp(iv, 12, 32);
            if (d.TryGetValue("meetingFontFamily", out v) && v is string) meetingFontFamily = (string)v;
            if (d.TryGetValue("meetingTheme", out v) && v is string) meetingTheme = (string)v;
            if (d.TryGetValue("meetingDisplayMode", out v) && v is string) meetingDisplayMode = (string)v;
            double dv;
            if (d.TryGetValue("fontColor", out v)) fontColor = SubtitleText.ParseColor(v, fontColor, true);
            if (d.TryGetValue("outlineColor", out v)) outlineColor = SubtitleText.ParseColor(v, outlineColor, false);
            if (d.TryGetValue("meetingFontColor", out v)) meetingFontColor = SubtitleText.ParseColor(v, meetingFontColor, true);
            if (d.TryGetValue("meetingOutlineColor", out v)) meetingOutlineColor = SubtitleText.ParseColor(v, meetingOutlineColor, false);
            if (d.TryGetValue("outlineWidth", out v) && TryDouble(v, out dv)) outlineWidth = SubtitleText.Width(dv);
            if (d.TryGetValue("meetingOutlineWidth", out v) && TryDouble(v, out dv)) meetingOutlineWidth = SubtitleText.Width(dv);
            if (d.TryGetValue("secondaryFontScale", out v) && TryDouble(v, out dv))
            {
                if (dv >= 0.55 && dv <= 1.0) secondaryFontScale = dv;
            }
        }

        public bool ResolveDark()
        {
            if (string.Equals(overlayTheme, "cinema", StringComparison.OrdinalIgnoreCase)) return true;
            if (string.Equals(overlayTheme, "light", StringComparison.OrdinalIgnoreCase)) return false;
            if (string.Equals(dshThemeMode, "dark", StringComparison.OrdinalIgnoreCase)) return true;
            if (string.Equals(dshThemeMode, "light", StringComparison.OrdinalIgnoreCase)) return false;
            return Win32.IsSystemDarkMode();
        }

        private static int Clamp(int v, int min, int max)
        {
            if (v < min) return min;
            if (v > max) return max;
            return v;
        }

        public static bool TryInt(object v, out int res)
        {
            res = 0;
            if (v is int) { res = (int)v; return true; }
            if (v is long) { res = (int)(long)v; return true; }
            if (v is double) { res = (int)Math.Round((double)v); return true; }
            if (v is decimal) { res = (int)Math.Round((decimal)v); return true; }
            return v != null && int.TryParse(v.ToString(), out res);
        }

        public static bool TryDouble(object v, out double res)
        {
            res = 0;
            if (v is double) { res = (double)v; return true; }
            if (v is float) { res = (float)v; return true; }
            if (v is decimal) { res = (double)(decimal)v; return true; }
            if (v is int) { res = (int)v; return true; }
            if (v is long) { res = (long)v; return true; }
            return v != null && double.TryParse(v.ToString(), out res);
        }
    }

    internal sealed class RenderItem
    {
        public string speaker = "";
        public string sourceText = "";
        public string translatedText = "";
        public string error = "";
        public bool pending = false;
        public bool isLive = false;
    }

    internal static class IpcOut
    {
        private static readonly object Sync = new object();
        private static readonly JavaScriptSerializer Serializer = new JavaScriptSerializer { MaxJsonLength = 3100000 };
        private static StreamWriter _writer;

        public static void Init()
        {
            try
            {
                _writer = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
                _writer.AutoFlush = true;
            }
            catch { }
        }

        public static void Send(Dictionary<string, object> payload)
        {
            try
            {
                string json = Serializer.Serialize(payload);
                lock (Sync)
                {
                    if (_writer != null)
                    {
                        _writer.WriteLine(json);
                    }
                    else
                    {
                        Console.Out.WriteLine(json);
                        Console.Out.Flush();
                    }
                }
            }
            catch { }
        }

        public static void SendPatch(Dictionary<string, object> patch)
        {
            var d = new Dictionary<string, object>();
            d["type"] = "patch_settings";
            d["patch"] = patch;
            Send(d);
        }

        public static void SendSimple(string type)
        {
            var d = new Dictionary<string, object>();
            d["type"] = type;
            Send(d);
        }

        public static void SendStatus(string state, string detail)
        {
            var d = new Dictionary<string, object>();
            d["type"] = "status";
            d["state"] = state;
            d["detail"] = detail ?? "";
            d["ts"] = CurrentEpochMs();
            Send(d);
        }

        public static long CurrentEpochMs()
        {
            return (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
        }
    }

    internal sealed class LiveCaptionsBridge
    {
        private volatile bool _running = true;
        private volatile bool _hideSystemWindow = true;
        private volatile bool _forceRevealOnce = false;
        private volatile bool _awaitingSetupConsent = false;
        private int _cleanedUp = 0;
        private readonly object _windowSync = new object();
        private Process _ownedProcess;
        private IntPtr _trackedHwnd = IntPtr.Zero;
        private uint _trackedProcessId;
        private IntPtr _savedExStyle = IntPtr.Zero;
        private bool _hasSavedExStyle;
        private bool _hasSavedPos = false;
        private int _savedX = 120;
        private int _savedY = 120;
        private bool _currentlyHiddenOffscreen = false;
        private bool _appliedLayeredAlpha = false;
        private int _lastAppliedAlpha = -1;
        private DateTime _lastSpawnUtc = DateTime.MinValue;
        private Thread _worker;
        private readonly AutoResetEvent _captionWake = new AutoResetEvent(false);
        private AutomationElement _watchedCaption;
        private readonly AutomationPropertyChangedEventHandler _nameChanged;

        public LiveCaptionsBridge()
        {
            _nameChanged = delegate { WakeReader(); };
        }

        private void WakeReader()
        {
            // UIA can deliver a final callback after unsubscription.
            try { _captionWake.Set(); } catch (ObjectDisposedException) { }
        }

        private void WatchCaption(AutomationElement element)
        {
            if (_watchedCaption != null)
            {
                try { Automation.RemoveAutomationPropertyChangedEventHandler(_watchedCaption, _nameChanged); }
                catch { }
                _watchedCaption = null;
            }
            if (element == null) return;
            try
            {
                Automation.AddAutomationPropertyChangedEventHandler(element, TreeScope.Element,
                    _nameChanged, AutomationElement.NameProperty);
                _watchedCaption = element;
            }
            catch { } // Some Windows builds expose only the polled name.
        }

        public void SetHideSystemWindow(bool hide)
        {
            if (_hideSystemWindow == hide) return;
            _hideSystemWindow = hide;
            WakeReader();
            if (!hide)
            {
                _forceRevealOnce = true;
                _awaitingSetupConsent = false;
            }
        }

        public void RevealTemporarily()
        {
            _hideSystemWindow = false;
            _forceRevealOnce = true;
            _awaitingSetupConsent = false;
        }

        public void Start()
        {
            _worker = new Thread(WorkerLoop);
            _worker.IsBackground = true;
            _worker.SetApartmentState(ApartmentState.MTA);
            _worker.Start();
        }

        public void StopAndCleanup()
        {
            if (Interlocked.Exchange(ref _cleanedUp, 1) != 0) return;

            _running = false;
            WakeReader();
            if (_worker == null) _captionWake.Dispose();
            try
            {
                if (_worker != null && _worker.IsAlive)
                {
                    _worker.Join(600);
                }
            }
            catch { }

            lock (_windowSync)
            {
                bool closedTrackedWindow = false;
                if (_ownedProcess != null)
                {
                    try
                    {
                        if (!_ownedProcess.HasExited)
                        {
                            uint ownedId = (uint)_ownedProcess.Id;
                            _ownedProcess.Kill();
                            closedTrackedWindow = _trackedProcessId == ownedId;
                        }
                    }
                    catch { }
                    finally { _ownedProcess.Dispose(); _ownedProcess = null; }
                }
                if (!closedTrackedWindow && _currentlyHiddenOffscreen)
                {
                    RestoreSystemWindowPosition(false);
                }
            }
        }

        private void CaptureOriginalWindowMetadata(IntPtr hWnd)
        {
            uint processId;
            Win32.GetWindowThreadProcessId(hWnd, out processId);
            if (_trackedHwnd != hWnd || _trackedProcessId != processId)
            {
                _trackedHwnd = hWnd;
                _trackedProcessId = processId;
                _hasSavedPos = false;
                _currentlyHiddenOffscreen = false;
                _appliedLayeredAlpha = false;
                _lastAppliedAlpha = -1;
                try
                {
                    _savedExStyle = Win32.GetWindowLongPtr(hWnd, Win32.GWL_EXSTYLE);
                    _hasSavedExStyle = true;
                }
                catch { _hasSavedExStyle = false; }
            }
            if (_hasSavedPos) return;
            try
            {
                Win32.RECT r;
                if (Win32.GetWindowRect(hWnd, out r))
                {
                    int w = r.Right - r.Left;
                    int h = r.Bottom - r.Top;
                    Rectangle vs = SystemInformation.VirtualScreen;
                    bool intersects = r.Right > vs.Left && r.Left < vs.Right && r.Bottom > vs.Top && r.Top < vs.Bottom;
                    // Ignore transient pre-init 136x39 HWND size before WinUI finishes layout
                    if (intersects && w > 260 && h > 45)
                    {
                        _savedX = r.Left;
                        _savedY = r.Top;
                        _hasSavedPos = true;
                    }
                    else
                    {
                        Rectangle wa = Screen.PrimaryScreen.WorkingArea;
                        _savedX = wa.Left + 48;
                        _savedY = wa.Top + 12;
                        if (w > 260 && h > 45) _hasSavedPos = true;
                    }
                }
            }
            catch { }
        }

        private void HideOffscreen(IntPtr hWnd, bool ensureVisible)
        {
            try
            {
                bool minimized = Win32.IsIconic(hWnd);

                // Make 100% transparent & click-through FIRST so waking XAML/UIA with SW_SHOWNOACTIVATE causes zero flash
                long ex = Win32.GetWindowLongPtr(hWnd, Win32.GWL_EXSTYLE).ToInt64();
                long nextEx = (ex | Win32.WS_EX_LAYERED | Win32.WS_EX_TOOLWINDOW | Win32.WS_EX_NOACTIVATE | Win32.WS_EX_TRANSPARENT) & ~((long)Win32.WS_EX_APPWINDOW);
                if (nextEx != ex)
                {
                    Win32.SetWindowLongPtr(hWnd, Win32.GWL_EXSTYLE, new IntPtr(nextEx));
                }

                Rectangle vs = SystemInformation.VirtualScreen;
                int targetX = vs.Left - 3800;
                int targetY = vs.Top - 3800;

                Win32.RECT r;
                bool hasRect = Win32.GetWindowRect(hWnd, out r);
                bool intersectsVs = !hasRect || (r.Right > vs.Left && r.Left < vs.Right && r.Bottom > vs.Top && r.Top < vs.Bottom);
                bool isVis = Win32.IsWindowVisible(hWnd);

                // Keep alpha=0 during spawn/reposition/wakeup (guaranteed invisible);
                // once strictly offscreen & visible, use alpha=1 so DWM/WinUI composition & UIA never treat it as occluded.
                byte desiredAlpha = (intersectsVs || !isVis || minimized) ? (byte)0 : (byte)1;
                if ((_lastAppliedAlpha != desiredAlpha || nextEx != ex) && Win32.SetLayeredWindowAttributes(hWnd, 0, desiredAlpha, Win32.LWA_ALPHA))
                {
                    _appliedLayeredAlpha = true;
                    _lastAppliedAlpha = desiredAlpha;
                }

                if (hasRect && (intersectsVs || Math.Abs(r.Left - targetX) > 40 || Math.Abs(r.Top - targetY) > 40))
                {
                    Win32.SetWindowPos(
                        hWnd,
                        IntPtr.Zero,
                        targetX,
                        targetY,
                        0,
                        0,
                        Win32.SWP_NOSIZE | Win32.SWP_NOZORDER | Win32.SWP_NOACTIVATE
                    );
                }

                // CRITICAL (Win11 22H2-26H2): LiveCaptions spawned with SW_HIDE stays WS_VISIBLE=false and NEVER
                // attaches its XAML UI Automation tree (UIA descendants = 0). Waking it with SW_SHOWNOACTIVATE
                // AFTER setting alpha=0 and moving offscreen mounts UIA cleanly with zero on-screen flash.
                if (minimized || (ensureVisible && !isVis))
                {
                    Win32.SetLayeredWindowAttributes(hWnd, 0, 0, Win32.LWA_ALPHA);
                    Win32.ShowWindow(hWnd, Win32.SW_SHOWNOACTIVATE);
                    Win32.SetWindowPos(
                        hWnd,
                        IntPtr.Zero,
                        targetX,
                        targetY,
                        0,
                        0,
                        Win32.SWP_NOSIZE | Win32.SWP_NOZORDER | Win32.SWP_NOACTIVATE
                    );
                }

                _currentlyHiddenOffscreen = true;
            }
            catch { }
        }

        private void RestoreSystemWindowPosition(bool activate)
        {
            IntPtr hWnd = _trackedHwnd;
            uint processId;
            if (hWnd == IntPtr.Zero || !Win32.IsWindow(hWnd) ||
                Win32.GetWindowThreadProcessId(hWnd, out processId) == 0 || processId != _trackedProcessId) return;

            try
            {
                if (_appliedLayeredAlpha)
                {
                    Win32.SetLayeredWindowAttributes(hWnd, 0, 255, Win32.LWA_ALPHA);
                    _appliedLayeredAlpha = false;
                    _lastAppliedAlpha = -1;
                }
                if (_hasSavedExStyle)
                {
                    Win32.SetWindowLongPtr(hWnd, Win32.GWL_EXSTYLE, _savedExStyle);
                }
                else
                {
                    long ex = Win32.GetWindowLongPtr(hWnd, Win32.GWL_EXSTYLE).ToInt64();
                    long cleanEx = ex & ~((long)Win32.WS_EX_TRANSPARENT | Win32.WS_EX_TOOLWINDOW | Win32.WS_EX_NOACTIVATE);
                    Win32.SetWindowLongPtr(hWnd, Win32.GWL_EXSTYLE, new IntPtr(cleanEx));
                }
                if (Win32.IsIconic(hWnd))
                {
                    Win32.ShowWindow(hWnd, Win32.SW_RESTORE);
                }
                else if (!Win32.IsWindowVisible(hWnd))
                {
                    Win32.ShowWindow(hWnd, activate ? Win32.SW_RESTORE : Win32.SW_SHOWNOACTIVATE);
                }
                Rectangle wa = Screen.PrimaryScreen.WorkingArea;
                int rx = _hasSavedPos ? _savedX : (wa.Left + 48);
                int ry = _hasSavedPos ? _savedY : (wa.Top + 12);
                Win32.SetWindowPos(
                    hWnd,
                    IntPtr.Zero,
                    rx,
                    ry,
                    0,
                    0,
                    Win32.SWP_NOSIZE | Win32.SWP_NOZORDER | Win32.SWP_FRAMECHANGED | Win32.SWP_SHOWWINDOW | (activate ? 0u : Win32.SWP_NOACTIVATE)
                );
                if (activate)
                {
                    Win32.SetForegroundWindow(hWnd);
                }
                _currentlyHiddenOffscreen = false;
            }
            catch { }
        }

        private void UpdateWindowVisibility(IntPtr hWnd, bool readyToWake)
        {
            lock (_windowSync)
            {
                if (!_running) return;
                CaptureOriginalWindowMetadata(hWnd);
                if (_forceRevealOnce)
                {
                    _forceRevealOnce = false;
                    RestoreSystemWindowPosition(true);
                }
                else if (_hideSystemWindow && !_awaitingSetupConsent)
                {
                    HideOffscreen(hWnd, readyToWake);
                }
                else if (_currentlyHiddenOffscreen || !Win32.IsWindowVisible(hWnd))
                {
                    RestoreSystemWindowPosition(_awaitingSetupConsent);
                }
            }
        }

        private static AutomationElement FindCaptionsElement(AutomationElement root)
        {
            if (root == null) return null;
            try
            {
                Condition primary = new PropertyCondition(AutomationElement.AutomationIdProperty, "CaptionsTextBlock");
                AutomationElement el = root.FindFirst(TreeScope.Descendants, primary);
                if (el != null) return el;

                // Resilient fallback for future Win11 LiveCaptions builds if AutomationId changes slightly
                var texts = root.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Text));
                if (texts != null)
                {
                    for (int i = 0; i < texts.Count; i++)
                    {
                        string aid = "";
                        try { aid = (texts[i].Current.AutomationId ?? "").Trim(); } catch { continue; }
                        if (aid.Length == 0) continue;
                        if (string.Equals(aid, "ReadyToCaptionTextBlock", StringComparison.OrdinalIgnoreCase)) continue;
                        if (aid.StartsWith("Privacy", StringComparison.OrdinalIgnoreCase)) continue;
                        if (aid.StartsWith("Setup", StringComparison.OrdinalIgnoreCase)) continue;
                        if (aid.IndexOf("Caption", StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            return texts[i];
                        }
                    }
                }
            }
            catch { }
            return null;
        }

        private static string ProbeReadyStatusHint(AutomationElement root, out bool uiaAlive)
        {
            uiaAlive = false;
            if (root == null) return null;
            try
            {
                var texts = root.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Text));
                if (texts != null && texts.Count > 0)
                {
                    uiaAlive = true;
                    for (int i = 0; i < texts.Count; i++)
                    {
                        string aid = "";
                        string nm = "";
                        try
                        {
                            aid = (texts[i].Current.AutomationId ?? "").Trim();
                            nm = (texts[i].Current.Name ?? "").Trim();
                        }
                        catch { continue; }
                        if (nm.Length == 0) continue;
                        if (string.Equals(aid, "ReadyToCaptionTextBlock", StringComparison.OrdinalIgnoreCase)
                            || nm.IndexOf("实时字幕", StringComparison.OrdinalIgnoreCase) >= 0
                            || nm.IndexOf("live captions", StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            // Extract active Windows recognition language so user immediately notices zh vs en mismatch
                            int zhStart = nm.IndexOf("已准备好在", StringComparison.Ordinal);
                            int zhEnd = nm.IndexOf("中显示实时字幕", StringComparison.Ordinal);
                            if (zhStart >= 0 && zhEnd > zhStart + 5)
                            {
                                string lang = nm.Substring(zhStart + 5, zhEnd - zhStart - 5).Trim();
                                if (lang.Length > 0) return "已静默就绪 · 识别语言：" + lang + " · 正在聆听音频";
                            }
                            int enIdx = nm.IndexOf(" in ", StringComparison.OrdinalIgnoreCase);
                            if (enIdx > 0 && nm.IndexOf("ready", StringComparison.OrdinalIgnoreCase) >= 0)
                            {
                                string lang = nm.Substring(enIdx + 4).Trim().TrimEnd('.');
                                if (lang.Length > 0 && lang.Length <= 48) return "已静默就绪 · 识别语言：" + lang + " · 正在聆听音频";
                            }
                            return "实时字幕已静默就绪 · 正在聆听音频";
                        }
                    }
                }
                else
                {
                    // Even if no Text node yet, check whether any UIA descendant exists (e.g. SettingsButton)
                    AutomationElement anyChild = root.FindFirst(TreeScope.Descendants, Condition.TrueCondition);
                    uiaAlive = (anyChild != null);
                }
            }
            catch { }
            return null;
        }

        /// <summary>
        /// Only returns true if LiveCaptions genuinely displays a first-run offline language download / consent button.
        /// Idle "Ready to show live captions in ..." bars return false so they stay silently hidden offscreen.
        /// </summary>
        private static bool HasRealSetupConsentButton(AutomationElement root)
        {
            try
            {
                if (root == null) return false;
                var buttons = root.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button));
                if (buttons == null) return false;
                for (int i = 0; i < buttons.Count; i++)
                {
                    string name = "";
                    try { name = (buttons[i].Current.Name ?? "").Trim(); } catch { continue; }
                    if (name.Length == 0) continue;
                    string lower = name.ToLowerInvariant();
                    if (lower.Contains("下载") || lower.Contains("同意") || lower.Contains("download") || lower.Contains("i agree") || lower.Contains("install"))
                    {
                        return true;
                    }
                }
            }
            catch { }
            return false;
        }

        private void WorkerLoop()
        {
            // Register and remove on this same MTA worker. Notifications
            // only wake it. Read the latest name here to coalesce bursts.
            try { ReadCaptions(); }
            finally
            {
                WatchCaption(null);
                _captionWake.Dispose();
            }
        }

        private void ReadCaptions()
        {
            int sessionId;
            using (Process self = Process.GetCurrentProcess()) { sessionId = self.SessionId; }
            DateTime lastLaunchAttempt = DateTime.MinValue;
            DateTime spawnBurstUntil = DateTime.MinValue;
            DateTime lastSetupProbe = DateTime.MinValue;
            AutomationElement captionsEl = null;
            IntPtr boundHwnd = IntPtr.Zero;
            string lastSentCaption = null;
            bool firstSnapshot = true;
            string lastReportedState = "";
            string lastReportedDetail = "";
            DateTime firstHwndSeenUtc = DateTime.MinValue;
            DateTime lastTextChangeUtc = DateTime.UtcNow;

            while (_running)
            {
                try
                {
                    IntPtr hWnd = Win32.FindWindow("LiveCaptionsDesktopWindow", null);
                    if (hWnd == IntPtr.Zero)
                    {
                        WatchCaption(null);
                        captionsEl = null;
                        boundHwnd = IntPtr.Zero;
                        lastSentCaption = null;
                        _awaitingSetupConsent = false;
                        lastSetupProbe = DateTime.MinValue;
                        firstHwndSeenUtc = DateTime.MinValue;

                        if ((DateTime.UtcNow - lastLaunchAttempt).TotalMilliseconds > 4000)
                        {
                            lastLaunchAttempt = DateTime.UtcNow;
                            spawnBurstUntil = DateTime.UtcNow.AddMilliseconds(3000);
                            bool hasExisting = false;
                            Process[] existing = Process.GetProcessesByName("LiveCaptions");
                            if (existing != null)
                            {
                                for (int i = 0; i < existing.Length; i++)
                                {
                                    try { if (existing[i].SessionId == sessionId) hasExisting = true; }
                                    catch { }
                                    finally { existing[i].Dispose(); }
                                }
                            }
                            if (!hasExisting)
                            {
                                _lastSpawnUtc = DateTime.UtcNow;
                                try
                                {
                                    var psi = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "LiveCaptions.exe"));
                                    psi.UseShellExecute = true;
                                    psi.WindowStyle = _hideSystemWindow ? ProcessWindowStyle.Hidden : ProcessWindowStyle.Normal;
                                    lock (_windowSync)
                                    {
                                        if (!_running) return;
                                        if (_ownedProcess == null || _ownedProcess.HasExited)
                                        {
                                            if (_ownedProcess != null) _ownedProcess.Dispose();
                                            _ownedProcess = Process.Start(psi);
                                        }
                                    }
                                }
                                catch (Exception ex)
                                {
                                    if (lastReportedState != "unsupported")
                                    {
                                        lastReportedState = "unsupported";
                                        lastReportedDetail = ex.Message;
                                        IpcOut.SendStatus("error", "无法启动 Windows 11 LiveCaptions.exe: " + ex.Message);
                                    }
                                    Thread.Sleep(2000);
                                    continue;
                                }
                            }
                            if (lastReportedState != "starting")
                            {
                                lastReportedState = "starting";
                                lastReportedDetail = "正在静默连接 Windows 实时字幕引擎...";
                                IpcOut.SendStatus("starting", lastReportedDetail);
                            }
                        }

                        // Tight 8ms burst polling right after spawning LiveCaptions so we make it alpha=0 + offscreen before first paint
                        _captionWake.WaitOne(DateTime.UtcNow < spawnBurstUntil ? 8 : 250);
                        continue;
                    }

                    if (firstHwndSeenUtc == DateTime.MinValue) firstHwndSeenUtc = DateTime.UtcNow;
                    // Wait ~220ms after Hidden spawn (so LiveCaptions' own WinMain completes ShowWindow(SW_HIDE)),
                    // then wake it with SW_SHOWNOACTIVATE while already alpha=0 & offscreen so WinUI mounts UIA.
                    bool readyToWake = (_lastSpawnUtc == DateTime.MinValue)
                        || ((DateTime.UtcNow - _lastSpawnUtc).TotalMilliseconds >= 220);

                    UpdateWindowVisibility(hWnd, readyToWake);

                    if (captionsEl == null || boundHwnd != hWnd)
                    {
                        WatchCaption(null);
                        captionsEl = null;
                        boundHwnd = hWnd;
                        AutomationElement root = null;
                        if (Win32.IsWindowVisible(hWnd))
                        {
                            root = AutomationElement.FromHandle(hWnd);
                            captionsEl = FindCaptionsElement(root);
                            if (captionsEl != null) WatchCaption(captionsEl);
                        }

                        if (captionsEl == null)
                        {
                            if (!Win32.IsWindowVisible(hWnd))
                            {
                                // Keep polling fast until SW_SHOWNOACTIVATE wakes the hidden HWND
                                _captionWake.WaitOne(DateTime.UtcNow < spawnBurstUntil ? 16 : 200);
                                continue;
                            }

                            if ((DateTime.UtcNow - lastSetupProbe).TotalMilliseconds > 1200)
                            {
                                lastSetupProbe = DateTime.UtcNow;
                                if (HasRealSetupConsentButton(root))
                                {
                                    _awaitingSetupConsent = true;
                                    UpdateWindowVisibility(hWnd, true);
                                    if (lastReportedState != "setup_required")
                                    {
                                        lastReportedState = "setup_required";
                                        lastReportedDetail = "请在弹出的系统窗口中完成首次离线语音包下载/同意";
                                        IpcOut.SendStatus("setup_required", lastReportedDetail);
                                    }
                                }
                                else
                                {
                                    bool uiaAlive;
                                    string readyHint = ProbeReadyStatusHint(root, out uiaAlive);
                                    if (uiaAlive)
                                    {
                                        _awaitingSetupConsent = false;
                                        string detail = string.IsNullOrEmpty(readyHint) ? "已连接系统字幕窗口 · 等待识别文本" : readyHint;
                                        if (lastReportedState != "waiting_for_text" || lastReportedDetail != detail)
                                        {
                                            lastReportedState = "waiting_for_text";
                                            lastReportedDetail = detail;
                                            IpcOut.SendStatus(lastReportedState, detail);
                                        }
                                    }
                                    else if ((DateTime.UtcNow - firstHwndSeenUtc).TotalMilliseconds > 6000)
                                    {
                                        string warnDetail = "实时字幕界面未就绪，请临时关闭「静默隐藏系统原生字幕条」检查";
                                        if (lastReportedState != "starting" || lastReportedDetail != warnDetail)
                                        {
                                            lastReportedState = "starting";
                                            lastReportedDetail = warnDetail;
                                            IpcOut.SendStatus("starting", warnDetail);
                                        }
                                    }
                                }
                            }
                            _captionWake.WaitOne(DateTime.UtcNow < spawnBurstUntil ? 16 : 260);
                            continue;
                        }
                    }

                    if (_awaitingSetupConsent)
                    {
                        _awaitingSetupConsent = false;
                        UpdateWindowVisibility(hWnd, true);
                    }

                    if (lastReportedState != "capturing")
                    {
                        lastReportedState = "capturing";
                        lastReportedDetail = "实时字幕已静默就绪 · 正在聆听音频";
                        IpcOut.SendStatus("capturing", lastReportedDetail);
                    }

                    string text = "";
                    try
                    {
                        text = captionsEl.Current.Name ?? "";
                    }
                    catch (ElementNotAvailableException)
                    {
                        WatchCaption(null);
                        captionsEl = null;
                        _captionWake.WaitOne(180);
                        continue;
                    }

                    if (text != lastSentCaption)
                    {
                        lastSentCaption = text;
                        lastTextChangeUtc = DateTime.UtcNow;
                        var msg = new Dictionary<string, object>();
                        msg["type"] = "raw_caption";
                        // An existing Windows session may still contain speech from before play.
                        if (firstSnapshot && _ownedProcess == null) msg["baseline"] = true;
                        firstSnapshot = false;
                        msg["text"] = text;
                        msg["ts"] = IpcOut.CurrentEpochMs();
                        IpcOut.Send(msg);
                    }
                }
                catch
                {
                    WatchCaption(null);
                    captionsEl = null;
                }

                // Keep tight 8ms hide-guard during spawnBurstUntil in case XAML repositions the docked bar
                if (DateTime.UtcNow < spawnBurstUntil)
                {
                    Thread.Sleep(8);
                }
                else
                {
                    double silentMs = (DateTime.UtcNow - lastTextChangeUtc).TotalMilliseconds;
                    int sleepMs = silentMs > 15000 ? 650 : (silentMs > 2500 ? 450 : 160);
                    _captionWake.WaitOne(sleepMs);
                }
            }
        }
    }

    internal sealed class ComboItem
    {
        public string Value;
        public string Label;
        public ComboItem(string v, string l) { Value = v; Label = l; }
        public override string ToString() { return Label; }
    }

    // All desktop surfaces share the same contrast, control and status colours.
    internal sealed class ScribeTheme
    {
        private static readonly ScribeTheme Light = new ScribeTheme(false), Night = new ScribeTheme(true);
        public static ScribeTheme For(bool dark) { return dark ? Night : Light; }
        public readonly bool Dark;
        public readonly Color Canvas, Surface, Field, Hover, Border, Divider, Ink, Secondary, Muted,
            Accent, OnAccent, AccentHover, AccentText, Tint, Track;

        public static Color Gray(int value) { return Color.FromArgb(value, value, value); }

        private ScribeTheme(bool dark)
        {
            Dark = dark;
            Canvas = Gray(dark ? 19 : 249);
            Surface = Gray(dark ? 24 : 255);
            Field = Gray(dark ? 35 : 248);
            Hover = Gray(dark ? 51 : 237);
            Border = Gray(dark ? 61 : 223);
            Divider = Gray(dark ? 46 : 235);
            Ink = Gray(dark ? 247 : 22);
            Secondary = Gray(dark ? 203 : 71);
            Muted = Gray(dark ? 165 : 100);
            Accent = Ink;
            OnAccent = Gray(dark ? 17 : 255);
            AccentHover = Gray(dark ? 219 : 52);
            AccentText = Ink;
            Tint = Gray(dark ? 47 : 240);
            Track = Gray(dark ? 82 : 195);
        }

        public void Panel(Graphics g, RectangleF rect, float dpi, int opacity, bool cinema, bool replaceShadow = false)
        {
            if (opacity <= 0) return;
            int alpha = Math.Min(255, (int)Math.Round(opacity * 255.0 / 100));
            int edgeAlpha = (int)Math.Round((Dark ? 49 : 37) * Math.Min(1, opacity / 60f));
            using (var path = UiDraw.CreateRounded(rect, 12 * dpi))
            using (var fill = new SolidBrush(Color.FromArgb(alpha, cinema ? Gray(15) : Surface)))
            using (var rim = new Pen(Color.FromArgb(edgeAlpha, Ink), Math.Max(1f, dpi)))
            {
                var mode = g.CompositingMode;
                if (replaceShadow) g.CompositingMode = CompositingMode.SourceCopy;
                g.FillPath(fill, path);
                if (replaceShadow) g.CompositingMode = mode;
                g.DrawPath(rim, path);
            }
        }

        public static void Button(Graphics g, RectangleF rect, float dpi, Font font, string caption, Color fill, Color ink)
        {
            using (var shape = UiDraw.CreateRounded(rect, 6 * dpi))
            using (var bg = new SolidBrush(fill))
            using (var text = new SolidBrush(ink))
            using (var format = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center, FormatFlags = StringFormatFlags.NoWrap, Trimming = StringTrimming.EllipsisCharacter })
            {
                g.FillPath(bg, shape);
                g.DrawString(caption, font, text, rect, format);
            }
        }
    }

    // Draw the stroke behind the glyph so even a wide border leaves the
    // interior intact. The same layout, wrapping and font apply to both layers.
    internal static class SubtitleText
    {
        public static Color ParseColor(object value, Color fallback, bool allowTheme)
        {
            string hex = value as string;
            if (allowTheme && hex == "") return Color.Empty;
            int rgb;
            if (hex == null || hex.Length != 7 || hex[0] != '#' ||
                !Int32.TryParse(hex.Substring(1), System.Globalization.NumberStyles.AllowHexSpecifier,
                    System.Globalization.CultureInfo.InvariantCulture, out rgb)) return fallback;
            return Color.FromArgb(255, Color.FromArgb(rgb));
        }

        public static string Hex(Color color)
        {
            return color.IsEmpty ? "" : "#" + (color.ToArgb() & 0xFFFFFF).ToString("X6");
        }

        public static float Width(double px)
        {
            return Double.IsNaN(px) || Double.IsInfinity(px) ? 0 :
                (float)(Math.Floor(Math.Min(4, Math.Max(0, px)) * 2 + 0.5) / 2);
        }

        public static void Grip(Graphics g, ScribeTheme theme, float x, float center, float dpi, float width)
        {
            var handle = new RectangleF(x, center - 12 * dpi, width * dpi, 24 * dpi);
            theme.Panel(g, handle, dpi, 94, false);
            using (var pen = new Pen(theme.Secondary, Math.Max(1, dpi)))
                g.DrawLine(pen, x + handle.Width / 2, center - 5 * dpi, x + handle.Width / 2, center + 5 * dpi);
        }

        public static void Draw(Graphics g, string text, Font font, Brush brush, RectangleF rect,
            StringFormat format, Color outline, float width, bool centerInk = false)
        {
            if (width > 0 || centerInk)
            {
                using (var path = new GraphicsPath(FillMode.Winding))
                {
                    try
                    {
                        path.AddString(text, font.FontFamily, (int)font.Style, font.Size, rect, format);
                    }
                    catch (ArgumentException) { } // A fallback font may not provide an outline.
                    catch (ExternalException) { }
                    if (path.PointCount > 0)
                    {
                        // A font's em box can leave very different amounts of
                        // empty space above and below a single visible line.
                        if (centerInk)
                        {
                            RectangleF ink = path.GetBounds();
                            float dy = (rect.Top + rect.Bottom - ink.Top - ink.Bottom) * 0.5f;
                            using (var adjust = new Matrix())
                            {
                                adjust.Translate(0, dy);
                                path.Transform(adjust);
                            }
                        }
                        if (width > 0)
                            using (var pen = new Pen(outline, 2f * width) { LineJoin = LineJoin.Round })
                                g.DrawPath(pen, path);
                        g.FillPath(brush, path);
                        return;
                    }
                }
            }
            g.DrawString(text, font, brush, rect, format);
        }
    }

    internal static class UiDraw
    {
        public static GraphicsPath CreateRounded(RectangleF r, float radius)
        {
            var path = new GraphicsPath();
            float d = Math.Min(radius * 2f, Math.Min(r.Width, r.Height));
            if (d <= 0.5f) { path.AddRectangle(r); return path; }
            path.AddArc(r.X, r.Y, d, d, 180, 90);
            path.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            path.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            path.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }

        public static GraphicsPath CreatePill(RectangleF r)
        {
            var p = new GraphicsPath();
            float d = Math.Min(r.Height, r.Width);
            if (d <= 0.5f) { p.AddRectangle(r); return p; }
            p.AddArc(r.X, r.Y, d, d, 90, 180);
            p.AddArc(r.Right - d, r.Y, d, d, 270, 180);
            p.CloseFigure();
            return p;
        }

        /// <summary>
        /// Draws a crisp, unmistakable 8-tooth precision mechanical cogwheel with solid connected gear ring
        /// and subtracted circular center axle bore (FillMode.Alternate). Never resembles detached sun rays.
        /// </summary>
        public static void DrawGearIcon(Graphics g, float cx, float cy, float size, Color color)
        {
            const int teeth = 8;
            float rTip = size * 0.51f;
            float rRoot = size * 0.365f;
            float rHole = size * 0.185f;
            double step = (Math.PI * 2.0) / teeth;
            double topHalf = step * 0.145;
            double baseHalf = step * 0.255;

            var pts = new PointF[teeth * 4];
            for (int k = 0; k < teeth; k++)
            {
                double a = k * step - Math.PI * 0.5;
                pts[k * 4 + 0] = new PointF(cx + (float)(Math.Cos(a - baseHalf) * rRoot), cy + (float)(Math.Sin(a - baseHalf) * rRoot));
                pts[k * 4 + 1] = new PointF(cx + (float)(Math.Cos(a - topHalf) * rTip), cy + (float)(Math.Sin(a - topHalf) * rTip));
                pts[k * 4 + 2] = new PointF(cx + (float)(Math.Cos(a + topHalf) * rTip), cy + (float)(Math.Sin(a + topHalf) * rTip));
                pts[k * 4 + 3] = new PointF(cx + (float)(Math.Cos(a + baseHalf) * rRoot), cy + (float)(Math.Sin(a + baseHalf) * rRoot));
            }

            using (var path = new GraphicsPath(FillMode.Alternate))
            using (var brush = new SolidBrush(color))
            {
                path.AddPolygon(pts);
                path.AddEllipse(cx - rHole, cy - rHole, rHole * 2f, rHole * 2f);
                g.FillPath(brush, path);
            }
        }

        public static void DrawRefreshIcon(Graphics g, float cx, float cy, float size, Color color, float dpi)
        {
            float r = size * 0.42f;
            float sw = Math.Max(1.25f, 1.35f * dpi);
            using (var pen = new Pen(color, sw))
            {
                pen.StartCap = LineCap.Round;
                pen.EndCap = LineCap.Round;
                pen.LineJoin = LineJoin.Round;
                g.DrawArc(pen, cx - r, cy - r, r * 2f, r * 2f, -55, 290);
                // Arrowhead near top-right (~ -55 deg)
                double a = -55.0 * Math.PI / 180.0;
                float ax = cx + (float)(Math.Cos(a) * r);
                float ay = cy + (float)(Math.Sin(a) * r);
                float ah = size * 0.22f;
                g.DrawLine(pen, ax - ah * 0.95f, ay - ah * 0.15f, ax, ay);
                g.DrawLine(pen, ax + ah * 0.12f, ay - ah * 0.95f, ax, ay);
            }
        }

        public static void DrawCloseIcon(Graphics g, float cx, float cy, float size, Color color, float dpi)
        {
            float d = size * 0.34f;
            float sw = Math.Max(1.25f, 1.35f * dpi);
            using (var pen = new Pen(color, sw))
            {
                pen.StartCap = LineCap.Round;
                pen.EndCap = LineCap.Round;
                g.DrawLine(pen, cx - d, cy - d, cx + d, cy + d);
                g.DrawLine(pen, cx + d, cy - d, cx - d, cy + d);
            }
        }

        private static readonly string[] BrandGrid32 = new string[]
        {
            "............ssssssss............",
            ".........sss........sss.........",
            ".......ss..............ss.......",
            "...........wwwwwwwwww...........",
            "........www..........www........",
            "....s..w................w..s....",
            "......w..................w......",
            "..s..........................s..",
            "....w......................w....",
            ".s..w......................w..s.",
            ".s.w........................w.s.",
            ".s.w...............#........w.s.",
            "s..w..........m##..##...#...w..s",
            "s..w.....m######...##.###...w..s",
            "s..w....########....####....w..s",
            "s..w...##....####...###.....w..s",
            "s..w...#......########......w..s",
            "s..w...#.......##..##.......w..s",
            "s..w...m#...#...#####m......w..s",
            "s..w....##..##..###.##......w..s",
            ".s.w......########..........w.s.",
            ".s.w........................w.s.",
            ".s..w......................w..s.",
            "....w......................w....",
            "..s..........................s..",
            "......w..................w......",
            "....s..w................w..s....",
            "........www..........www........",
            "...........wwwwwwwwww...........",
            ".......ss..............ss.......",
            ".........sss........sss.........",
            "............ssssssss............"
        };

        private static readonly string[] BrandGrid20 = new string[]
        {
            "......ssssssss......",
            "....ss........ss....",
            "......wwwwwwww......",
            "..s.ww........ww.s..",
            "...w............w...",
            "..w..............w..",
            "s.w.....##..#..#.w.s",
            "s.w..#####..####.w.s",
            "s.w.##..###..##..w.s",
            "s.w.#....#####...w.s",
            "s.w.#..#..#.##...w.s",
            "s.w.m#######m#...w.s",
            "s.w...#####......w.s",
            "s.w..............w.s",
            "..w..............w..",
            "...w............w...",
            "..s.ww........ww.s..",
            "......wwwwwwww......",
            "....ss........ss....",
            "......ssssssss......"
        };

        public static void DrawPlayback(Graphics g, RectangleF r, bool paused, bool hot)
        {
            float s = Math.Min(r.Width, r.Height), x = r.X + r.Width / 2, y = r.Y + r.Height / 2;
            float d = s * (hot ? .99f : .9f);
            using (var bg = new SolidBrush(paused ? Color.FromArgb(0, 161, 99) : Color.FromArgb(235, 103, 30)))
                g.FillEllipse(bg, x - d / 2, y - d / 2, d, d);
            if (paused)
                g.FillPolygon(Brushes.White, new [] { new PointF(x - .118f*d, y - .23f*d),
                    new PointF(x + .233f*d, y), new PointF(x - .118f*d, y + .23f*d) });
            else
                for (int i = -1; i <= 1; i += 2)
                    g.FillRectangle(Brushes.White, x + i*.102f*d - .055f*d, y - .195f*d, .11f*d, .39f*d);
        }

        /// <summary>
        /// Draws the adaptive monochrome pixel-art DSH whale surrounded by a 360-degree dual concentric
        /// pixel soundwave ring. Selects the 20x20 sprite at 1x sizes and the 32x32 sprite at HiDPI (>= 28px),
        /// snapping pixel edges directly to integers with zero bitmap allocation and zero blurry halos.
        /// </summary>
        public static void DrawBrandIcon(Graphics g, float x, float y, float size, bool dark, float opacity)
        {
            int pxSize = Math.Max(12, (int)Math.Round(size));
            int ox = (int)Math.Round(x);
            int oy = (int)Math.Round(y);
            string[] grid = pxSize >= 28 ? BrandGrid32 : BrandGrid20;
            int dim = grid.Length;

            float op = Math.Max(0.05f, Math.Min(1.0f, opacity));
            Color cMain = dark
                ? Color.FromArgb((int)Math.Round(250 * op), 244, 244, 246)
                : Color.FromArgb((int)Math.Round(250 * op), 20, 22, 28);
            Color cMid = dark
                ? Color.FromArgb((int)Math.Round(210 * op), 196, 200, 212)
                : Color.FromArgb((int)Math.Round(215 * op), 68, 76, 92);
            Color cInnerWave = dark
                ? Color.FromArgb((int)Math.Round(182 * op), 226, 228, 236)
                : Color.FromArgb((int)Math.Round(176 * op), 52, 58, 72);
            Color cOuterWave = dark
                ? Color.FromArgb((int)Math.Round(112 * op), 200, 204, 218)
                : Color.FromArgb((int)Math.Round(108 * op), 92, 100, 118);

            SmoothingMode prevSm = g.SmoothingMode;
            PixelOffsetMode prevPo = g.PixelOffsetMode;
            g.SmoothingMode = SmoothingMode.None;
            g.PixelOffsetMode = PixelOffsetMode.Default;

            using (var bMain = new SolidBrush(cMain))
            using (var bMid = new SolidBrush(cMid))
            using (var bInner = new SolidBrush(cInnerWave))
            using (var bOuter = new SolidBrush(cOuterWave))
            {
                for (int r = 0; r < dim; r++)
                {
                    string row = grid[r];
                    int ry0 = oy + (r * pxSize) / dim;
                    int ry1 = oy + ((r + 1) * pxSize) / dim;
                    int rh = Math.Max(1, ry1 - ry0);
                    int c = 0;
                    while (c < dim)
                    {
                        char ch = row[c];
                        if (ch == '.') { c++; continue; }
                        int runEnd = c + 1;
                        while (runEnd < dim && row[runEnd] == ch) runEnd++;
                        int rx0 = ox + (c * pxSize) / dim;
                        int rx1 = ox + (runEnd * pxSize) / dim;
                        int rw = Math.Max(1, rx1 - rx0);
                        SolidBrush br = ch == '#' ? bMain : (ch == 'm' ? bMid : (ch == 'w' ? bInner : bOuter));
                        g.FillRectangle(br, rx0, ry0, rw, rh);
                        c = runEnd;
                    }
                }
            }

            g.SmoothingMode = prevSm;
            g.PixelOffsetMode = prevPo;
        }

        // UpdateLayeredWindow must never be mixed with Form.Opacity / SetLayeredWindowAttributes.
        public static bool Publish(IntPtr hwnd, Bitmap bitmap, int x, int y)
        {
            IntPtr dc = Win32.GetDC(IntPtr.Zero);
            IntPtr mem = Win32.CreateCompatibleDC(dc);
            IntPtr dib = IntPtr.Zero, previous = IntPtr.Zero;
            try
            {
                dib = bitmap.GetHbitmap(Color.FromArgb(0));
                previous = Win32.SelectObject(mem, dib);
                var size = new Win32.SIZE(bitmap.Width, bitmap.Height);
                var origin = new Win32.POINT(0, 0);
                var pos = new Win32.POINT(x, y);
                var blend = new Win32.BLENDFUNCTION { BlendOp = Win32.AC_SRC_OVER, SourceConstantAlpha = 255, AlphaFormat = Win32.AC_SRC_ALPHA };
                return Win32.UpdateLayeredWindow(hwnd, dc, ref pos, ref size, mem, ref origin, 0, ref blend, Win32.ULW_ALPHA);
            }
            finally
            {
                if (previous != IntPtr.Zero) Win32.SelectObject(mem, previous);
                if (dib != IntPtr.Zero) Win32.DeleteObject(dib);
                if (mem != IntPtr.Zero) Win32.DeleteDC(mem);
                if (dc != IntPtr.Zero) Win32.ReleaseDC(IntPtr.Zero, dc);
            }
        }

        public static void DrawPadlockIcon(Graphics g, RectangleF r, Color color, bool unlocked, float dpi)
        {
            float cx = r.X + r.Width * 0.5f;
            float cy = r.Y + r.Height * 0.5f;
            float s = Math.Min(r.Width, r.Height) * 0.52f;
            float sw = Math.Max(1.2f, 1.35f * dpi);
            using (var pen = new Pen(color, sw))
            {
                pen.StartCap = LineCap.Round;
                pen.EndCap = LineCap.Round;
                pen.LineJoin = LineJoin.Round;
                float bw = s * 0.74f;
                float bh = s * 0.48f;
                var body = new RectangleF(cx - bw * 0.5f, cy - bh * 0.1f, bw, bh);
                using (var bp = CreateRounded(body, 2f * dpi)) g.DrawPath(pen, bp);
                float sw2 = bw * 0.54f;
                if (!unlocked)
                {
                    g.DrawArc(pen, cx - sw2 * 0.5f, body.Y - sw2 * 0.85f, sw2, sw2 * 1.15f, 180, 180);
                }
                else
                {
                    g.DrawArc(pen, cx - sw2 * 0.5f, body.Y - sw2 * 0.95f, sw2, sw2 * 1.15f, 180, 130);
                }
            }
        }
    }

    /// <summary>
    /// Rounded Codex card container mirroring `.dcap-card` / `.cdx-card` with optional soft inner row dividers.
    /// </summary>
    internal sealed class DshCardPanel : Panel
    {
        public Color CardBg = ScribeTheme.Gray(26);
        public Color CardBorder = ScribeTheme.Gray(44);
        public Color DividerColor = ScribeTheme.Gray(37);
        public float Radius = 10f;
        public readonly List<int> DividerYs = new List<int>();

        public DshCardPanel()
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            Color outer = Parent != null ? Parent.BackColor : CardBg;
            using (var ob = new SolidBrush(outer))
            {
                g.FillRectangle(ob, ClientRectangle);
            }

            var rect = new RectangleF(0.5f, 0.5f, Width - 1.5f, Height - 1.5f);
            using (var path = UiDraw.CreateRounded(rect, Radius))
            using (var bg = new SolidBrush(CardBg))
            using (var bp = new Pen(CardBorder, 1f))
            {
                g.FillPath(bg, path);
                if (DividerYs.Count > 0)
                {
                    g.SetClip(path);
                    using (var dp = new Pen(DividerColor, 1f))
                    {
                        for (int i = 0; i < DividerYs.Count; i++)
                        {
                            float dy = DividerYs[i] + 0.5f;
                            g.DrawLine(dp, 1f, dy, Width - 2f, dy);
                        }
                    }
                    g.ResetClip();
                }
                g.DrawPath(bp, path);
            }
        }
    }

    internal sealed class DshSwitch : Control
    {
        private bool _checked = false;
        private bool _hovered = false;
        public bool Dark = true;
        public bool RightAligned = true;
        public Color TrackOffColor = ScribeTheme.Gray(52);
        public Color TrackOnColor = ScribeTheme.Gray(244);
        public Color ThumbOffColor = Color.White;
        public Color ThumbOnColor = ScribeTheme.Gray(13);
        public Color TextColor = ScribeTheme.Gray(244);
        public Color MutedColor = ScribeTheme.Gray(152);
        public Color FocusColor = ScribeTheme.Gray(161);
        public float DpiScale = 1.0f;

        public event EventHandler CheckedChanged;

        public DshSwitch()
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.SupportsTransparentBackColor | ControlStyles.Selectable, true);
            TabStop = true;
            BackColor = Color.Transparent;
            Cursor = Cursors.Hand;
        }

        public bool Checked
        {
            get { return _checked; }
            set
            {
                if (_checked != value)
                {
                    _checked = value;
                    Invalidate();
                }
            }
        }

        protected override bool IsInputKey(Keys keyData)
        {
            if (keyData == Keys.Space || keyData == Keys.Enter) return true;
            return base.IsInputKey(keyData);
        }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            base.OnKeyDown(e);
            if (!Enabled) return;
            if (e.KeyCode == Keys.Space || e.KeyCode == Keys.Enter)
            {
                _checked = !_checked;
                Invalidate();
                if (CheckedChanged != null) CheckedChanged(this, EventArgs.Empty);
                e.Handled = true;
            }
        }

        protected override void OnGotFocus(EventArgs e) { base.OnGotFocus(e); Invalidate(); }
        protected override void OnLostFocus(EventArgs e) { base.OnLostFocus(e); Invalidate(); }
        protected override void OnMouseEnter(EventArgs e) { base.OnMouseEnter(e); _hovered = true; Invalidate(); }
        protected override void OnMouseLeave(EventArgs e) { base.OnMouseLeave(e); _hovered = false; Invalidate(); }

        protected override void OnClick(EventArgs e)
        {
            base.OnClick(e);
            if (!Enabled) return;
            if (CanFocus) Focus();
            _checked = !_checked;
            Invalidate();
            if (CheckedChanged != null) CheckedChanged(this, EventArgs.Empty);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;

            float pillW = (float)Math.Round(30f * DpiScale);
            float pillH = (float)Math.Round(17f * DpiScale);
            float py = (Height - pillH) * 0.5f;
            float px = RightAligned ? (Width - pillW - 1.5f) : 1.5f;

            Color trackBg;
            if (!Enabled)
            {
                trackBg = Dark ? ScribeTheme.Gray(38) : ScribeTheme.Gray(228);
            }
            else if (_checked)
            {
                trackBg = _hovered
                    ? ScribeTheme.For(Dark).AccentHover
                    : TrackOnColor;
            }
            else
            {
                trackBg = _hovered
                    ? (Dark ? ScribeTheme.Gray(68) : ScribeTheme.Gray(196))
                    : TrackOffColor;
            }

            var trackRect = new RectangleF(px, py, pillW, pillH);
            using (GraphicsPath path = UiDraw.CreatePill(trackRect))
            using (var tb = new SolidBrush(trackBg))
            {
                g.FillPath(tb, path);
            }

            if (Focused && ShowFocusCues)
            {
                var focusRect = new RectangleF(px - 1.5f, py - 1.5f, pillW + 3f, pillH + 3f);
                using (GraphicsPath fp = UiDraw.CreatePill(focusRect))
                using (var fpen = new Pen(FocusColor, 1.25f))
                {
                    g.DrawPath(fpen, fp);
                }
            }

            float inset = (float)Math.Round(2f * DpiScale);
            float thumbSz = pillH - inset * 2f;
            float tx = _checked ? (px + pillW - thumbSz - inset) : (px + inset);
            float ty = py + inset;
            Color thumbCol = !Enabled
                ? (Dark ? ScribeTheme.Gray(110) : ScribeTheme.Gray(190))
                : (_checked ? ThumbOnColor : ThumbOffColor);
            using (var thb = new SolidBrush(thumbCol))
            {
                g.FillEllipse(thb, tx, ty, thumbSz, thumbSz);
            }

            RectangleF textRect = RightAligned
                ? new RectangleF(0f, 0f, Math.Max(10f, px - (float)Math.Round(8f * DpiScale)), Height)
                : new RectangleF(px + pillW + (float)Math.Round(8f * DpiScale), 0f, Math.Max(10f, Width - px - pillW - 8f * DpiScale), Height);
            using (var fg = new SolidBrush(Enabled ? TextColor : MutedColor))
            using (var sf = new StringFormat(StringFormat.GenericTypographic) { Alignment = StringAlignment.Near, LineAlignment = StringAlignment.Center, Trimming = StringTrimming.EllipsisCharacter, FormatFlags = StringFormatFlags.NoWrap })
            {
                g.DrawString(Text ?? "", Font, fg, textRect, sf);
            }
        }
    }

    internal sealed class DshSlider : Control
    {
        private int _min = 0;
        public bool Effort;
        private int _max = 100;
        private int _val = 50;
        private int _step = 1;
        private bool _dragging = false;
        private bool _hovered = false;

        public bool Dark = true;
        public Color TrackColor = ScribeTheme.Gray(48);
        public Color FillColor = ScribeTheme.Gray(244);
        public Color ThumbColor = Color.FromArgb(255, 255, 255);
        public Color ThumbBorderColor = ScribeTheme.Gray(24);
        public Color FocusColor = ScribeTheme.Gray(161);
        public float DpiScale = 1.0f;

        public event EventHandler ValueChanged;
        public event EventHandler ValueCommitted;

        public DshSlider()
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.SupportsTransparentBackColor | ControlStyles.Selectable, true);
            TabStop = true;
            BackColor = Color.Transparent;
            Cursor = Cursors.Hand;
        }

        public int Minimum { get { return _min; } set { _min = value; if (_val < _min) _val = _min; Invalidate(); } }
        public int Maximum { get { return _max; } set { _max = value; if (_val > _max) _val = _max; Invalidate(); } }
        public int Step { get { return _step; } set { _step = Math.Max(1, value); } }
        public bool IsDragging { get { return _dragging; } }

        public int Value
        {
            get { return _val; }
            set
            {
                int clamped = ClampAndSnap(value);
                if (clamped != _val)
                {
                    _val = clamped;
                    Invalidate();
                }
            }
        }

        private int ClampAndSnap(int raw)
        {
            if (_step > 1)
            {
                raw = (int)(Math.Round((double)raw / _step) * _step);
            }
            if (raw < _min) return _min;
            if (raw > _max) return _max;
            return raw;
        }

        protected override bool IsInputKey(Keys keyData)
        {
            if (keyData == Keys.Left || keyData == Keys.Right || keyData == Keys.Home || keyData == Keys.End) return true;
            return base.IsInputKey(keyData);
        }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            base.OnKeyDown(e);
            if (!Enabled) return;
            int next = _val;
            if (e.KeyCode == Keys.Left) next = ClampAndSnap(_val - _step);
            else if (e.KeyCode == Keys.Right) next = ClampAndSnap(_val + _step);
            else if (e.KeyCode == Keys.Home) next = _min;
            else if (e.KeyCode == Keys.End) next = _max;
            else return;

            e.Handled = true;
            if (next != _val)
            {
                _val = next;
                Invalidate();
                if (ValueChanged != null) ValueChanged(this, EventArgs.Empty);
                if (ValueCommitted != null) ValueCommitted(this, EventArgs.Empty);
            }
        }

        protected override void OnGotFocus(EventArgs e) { base.OnGotFocus(e); Invalidate(); }
        protected override void OnLostFocus(EventArgs e) { base.OnLostFocus(e); Invalidate(); }
        protected override void OnMouseEnter(EventArgs e) { base.OnMouseEnter(e); _hovered = true; Invalidate(); }
        protected override void OnMouseLeave(EventArgs e) { base.OnMouseLeave(e); _hovered = false; Invalidate(); }

        private void UpdateFromX(int x)
        {
            float pad = (float)Math.Round((Effort ? 15f : 7f) * DpiScale);
            float usable = Math.Max(10f, Width - pad * 2f);
            float ratio = (x - pad) / usable;
            if (ratio < 0f) ratio = 0f;
            if (ratio > 1f) ratio = 1f;
            int raw = (int)Math.Round(_min + ratio * (_max - _min));
            int next = ClampAndSnap(raw);
            if (next != _val)
            {
                _val = next;
                Invalidate();
                if (ValueChanged != null) ValueChanged(this, EventArgs.Empty);
            }
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (e.Button != MouseButtons.Left || !Enabled) return;
            if (CanFocus) Focus();
            _dragging = true;
            Capture = true;
            UpdateFromX(e.X);
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            if (_dragging) UpdateFromX(e.X);
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            base.OnMouseUp(e);
            if (_dragging)
            {
                _dragging = false;
                Capture = false;
                Invalidate();
                if (ValueCommitted != null) ValueCommitted(this, EventArgs.Empty);
            }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;

            if (Effort)
            {
                float d = DpiScale, center = Height * .5f, inset = (float)Math.Round(15 * d);
                float span = Math.Max(1, Width - 2 * inset);
                float x = inset + span * _val / Math.Max(1, _max);
                var rail = new RectangleF(d, center - 12*d, Width - 2*d, 24*d);
                using (var path = UiDraw.CreatePill(rail))
                using (var back = new SolidBrush(ScribeTheme.Gray(Dark ? 67 : 233)))
                using (var blue = new SolidBrush(Color.FromArgb(0,137,255)))
                {
                    g.FillPath(back, path);
                    var saved = g.Save();
                    g.SetClip(path);
                    if (Enabled) g.FillRectangle(blue, 0, 0, x, Height);
                    for (int i = 0; i <= _max; i++)
                    {
                        float tick = inset + span * i / Math.Max(1, _max);
                        using (var dot = new SolidBrush(Color.FromArgb(i < _val || Dark ? 92 : 55, i < _val || Dark ? Color.White : Color.Black)))
                            g.FillEllipse(dot, tick-2*d, center-2*d, 4*d, 4*d);
                    }
                    g.Restore(saved);
                }
                float radius = (_dragging ? 13 : 14) * d;
                using (var shade = new SolidBrush(Color.FromArgb(_hovered ? 48 : 25, Color.Black)))
                    g.FillEllipse(shade, x-radius-d, center-radius, 2*(radius+d), 2*(radius+d));
                g.FillEllipse(Brushes.White, x-radius, center-radius, radius*2, radius*2);
                if (Focused && ShowFocusCues)
                    using (var pen = new Pen(FocusColor, 2*d)) g.DrawEllipse(pen, x-radius, center-radius, radius*2, radius*2);
                return;
            }
            float pad = (float)Math.Round(7f * DpiScale);
            float trackH = Math.Max(2.5f, (float)Math.Round(3f * DpiScale));
            float cy = Height * 0.5f;
            float usable = Math.Max(10f, Width - pad * 2f);
            float ratio = _max > _min ? (float)(_val - _min) / (_max - _min) : 0f;
            if (ratio < 0f) ratio = 0f;
            if (ratio > 1f) ratio = 1f;
            float thumbX = pad + usable * ratio;

            // Smooth rounded capsule track
            var bgRect = new RectangleF(pad, cy - trackH * 0.5f, usable, trackH);
            using (var bgPath = UiDraw.CreatePill(bgRect))
            using (var bgBrush = new SolidBrush(TrackColor))
            {
                g.FillPath(bgBrush, bgPath);
            }

            float fillW = thumbX - pad;
            if (fillW >= trackH * 0.5f)
            {
                var fillRect = new RectangleF(pad, cy - trackH * 0.5f, Math.Max(trackH, fillW), trackH);
                using (var fPath = UiDraw.CreatePill(fillRect))
                using (var fBrush = new SolidBrush(FillColor))
                {
                    g.FillPath(fBrush, fPath);
                }
            }

            float thumbR = (_hovered || _dragging || (Focused && ShowFocusCues)) ? (float)Math.Round(6.5f * DpiScale) : (float)Math.Round(5.5f * DpiScale);
            if (Focused && ShowFocusCues)
            {
                var halo = new RectangleF(thumbX - thumbR - 2.5f, cy - thumbR - 2.5f, (thumbR + 2.5f) * 2f, (thumbR + 2.5f) * 2f);
                using (var hPen = new Pen(Color.FromArgb(130, FocusColor), 1.3f))
                {
                    g.DrawEllipse(hPen, halo);
                }
            }
            var shadowRect = new RectangleF(thumbX - thumbR, cy - thumbR + 0.8f * DpiScale, thumbR * 2f, thumbR * 2f);
            using (var sb = new SolidBrush(Color.FromArgb(Dark ? 70 : 35, 0, 0, 0)))
            {
                g.FillEllipse(sb, shadowRect);
            }
            var thumbRect = new RectangleF(thumbX - thumbR, cy - thumbR, thumbR * 2f, thumbR * 2f);
            using (var tb = new SolidBrush(ThumbColor))
            using (var ring = new Pen(ThumbBorderColor, Math.Max(1f, 1.1f * DpiScale)))
            {
                g.FillEllipse(tb, thumbRect);
                g.DrawEllipse(ring, thumbRect);
            }
        }
    }

    internal sealed class DshFlatButton : Control
    {
        private bool _hovered = false;
        private bool _pressed = false;
        public Color SurfaceColor = ScribeTheme.Gray(34);
        public Color HoverColor = ScribeTheme.Gray(44);
        public Color BorderColor = ScribeTheme.Gray(50);
        public Color FocusColor = ScribeTheme.Gray(161);
        public Color TextColor = ScribeTheme.Gray(244);
        public bool DrawBorder = true;
        public Color Swatch = Color.Empty;
        public string VectorIcon = ""; // "", "refresh", "close"
        public float DpiScale = 1.0f;

        public DshFlatButton()
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.SupportsTransparentBackColor | ControlStyles.Selectable, true);
            TabStop = true;
            BackColor = Color.Transparent;
            Cursor = Cursors.Hand;
        }

        protected override bool IsInputKey(Keys keyData)
        {
            if (keyData == Keys.Space || keyData == Keys.Enter) return true;
            return base.IsInputKey(keyData);
        }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            base.OnKeyDown(e);
            if (Enabled && (e.KeyCode == Keys.Space || e.KeyCode == Keys.Enter))
            {
                OnClick(EventArgs.Empty);
                e.Handled = true;
            }
        }

        protected override void OnGotFocus(EventArgs e) { base.OnGotFocus(e); Invalidate(); }
        protected override void OnLostFocus(EventArgs e) { base.OnLostFocus(e); Invalidate(); }
        protected override void OnMouseEnter(EventArgs e) { base.OnMouseEnter(e); _hovered = true; Invalidate(); }
        protected override void OnMouseLeave(EventArgs e) { base.OnMouseLeave(e); _hovered = false; _pressed = false; Invalidate(); }
        protected override void OnMouseDown(MouseEventArgs e) { base.OnMouseDown(e); if (e.Button == MouseButtons.Left) { if (CanFocus) Focus(); _pressed = true; Invalidate(); } }
        protected override void OnMouseUp(MouseEventArgs e) { base.OnMouseUp(e); if (_pressed) { _pressed = false; Invalidate(); } }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;

            var rect = new RectangleF(0.5f, 0.5f, Width - 1.5f, Height - 1.5f);
            float rad = (float)Math.Round(6f * DpiScale);
            Color fill = (_hovered || _pressed) ? HoverColor : SurfaceColor;

            using (var path = UiDraw.CreateRounded(rect, rad))
            {
                if (fill != Color.Transparent)
                {
                    using (var bg = new SolidBrush(fill)) g.FillPath(bg, path);
                }
                bool showFocus = Focused && ShowFocusCues;
                if (DrawBorder || showFocus)
                {
                    Color bCol = showFocus ? FocusColor : BorderColor;
                    using (var pen = new Pen(bCol, 1f)) g.DrawPath(pen, path);
                }
            }

            if (VectorIcon == "refresh")
            {
                UiDraw.DrawRefreshIcon(g, Width * 0.5f, Height * 0.5f, Math.Min(Width, Height) * 0.58f, TextColor, DpiScale);
            }
            else if (VectorIcon == "close")
            {
                UiDraw.DrawCloseIcon(g, Width * 0.5f, Height * 0.5f, Math.Min(Width, Height) * 0.54f, TextColor, DpiScale);
            }
            else
            {
                using (var fg = new SolidBrush(TextColor))
                using (var sf = new StringFormat(StringFormat.GenericTypographic) { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center, FormatFlags = StringFormatFlags.NoWrap })
                {
                    float inset = 0;
                    if (!Swatch.IsEmpty)
                    {
                        float size = 13 * DpiScale;
                        var chip = new RectangleF(9 * DpiScale, (Height - size) / 2, size, size);
                        using (var color = new SolidBrush(Swatch)) g.FillEllipse(color, chip);
                        using (var rim = new Pen(Color.FromArgb(108, 128, 128, 128), DpiScale)) g.DrawEllipse(rim, chip);
                        inset = chip.Right + 2 * DpiScale;
                    }
                    g.DrawString(Text ?? "", Font, fg, new RectangleF(inset, 0, Width - inset, Height), sf);
                }
            }
        }
    }

    internal sealed class DshDarkComboBox : ComboBox
    {
        private bool _hovered = false;
        public Color OuterBgColor = ScribeTheme.Gray(26);
        public Color SurfaceColor = ScribeTheme.Gray(34);
        public Color HoverColor = ScribeTheme.Gray(44);
        public Color BorderColor = ScribeTheme.Gray(50);
        public Color FocusColor = ScribeTheme.Gray(161);
        public Color TextColor = ScribeTheme.Gray(244);
        public Color MutedColor = ScribeTheme.Gray(152);
        public float DpiScale = 1.0f;

        public string CenteredName;
        public DshDarkComboBox()
        {
            DropDownStyle = ComboBoxStyle.DropDownList;
            DrawMode = DrawMode.OwnerDrawFixed;
            FlatStyle = FlatStyle.Flat;
        }

        protected override void OnMouseEnter(EventArgs e) { base.OnMouseEnter(e); _hovered = true; Invalidate(); }
        protected override void OnMouseLeave(EventArgs e) { base.OnMouseLeave(e); _hovered = false; Invalidate(); }
        protected override void OnGotFocus(EventArgs e) { base.OnGotFocus(e); Invalidate(); }
        protected override void OnLostFocus(EventArgs e) { base.OnLostFocus(e); Invalidate(); }

        protected override void OnDrawItem(DrawItemEventArgs e)
        {
            if (e.Index < 0 || e.Index >= Items.Count) return;
            bool selected = (e.State & DrawItemState.Selected) == DrawItemState.Selected;
            Color bg = selected ? HoverColor : SurfaceColor;
            Color fg = Enabled ? TextColor : MutedColor;

            using (var bgBrush = new SolidBrush(bg))
            {
                e.Graphics.FillRectangle(bgBrush, e.Bounds);
            }

            string text = Items[e.Index] != null ? Items[e.Index].ToString() : "";
            e.Graphics.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
            int pad = (int)Math.Round(9 * DpiScale);
            var textRect = new RectangleF(e.Bounds.X + pad, e.Bounds.Y, Math.Max(10, e.Bounds.Width - pad * 2), e.Bounds.Height);
            using (var fgBrush = new SolidBrush(fg))
            using (var sf = new StringFormat(StringFormat.GenericTypographic) { Alignment = StringAlignment.Near, LineAlignment = StringAlignment.Center, Trimming = StringTrimming.EllipsisCharacter, FormatFlags = StringFormatFlags.NoWrap })
            {
                e.Graphics.DrawString(text, Font, fgBrush, textRect, sf);
            }
        }

        private void PaintCombo(Graphics g)
        {
            // Opaque clear BEFORE enabling AntiAlias so top/left half-pixels at (0,0) never bleed native FlatStyle borders
            g.SmoothingMode = SmoothingMode.None;
            using (var outerBrush = new SolidBrush(OuterBgColor))
            {
                g.FillRectangle(outerBrush, 0, 0, Width, Height);
            }
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;

            if (CenteredName != null)
            {
                if (_hovered && Enabled) g.Clear(HoverColor);
                using (var brush = new SolidBrush(Enabled && _hovered ? TextColor : MutedColor))
                using (var align = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center,
                    Trimming = StringTrimming.EllipsisCharacter, FormatFlags = StringFormatFlags.NoWrap })
                {
                    float space = Math.Min(Width - 20 * DpiScale, g.MeasureString(CenteredName, Font).Width);
                    float left = (Width - space - 10 * DpiScale) / 2;
                    g.DrawString(CenteredName, Font, brush, new RectangleF(left, 0, space, Height), align);
                    float x = left + space + 2 * DpiScale, y = Height * .5f;
                    using (var pen = new Pen(MutedColor, DpiScale))
                        g.DrawLines(pen, new [] { new PointF(x,y-3*DpiScale), new PointF(x+3*DpiScale,y), new PointF(x,y+3*DpiScale) });
                }
                if (Focused && ShowFocusCues) ControlPaint.DrawFocusRectangle(g, ClientRectangle, FocusColor, OuterBgColor);
                return;
            }
            var pillRect = new RectangleF(0.5f, 0.5f, Width - 1.5f, Height - 1.5f);
            float rad = (float)Math.Round(6f * DpiScale);
            Color fillCol = (_hovered && Enabled && !DroppedDown) ? HoverColor : SurfaceColor;
            bool showFocus = (Focused && ShowFocusCues) || DroppedDown;
            Color bCol = showFocus ? FocusColor : (_hovered && Enabled ? MutedColor : BorderColor);
            using (var path = UiDraw.CreateRounded(pillRect, rad))
            using (var bgBrush = new SolidBrush(fillCol))
            using (var pen = new Pen(bCol, 1f))
            {
                g.FillPath(bgBrush, path);
                g.DrawPath(pen, path);
            }

            float chevZone = (float)Math.Round(24f * DpiScale);
            string text = SelectedItem != null ? SelectedItem.ToString() : "";
            float pad = (float)Math.Round(9f * DpiScale);
            var textRect = new RectangleF(pad, 0, Math.Max(8f, Width - chevZone - pad), Height);
            using (var fgBrush = new SolidBrush(Enabled ? TextColor : MutedColor))
            using (var sf = new StringFormat(StringFormat.GenericTypographic) { Alignment = StringAlignment.Near, LineAlignment = StringAlignment.Center, Trimming = StringTrimming.EllipsisCharacter, FormatFlags = StringFormatFlags.NoWrap })
            {
                g.DrawString(text, Font, fgBrush, textRect, sf);
            }

            // Subtle rounded chevron
            float cx = Width - chevZone * 0.5f;
            float cy = Height * 0.5f;
            float arm = (float)Math.Round(3.4f * DpiScale);
            using (var cpen = new Pen(Enabled ? MutedColor : BorderColor, Math.Max(1.25f, 1.3f * DpiScale)))
            {
                cpen.StartCap = LineCap.Round;
                cpen.EndCap = LineCap.Round;
                cpen.LineJoin = LineJoin.Round;
                g.DrawLine(cpen, cx - arm, cy - arm * 0.45f, cx, cy + arm * 0.55f);
                g.DrawLine(cpen, cx, cy + arm * 0.55f, cx + arm, cy - arm * 0.45f);
            }
        }

        private void PaintToWindowDc()
        {
            if (!IsHandleCreated || IsDisposed || Width <= 0 || Height <= 0) return;
            IntPtr hdc = IntPtr.Zero;
            try
            {
                hdc = Win32.GetWindowDC(Handle);
                if (hdc == IntPtr.Zero) return;
                using (Graphics g = Graphics.FromHdc(hdc))
                {
                    PaintCombo(g);
                }
            }
            catch { }
            finally
            {
                if (hdc != IntPtr.Zero) Win32.ReleaseDC(Handle, hdc);
            }
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == Win32.WM_ERASEBKGND)
            {
                m.Result = (IntPtr)1;
                return;
            }
            if (m.Msg == Win32.WM_NCPAINT)
            {
                m.Result = IntPtr.Zero;
                PaintToWindowDc();
                return;
            }
            if (m.Msg == Win32.WM_PRINT || m.Msg == Win32.WM_PRINTCLIENT)
            {
                if (m.WParam != IntPtr.Zero)
                {
                    try
                    {
                        using (Graphics g = Graphics.FromHdc(m.WParam))
                        {
                            PaintCombo(g);
                        }
                        m.Result = (IntPtr)1;
                        return;
                    }
                    catch { }
                }
            }
            base.WndProc(ref m);
            if (m.Msg == Win32.WM_PAINT)
            {
                PaintToWindowDc();
            }
        }
    }

    /// <summary>
    /// Ultra-lightweight Codex-styled native WinForms quick-settings popup launched from the overlay gear icon.
    /// Matches the Scribe settings page with rounded section cards,
    /// right-aligned pill switches, capsule sliders, and rounded dropdowns — zero WebView2 overhead.
    /// </summary>
    internal sealed class QuickSettingsPopup : Form
    {
        private bool _dark;
        private float _dpi;
        private bool _suppressEvents = false;
        private bool _comboOpen = false;
        private string _lastModelListSig = null;
        private string _lastLangListSig = null;
        private OverlayConfig _cfg;
        private CatalogState _catalog;
        private readonly Action<Dictionary<string, object>> _onPreview;
        private readonly Action<Dictionary<string, object>> _onPatch;
        private readonly Action _onRefreshModels;
        private readonly Action _onCenter;
        private readonly Action _onReset;

        private System.Windows.Forms.Timer _sliderDebounceTimer;
        private Dictionary<string, object> _pendingSliderPatch = new Dictionary<string, object>();

        private Font _fontTitle;
        private Font _fontSection;
        private Font _fontRegular;
        private Font _fontSmall;
        private Label _titleLabel;
        private Label _subtitleBadge;
        private DshFlatButton _btnClose;
        private DshFlatButton _btnRefresh;
        private DshFlatButton _btnSmartModel;
        private readonly List<DshCardPanel> _cards = new List<DshCardPanel>();
        private readonly List<Label> _mutedLabels = new List<Label>();
        private readonly List<Label> _primaryLabels = new List<Label>();
        private readonly List<DshFlatButton> _actionButtons = new List<DshFlatButton>();
        private readonly List<DshDarkComboBox> _combos = new List<DshDarkComboBox>();
        private readonly List<DshSwitch> _switches = new List<DshSwitch>();
        private readonly List<DshSlider> _sliders = new List<DshSlider>();

        private DshSwitch _chkTranslate;
        private DshSwitch _chkDraft;
        private DshSwitch _chkPrioritizeLive;
        private DshSwitch _chkHideSys;
        private DshSwitch _chkClickThrough;
        private DshDarkComboBox _cmbModel;
        private readonly List<ComboItem> _efforts = new List<ComboItem>();
        private DshSlider _effort;
        private Label _effortName;
        private DshSwitch _chkBold;
        private DshDarkComboBox _cmbTarget;
        private DshDarkComboBox _cmbSource;
        private DshDarkComboBox _cmbDisplay;
        private DshDarkComboBox _cmbTheme;
        private DshDarkComboBox _cmbFont;
        private DshDarkComboBox _cmbMaxLines;
        private DshSlider _trkFont;
        private Label _lblFontVal;
        private static readonly string[,] _textStyles = {
            { "跟随主题", "", "#000000" }, { "白字黑边", "#FFFFFF", "#000000" }, { "黑字白边", "#000000", "#FFFFFF" }
        };
        private readonly DshFlatButton[] _presets = new DshFlatButton[_textStyles.GetLength(0)];
        private DshFlatButton _fillButton, _edgeButton;
        private DshSlider _trkOutline;
        private Label _lblOutlineVal;
        private DshSlider _trkOpacity;
        private Label _lblOpacityVal;
        private DshSlider _trkWidth;
        private Label _lblWidthVal;

        private Color _bgColor;
        private Color _cardColor;
        private Color _inputColor;
        private Color _hoverColor;
        private Color _borderColor;
        private Color _dividerColor;
        private Color _fgColor;
        private Color _mutedColor;
        private Color _inkOnColor;
        private Color _inkInvColor;
        private Color _trackOffColor;
        private Color _focusColor;

        public QuickSettingsPopup(
            OverlayConfig cfg,
            CatalogState catalog,
            float dpiScale,
            Rectangle screenWorkingArea,
            Action<Dictionary<string, object>> onPreview,
            Action<Dictionary<string, object>> onPatch,
            Action onRefreshModels,
            Action onCenter,
            Action onReset)
        {
            _cfg = cfg.Clone();
            _catalog = catalog;
            _dpi = dpiScale > 0.5f ? dpiScale : Win32.GetDpiScale(IntPtr.Zero);
            _onPreview = onPreview;
            _onPatch = onPatch;
            _onRefreshModels = onRefreshModels;
            _onCenter = onCenter;
            _onReset = onReset;
            _dark = _cfg.ResolveDark();

            string uiPri, uiSec;
            FontStyle uiStyle;
            FontResolver.Resolve("auto", out uiPri, out uiStyle, out uiSec);
            string uiFam = string.IsNullOrEmpty(uiSec) ? "Microsoft YaHei UI" : uiSec;

            _fontTitle = new Font(uiFam, 13.5f * _dpi, FontStyle.Bold, GraphicsUnit.Pixel);
            _fontSection = new Font(uiFam, 12f * _dpi, FontStyle.Bold, GraphicsUnit.Pixel);
            _fontRegular = new Font(uiFam, 12f * _dpi, FontStyle.Regular, GraphicsUnit.Pixel);
            _fontSmall = new Font(uiFam, 11f * _dpi, FontStyle.Regular, GraphicsUnit.Pixel);

            ApplyPalette();

            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            TopMost = true;
            AutoScaleMode = AutoScaleMode.None;
            Font = _fontRegular;
            BackColor = _bgColor;
            ForeColor = _fgColor;
            DoubleBuffered = true;
            KeyPreview = true;
            Width = S(334);
            Height = S(350);

            _sliderDebounceTimer = new System.Windows.Forms.Timer();
            _sliderDebounceTimer.Interval = 65;
            _sliderDebounceTimer.Tick += delegate { FlushPendingSliderPatch(); };

            BuildUi(screenWorkingArea);
            SyncFromState(_cfg, _catalog);

            KeyDown += delegate(object s, KeyEventArgs e)
            {
                if (e.KeyCode == Keys.Escape) Close();
            };

            Deactivate += delegate
            {
                if (!_comboOpen && !IsDisposed) Close();
            };

            FormClosing += delegate { FlushPendingSliderPatch(); };
        }

        private int S(int px)
        {
            return (int)Math.Round(px * _dpi);
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                if (_sliderDebounceTimer != null)
                {
                    _sliderDebounceTimer.Stop();
                    _sliderDebounceTimer.Dispose();
                    _sliderDebounceTimer = null;
                }
                if (_fontTitle != null) { _fontTitle.Dispose(); _fontTitle = null; }
                if (_fontSection != null) { _fontSection.Dispose(); _fontSection = null; }
                if (_fontRegular != null) { _fontRegular.Dispose(); _fontRegular = null; }
                if (_fontSmall != null) { _fontSmall.Dispose(); _fontSmall = null; }
            }
            base.Dispose(disposing);
        }

        private void ApplyPalette()
        {
            var t = ScribeTheme.For(_dark);
            _bgColor = t.Canvas;
            _cardColor = t.Surface;
            _inputColor = t.Field;
            _hoverColor = t.Hover;
            _borderColor = t.Border;
            _dividerColor = t.Divider;
            _fgColor = t.Ink;
            _mutedColor = t.Muted;
            _inkOnColor = t.Accent;
            _inkInvColor = t.OnAccent;
            _trackOffColor = t.Track;
            _focusColor = t.AccentText;
        }

        private void ApplyThemeToControls()
        {
            BackColor = _bgColor;
            ForeColor = _fgColor;
            if (_titleLabel != null) _titleLabel.ForeColor = _fgColor;
            if (_subtitleBadge != null) _subtitleBadge.ForeColor = _mutedColor;
            PaintTabs();
            if (_btnClose != null)
            {
                _btnClose.SurfaceColor = Color.Transparent;
                _btnClose.HoverColor = _hoverColor;
                _btnClose.BorderColor = _borderColor;
                _btnClose.FocusColor = _focusColor;
                _btnClose.TextColor = _mutedColor;
            }
            if (_btnRefresh != null)
            {
                _btnRefresh.SurfaceColor = _inputColor;
                _btnRefresh.HoverColor = _hoverColor;
                _btnRefresh.BorderColor = _borderColor;
                _btnRefresh.FocusColor = _focusColor;
                _btnRefresh.TextColor = _mutedColor;
                _btnSmartModel.SurfaceColor = _inputColor;
                _btnSmartModel.HoverColor = _hoverColor;
                _btnSmartModel.BorderColor = _borderColor;
                _btnSmartModel.FocusColor = _focusColor;
                _btnSmartModel.TextColor = _mutedColor;
            }
            for (int i = 0; i < _cards.Count; i++)
            {
                _cards[i].CardBg = _cardColor;
                _cards[i].CardBorder = _borderColor;
                _cards[i].DividerColor = _dividerColor;
                _cards[i].BackColor = _cardColor;
            }
            for (int i = 0; i < _mutedLabels.Count; i++) _mutedLabels[i].ForeColor = _mutedColor;
            for (int i = 0; i < _primaryLabels.Count; i++) _primaryLabels[i].ForeColor = _fgColor;
            for (int i = 0; i < _actionButtons.Count; i++)
            {
                _actionButtons[i].SurfaceColor = _inputColor;
                _actionButtons[i].HoverColor = _hoverColor;
                _actionButtons[i].BorderColor = _borderColor;
                _actionButtons[i].FocusColor = _focusColor;
                _actionButtons[i].TextColor = _fgColor;
            }
            for (int i = 0; i < _combos.Count; i++)
            {
                _combos[i].OuterBgColor = _cardColor;
                _combos[i].SurfaceColor = _inputColor;
                _combos[i].HoverColor = _hoverColor;
                _combos[i].BorderColor = _borderColor;
                _combos[i].FocusColor = _focusColor;
                _combos[i].TextColor = _fgColor;
                _combos[i].MutedColor = _mutedColor;
                _combos[i].BackColor = _inputColor;
                _combos[i].ForeColor = _fgColor;
            }
            for (int i = 0; i < _switches.Count; i++)
            {
                _switches[i].Dark = _dark;
                _switches[i].TrackOffColor = _trackOffColor;
                _switches[i].TrackOnColor = _inkOnColor;
                _switches[i].ThumbOffColor = Color.White;
                _switches[i].ThumbOnColor = _inkInvColor;
                _switches[i].TextColor = _fgColor;
                _switches[i].MutedColor = _mutedColor;
                _switches[i].FocusColor = _focusColor;
            }
            for (int i = 0; i < _sliders.Count; i++)
            {
                _sliders[i].Dark = _dark;
                _sliders[i].TrackColor = _trackOffColor;
                _sliders[i].FillColor = _inkOnColor;
                _sliders[i].ThumbColor = ScribeTheme.For(_dark).Accent;
                _sliders[i].ThumbBorderColor = ScribeTheme.For(_dark).Surface;
                _sliders[i].FocusColor = _focusColor;
            }
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            Win32.ApplyWin11PopupStyle(Handle, _dark, _borderColor);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            UiDraw.DrawBrandIcon(e.Graphics, S(12), S(13), S(20), _dark, 1f);
            if (!AutoScroll)
            {
                using (var pen = new Pen(_borderColor, 1f))
                {
                    e.Graphics.DrawRectangle(pen, 0, 0, ClientSize.Width - 1, ClientSize.Height - 1);
                }
            }
        }

        private readonly DshFlatButton[] _tabs = new DshFlatButton[3];
        private int _activeTab;
        private int _maxHeight;
        public int TallestHeight { get; private set; }

        private void PaintTabs()
        {
            var theme = ScribeTheme.For(_dark);
            for (int i = 0; i < _tabs.Length; i++)
            {
                bool selected = _activeTab == i;
                var tab = _tabs[i];
                tab.Font = selected ? _fontSection : _fontRegular;
                tab.SurfaceColor = selected ? theme.Accent : theme.Canvas;
                tab.HoverColor = selected ? theme.AccentHover : theme.Hover;
                tab.TextColor = selected ? theme.OnAccent : theme.Muted;
                tab.FocusColor = selected ? theme.Muted : theme.Ink;
                tab.Invalidate();
            }
        }

        private void SelectTab(int index)
        {
            if (index != _activeTab) FlushPendingSliderPatch();
            SuspendLayout();
            try
            {
                _activeTab = index;
                AutoScrollPosition = Point.Empty;
                for (int i = 0; i < _cards.Count; i++) _cards[i].Visible = i == index;
                PaintTabs();
                int desired = _cards[index].Bottom + S(12);
                bool scroll = desired > _maxHeight;
                AutoScrollMinSize = scroll ? new Size(0, desired) : Size.Empty;
                AutoScroll = scroll;
                Height = Math.Min(desired, _maxHeight);
            }
            finally { ResumeLayout(true); }
            Invalidate(true);
        }

        private DshCardPanel MakeCard(int x, int y, int w, int h)
        {
            var c = new DshCardPanel();
            c.Location = new Point(x, y);
            c.Size = new Size(w, h);
            c.Radius = (float)Math.Round(10f * _dpi);
            c.CardBg = _cardColor;
            c.CardBorder = _borderColor;
            c.DividerColor = _dividerColor;
            c.BackColor = _cardColor;
            _cards.Add(c);
            return c;
        }

        private Label MakeLabel(string text, int x, int y, int w, bool primary = false)
        {
            var l = new Label();
            l.Text = text;
            l.Location = new Point(x, y);
            l.Size = new Size(w, S(19));
            l.Font = primary ? _fontRegular : _fontSmall;
            l.ForeColor = primary ? _fgColor : _mutedColor;
            l.BackColor = Color.Transparent;
            l.TextAlign = ContentAlignment.MiddleLeft;
            if (primary) _primaryLabels.Add(l); else _mutedLabels.Add(l);
            return l;
        }

        private DshDarkComboBox MakeCombo(int x, int y, int w)
        {
            var c = new DshDarkComboBox();
            c.DpiScale = _dpi;
            c.OuterBgColor = _cardColor;
            c.SurfaceColor = _inputColor;
            c.HoverColor = _hoverColor;
            c.BorderColor = _borderColor;
            c.FocusColor = _focusColor;
            c.TextColor = _fgColor;
            c.MutedColor = _mutedColor;
            c.BackColor = _inputColor;
            c.ForeColor = _fgColor;
            c.Font = _fontRegular;
            c.ItemHeight = S(23);
            c.Location = new Point(x, y);
            c.Size = new Size(w, S(28));
            c.DropDown += delegate { _comboOpen = true; };
            c.DropDownClosed += delegate
            {
                _comboOpen = false;
                BeginInvoke((MethodInvoker)delegate
                {
                    if (!IsDisposed && !ContainsFocus && Form.ActiveForm != this)
                    {
                        Close();
                    }
                });
            };
            _combos.Add(c);
            return c;
        }

        private DshSwitch MakeSwitch(string text, int x, int y, int w)
        {
            var sw = new DshSwitch();
            sw.DpiScale = _dpi;
            sw.Dark = _dark;
            sw.RightAligned = true;
            sw.TrackOffColor = _trackOffColor;
            sw.TrackOnColor = _inkOnColor;
            sw.ThumbOffColor = Color.White;
            sw.ThumbOnColor = _inkInvColor;
            sw.TextColor = _fgColor;
            sw.MutedColor = _mutedColor;
            sw.FocusColor = _focusColor;
            sw.Font = _fontRegular;
            sw.Text = text;
            sw.Location = new Point(x, y);
            sw.Size = new Size(w, S(26));
            _switches.Add(sw);
            return sw;
        }

        private DshSlider MakeSlider(int x, int y, int w, int min, int max, int step)
        {
            var t = new DshSlider();
            t.DpiScale = _dpi;
            t.Dark = _dark;
            t.TrackColor = _trackOffColor;
            t.FillColor = _inkOnColor;
            t.ThumbColor = ScribeTheme.For(_dark).Accent;
            t.ThumbBorderColor = ScribeTheme.For(_dark).Surface;
            t.FocusColor = _focusColor;
            t.Location = new Point(x, y);
            t.Size = new Size(w, S(24));
            t.Minimum = min;
            t.Maximum = max;
            t.Step = step;
            _sliders.Add(t);
            return t;
        }

        private DshFlatButton MakeButton(string text, int x, int y, int w, int h, bool border = true, string vectorIcon = "")
        {
            var b = new DshFlatButton();
            b.DpiScale = _dpi;
            b.SurfaceColor = border ? _inputColor : Color.Transparent;
            b.HoverColor = _hoverColor;
            b.BorderColor = _borderColor;
            b.FocusColor = _focusColor;
            b.TextColor = _fgColor;
            b.DrawBorder = border;
            b.VectorIcon = vectorIcon;
            b.Font = _fontSmall;
            b.Text = text;
            b.Location = new Point(x, y);
            b.Size = new Size(w, h);
            if (border && string.IsNullOrEmpty(vectorIcon)) _actionButtons.Add(b);
            return b;
        }

        private void QueueSliderPatch(string key, object val)
        {
            var preview = new Dictionary<string, object>();
            preview[key] = val;
            if (_onPreview != null) _onPreview(preview);

            _pendingSliderPatch[key] = val;
            if (_sliderDebounceTimer != null)
            {
                _sliderDebounceTimer.Stop();
                _sliderDebounceTimer.Start();
            }
        }

        private void FlushPendingSliderPatch()
        {
            if (_sliderDebounceTimer != null) _sliderDebounceTimer.Stop();
            if (_pendingSliderPatch.Count == 0) return;
            var copy = new Dictionary<string, object>(_pendingSliderPatch);
            _pendingSliderPatch.Clear();
            EmitPatch(copy);
        }

        private void ChooseColor(bool text)
        {
            var button = text ? _fillButton : _edgeButton;
            using (var dialog = new ColorDialog { Color = button.Swatch, AnyColor = true, FullOpen = true })
            {
                _comboOpen = true; // Keep the popup alive while the system picker owns focus.
                try
                {
                    if (dialog.ShowDialog(this) != DialogResult.OK || IsDisposed) return;
                    var patch = new Dictionary<string, object>();
                    patch[text ? "fontColor" : "outlineColor"] = SubtitleText.Hex(dialog.Color);
                    if (!text && _trkOutline.Value == 0) patch["outlineWidth"] = 1.5;
                    ApplyTextStyle(patch);
                }
                finally
                {
                    _comboOpen = false;
                    if (!button.IsDisposed) button.Focus();
                }
            }
        }

        private void ApplyTextStyle(Dictionary<string, object> patch)
        {
            FlushPendingSliderPatch();
            _cfg.ApplyDict(patch);
            SyncFromState(_cfg, _catalog);
            EmitPatch(patch);
        }

        private void PaintTextStyle()
        {
            var theme = ScribeTheme.For(_dark);
            _fillButton.Swatch = _cfg.fontColor.IsEmpty ? theme.Ink : _cfg.fontColor;
            _edgeButton.Swatch = _cfg.outlineColor;
            string font = SubtitleText.Hex(_cfg.fontColor), edge = SubtitleText.Hex(_cfg.outlineColor);
            _fillButton.Text = "文字  " + (font == "" ? "跟随主题" : font);
            _edgeButton.Text = "描边  " + edge;
            _fillButton.Invalidate();
            _edgeButton.Invalidate();
            for (int i = 0; i < _presets.Length; i++)
            {
                var b = _presets[i];
                bool selected = font == _textStyles[i, 1] && _trkOutline.Value == (i == 0 ? 0 : 3)
                    && (i == 0 || edge == _textStyles[i, 2]);
                b.SurfaceColor = selected ? theme.Accent : _inputColor;
                b.TextColor = selected ? theme.OnAccent : _fgColor;
                b.HoverColor = selected ? theme.AccentHover : _hoverColor;
                b.BorderColor = selected ? theme.Accent : _borderColor;
                b.FocusColor = selected ? theme.Muted : _focusColor;
                b.Invalidate();
            }
        }

        private void BuildUi(Rectangle screenWorkingArea)
        {
            int pad = S(12);
            int cardW = Width - pad * 2;
            int cp = S(12); // inner card horizontal padding
            int ci = cardW - cp * 2;
            int half = (ci - S(8)) / 2;
            int y = S(11);

            // Header
            _titleLabel = new Label();
            _titleLabel.Text = "听译助手";
            _titleLabel.Font = _fontTitle;
            _titleLabel.ForeColor = _fgColor;
            _titleLabel.BackColor = Color.Transparent;
            _titleLabel.Location = new Point(S(35), y);
            int titleW = _titleLabel.PreferredWidth + S(2);
            _titleLabel.Size = new Size(titleW, S(24));
            _titleLabel.TextAlign = ContentAlignment.MiddleLeft;
            Controls.Add(_titleLabel);

            _subtitleBadge = new Label();
            _subtitleBadge.Text = "· 字幕设置";
            _subtitleBadge.Font = _fontSmall;
            _subtitleBadge.ForeColor = _mutedColor;
            _subtitleBadge.BackColor = Color.Transparent;
            int subX = _titleLabel.Right + S(2);
            _subtitleBadge.Location = new Point(subX, y + S(1));
            _subtitleBadge.Size = new Size(Math.Max(S(80), Width - pad - S(30) - subX), S(22));
            _subtitleBadge.TextAlign = ContentAlignment.MiddleLeft;
            Controls.Add(_subtitleBadge);

            _btnClose = MakeButton("", Width - pad - S(26), y, S(26), S(24), false, "close");
            _btnClose.TextColor = _mutedColor;
            _btnClose.TabIndex = 999;
            _btnClose.Click += delegate { Close(); };
            Controls.Add(_btnClose);
            y += S(30);
            string[] names = { "翻译", "外观", "窗口" };
            int gap = S(4);
            int tabWidth = (cardW - 2 * gap) / 3;
            for (int i = 0; i < names.Length; i++)
            {
                int index = i;
                var tab = MakeButton(names[i], pad + i * (tabWidth + gap), y, tabWidth, S(27), false);
                tab.Name = "section-" + i;
                tab.AccessibleName = names[i];
                tab.TabIndex = i;
                tab.Click += delegate { SelectTab(index); };
                Controls.Add(tab);
                _tabs[i] = tab;
            }
            y += S(35);

            DshCardPanel cardModel = MakeCard(pad, y, cardW, S(214));
            int cy = S(8);

            _chkTranslate = MakeSwitch("启用 AI 实时翻译", cp, cy, ci);
            _chkTranslate.CheckedChanged += delegate { if (!_suppressEvents) EmitOne("translationEnabled", _chkTranslate.Checked); };
            cardModel.Controls.Add(_chkTranslate);
            cy += S(32);
            cardModel.DividerYs.Add(cy);
            cy += S(9);

            _btnSmartModel = MakeButton("智能选模", cp, cy - S(2), S(64), S(21));
            _btnSmartModel.AccessibleName = "恢复智能选模";
            _btnSmartModel.Click += delegate
            {
                bool pin = _cfg.modelMode != "manual";
                EmitPatch(new Dictionary<string, object> {
                    { "modelMode", pin ? "manual" : "auto" },
                    { "provider", pin ? _catalog.activeProvider : "" },
                    { "model", pin ? _catalog.activeModel : "" }
                });
            };
            cardModel.Controls.Add(_btnSmartModel);
            _effortName = MakeLabel("", cp + S(66), cy, ci - S(132), true);
            _effortName.TextAlign = ContentAlignment.MiddleCenter;
            _effortName.Font = _fontSection;
            _effortName.AutoEllipsis = true;
            cardModel.Controls.Add(_effortName);
            _btnRefresh = MakeButton("", cardW - cp - S(24), cy - S(2), S(24), S(21), true, "refresh");
            _btnRefresh.TextColor = _mutedColor;
            _btnRefresh.AccessibleName = "刷新可用模型";
            _btnRefresh.Click += delegate { if (_onRefreshModels != null) _onRefreshModels(); };
            cardModel.Controls.Add(_btnRefresh);
            cy += S(21);

            int effortWidth = Math.Min(ci, S(232)), effortLeft = cp + (ci - effortWidth) / 2;
            _cmbModel = MakeCombo(effortLeft, cy, effortWidth);
            _cmbModel.AccessibleName = "翻译模型";
            _cmbModel.DropDownWidth = ci;
            _cmbModel.SelectedIndexChanged += delegate
            {
                if (_suppressEvents) return;
                var it = _cmbModel.SelectedItem as ComboItem;
                if (it == null) return;
                int index = _cmbModel.SelectedIndex;
                if (index < 0 || index >= _catalog.models.Count) return;
                ModelEntry selected = _catalog.models[index];
                if (it.Value != selected.provider + ":::" + selected.id) return;
                _cfg.modelMode = "manual";
                _cfg.provider = selected.provider;
                _cfg.model = selected.id;
                PopulateEfforts();
                EmitPatch(new Dictionary<string, object> {
                    { "modelMode", "manual" }, { "provider", selected.provider }, { "model", selected.id }
                });
            };
            cardModel.Controls.Add(_cmbModel);
            cy += S(29);
            _effort = MakeSlider(effortLeft, cy, effortWidth, 0, 1, 1);
            _effort.Height = S(32);
            _effort.Effort = true;
            _effort.AccessibleName = "思考强度";
            _effort.ValueChanged += delegate { ShowEffort(); };
            _effort.ValueCommitted += delegate
            {
                if (_suppressEvents || !_effort.Enabled || _effort.Value >= _efforts.Count) return;
                string value = _efforts[_effort.Value].Value;
                if (_cfg.reasoningEffort == value) return;
                _cfg.reasoningEffort = value;
                EmitOne("reasoningEffort", value);
            };
            cardModel.Controls.Add(_effort);
            cy += S(41);

            cardModel.Controls.Add(MakeLabel("目标语言", cp, cy, half, false));
            cardModel.Controls.Add(MakeLabel("源语言提示", cp + half + S(8), cy, half, false));
            cy += S(19);

            _cmbTarget = MakeCombo(cp, cy, half);
            _cmbTarget.SelectedIndexChanged += delegate
            {
                if (_suppressEvents) return;
                var it = _cmbTarget.SelectedItem as ComboItem;
                if (it != null) EmitOne("targetLanguage", it.Value);
            };
            cardModel.Controls.Add(_cmbTarget);

            _cmbSource = MakeCombo(cp + half + S(8), cy, half);
            _cmbSource.SelectedIndexChanged += delegate
            {
                if (_suppressEvents) return;
                var it = _cmbSource.SelectedItem as ComboItem;
                if (it != null) EmitOne("sourceLanguage", it.Value);
            };
            cardModel.Controls.Add(_cmbSource);
            cy += S(36);
            cardModel.DividerYs.Add(cy);
            cy += S(6);

            _chkDraft = MakeSwitch("边说边译", cp, cy, ci);
            _chkDraft.CheckedChanged += delegate { if (!_suppressEvents) EmitOne("translateLiveDraft", _chkDraft.Checked); };
            cardModel.Controls.Add(_chkDraft);
            cy += S(31);
            cardModel.DividerYs.Add(cy);
            cy += S(6);
            _chkPrioritizeLive = MakeSwitch("实时优先（并行两句）", cp, cy, ci);
            _chkPrioritizeLive.CheckedChanged += delegate { if (!_suppressEvents) EmitOne("prioritizeLive", _chkPrioritizeLive.Checked); };
            cardModel.Controls.Add(_chkPrioritizeLive);
            cy += S(33);

            cardModel.Height = cy;
            Controls.Add(cardModel);

            DshCardPanel cardStyle = MakeCard(pad, y, cardW, S(204));
            cy = S(10);

            int modeW = S(192);
            int linesW = ci - modeW - S(8);
            cardStyle.Controls.Add(MakeLabel("排版模式", cp, cy, modeW, false));
            cardStyle.Controls.Add(MakeLabel("句数", cp + modeW + S(8), cy, linesW, false));
            cy += S(19);

            _cmbDisplay = MakeCombo(cp, cy, modeW);
            _cmbDisplay.Items.Add(new ComboItem("bilingual-trans-first", "双语 · 译文在上"));
            _cmbDisplay.Items.Add(new ComboItem("bilingual-source-first", "双语 · 原文在上"));
            _cmbDisplay.Items.Add(new ComboItem("translation-only", "仅显示译文"));
            _cmbDisplay.Items.Add(new ComboItem("source-only", "仅显示原文"));
            _cmbDisplay.SelectedIndexChanged += delegate
            {
                if (_suppressEvents) return;
                var it = _cmbDisplay.SelectedItem as ComboItem;
                if (it != null) EmitOne("displayMode", it.Value);
            };
            cardStyle.Controls.Add(_cmbDisplay);

            _cmbMaxLines = MakeCombo(cp + modeW + S(8), cy, linesW);
            for (int n = 1; n <= 4; n++) _cmbMaxLines.Items.Add(new ComboItem(n.ToString(), n + " 句"));
            _cmbMaxLines.SelectedIndexChanged += delegate
            {
                if (_suppressEvents) return;
                var it = _cmbMaxLines.SelectedItem as ComboItem;
                int nv;
                if (it != null && int.TryParse(it.Value, out nv)) EmitOne("maxLines", nv);
            };
            cardStyle.Controls.Add(_cmbMaxLines);
            cy += S(35);

            cardStyle.Controls.Add(MakeLabel("主题", cp, cy, half, false));
            cardStyle.Controls.Add(MakeLabel("字幕字体", cp + half + S(8), cy, half, false));
            cy += S(19);

            _cmbTheme = MakeCombo(cp, cy, half);
            _cmbTheme.Items.Add(new ComboItem("dsh", "跟随 DSH 外观"));
            _cmbTheme.Items.Add(new ComboItem("cinema", "深色"));
            _cmbTheme.Items.Add(new ComboItem("light", "浅色"));
            _cmbTheme.SelectedIndexChanged += delegate
            {
                if (_suppressEvents) return;
                var it = _cmbTheme.SelectedItem as ComboItem;
                if (it != null) EmitOne("overlayTheme", it.Value);
            };
            cardStyle.Controls.Add(_cmbTheme);

            _cmbFont = MakeCombo(cp + half + S(8), cy, half);
            _cmbFont.Items.Add(new ComboItem("auto", "自动优选无衬线"));
            _cmbFont.Items.Add(new ComboItem("harmony", "HarmonyOS Sans"));
            _cmbFont.Items.Add(new ComboItem("noto", "思源黑体 (Noto)"));
            _cmbFont.Items.Add(new ComboItem("yahei", "微软雅黑 UI"));
            _cmbFont.Items.Add(new ComboItem("serif", "思源宋体"));
            _cmbFont.SelectedIndexChanged += delegate
            {
                if (_suppressEvents) return;
                var it = _cmbFont.SelectedItem as ComboItem;
                if (it != null) EmitOne("fontFamily", it.Value);
            };
            cardStyle.Controls.Add(_cmbFont);
            cy += S(31);
            _chkBold = MakeSwitch("字幕加粗", cp, cy, ci);
            _chkBold.CheckedChanged += delegate { if (!_suppressEvents) EmitOne("fontBold", _chkBold.Checked); };
            cardStyle.Controls.Add(_chkBold);
            cy += S(30);
            cardStyle.DividerYs.Add(cy);
            cy += S(9);

            int lblW = S(89);
            int valW = S(46);
            int sldW = ci - lblW - valW - S(8);

            int presetW = (ci - 2 * S(6)) / 3;
            for (int i = 0; i < _presets.Length; i++)
            {
                int n = i;
                var b = MakeButton(_textStyles[n, 0], cp + n * (presetW + S(6)), cy, presetW, S(28));
                b.Click += delegate
                {
                    ApplyTextStyle(new Dictionary<string, object> {
                        { "fontColor", _textStyles[n, 1] }, { "outlineColor", _textStyles[n, 2] },
                        { "outlineWidth", n == 0 ? 0 : 1.5 }
                    });
                };
                _presets[n] = b;
                cardStyle.Controls.Add(b);
            }
            cy += S(34);
            _fillButton = MakeButton("", cp, cy, half, S(28));
            _edgeButton = MakeButton("", cp + half + S(8), cy, half, S(28));
            _fillButton.AccessibleName = "字幕文字颜色";
            _edgeButton.AccessibleName = "字幕描边颜色";
            _fillButton.Click += delegate { ChooseColor(true); };
            _edgeButton.Click += delegate { ChooseColor(false); };
            cardStyle.Controls.Add(_fillButton);
            cardStyle.Controls.Add(_edgeButton);
            cy += S(34);

            cardStyle.Controls.Add(MakeLabel("描边粗细", cp, cy + S(2), lblW, true));
            _trkOutline = MakeSlider(cp + lblW + S(4), cy, sldW, 0, 8, 1);
            _trkOutline.AccessibleName = "字幕描边粗细";
            _lblOutlineVal = MakeLabel("0px", cardW - cp - valW, cy + S(2), valW, false);
            _lblOutlineVal.TextAlign = ContentAlignment.MiddleRight;
            _trkOutline.ValueChanged += delegate
            {
                double px = _trkOutline.Value / 2.0;
                _lblOutlineVal.Text = px.ToString("0.#") + "px";
                if (_suppressEvents) return;
                _cfg.outlineWidth = (float)px;
                PaintTextStyle();
                QueueSliderPatch("outlineWidth", px);
            };
            _trkOutline.ValueCommitted += delegate { FlushPendingSliderPatch(); };
            cardStyle.Controls.Add(_trkOutline);
            cardStyle.Controls.Add(_lblOutlineVal);
            cy += S(28);

            cardStyle.Controls.Add(MakeLabel("主字号", cp, cy + S(2), lblW, true));
            _trkFont = MakeSlider(cp + lblW + S(4), cy, sldW, 13, 42, 1);
            _lblFontVal = MakeLabel("21px", cardW - cp - valW, cy + S(2), valW, false);
            _lblFontVal.TextAlign = ContentAlignment.MiddleRight;
            _trkFont.ValueChanged += delegate
            {
                _lblFontVal.Text = _trkFont.Value + "px";
                if (!_suppressEvents) QueueSliderPatch("fontSize", _trkFont.Value);
            };
            _trkFont.ValueCommitted += delegate { FlushPendingSliderPatch(); };
            cardStyle.Controls.Add(_trkFont);
            cardStyle.Controls.Add(_lblFontVal);
            cy += S(28);

            cardStyle.Controls.Add(MakeLabel("背景不透明度", cp, cy + S(2), lblW, true));
            _trkOpacity = MakeSlider(cp + lblW + S(4), cy, sldW, 0, 100, 1);
            _trkOpacity.AccessibleName = "背景不透明度";
            _lblOpacityVal = MakeLabel("84%", cardW - cp - valW, cy + S(2), valW, false);
            _lblOpacityVal.TextAlign = ContentAlignment.MiddleRight;
            _trkOpacity.ValueChanged += delegate
            {
                _lblOpacityVal.Text = _trkOpacity.Value + "%";
                if (!_suppressEvents) QueueSliderPatch("opacity", _trkOpacity.Value);
            };
            _trkOpacity.ValueCommitted += delegate { FlushPendingSliderPatch(); };
            cardStyle.Controls.Add(_trkOpacity);
            cardStyle.Controls.Add(_lblOpacityVal);
            cy += S(28);

            cardStyle.Controls.Add(MakeLabel("窗口宽度", cp, cy + S(2), lblW, true));
            _trkWidth = MakeSlider(cp + lblW + S(4), cy, sldW, 420, 1600, 20);
            _lblWidthVal = MakeLabel("720px", cardW - cp - valW, cy + S(2), valW, false);
            _lblWidthVal.TextAlign = ContentAlignment.MiddleRight;
            _trkWidth.ValueChanged += delegate
            {
                _lblWidthVal.Text = _trkWidth.Value + "px";
                if (!_suppressEvents) QueueSliderPatch("overlayWidth", _trkWidth.Value);
            };
            _trkWidth.ValueCommitted += delegate { FlushPendingSliderPatch(); };
            cardStyle.Controls.Add(_trkWidth);
            cardStyle.Controls.Add(_lblWidthVal);
            cy += S(32);

            cardStyle.Height = cy;
            Controls.Add(cardStyle);

            DshCardPanel cardWin = MakeCard(pad, y, cardW, S(118));
            cy = S(7);

            _chkHideSys = MakeSwitch("隐藏系统字幕条", cp, cy, ci);
            _chkHideSys.CheckedChanged += delegate { if (!_suppressEvents) EmitOne("hideSystemCaptions", _chkHideSys.Checked); };
            cardWin.Controls.Add(_chkHideSys);
            cy += S(31);
            cardWin.DividerYs.Add(cy);
            cy += S(6);

            _chkClickThrough = MakeSwitch("锁定悬浮窗（鼠标穿透）", cp, cy, ci);
            _chkClickThrough.CheckedChanged += delegate { if (!_suppressEvents) EmitOne("clickThrough", _chkClickThrough.Checked); };
            cardWin.Controls.Add(_chkClickThrough);
            cy += S(31);
            cardWin.DividerYs.Add(cy);
            cy += S(9);

            DshFlatButton btnCenter = MakeButton("水平居中", cp, cy, half, S(28), true);
            btnCenter.Click += delegate { if (_onCenter != null) _onCenter(); };
            cardWin.Controls.Add(btnCenter);

            DshFlatButton btnReset = MakeButton("恢复底部居中", cp + half + S(8), cy, half, S(28), true);
            btnReset.Click += delegate { if (_onReset != null) _onReset(); };
            cardWin.Controls.Add(btnReset);
            cy += S(38);

            cardWin.Height = cy;
            Controls.Add(cardWin);
            _maxHeight = Math.Max(S(120), screenWorkingArea.Height - S(24));
            int tallest = 0;
            foreach (var card in _cards) tallest = Math.Max(tallest, card.Bottom + S(12));
            TallestHeight = Math.Min(tallest, _maxHeight);
            if (tallest > _maxHeight) Width += SystemInformation.VerticalScrollBarWidth + S(2);
            SelectTab(0);
        }

        private void EmitOne(string key, object val)
        {
            var p = new Dictionary<string, object>();
            p[key] = val;
            EmitPatch(p);
        }

        private void EmitPatch(Dictionary<string, object> patch)
        {
            if (_onPatch != null) _onPatch(patch);
        }

        private static void SelectByValue(ComboBox cmb, string val, bool exact = false)
        {
            for (int i = 0; i < cmb.Items.Count; i++)
            {
                var it = cmb.Items[i] as ComboItem;
                if (it != null && string.Equals(it.Value, val, exact ? StringComparison.Ordinal : StringComparison.OrdinalIgnoreCase))
                {
                    cmb.SelectedIndex = i;
                    return;
                }
            }
            cmb.SelectedIndex = !exact && cmb.Items.Count > 0 ? 0 : -1;
        }

        private void ShowEffort()
        {
            _effortName.ForeColor = !_effort.Enabled ? _mutedColor :
                _dark ? Color.FromArgb(130, 193, 255) : Color.FromArgb(7, 95, 183);
            _effortName.Text = _effort.Value < _efforts.Count ? _efforts[_effort.Value].Label : "强度不可调";
            _effort.AccessibleDescription = _effortName.Text;
        }

        private void PopulateEfforts()
        {
            if (_effort.IsDragging) return;
            string defaultId;
            var options = _catalog.FindEffortsFor(_cfg.modelMode, _cfg.provider, _cfg.model, out defaultId);
            _cmbModel.CenteredName = _cfg.modelMode == "manual" ? "" : _catalog.activeModelName;
            if (String.IsNullOrEmpty(_cmbModel.CenteredName)) _cmbModel.CenteredName = "请选择可用模型";
            foreach (var m in _catalog.models)
                if (_cfg.modelMode == "manual" && m.provider == _cfg.provider && m.id == _cfg.model)
                    _cmbModel.CenteredName = String.IsNullOrWhiteSpace(m.name) ? m.id : m.name;
            _cmbModel.Invalidate();
            _efforts.Clear();
            if (options != null && options.Count > 0)
            {
                foreach (var item in options)
                {
                    string id = item.id.ToLowerInvariant();
                    if (id == "auto" || id == "default") continue;
                    string label;
                    switch (id) {
                        case "off": case "none": label = "Off"; break;
                        case "minimal": label = "Minimal"; break;
                        case "low": label = "Low"; break;
                        case "medium": label = "Medium"; break;
                        case "high": label = "High"; break;
                        case "xhigh": label = "Extra High"; break;
                        case "max": label = "Max"; break;
                        default: label = String.IsNullOrEmpty(item.name) ? item.id : item.name; break;
                    }
                    _efforts.Add(new ComboItem(item.id, label));
                }
            }
            _effort.Visible = _efforts.Count > 1;
            _effort.Enabled = _cfg.translationEnabled && _efforts.Count > 1;
            _effort.Maximum = Math.Max(1, _efforts.Count - 1);
            int selected = _efforts.FindIndex(x => x.Value.Equals(_cfg.reasoningEffort, StringComparison.OrdinalIgnoreCase));
            if (selected < 0)
                selected = _efforts.FindIndex(x => x.Value.Equals(_catalog.activeEffectiveEffort, StringComparison.OrdinalIgnoreCase));
            _effort.Value = Math.Max(0, selected);
            ShowEffort();
        }

        public void SyncFromState(OverlayConfig cfg, CatalogState catalog)
        {
            if (IsDisposed) return;
            _cfg = cfg.Clone();
            _catalog = catalog;
            _suppressEvents = true;

            bool nextDark = _cfg.ResolveDark();
            if (nextDark != _dark)
            {
                _dark = nextDark;
                ApplyPalette();
                ApplyThemeToControls();
                if (IsHandleCreated) Win32.ApplyWin11PopupStyle(Handle, _dark, _borderColor);
                Invalidate(true);
            }

            _chkBold.Checked = _cfg.fontBold;
            if (!_trkOutline.IsDragging) _trkOutline.Value = (int)(_cfg.outlineWidth * 2);
            _lblOutlineVal.Text = (_trkOutline.Value / 2.0).ToString("0.#") + "px";
            PaintTextStyle();
            _chkTranslate.Checked = _cfg.translationEnabled;
            _chkDraft.Checked = _cfg.translateLiveDraft;
            _chkDraft.Enabled = _cfg.translationEnabled;
            _chkPrioritizeLive.Checked = _cfg.prioritizeLive;
            _chkPrioritizeLive.Enabled = _cfg.translationEnabled;
            _chkHideSys.Checked = _cfg.hideSystemCaptions;
            _chkClickThrough.Checked = _cfg.clickThrough;

            // Populate models only when catalog changed and dropdown is closed
            string modelVal = (_cfg.modelMode == "manual" && !string.IsNullOrEmpty(_cfg.provider) && !string.IsNullOrEmpty(_cfg.model))
                ? (_cfg.provider + ":::" + _cfg.model)
                : (_catalog.activeProvider + ":::" + _catalog.activeModel);
            var mSigSb = new StringBuilder();
            mSigSb.Append(modelVal).Append('|').Append(_catalog.activeModelName);
            for (int i = 0; i < _catalog.models.Count; i++)
            {
                ModelEntry m = _catalog.models[i];
                mSigSb.Append('|').Append(m.provider).Append(':').Append(m.id).Append(':').Append(m.providerName).Append(':').Append(m.name);
            }
            string mSig = mSigSb.ToString();
            if (!_comboOpen && mSig != _lastModelListSig)
            {
                _lastModelListSig = mSig;
                _cmbModel.Items.Clear();
                for (int i = 0; i < _catalog.models.Count; i++)
                {
                    ModelEntry m = _catalog.models[i];
                    string disp = "[" + m.providerName + "] " + m.name;
                    string value = m.provider + ":::" + m.id;
                    _cmbModel.Items.Add(new ComboItem(value, disp));
                }
            }
            if (!_comboOpen) SelectByValue(_cmbModel, modelVal, true);
            _cmbModel.Enabled = _cfg.translationEnabled && _catalog.models.Count > 0;
            bool pinned = _cfg.modelMode == "manual";
            _btnSmartModel.Text = pinned ? "智能选模" : "固定模型";
            _btnSmartModel.AccessibleName = pinned ? "恢复智能选模" : "固定当前模型";
            _btnSmartModel.Enabled = _cfg.translationEnabled && (pinned || !String.IsNullOrEmpty(_catalog.activeModel));
            _cmbModel.Invalidate();

            // Populate efforts
            if (!_comboOpen) PopulateEfforts();

            // Populate languages only when list changed and dropdown is closed
            var lSigSb = new StringBuilder();
            for (int i = 0; i < _catalog.languages.Count; i++) lSigSb.Append('|').Append(_catalog.languages[i].code);
            string lSig = lSigSb.ToString();
            if (!_comboOpen && lSig != _lastLangListSig)
            {
                _lastLangListSig = lSig;
                _cmbTarget.Items.Clear();
                _cmbSource.Items.Clear();
                _cmbSource.Items.Add(new ComboItem("auto", "自动检测"));
                for (int i = 0; i < _catalog.languages.Count; i++)
                {
                    LangEntry le = _catalog.languages[i];
                    _cmbTarget.Items.Add(new ComboItem(le.code, le.label));
                    _cmbSource.Items.Add(new ComboItem(le.code, le.label));
                }
            }
            if (!_comboOpen)
            {
                SelectByValue(_cmbTarget, _cfg.targetLanguage);
                SelectByValue(_cmbSource, _cfg.sourceLanguage);
                SelectByValue(_cmbDisplay, _cfg.displayMode);
                SelectByValue(_cmbMaxLines, _cfg.maxLines.ToString());
                SelectByValue(_cmbTheme, _cfg.overlayTheme);
                SelectByValue(_cmbFont, _cfg.fontFamily);
            }
            _cmbTarget.Enabled = _cfg.translationEnabled;
            _cmbSource.Enabled = _cfg.translationEnabled;
            _cmbTarget.Invalidate();
            _cmbSource.Invalidate();
            _cmbDisplay.Invalidate();
            _cmbMaxLines.Invalidate();
            _cmbTheme.Invalidate();
            _cmbFont.Invalidate();

            int fs = Math.Max(_trkFont.Minimum, Math.Min(_trkFont.Maximum, _cfg.fontSize));
            if (!_trkFont.IsDragging && _trkFont.Value != fs) _trkFont.Value = fs;
            _lblFontVal.Text = fs + "px";

            int op = Math.Max(_trkOpacity.Minimum, Math.Min(_trkOpacity.Maximum, _cfg.opacity));
            if (!_trkOpacity.IsDragging && _trkOpacity.Value != op) _trkOpacity.Value = op;
            _lblOpacityVal.Text = op + "%";

            int ow = Math.Max(_trkWidth.Minimum, Math.Min(_trkWidth.Maximum, _cfg.overlayWidth));
            if (!_trkWidth.IsDragging && _trkWidth.Value != ow) _trkWidth.Value = ow;
            _lblWidthVal.Text = ow + "px";

            _suppressEvents = false;
        }
    }

    /// <summary>
    /// Tiny (~5 KB) companion layered unlock pill shown ONLY while the main subtitle overlay is click-through locked.
    /// Because this window NEVER sets WS_EX_TRANSPARENT, unlocking is 100% deterministic at any cursor speed on Win11
    /// with zero SetWindowLongPtr toggling, zero SWP_FRAMECHANGED flicker, and zero subtitle click interception.
    /// Disposed immediately upon unlock or exit.
    /// </summary>
    internal sealed class UnlockPillForm : Form
    {
        private readonly Action _onUnlock;
        private bool _hovered = false;
        private bool _expanded = false;
        private bool _dark = true;
        private float _dpi = 1.0f;
        private int _rightX = 0;
        private int _topY = 0;
        private int _lastX = int.MinValue;
        private int _lastY = int.MinValue;
        private int _lastW = -1;
        private int _lastH = -1;
        private string _lastSig = null;

        public bool IsPillHovered { get { return _hovered; } }

        public UnlockPillForm(Action onUnlock)
        {
            _onUnlock = onUnlock;
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            TopMost = true;
            AutoScaleMode = AutoScaleMode.None;
            Cursor = Cursors.Hand;
            Text = "解锁实时字幕悬浮窗";
            AccessibleName = "解锁实时字幕悬浮窗";
            Width = 24;
            Height = 24;

            MouseEnter += delegate
            {
                if (!_hovered)
                {
                    _hovered = true;
                    RenderPill(false);
                }
            };
            MouseLeave += delegate
            {
                if (_hovered)
                {
                    _hovered = false;
                    RenderPill(false);
                }
            };
            MouseDown += delegate(object s, MouseEventArgs e)
            {
                if (e.Button == MouseButtons.Left && _onUnlock != null)
                {
                    Action cb = _onUnlock;
                    if (IsHandleCreated && !IsDisposed)
                    {
                        BeginInvoke((MethodInvoker)delegate { cb(); });
                    }
                    else
                    {
                        cb();
                    }
                }
            };
        }

        protected override bool ShowWithoutActivation { get { return true; } }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.ExStyle |= Win32.WS_EX_LAYERED | Win32.WS_EX_TOOLWINDOW | Win32.WS_EX_TOPMOST | Win32.WS_EX_NOACTIVATE;
                cp.ExStyle &= ~Win32.WS_EX_APPWINDOW;
                cp.ExStyle &= ~Win32.WS_EX_TRANSPARENT;
                return cp;
            }
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == Win32.WM_MOUSEACTIVATE)
            {
                m.Result = (IntPtr)Win32.MA_NOACTIVATE;
                return;
            }
            base.WndProc(ref m);
        }

        public void SyncLayout(int rightScreenX, int topScreenY, bool dark, float dpi, bool cardHovered, bool force = false)
        {
            _rightX = rightScreenX;
            _topY = topScreenY;
            _dark = dark;
            _dpi = dpi > 0.5f ? dpi : 1.0f;
            _expanded = cardHovered;
            RenderPill(force);
        }

        public void RenderPill(bool force)
        {
            if (IsDisposed || !IsHandleCreated) return;

            // Compact icon-only circular unlock button (zero text, zero layout shift, ~2.3 KB bitmap)
            bool showActive = _expanded || _hovered;
            int sz = (int)Math.Round(24f * _dpi);
            int w = sz;
            int h = sz;
            int x = _rightX - w;
            int y = _topY;

            string sig = (showActive ? "A" : "I") + "|" + (_hovered ? "H" : "N") + "|" + (_dark ? "D" : "L")
                + "|" + sz + "|" + ((int)Math.Round(_dpi * 100));
            bool movedOrResized = (x != _lastX || y != _lastY || w != _lastW || h != _lastH);
            if (!force && sig == _lastSig && !movedOrResized) return;

            if (!force && sig == _lastSig && movedOrResized)
            {
                _lastX = x;
                _lastY = y;
                _lastW = w;
                _lastH = h;
                Win32.SetWindowPos(Handle, Win32.HWND_TOPMOST, x, y, w, h,
                    Win32.SWP_NOACTIVATE | Win32.SWP_SHOWWINDOW);
                return;
            }

            _lastSig = sig;
            _lastX = x;
            _lastY = y;
            _lastW = w;
            _lastH = h;

            using (var bmp = new Bitmap(w, h, PixelFormat.Format32bppPArgb))
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.Clear(Color.FromArgb(0, 0, 0, 0));

                var rect = new RectangleF(0.5f, 0.5f, w - 1f, h - 1f);
                var skin = ScribeTheme.For(_dark);
                Color pillBg = _hovered ? skin.Accent : Color.FromArgb(_expanded ? 244 : 136, skin.Surface);
                Color pillBorder = _hovered ? pillBg : Color.FromArgb(_expanded ? 62 : 40, skin.Ink);
                Color pillFg = _hovered ? skin.OnAccent : Color.FromArgb(_expanded ? 255 : 199, skin.Ink);

                using (GraphicsPath gp = UiDraw.CreatePill(rect))
                using (var gb = new SolidBrush(pillBg))
                using (var gpen = new Pen(pillBorder, 1f))
                {
                    g.FillPath(gb, gp);
                    g.DrawPath(gpen, gp);
                }
                UiDraw.DrawPadlockIcon(g, new RectangleF(0f, 0f, w, h), pillFg, showActive, _dpi);

                CommitBitmap(bmp, x, y);
            }

        }

        private void CommitBitmap(Bitmap bmp, int screenX, int screenY)
        {
            IntPtr screenDc = Win32.GetDC(IntPtr.Zero);
            IntPtr memDc = Win32.CreateCompatibleDC(screenDc);
            IntPtr hBitmap = IntPtr.Zero;
            IntPtr oldBitmap = IntPtr.Zero;
            try
            {
                hBitmap = bmp.GetHbitmap(Color.FromArgb(0));
                oldBitmap = Win32.SelectObject(memDc, hBitmap);
                var size = new Win32.SIZE(bmp.Width, bmp.Height);
                var ptSrc = new Win32.POINT(0, 0);
                var ptDst = new Win32.POINT(screenX, screenY);
                var blend = new Win32.BLENDFUNCTION();
                blend.BlendOp = Win32.AC_SRC_OVER;
                blend.BlendFlags = 0;
                blend.SourceConstantAlpha = 255;
                blend.AlphaFormat = Win32.AC_SRC_ALPHA;
                if (Win32.UpdateLayeredWindow(Handle, screenDc, ref ptDst, ref size, memDc, ref ptSrc, 0, ref blend, Win32.ULW_ALPHA))
                    UpdateBounds();
            }
            finally
            {
                if (oldBitmap != IntPtr.Zero) Win32.SelectObject(memDc, oldBitmap);
                if (hBitmap != IntPtr.Zero) Win32.DeleteObject(hBitmap);
                if (memDc != IntPtr.Zero) Win32.DeleteDC(memDc);
                if (screenDc != IntPtr.Zero) Win32.ReleaseDC(IntPtr.Zero, screenDc);
            }
        }
    }

    internal sealed class CaptionOverlayForm : Form
    {
        private struct ToolbarBtn
        {
            public string id;
            public string tooltip;
            public RectangleF rect;
            public bool active;
            public bool danger;
            public bool disabled;
        }

        private OverlayConfig _cfg = new OverlayConfig();
        private CatalogState _catalog = new CatalogState();
        private List<RenderItem> _items = new List<RenderItem>();
        private string _statusHint = "实时字幕已静默就绪 · 正在聆听音频...";
        private MeetingWindow _meeting;
        private bool _stayHidden, _paused, _meetingPaused, _collapsed, _allPaused;
        private string _meetingId;
        private readonly System.Windows.Forms.Timer _idle = new System.Windows.Forms.Timer { Interval = 15000 };
        private readonly System.Windows.Forms.Timer _frameTimer = new System.Windows.Forms.Timer { Interval = 16 };
        private readonly System.Windows.Forms.Timer _shrinkTimer = new System.Windows.Forms.Timer { Interval = 750 };
        private int _bodyHeight;
        private int _shrinkTarget;
        private Bitmap _surface;
        private bool _dragging = false;
        private bool _snapCenterGuide = false;
        private Point _dragCursorStart;
        private Point _dragFormStart;
        private int _resizeEdge = 0;
        private bool _resizeWasAutoCenter = false;
        private int _resizeStartScreenX = 0;
        private int _resizeStartWidth = 720;
        private int _resizeStartLeft = 0;
        private int _resizeStartCardW = 720;
        private int _resizeStartCenterX = 0;
        private bool _hasAppliedInitialPosition = false;
        private bool _deferAnchorBottomUpdate = false;
        private Point? _pendingPosition;
        private bool _hovered = false;
        private bool _lockedCardHover = false;
        private bool _lockedCornerHover = false;
        private bool _effectiveClickThrough = false;
        private string _hoverBtnId = null;
        private List<ToolbarBtn> _toolbarBtns = new List<ToolbarBtn>();
        private RectangleF _unlockCornerRect = RectangleF.Empty;
        private RectangleF _cardBoundsRect = RectangleF.Empty;
        private QuickSettingsPopup _popup;
        private UnlockPillForm _unlockPill;
        private int _popupClosedTick = 0;
        private System.Windows.Forms.Timer _pointerPollTimer;
        private System.Windows.Forms.Timer _hoverLeaveTimer;

        private int _anchorBottomY = int.MinValue;
        private float _dpiScale = 1.0f;
        private string _lastRenderSig = null;
        private Bitmap _measureBmp;
        private Font _fontPrimary;
        private Font _fontSecondary;
        private Font _fontBadge;
        private string _cachedFontPref = "";
        private float _cachedPrimaryPx = -1f;
        private float _cachedSecondaryPx = -1f;
        private float _cachedBadgePx = -1f;

        private readonly Action _onStopRequested;
        private readonly Action _onRefreshModels;

        public CaptionOverlayForm(Action onStopRequested, Action onRefreshModels)
        {
            _onStopRequested = onStopRequested;
            _onRefreshModels = onRefreshModels;
            _idle.Tick += delegate {
                if ((_meeting != null && (_meeting.Editing || _meeting.Capture)) || Capture ||
                    (_popup != null && !_popup.IsDisposed && _popup.Visible)) return;
                _idle.Stop();
                IpcOut.SendSimple("collapse");
            };
            _frameTimer.Tick += delegate { _frameTimer.Stop(); RenderLayered(); };
            _shrinkTimer.Tick += delegate
            {
                _shrinkTimer.Stop();
                if (_dragging || _resizeEdge != 0 || _hovered) { _shrinkTimer.Start(); return; }
                _bodyHeight = 0;
                RenderLayered(true);
            };

            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            TopMost = true;
            Width = 880;
            Height = 112;
            _measureBmp = new Bitmap(1, 1, PixelFormat.Format32bppPArgb);

            MouseDown += OnOverlayMouseDown;
            MouseMove += OnOverlayMouseMove;
            MouseUp += OnOverlayMouseUp;
            MouseCaptureChanged += delegate
            {
                if (Capture) return;
                if (_resizeEdge != 0)
                {
                    CommitResizeIfActive();
                }
                else if (_dragging)
                {
                    _dragging = false;
                    _anchorBottomY = Top + Height;
                    if (_snapCenterGuide)
                    {
                        _snapCenterGuide = false;
                        RenderLayered();
                    }
                    EmitMoved();
                }
            };
            MouseEnter += delegate
            {
                if (_hoverLeaveTimer != null) _hoverLeaveTimer.Stop();
                if (!_cfg.clickThrough && !_hovered)
                {
                    _hovered = true;
                    ScheduleFrame();
                }
            };
            MouseLeave += delegate
            {
                if (_dragging || _resizeEdge != 0) return;
                if (_lockedCornerHover && !_unlockCornerRect.IsEmpty)
                {
                    if (!IsCursorInUnlockZone(8f))
                    {
                        _lockedCornerHover = false;
                        _hoverBtnId = null;
                        ApplyClickThroughStyle();
                        RenderLayered();
                    }
                }
                if (_hovered && _hoverLeaveTimer != null)
                {
                    _hoverLeaveTimer.Stop();
                    _hoverLeaveTimer.Start();
                }
            };

            _hoverLeaveTimer = new System.Windows.Forms.Timer();
            _hoverLeaveTimer.Interval = 220;
            _hoverLeaveTimer.Tick += delegate
            {
                _hoverLeaveTimer.Stop();
                if (_dragging || _resizeEdge != 0 || IsDisposed || !IsHandleCreated) return;
                if (_popup != null && !_popup.IsDisposed) return;
                Point local = PointToClient(Cursor.Position);
                if (_cfg.opacity == 0 ? IsCursorInCardZone(5f) : ClientRectangle.Contains(local)) return;
                bool changed = false;
                if (_hovered) { _hovered = false; changed = true; }
                if (_hoverBtnId != null) { _hoverBtnId = null; changed = true; }
                if (changed) ScheduleFrame();
            };

            // A layered window receives no pointer messages over alpha-zero
            // pixels. Share the lock hover timer instead of adding a hit layer.
            _pointerPollTimer = new System.Windows.Forms.Timer();
            _pointerPollTimer.Interval = 90;
            _pointerPollTimer.Tick += OnPointerPoll;
        }

        private bool TryGetLocalCursorPhysical(out float lx, out float ly)
        {
            lx = -9999f;
            ly = -9999f;
            if (!IsHandleCreated || IsDisposed) return false;
            Win32.POINT pt;
            Win32.RECT wr;
            if (!Win32.GetCursorPos(out pt) || !Win32.GetWindowRect(Handle, out wr))
            {
                Point local = PointToClient(Cursor.Position);
                lx = local.X;
                ly = local.Y;
                return true;
            }
            lx = pt.x - wr.Left;
            ly = pt.y - wr.Top;
            return true;
        }

        private bool IsCursorInUnlockZone(float padLogical)
        {
            if (_unlockCornerRect.IsEmpty) return false;
            float lx, ly;
            if (!TryGetLocalCursorPhysical(out lx, out ly)) return false;
            float pad = padLogical * _dpiScale;
            return lx >= _unlockCornerRect.X - pad
                && lx <= _unlockCornerRect.Right + pad
                && ly >= _unlockCornerRect.Y - pad
                && ly <= _unlockCornerRect.Bottom + pad;
        }

        private bool IsCursorInCardZone(float padLogical)
        {
            if (_cardBoundsRect.IsEmpty) return false;
            float lx, ly;
            if (!TryGetLocalCursorPhysical(out lx, out ly)) return false;
            float pad = padLogical * _dpiScale;
            return lx >= _cardBoundsRect.X - pad
                && lx <= _cardBoundsRect.Right + pad
                && ly >= _cardBoundsRect.Y - pad
                && ly <= _cardBoundsRect.Bottom + pad;
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                // Closing a modeless popup flushes its last edit and clears
                // _popup from FormClosed. Keep the timers alive until then.
                _stayHidden = true;
                if (_popup != null && !_popup.IsDisposed) _popup.Close();
                _idle.Dispose();
                _frameTimer.Dispose();
                _shrinkTimer.Dispose();
                if (_surface != null) { _surface.Dispose(); _surface = null; }
                if (_meeting != null) { _meeting.Dispose(); _meeting = null; }
                if (_hoverLeaveTimer != null) { _hoverLeaveTimer.Stop(); _hoverLeaveTimer.Dispose(); _hoverLeaveTimer = null; }
                if (_pointerPollTimer != null) { _pointerPollTimer.Stop(); _pointerPollTimer.Dispose(); _pointerPollTimer = null; }
                if (_unlockPill != null && !_unlockPill.IsDisposed) { _unlockPill.Close(); _unlockPill.Dispose(); _unlockPill = null; }
                if (_fontPrimary != null) { _fontPrimary.Dispose(); _fontPrimary = null; }
                if (_fontSecondary != null) { _fontSecondary.Dispose(); _fontSecondary = null; }
                if (_fontBadge != null) { _fontBadge.Dispose(); _fontBadge = null; }
                if (_measureBmp != null) { _measureBmp.Dispose(); _measureBmp = null; }
            }
            base.Dispose(disposing);
        }

        private void SyncPointerTimer()
        {
            if (_pointerPollTimer != null)
                _pointerPollTimer.Enabled = !_stayHidden && Visible && (_cfg.clickThrough || _cfg.opacity == 0);
        }

        private void OnPointerPoll(object sender, EventArgs e)
        {
            if (IsDisposed || !IsHandleCreated || _stayHidden || !Visible) return;
            if (!_cfg.clickThrough)
            {
                if (_cfg.opacity != 0 || _dragging || _resizeEdge != 0) return;
                if (IsCursorInCardZone(_hovered ? 5f : 0f))
                {
                    _hoverLeaveTimer.Stop();
                    if (!_hovered) { _hovered = true; ScheduleFrame(); }
                    if (_hoverBtnId != null && HitTestButton(PointToClient(Cursor.Position)) == null)
                    {
                        _hoverBtnId = null;
                        ScheduleFrame();
                    }
                }
                else if (_hovered && !_hoverLeaveTimer.Enabled) _hoverLeaveTimer.Start();
                return;
            }
            bool pillHovered = (_unlockPill != null && !_unlockPill.IsDisposed && _unlockPill.Visible && _unlockPill.IsPillHovered);
            bool inCard = pillHovered || IsCursorInUnlockZone(8f) || IsCursorInCardZone(_lockedCardHover ? 10f : 4f);
            if (inCard != _lockedCardHover)
            {
                _lockedCardHover = inCard;
                SyncUnlockPill(false);
            }
        }

        private void DestroyUnlockPill()
        {
            if (_unlockPill != null)
            {
                try
                {
                    if (!_unlockPill.IsDisposed)
                    {
                        _unlockPill.Close();
                        _unlockPill.Dispose();
                    }
                }
                catch { }
                _unlockPill = null;
            }
        }

        private void SyncUnlockPill(bool force)
        {
            if (!_cfg.clickThrough || IsDisposed || !IsHandleCreated || !Visible)
            {
                DestroyUnlockPill();
                return;
            }
            if (_cardBoundsRect.IsEmpty) return;

            if (_cfg.opacity == 0 && !_lockedCardHover)
            {
                if (_unlockPill != null && !_unlockPill.IsDisposed) _unlockPill.Hide();
                return;
            }
            bool createdNow = false;
            if (_unlockPill == null || _unlockPill.IsDisposed)
            {
                _unlockPill = new UnlockPillForm(delegate { HandleButtonClick("unlock"); });
                var pillHandle = _unlockPill.Handle;
                createdNow = true;
            }

            Win32.RECT wr;
            int baseX = Left;
            int baseY = Top;
            if (Win32.GetWindowRect(Handle, out wr))
            {
                baseX = wr.Left;
                baseY = wr.Top;
            }
            int rightX = baseX + (int)Math.Round(_cardBoundsRect.Right - 10f * _dpiScale);
            int topY = baseY + (int)Math.Round(_cardBoundsRect.Y + 7f * _dpiScale);
            bool dark = _cfg.ResolveDark();
            _unlockPill.SyncLayout(rightX, topY, dark, _dpiScale, _lockedCardHover, force || createdNow);
            if (!_unlockPill.Visible) _unlockPill.Show(this);
        }

        private void EnsureFonts(float primaryPx, float secondaryPx, float badgePx)
        {
            string pref = _cfg.fontFamily ?? "auto";
            string key = pref + (_cfg.fontBold ? ":bold" : ":regular");
            bool familyChanged = key != _cachedFontPref;
            if (!familyChanged && _fontPrimary != null && _fontSecondary != null && _fontBadge != null &&
                Math.Abs(_cachedPrimaryPx - primaryPx) <= 0.2f && Math.Abs(_cachedSecondaryPx - secondaryPx) <= 0.2f &&
                Math.Abs(_cachedBadgePx - badgePx) <= 0.2f) return;
            string priFam, secFam;
            FontStyle priStyle;
            FontResolver.Resolve(pref, out priFam, out priStyle, out secFam);
            _cachedFontPref = key;
            priStyle = _cfg.fontBold ? FontStyle.Bold : FontStyle.Regular;

            if (familyChanged || _fontPrimary == null || Math.Abs(_cachedPrimaryPx - primaryPx) > 0.2f)
            {
                if (_fontPrimary != null) _fontPrimary.Dispose();
                _fontPrimary = new Font(priFam, primaryPx, priStyle, GraphicsUnit.Pixel);
                _cachedPrimaryPx = primaryPx;
            }
            if (familyChanged || _fontSecondary == null || Math.Abs(_cachedSecondaryPx - secondaryPx) > 0.2f)
            {
                if (_fontSecondary != null) _fontSecondary.Dispose();
                _fontSecondary = new Font(secFam, secondaryPx, priStyle, GraphicsUnit.Pixel);
                _cachedSecondaryPx = secondaryPx;
            }
            if (familyChanged || _fontBadge == null || Math.Abs(_cachedBadgePx - badgePx) > 0.2f)
            {
                if (_fontBadge != null) _fontBadge.Dispose();
                _fontBadge = new Font(secFam, badgePx, FontStyle.Regular, GraphicsUnit.Pixel);
                _cachedBadgePx = badgePx;
            }
        }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.ExStyle |= Win32.WS_EX_LAYERED | Win32.WS_EX_TOPMOST | Win32.WS_EX_TOOLWINDOW | Win32.WS_EX_NOACTIVATE;
                if (_cfg != null && _cfg.clickThrough && !_lockedCornerHover)
                {
                    cp.ExStyle |= Win32.WS_EX_TRANSPARENT;
                }
                return cp;
            }
        }

        protected override bool ShowWithoutActivation
        {
            get { return true; }
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            UpdateDpiScale();
            ApplyClickThroughStyle();
        }

        protected override void OnShown(EventArgs e)
        {
            base.OnShown(e);
            if (_stayHidden) return;
            UpdateDpiScale();
            ApplyClickThroughStyle();
            if (!_hasAppliedInitialPosition) EnsureInitialPosition();
            RenderLayered();
            if (_cfg.clickThrough)
            {
                SyncUnlockPill(true);
            }
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == Win32.WM_MOUSEACTIVATE)
            {
                m.Result = (IntPtr)Win32.MA_NOACTIVATE;
                return;
            }
            if (m.Msg == Win32.WM_DPICHANGED)
            {
                base.WndProc(ref m);
                UpdateDpiScale();
                _bodyHeight = 0;
                _lastRenderSig = null;
                ScheduleFrame();
                return;
            }
            base.WndProc(ref m);
        }

        private void UpdateDpiScale()
        {
            float scale = Win32.GetDpiScale(IsHandleCreated ? Handle : IntPtr.Zero);
            if (scale > 0.5f)
            {
                _dpiScale = scale;
                return;
            }
            using (Graphics g = CreateGraphics())
            {
                _dpiScale = Math.Max(1.0f, g.DpiX / 96.0f);
            }
        }

        private void ApplyClickThroughStyle()
        {
            if (!IsHandleCreated) return;
            // Main overlay stays 100% click-through while locked; dedicated UnlockPillForm captures unlock clicks deterministically
            bool wantTransparent = _cfg.clickThrough;
            _effectiveClickThrough = wantTransparent;

            long ex = Win32.GetWindowLongPtr(Handle, Win32.GWL_EXSTYLE).ToInt64();
            long next = wantTransparent
                ? (ex | Win32.WS_EX_TRANSPARENT | Win32.WS_EX_LAYERED | Win32.WS_EX_TOOLWINDOW | Win32.WS_EX_TOPMOST)
                : ((ex & ~((long)Win32.WS_EX_TRANSPARENT)) | Win32.WS_EX_LAYERED | Win32.WS_EX_TOOLWINDOW | Win32.WS_EX_TOPMOST);
            if (next != ex)
            {
                Win32.SetWindowLongPtr(Handle, Win32.GWL_EXSTYLE, new IntPtr(next));
                Win32.SetWindowPos(Handle, Win32.HWND_TOPMOST, 0, 0, 0, 0,
                    Win32.SWP_NOMOVE | Win32.SWP_NOSIZE | Win32.SWP_NOACTIVATE | Win32.SWP_FRAMECHANGED);
            }

            SyncPointerTimer();
            if (_cfg.clickThrough && !_stayHidden)
            {
                SyncUnlockPill(true);
            }
            else
            {
                _lockedCornerHover = false;
                _lockedCardHover = false;
                DestroyUnlockPill();
            }
        }

        private int GetShadowMargin()
        {
            return (int)Math.Round(10 * _dpiScale);
        }

        public void CenterHorizontally(bool alsoResetBottom)
        {
            CenterHorizontally(alsoResetBottom, true);
        }

        public void CenterHorizontally(bool alsoResetBottom, bool emitMoved)
        {
            _hasAppliedInitialPosition = true;
            UpdateDpiScale();
            int shadow = GetShadowMargin();
            int cardW = Math.Max(320, (int)Math.Round(_cfg.overlayWidth * _dpiScale));
            int totalW = cardW + shadow * 2;
            Screen scr = Screen.FromControl(this);
            Rectangle wa = scr.WorkingArea;
            int x = wa.Left + (wa.Width - totalW) / 2;
            _pendingPosition = new Point(x, Top);
            if (alsoResetBottom)
            {
                int bottom = wa.Bottom - (int)Math.Round(34 * _dpiScale);
                _anchorBottomY = bottom;
                _deferAnchorBottomUpdate = false;
            }
            RenderLayered(true);
            if (emitMoved) EmitMoved();
        }

        public void CenterBottomPosition()
        {
            bool autoMode = (_cfg.overlayX == -1 && _cfg.overlayY == -1);
            CenterHorizontally(true, !autoMode);
        }

        public void ResetToBottomCenter()
        {
            _hasAppliedInitialPosition = true;
            _cfg.overlayX = -1;
            _cfg.overlayY = -1;
            CenterHorizontally(true, false);
            var p = new Dictionary<string, object>();
            p["overlayX"] = -1;
            p["overlayY"] = -1;
            IpcOut.SendPatch(p);
        }

        private void ApplyClampedCustomPosition()
        {
            UpdateDpiScale();
            int shadow = GetShadowMargin();
            int cardW = Math.Max(320, (int)Math.Round(_cfg.overlayWidth * _dpiScale));
            int totalW = cardW + shadow * 2;
            Rectangle vs = SystemInformation.VirtualScreen;
            int maxLeft = Math.Max(vs.Left, vs.Right - Math.Min(totalW, 200));
            int maxTop = Math.Max(vs.Top, vs.Bottom - 60);
            int clampedX = Math.Max(vs.Left, Math.Min(maxLeft, _cfg.overlayX));
            int clampedY = Math.Max(vs.Top, Math.Min(maxTop, _cfg.overlayY));
            _pendingPosition = new Point(clampedX, clampedY);
            _anchorBottomY = int.MinValue;
            _deferAnchorBottomUpdate = true;
        }

        private void EnsureInitialPosition()
        {
            _hasAppliedInitialPosition = true;
            if (_cfg.overlayX == -1 && _cfg.overlayY == -1)
            {
                _anchorBottomY = Screen.PrimaryScreen.WorkingArea.Bottom - (int)Math.Round(34 * _dpiScale);
                _deferAnchorBottomUpdate = false;
            }
            else
            {
                ApplyClampedCustomPosition();
            }
        }

        public void UpdateConfig(OverlayConfig next)
        {
            bool isFirstConfig = !_hasAppliedInitialPosition;
            _hasAppliedInitialPosition = true;
            bool prevClick = _cfg.clickThrough;
            int prevX = _cfg.overlayX;
            int prevY = _cfg.overlayY;
            if (_dragging || _resizeEdge != 0)
            {
                next.overlayX = prevX;
                next.overlayY = prevY;
                if (_resizeEdge != 0) next.overlayWidth = _cfg.overlayWidth;
            }
            _cfg = next;
            SyncIdleTimer();
            if (_meeting != null) _meeting.Configure(_cfg);

            UpdateDpiScale();
            if (prevClick != _cfg.clickThrough)
            {
                if (_cfg.clickThrough)
                {
                    _hovered = false;
                    _hoverBtnId = null;
                    if (_popup != null && !_popup.IsDisposed)
                    {
                        _popup.Close();
                    }
                }
                ApplyClickThroughStyle();
            }

            if (_popup != null && !_popup.IsDisposed)
            {
                _popup.SyncFromState(_cfg, _catalog);
            }

            if (isFirstConfig)
            {
                if (_cfg.overlayX != -1 || _cfg.overlayY != -1)
                {
                    ApplyClampedCustomPosition();
                    RenderLayered(true);
                    return;
                }
                CenterHorizontally(true, false);
                return;
            }

            if (_cfg.overlayX == -1 && _cfg.overlayY == -1)
            {
                if (prevX != -1 || prevY != -1)
                {
                    CenterHorizontally(true, false);
                    return;
                }
                ScheduleFrame();
                return;
            }

            if (_cfg.overlayX != prevX || _cfg.overlayY != prevY)
            {
                ApplyClampedCustomPosition();
                RenderLayered(true);
                return;
            }

            ScheduleFrame();
        }

        public void UpdateCatalog(CatalogState nextCatalog)
        {
            _catalog = nextCatalog;
            if (_popup != null && !_popup.IsDisposed)
            {
                _popup.SyncFromState(_cfg, _catalog);
            }
            ScheduleFrame();
        }

        public void SetPresentation(bool hidden)
        {
            _stayHidden = hidden;
            if (hidden)
            {
                _frameTimer.Stop();
                _shrinkTimer.Stop();
                _pointerPollTimer.Stop();
                _hoverLeaveTimer.Stop();
                if (_popup != null && !_popup.IsDisposed) _popup.Close();
                DestroyUnlockPill();
                _hovered = false;
                _hoverBtnId = null;
                Hide();
            }
            else
            {
                _lastRenderSig = null;
                _bodyHeight = 0;
                if (!_hasAppliedInitialPosition) EnsureInitialPosition();
                RenderLayered(true);
                Show();
                ApplyClickThroughStyle();
            }
        }

        private void ScheduleFrame()
        {
            if (!_stayHidden && !_frameTimer.Enabled && !IsDisposed) _frameTimer.Start();
        }

        // Configuration and render messages are deduplicated independently.
        // The orb switch must take effect even if there is no new caption frame.
        private void SyncIdleTimer()
        {
            _idle.Enabled = _allPaused && _cfg.orbEnabled && _cfg.backgroundEnabled;
        }

        public void SetListening(bool paused, bool meetingPaused, bool collapsed, string id)
        {
            _paused = paused;
            _meetingPaused = meetingPaused;
            _collapsed = collapsed;
            _meetingId = id;
        }

        public void NoteResult(string id, string error)
        {
            if (_meeting != null && id == _meetingId) _meeting.NoteResult(error);
        }

        public void UpdateContent(List<RenderItem> items, string statusHint, bool recording, string title, string badge,
            long startedAt, bool captionsVisible, List<RenderItem> captions, string captionHint)
        {
            if (recording)
            {
                if (_meeting == null) _meeting = new MeetingWindow(_cfg);
                _meeting.SetListening(_meetingId, _meetingPaused);
                _meeting.Display(items, statusHint, title, badge, startedAt, captionsVisible);
                if (_collapsed) _meeting.Hide();
                else if (!_meeting.Visible) _meeting.Show();
            }
            else if (_meeting != null)
            {
                _meeting.Dispose();
                _meeting = null;
            }
            _allPaused = !_collapsed && (!captionsVisible || _paused) && (!recording || _meetingPaused);
            SyncIdleTimer();
            captionsVisible = captionsVisible && !_collapsed;
            _items = (recording ? captions : items) ?? new List<RenderItem>();
            _statusHint = (recording ? captionHint : statusHint) ?? "";
            if (_stayHidden == captionsVisible) SetPresentation(!captionsVisible);
            else ScheduleFrame();
        }

        private string HitTestButton(Point localPt)
        {
            if (_cfg.clickThrough)
            {
                if (!_unlockCornerRect.IsEmpty)
                {
                    float pad = 6f * _dpiScale;
                    if (localPt.X >= _unlockCornerRect.X - pad && localPt.X <= _unlockCornerRect.Right + pad &&
                        localPt.Y >= _unlockCornerRect.Y - pad && localPt.Y <= _unlockCornerRect.Bottom + pad)
                    {
                        return "unlock";
                    }
                }
                return null;
            }
            for (int i = 0; i < _toolbarBtns.Count; i++)
            {
                if (_toolbarBtns[i].rect.Contains(localPt.X, localPt.Y))
                {
                    if (_toolbarBtns[i].disabled) return null;
                    return _toolbarBtns[i].id;
                }
            }
            return null;
        }

        private int HitTestResizeEdge(Point localPt)
        {
            if (_cfg.clickThrough) return 0;
            int shadow = GetShadowMargin();
            int cardW = Math.Max(320, (int)Math.Round(_cfg.overlayWidth * _dpiScale));
            float cardLeft = shadow;
            float cardRight = shadow + cardW;
            float cardTop = shadow;
            float cardBottom = Height - shadow;
            if (localPt.Y < cardTop || localPt.Y > cardBottom) return 0;
            float edgeZone = 7f * _dpiScale;
            if (Math.Abs(localPt.X - cardLeft) <= edgeZone) return -1;
            if (Math.Abs(localPt.X - cardRight) <= edgeZone) return 1;
            return 0;
        }

        private void ApplyLocalPreview(Dictionary<string, object> patch)
        {
            _cfg.ApplyDict(patch);
            ScheduleFrame();
        }

        private void ApplyLocalPatch(Dictionary<string, object> patch)
        {
            bool prevClick = _cfg.clickThrough;
            _cfg.ApplyDict(patch);
            if (!prevClick && _cfg.clickThrough)
            {
                _hovered = false;
                _hoverBtnId = null;
                if (_popup != null && !_popup.IsDisposed)
                {
                    _popup.Close();
                }
            }
            ApplyClickThroughStyle();
            ScheduleFrame();
            IpcOut.SendPatch(patch);
        }

        private void HandleButtonClick(string id)
        {
            if (id == "font-dec")
            {
                if (_cfg.fontSize <= 13) return;
                int nf = Math.Max(13, _cfg.fontSize - 2);
                var p = new Dictionary<string, object>();
                p["fontSize"] = nf;
                ApplyLocalPatch(p);
            }
            else if (id == "font-inc")
            {
                if (_cfg.fontSize >= 42) return;
                int nf = Math.Min(42, _cfg.fontSize + 2);
                var p = new Dictionary<string, object>();
                p["fontSize"] = nf;
                ApplyLocalPatch(p);
            }
            else if (id == "mode")
            {
                string nextMode = "bilingual-trans-first";
                if (_cfg.displayMode == "bilingual-trans-first") nextMode = "bilingual-source-first";
                else if (_cfg.displayMode == "bilingual-source-first") nextMode = "translation-only";
                else if (_cfg.displayMode == "translation-only") nextMode = "source-only";
                var p = new Dictionary<string, object>();
                p["displayMode"] = nextMode;
                ApplyLocalPatch(p);
            }
            else if (id == "translate")
            {
                var p = new Dictionary<string, object>();
                p["translationEnabled"] = !_cfg.translationEnabled;
                ApplyLocalPatch(p);
            }
            else if (id == "listen") IpcOut.SendSimple("pause_captions");
            else if (id == "center")
            {
                CenterHorizontally(false);
            }
            else if (id == "meeting")
            {
                if (_popup != null && !_popup.IsDisposed) _popup.Close();
                if (_meeting != null) _meeting.BringToFront();
                else IpcOut.SendSimple("request_start_meeting");
            }
            else if (id == "settings")
            {
                ToggleQuickSettingsPopup();
            }
            else if (id == "lock")
            {
                if (_popup != null && !_popup.IsDisposed) _popup.Close();
                _hovered = false;
                _hoverBtnId = null;
                _lockedCornerHover = false;
                _lockedCardHover = true; // Keep the unlock pill immediately visible right after locking
                var p = new Dictionary<string, object>();
                p["clickThrough"] = true;
                ApplyLocalPatch(p);
            }
            else if (id == "unlock")
            {
                _lockedCornerHover = false;
                _lockedCardHover = false;
                _hoverBtnId = null;
                _hovered = true;
                var p = new Dictionary<string, object>();
                p["clickThrough"] = false;
                ApplyLocalPatch(p);
            }
            else if (id == "close")
            {
                if (_popup != null && !_popup.IsDisposed) _popup.Close();
                if (_onStopRequested != null) _onStopRequested();
            }
        }

        private void ToggleQuickSettingsPopup()
        {
            if (_popup != null && !_popup.IsDisposed)
            {
                _popup.Close();
                _popup = null;
                RenderLayered();
                return;
            }
            if (unchecked((uint)(Environment.TickCount - _popupClosedTick)) < 220u)
            {
                return;
            }

            Screen scr = Screen.FromControl(this);
            Rectangle wa = scr.WorkingArea;

            _popup = new QuickSettingsPopup(
                _cfg,
                _catalog,
                _dpiScale,
                wa,
                delegate(Dictionary<string, object> previewPatch) { ApplyLocalPreview(previewPatch); },
                delegate(Dictionary<string, object> patch) { ApplyLocalPatch(patch); },
                _onRefreshModels,
                delegate { CenterHorizontally(false); },
                delegate { ResetToBottomCenter(); }
            );
            _popup.FormClosed += delegate
            {
                _popup = null;
                _popupClosedTick = Environment.TickCount;
                Point local = PointToClient(Cursor.Position);
                if (!ClientRectangle.Contains(local))
                {
                    _hovered = false;
                    _hoverBtnId = null;
                }
                RenderLayered();
            };

            int px = Math.Max(wa.Left + 8, Math.Min(wa.Right - _popup.Width - 8, Right - _popup.Width - GetShadowMargin()));
            int py = Top - _popup.TallestHeight - 6;
            if (py < wa.Top + 8)
            {
                py = Bottom + 6;
            }
            py = Math.Max(wa.Top + 8, Math.Min(wa.Bottom - _popup.TallestHeight - 8, py));
            _popup.Location = new Point(px, py);
            _popup.Show(this);
            _popup.Activate();
            RenderLayered();
        }

        private void OnOverlayMouseDown(object sender, MouseEventArgs e)
        {
            if (e.Button != MouseButtons.Left) return;
            string btn = HitTestButton(e.Location);
            if (btn != null)
            {
                HandleButtonClick(btn);
                return;
            }
            if (_cfg.clickThrough) return;
            int edge = HitTestResizeEdge(e.Location);
            if (edge != 0)
            {
                _resizeEdge = edge;
                _resizeWasAutoCenter = (_cfg.overlayX == -1 && _cfg.overlayY == -1);
                _resizeStartScreenX = Cursor.Position.X;
                _resizeStartWidth = _cfg.overlayWidth;
                _resizeStartLeft = Left;
                _resizeStartCardW = Math.Max(320, (int)Math.Round(_cfg.overlayWidth * _dpiScale));
                _resizeStartCenterX = Left + (_resizeStartCardW + GetShadowMargin() * 2) / 2;
                Capture = true;
                RenderLayered(true);
                return;
            }
            _dragging = true;
            _snapCenterGuide = false;
            _dragCursorStart = Cursor.Position;
            _dragFormStart = Location;
            Capture = true;
        }

        private void OnOverlayMouseMove(object sender, MouseEventArgs e)
        {
            if (_resizeEdge != 0)
            {
                int dx = Cursor.Position.X - _resizeStartScreenX;
                int rawLogical = (int)Math.Round((_resizeEdge == 1 ? dx : -dx) / _dpiScale);
                if (_resizeWasAutoCenter) rawLogical *= 2;
                int nextW = Math.Max(420, Math.Min(1600, _resizeStartWidth + rawLogical));
                if (_cfg.overlayWidth == nextW) return;
                _cfg.overlayWidth = nextW;
                ScheduleFrame();
                return;
            }

            if (_dragging)
            {
                Point cur = Cursor.Position;
                int nx = _dragFormStart.X + (cur.X - _dragCursorStart.X);
                int ny = _dragFormStart.Y + (cur.Y - _dragCursorStart.Y);
                Rectangle vs = SystemInformation.VirtualScreen;
                nx = Math.Max(vs.Left - Width + 140, Math.Min(vs.Right - 140, nx));
                ny = Math.Max(vs.Top, Math.Min(vs.Bottom - 48, ny));

                // Gentle magnetic snap to horizontal center of current monitor
                Screen scr = Screen.FromPoint(cur);
                int centerX = scr.WorkingArea.Left + (scr.WorkingArea.Width - Width) / 2;
                bool snapped = Math.Abs(nx - centerX) <= 14;
                if (snapped) nx = centerX;

                Location = new Point(nx, ny);
                _anchorBottomY = Top + Height;
                if (snapped != _snapCenterGuide)
                {
                    _snapCenterGuide = snapped;
                    RenderLayered();
                }
                return;
            }

            if (_cfg.clickThrough)
            {
                // Use the exact same +8px hysteresis as OnPointerPoll so enter/exit never jitter
                float pad = 8f * _dpiScale;
                bool inCorner = !_unlockCornerRect.IsEmpty
                    && e.Location.X >= _unlockCornerRect.X - pad && e.Location.X <= _unlockCornerRect.Right + pad
                    && e.Location.Y >= _unlockCornerRect.Y - pad && e.Location.Y <= _unlockCornerRect.Bottom + pad;
                if (!inCorner && _lockedCornerHover)
                {
                    _lockedCornerHover = false;
                    _hoverBtnId = null;
                    ApplyClickThroughStyle();
                    RenderLayered();
                    return;
                }
                string lhit = inCorner ? "unlock" : null;
                Cursor = lhit != null ? Cursors.Hand : Cursors.Default;
                if (lhit != _hoverBtnId)
                {
                    _hoverBtnId = lhit;
                    ScheduleFrame();
                }
                return;
            }

            string hit = HitTestButton(e.Location);
            int edge = hit == null ? HitTestResizeEdge(e.Location) : 0;
            Cursor = hit != null ? Cursors.Hand : (edge != 0 ? Cursors.SizeWE : Cursors.SizeAll);
            if (hit != _hoverBtnId)
            {
                _hoverBtnId = hit;
                ScheduleFrame();
            }
        }

        private void CommitResizeIfActive()
        {
            if (_resizeEdge == 0) return;
            if (_frameTimer.Enabled) { _frameTimer.Stop(); RenderLayered(true); }
            int edge = _resizeEdge;
            bool wasAutoCenter = _resizeWasAutoCenter;
            _resizeEdge = 0;
            _resizeWasAutoCenter = false;
            _hasAppliedInitialPosition = true;
            if (Capture) Capture = false;

            var p = new Dictionary<string, object>();
            p["overlayWidth"] = _cfg.overlayWidth;
            if (!wasAutoCenter && edge == -1 && Left != _resizeStartLeft)
            {
                int x = Left;
                int y = Top;
                if (x == -1 && y == -1) x = 0;
                _cfg.overlayX = x;
                _cfg.overlayY = y;
                p["overlayX"] = x;
                p["overlayY"] = y;
            }
            IpcOut.SendPatch(p);
            if (_popup != null && !_popup.IsDisposed)
            {
                _popup.SyncFromState(_cfg, _catalog);
            }
            RenderLayered(true);
        }

        private void OnOverlayMouseUp(object sender, MouseEventArgs e)
        {
            if (_resizeEdge != 0)
            {
                CommitResizeIfActive();
                return;
            }

            if (!_dragging) return;
            _dragging = false;
            Capture = false;
            _anchorBottomY = Top + Height;
            if (_snapCenterGuide)
            {
                _snapCenterGuide = false;
                RenderLayered();
            }
            EmitMoved();
        }

        private void EmitMoved()
        {
            int x = Left;
            int y = Top;
            if (x == -1 && y == -1) x = 0;
            _cfg.overlayX = x;
            _cfg.overlayY = y;
            _hasAppliedInitialPosition = true;
            var d = new Dictionary<string, object>();
            d["type"] = "overlay_moved";
            d["x"] = x;
            d["y"] = y;
            IpcOut.Send(d);
        }

        private static GraphicsPath CreateRoundedRect(RectangleF rect, float radius)
        {
            float d = radius * 2f;
            var path = new GraphicsPath();
            if (radius <= 0.5f || d > rect.Width || d > rect.Height)
            {
                float r = Math.Min(radius, Math.Min(rect.Width, rect.Height) * 0.5f);
                d = r * 2f;
                if (r <= 0.5f) { path.AddRectangle(rect); return path; }
            }
            path.AddArc(rect.X, rect.Y, d, d, 180, 90);
            path.AddArc(rect.Right - d, rect.Y, d, d, 270, 90);
            path.AddArc(rect.Right - d, rect.Bottom - d, d, d, 0, 90);
            path.AddArc(rect.X, rect.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }

        private void DrawToolbarIcon(Graphics g, string id, RectangleF r, Color fg, bool active)
        {
            if (id == "listen") { UiDraw.DrawPlayback(g, r, _paused, _hoverBtnId == id); return; }
            float cx = r.X + r.Width * 0.5f;
            float cy = r.Y + r.Height * 0.5f;
            float s = r.Width * 0.52f;
            float sw = Math.Max(1.25f, 1.35f * _dpiScale);

            using (var pen = new Pen(fg, sw))
            using (var brush = new SolidBrush(fg))
            {
                pen.StartCap = LineCap.Round;
                pen.EndCap = LineCap.Round;
                pen.LineJoin = LineJoin.Round;

                if (id == "meeting")
                {
                    var skin = ScribeTheme.For(_cfg.ResolveDark());
                    bool hover = _hoverBtnId == id;
                    ScribeTheme.Button(g, r, _dpiScale, _fontBadge, _meeting == null ? "会议纪要" : _meetingPaused ? "已暂停" : "记录中", hover ? skin.Accent : skin.Tint, hover ? skin.OnAccent : skin.Ink);
                }
                else if (id == "font-dec" || id == "font-inc")
                {
                    using (var tf = new Font("Segoe UI", r.Height * 0.44f, FontStyle.Bold, GraphicsUnit.Pixel))
                    using (var tsf = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center })
                    {
                        g.DrawString(id == "font-dec" ? "A-" : "A+", tf, brush, new RectangleF(r.X, r.Y + 0.5f, r.Width, r.Height), tsf);
                    }
                }
                else if (id == "mode")
                {
                    // Two stacked subtitle bars representing bilingual layout switch
                    float hw = s * 0.56f;
                    g.DrawLine(pen, cx - hw, cy - s * 0.24f, cx + hw, cy - s * 0.24f);
                    using (var thinPen = new Pen(Color.FromArgb(180, fg), sw))
                    {
                        thinPen.StartCap = LineCap.Round;
                        thinPen.EndCap = LineCap.Round;
                        g.DrawLine(thinPen, cx - hw * 0.72f, cy + s * 0.24f, cx + hw * 0.72f, cy + s * 0.24f);
                    }
                }
                else if (id == "translate")
                {
                    // Crisp "译" glyph with active emerald indicator dot
                    using (var tf = new Font("Microsoft YaHei UI", r.Height * 0.45f, FontStyle.Bold, GraphicsUnit.Pixel))
                    using (var tsf = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center })
                    {
                        g.DrawString("译", tf, brush, new RectangleF(r.X, r.Y, r.Width, r.Height), tsf);
                    }
                    if (active)
                    {
                        float dot = Math.Max(3.5f, 4f * _dpiScale);
                        using (var ab = new SolidBrush(fg))
                        {
                            g.FillEllipse(ab, r.Right - dot - 3f, r.Y + 3f, dot, dot);
                        }
                    }
                }
                else if (id == "center")
                {
                    // Horizontal center alignment icon
                    float hw = s * 0.55f;
                    g.DrawLine(pen, cx, cy - s * 0.52f, cx, cy + s * 0.52f);
                    g.DrawLine(pen, cx - hw, cy, cx - s * 0.22f, cy);
                    g.DrawLine(pen, cx + s * 0.22f, cy, cx + hw, cy);
                    g.DrawLine(pen, cx - s * 0.36f, cy - s * 0.18f, cx - s * 0.2f, cy);
                    g.DrawLine(pen, cx - s * 0.36f, cy + s * 0.18f, cx - s * 0.2f, cy);
                    g.DrawLine(pen, cx + s * 0.36f, cy - s * 0.18f, cx + s * 0.2f, cy);
                    g.DrawLine(pen, cx + s * 0.36f, cy + s * 0.18f, cx + s * 0.2f, cy);
                }
                else if (id == "settings")
                {
                    // Precision 8-tooth trapezoidal cogwheel with continuous body ring & inner circular bore
                    UiDraw.DrawGearIcon(g, cx, cy, s, fg);
                }
                else if (id == "lock" || id == "unlock")
                {
                    UiDraw.DrawPadlockIcon(g, r, fg, id == "unlock", _dpiScale);
                }
                else if (id == "close")
                {
                    float d = s * 0.34f;
                    g.DrawLine(pen, cx - d, cy - d, cx + d, cy + d);
                    g.DrawLine(pen, cx + d, cy - d, cx - d, cy + d);
                }
            }
        }

        private string GetDisplayModeShortName()
        {
            if (_cfg.displayMode == "bilingual-source-first") return "原文在上";
            if (_cfg.displayMode == "translation-only") return "仅译文";
            if (_cfg.displayMode == "source-only") return "仅原文";
            return "译文在上";
        }

        private struct BlockLayout
        {
            public string topText;
            public string bottomText;
            public string errorText;
            public bool topIsPrimary;
            public bool isMutedPlaceholder;
            public bool isLive;
            public float topHeight;
            public float bottomHeight;
            public float errorHeight;
        }

        public void RenderLayered(bool force = false)
        {
            if (!IsHandleCreated || IsDisposed || _stayHidden) return;

            SyncPointerTimer();
            UpdateDpiScale();
            int shadow = GetShadowMargin();
            int cardW = Math.Max(320, (int)Math.Round(_cfg.overlayWidth * _dpiScale));
            int totalW = cardW + shadow * 2;
            float padX = (float)Math.Round(38 * _dpiScale);
            float padY = (float)Math.Round(12 * _dpiScale);
            float itemGap = (float)Math.Round(8 * _dpiScale);
            float subGap = (float)Math.Round(3f * _dpiScale);
            float innerW = Math.Max(160f, cardW - padX * 2f);

            float strokePx = _cfg.outlineWidth * _dpiScale;
            float primaryPx = Math.Max(12f, _cfg.fontSize * _dpiScale);
            float secondaryPx = Math.Max(11f, (float)(_cfg.fontSize * _cfg.secondaryFontScale * _dpiScale));
            float badgePx = Math.Max(11f, 12f * _dpiScale);

            bool dark = _cfg.ResolveDark();
            bool cinema = string.Equals(_cfg.overlayTheme, "cinema", StringComparison.OrdinalIgnoreCase);
            bool popupOpen = _popup != null && !_popup.IsDisposed;
            bool showToolbar = (!_cfg.clickThrough && (_paused || _hovered || popupOpen || _resizeEdge != 0));

            var sigSb = new StringBuilder(360);
            sigSb.Append(cardW).Append('|').Append(_cfg.fontSize).Append('|').Append(_cfg.secondaryFontScale.ToString("F2"))
                 .Append('|').Append(_cfg.fontColor.ToArgb()).Append('|').Append(_cfg.outlineColor.ToArgb()).Append('|').Append(_cfg.outlineWidth)
                 .Append('|').Append(_cfg.opacity).Append('|').Append(_cfg.displayMode).Append('|').Append(_cfg.overlayTheme)
                 .Append('|').Append(_cfg.fontFamily).Append(_cfg.fontBold).Append(_paused).Append(_meetingPaused).Append(_meeting != null).Append('|').Append(_cfg.translationEnabled ? 'T' : 'F')
                 .Append('|').Append(_cfg.clickThrough ? 'L' : 'U')
                 .Append('|').Append(_lockedCardHover ? 'H' : '0')
                 .Append('|').Append(_lockedCornerHover ? 'C' : 'N')
                 .Append('|').Append(dark ? '1' : '0').Append('|').Append(_cfg.maxLines)
                 .Append('|').Append(showToolbar ? 'B' : '0').Append('|').Append(_hoverBtnId ?? "")
                 .Append('|').Append(_snapCenterGuide ? 'S' : '0').Append('|').Append(_resizeEdge)
                 .Append('|').Append(_catalog.activeModelName).Append('|').Append(_catalog.activeEffectiveEffort)
                 .Append('|').Append(_items.Count == 0 ? (_statusHint ?? "") : "");
            int sigStart = Math.Max(0, _items.Count - _cfg.maxLines);
            for (int i = sigStart; i < _items.Count; i++)
            {
                sigSb.Append('\u001f').Append(_items[i].sourceText).Append('\u001e')
                     .Append(_items[i].translatedText).Append('\u001d').Append(_items[i].error ?? "")
                     .Append(_items[i].pending ? 'P' : 'D').Append(_items[i].isLive ? 'L' : 'C');
            }
            string nextSig = sigSb.ToString();
            if (!force && nextSig == _lastRenderSig)
            {
                if (_cfg.clickThrough) SyncUnlockPill(false);
                return;
            }
            _lastRenderSig = nextSig;

            var skin = ScribeTheme.For(dark);
            Color borderCol = dark ? Color.White : skin.Secondary;
            Color primaryFg = skin.Ink;
            Color mutedFg = skin.Muted;
            Color captionInk = _cfg.fontColor.IsEmpty ? skin.Ink : _cfg.fontColor;
            Color secondaryInk = _cfg.fontColor.IsEmpty ? skin.Secondary : _cfg.fontColor;

            EnsureFonts(primaryPx, secondaryPx, badgePx);

            using (var sf = new StringFormat(StringFormat.GenericTypographic))
            {
                sf.Alignment = StringAlignment.Center;
                sf.LineAlignment = StringAlignment.Center;
                sf.Trimming = StringTrimming.EllipsisCharacter;
                sf.FormatFlags = StringFormatFlags.FitBlackBox;

                var blocks = new List<BlockLayout>();
                int fitted, topLines = 0;
                using (var mg = Graphics.FromImage(_measureBmp))
                {
                    mg.TextRenderingHint = TextRenderingHint.AntiAlias;

                    int startIdx = Math.Max(0, _items.Count - _cfg.maxLines);
                    for (int i = startIdx; i < _items.Count; i++)
                    {
                        RenderItem it = _items[i];
                        string src = (it.sourceText ?? "").Trim();
                        string trn = (it.translatedText ?? "").Trim();
                        string err = (it.error ?? "").Trim();
                        if (src.Length == 0 && trn.Length == 0 && err.Length == 0) continue;

                        if (it.pending && trn.Length > 0)
                        {
                            trn = trn + " ·";
                        }

                        var bl = new BlockLayout();
                        bl.topIsPrimary = true;
                        bl.isMutedPlaceholder = false;
                        bl.isLive = it.isLive || it.pending;
                        bl.errorText = err.Length > 0 ? ("⚠ " + err) : "";

                        if (_cfg.displayMode == "source-only")
                        {
                            bl.topText = src;
                            bl.bottomText = "";
                        }
                        else if (_cfg.displayMode == "translation-only")
                        {
                            if (trn.Length > 0)
                            {
                                bl.topText = trn;
                            }
                            else
                            {
                                bl.topText = src + (it.pending ? " ·" : "");
                                bl.isMutedPlaceholder = true;
                            }
                            bl.bottomText = "";
                        }
                        else if (_cfg.displayMode == "bilingual-source-first")
                        {
                            bl.topText = src;
                            bl.bottomText = trn.Length > 0 ? trn : (it.pending ? "···" : "");
                        }
                        else
                        {
                            if (trn.Length > 0)
                            {
                                bl.topText = trn;
                                bl.bottomText = src;
                            }
                            else
                            {
                                bl.topText = src + (it.pending ? " ·" : "");
                                bl.bottomText = "";
                                bl.isMutedPlaceholder = it.pending;
                            }
                        }

                        if (!string.IsNullOrEmpty(bl.topText))
                        {
                            SizeF sz1 = mg.MeasureString(bl.topText, _fontPrimary, new SizeF(innerW, 1000f), sf, out fitted, out topLines);
                            bl.topHeight = (float)Math.Ceiling(sz1.Height + Math.Max(3f * _dpiScale, 2f * strokePx));
                        }
                        if (!string.IsNullOrEmpty(bl.bottomText))
                        {
                            SizeF sz2 = mg.MeasureString(bl.bottomText, _fontSecondary, new SizeF(innerW, 1000f), sf);
                            bl.bottomHeight = (float)Math.Ceiling(sz2.Height + Math.Max(2f * _dpiScale, 2f * strokePx));
                        }
                        if (!string.IsNullOrEmpty(bl.errorText))
                        {
                            SizeF sz3 = mg.MeasureString(bl.errorText, _fontBadge, new SizeF(innerW, 400f), sf);
                            bl.errorHeight = (float)Math.Ceiling(sz3.Height + Math.Max(2f * _dpiScale, 2f * strokePx));
                        }
                        blocks.Add(bl);
                    }

                    if (blocks.Count == 0)
                    {
                        var emptyBl = new BlockLayout();
                        emptyBl.topText = string.IsNullOrEmpty(_statusHint) ? "听译助手 · 正在聆听系统音频…" : _statusHint;
                        emptyBl.bottomText = "";
                        emptyBl.errorText = "";
                        emptyBl.topIsPrimary = false;
                        emptyBl.isMutedPlaceholder = true;
                        SizeF szEmpty = mg.MeasureString(emptyBl.topText, _fontSecondary, new SizeF(innerW, 400f), sf, out fitted, out topLines);
                        emptyBl.topHeight = (float)Math.Ceiling(szEmpty.Height + Math.Max(3f * _dpiScale, 2f * strokePx));
                        blocks.Add(emptyBl);
                    }
                }

                float totalContentH = 0f;
                for (int i = 0; i < blocks.Count; i++)
                {
                    if (i > 0) totalContentH += itemGap;
                    totalContentH += blocks[i].topHeight;
                    if (!string.IsNullOrEmpty(blocks[i].bottomText))
                    {
                        totalContentH += subGap + blocks[i].bottomHeight;
                    }
                    if (!string.IsNullOrEmpty(blocks[i].errorText))
                    {
                        totalContentH += 2f * _dpiScale + blocks[i].errorHeight;
                    }
                }

                // Keep a transparent slot for the hover toolbar. Commit the
                // pixels, new size and new position together in one Win32 call.
                int barSlot = (int)Math.Ceiling(32f * _dpiScale);
                int toolbarH = showToolbar ? barSlot : 0;
                int wanted = Math.Max((int)Math.Round(56 * _dpiScale), (int)Math.Ceiling(padY * 2f + totalContentH));
                if (wanted >= _bodyHeight)
                {
                    _bodyHeight = wanted;
                    _shrinkTimer.Stop();
                }
                else if (!_shrinkTimer.Enabled || wanted != _shrinkTarget)
                {
                    _shrinkTarget = wanted;
                    _shrinkTimer.Stop();
                    _shrinkTimer.Start();
                }
                int cardH = _bodyHeight + toolbarH;
                int totalH = _bodyHeight + barSlot + shadow * 2;
                int dstX = _pendingPosition.HasValue ? _pendingPosition.Value.X : Left;
                int dstY = _pendingPosition.HasValue ? _pendingPosition.Value.Y : Top;
                _pendingPosition = null;
                if (_resizeEdge != 0)
                {
                    if (_anchorBottomY != int.MinValue) dstY = _anchorBottomY - totalH;
                    if (_resizeWasAutoCenter) dstX = _resizeStartCenterX - totalW / 2;
                    else if (_resizeEdge == -1) dstX = _resizeStartLeft + _resizeStartCardW + shadow * 2 - totalW;
                }

                if (!_dragging && _resizeEdge == 0)
                {
                    if (_cfg.overlayX == -1 && _cfg.overlayY == -1)
                    {
                        Screen scr = Screen.FromControl(this);
                        Rectangle wa = scr.WorkingArea;
                        dstX = wa.Left + (wa.Width - totalW) / 2;
                    }
                    if (_deferAnchorBottomUpdate)
                    {
                        _deferAnchorBottomUpdate = false;
                        _anchorBottomY = dstY + totalH;
                    }
                    else if (_anchorBottomY != int.MinValue)
                    {
                        int newTop = _anchorBottomY - totalH;
                        Rectangle vs = SystemInformation.VirtualScreen;
                        newTop = Math.Max(vs.Top, Math.Min(vs.Bottom - 40, newTop));
                        dstY = newTop;
                    }
                }
                float cardX = shadow;
                float cardY = shadow + barSlot - toolbarH;
                float radius = (float)Math.Round(16f * _dpiScale);
                float btnSz = (float)Math.Round(24f * _dpiScale);
                float btnGap = (float)Math.Round(4f * _dpiScale);

                _cardBoundsRect = new RectangleF(cardX, cardY, cardW, cardH);

                // Track compact icon-only top-right unlock button rect while locked
                float unlockSz = (float)Math.Round(24f * _dpiScale);
                _unlockCornerRect = new RectangleF(cardX + cardW - unlockSz - 10f * _dpiScale, cardY + 7f * _dpiScale, unlockSz, unlockSz);

                // Compute toolbar button layout
                _toolbarBtns.Clear();
                if (showToolbar)
                {
                    string[] ids = { "listen", "meeting", "font-dec", "font-inc", "mode", "translate", "center", "settings", "lock", "close" };
                    string[] tips = {
                        _paused ? "开始监听" : "暂停监听",
                        _meeting != null ? "查看会议纪要" : "打开会议纪要 · 保留字幕栏",
                        _cfg.fontSize <= 13 ? "已达最小字号 (13px)" : ("缩小字号 (" + _cfg.fontSize + "px)"),
                        _cfg.fontSize >= 42 ? "已达最大字号 (42px)" : ("增大字号 (" + _cfg.fontSize + "px)"),
                        "切换排版 · " + GetDisplayModeShortName(),
                        _cfg.translationEnabled ? "关闭 AI 翻译" : "开启 AI 翻译",
                        "水平居中",
                        "快捷设置（模型 / 思考 / 外观）",
                        "锁定悬浮窗（鼠标穿透）",
                        "关闭字幕栏 · 保留入会提醒"
                    };
                    float rightEdge = cardX + cardW - 12f * _dpiScale;
                    float by = cardY + 8f * _dpiScale;
                    for (int k = ids.Length - 1; k >= 0; k--)
                    {
                        float buttonWidth = ids[k] == "meeting" ? 66f * _dpiScale : btnSz;
                        float bx = rightEdge - buttonWidth;
                        bool isDisabled = (ids[k] == "font-dec" && _cfg.fontSize <= 13) || (ids[k] == "font-inc" && _cfg.fontSize >= 42);
                        _toolbarBtns.Add(new ToolbarBtn
                        {
                            id = ids[k],
                            tooltip = tips[k],
                            rect = new RectangleF(bx, by, buttonWidth, btnSz),
                            active = (ids[k] == "translate" && _cfg.translationEnabled) || (ids[k] == "settings" && popupOpen),
                            danger = ids[k] == "close",
                            disabled = isDisabled
                        });
                        rightEdge = bx - btnGap;
                    }
                }

                if (_surface == null || _surface.Width != totalW || _surface.Height != totalH)
                {
                    if (_surface != null) _surface.Dispose();
                    _surface = new Bitmap(totalW, totalH, PixelFormat.Format32bppPArgb);
                }
                Bitmap bmp = _surface;
                using (var g = Graphics.FromImage(bmp))
                {
                    g.SmoothingMode = SmoothingMode.AntiAlias;
                    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    g.TextRenderingHint = TextRenderingHint.AntiAlias;
                    g.Clear(Color.Transparent);

                    // Keep the soft shadow outside the panel. A zero-opacity body
                    // must publish zero alpha, including corners and margins.
                    for (int layer = 3; _cfg.opacity > 0 && layer >= 1; layer--)
                    {
                        float spread = layer * 2.4f * _dpiScale;
                        float dy = layer * 1.4f * _dpiScale;
                        int sa = (int)Math.Round((dark ? 18 : 14) / (float)layer * Math.Min(1, _cfg.opacity / 60f));
                        var sr = new RectangleF(cardX - spread * 0.5f, cardY + dy - spread * 0.25f, cardW + spread, cardH + spread * 0.85f);
                        using (GraphicsPath sp = CreateRoundedRect(sr, radius + spread * 0.3f))
                        using (var sb = new SolidBrush(Color.FromArgb(sa, 0, 0, 0)))
                        {
                            g.FillPath(sb, sp);
                        }
                    }

                    skin.Panel(g, _cardBoundsRect, _dpiScale, _cfg.opacity, cinema, true);
                    if (showToolbar && _cfg.opacity < 60)
                    {
                        // Only the controls need a backdrop over a busy video.
                        var rail = new RectangleF(cardX + 5 * _dpiScale, cardY + 3 * _dpiScale, cardW - 10 * _dpiScale, 34 * _dpiScale);
                        skin.Panel(g, rail, _dpiScale, 94, cinema);
                        if (_cfg.opacity == 0)
                        {
                            float center = cardY + toolbarH + _bodyHeight * 0.5f;
                            SubtitleText.Grip(g, skin, cardX, center, _dpiScale, 7);
                            SubtitleText.Grip(g, skin, cardX + cardW - 7 * _dpiScale, center, _dpiScale, 7);
                        }
                    }

                    // Edge resize guide indicator (Codex monochrome)
                    if (_resizeEdge != 0)
                    {
                        float exLine = _resizeEdge == -1 ? (cardX + 1.5f) : (cardX + cardW - 1.5f);
                        Color guideCol = Color.FromArgb(dark ? 190 : 150, skin.Ink);
                        using (var rPen = new Pen(guideCol, Math.Max(2f, 2f * _dpiScale)))
                        {
                            g.DrawLine(rPen, exLine, cardY + radius * 0.7f, exLine, cardY + cardH - radius * 0.7f);
                        }
                    }

                    // Magnetic center snap guide line while dragging (Codex monochrome)
                    if (_snapCenterGuide)
                    {
                        float midX = cardX + cardW * 0.5f;
                        Color snapCol = Color.FromArgb(dark ? 185 : 145, skin.Ink);
                        using (var snapPen = new Pen(snapCol, Math.Max(1.2f, 1.4f * _dpiScale)))
                        {
                            g.DrawLine(snapPen, midX, cardY, midX, cardY + 8f * _dpiScale);
                            g.DrawLine(snapPen, midX, cardY + cardH - 8f * _dpiScale, midX, cardY + cardH);
                        }
                    }

                    bool singleLine = blocks.Count == 1 && topLines == 1 &&
                        String.IsNullOrEmpty(blocks[0].bottomText) && String.IsNullOrEmpty(blocks[0].errorText);
                    // Unlocked hover toolbar
                    if (showToolbar)
                    {
                        string leftLabel = "";
                        if (_resizeEdge != 0)
                        {
                            leftLabel = "宽度 " + _cfg.overlayWidth + "px";
                        }
                        else if (!string.IsNullOrEmpty(_hoverBtnId))
                        {
                            for (int i = 0; i < _toolbarBtns.Count; i++)
                            {
                                if (_toolbarBtns[i].id == _hoverBtnId) { leftLabel = _toolbarBtns[i].tooltip; break; }
                            }
                        }
                        else if (_paused) leftLabel = "监听已暂停";
                        else if (_cfg.translationEnabled && !string.IsNullOrEmpty(_catalog.activeModelName))
                        {
                            string eff = !string.IsNullOrEmpty(_catalog.activeEffectiveEffort) ? (" · " + _catalog.activeEffectiveEffort) : "";
                            leftLabel = _catalog.activeModelName + eff;
                        }
                        else
                        {
                            leftLabel = _cfg.translationEnabled ? "听译助手" : "仅原文字幕";
                        }

                        // Scribe mark, recording state and active model
                        float brandSz = (float)Math.Round(20f * _dpiScale);
                        float bxBrand = cardX + 12f * _dpiScale;
                        float byBrand = cardY + 8f * _dpiScale + (btnSz - brandSz) * 0.5f;
                        UiDraw.DrawBrandIcon(g, bxBrand, byBrand, brandSz, dark, 0.96f);

                        float dotSz = 5.5f * _dpiScale;
                        float lx = bxBrand + brandSz + 7f * _dpiScale;
                        float ly = cardY + 8f * _dpiScale + (btnSz - dotSz) * 0.5f;
                        using (var db = new SolidBrush(_cfg.translationEnabled ? skin.Ink : skin.Track))
                        {
                            g.FillEllipse(db, lx, ly, dotSz, dotSz);
                        }
                        using (var lsf = new StringFormat(StringFormat.GenericTypographic) { Alignment = StringAlignment.Near, LineAlignment = StringAlignment.Center, Trimming = StringTrimming.EllipsisCharacter })
                        using (var lb = new SolidBrush(mutedFg))
                        {
                            float labelX = lx + dotSz + 6f * _dpiScale;
                            float toolsLeft = _toolbarBtns[_toolbarBtns.Count - 1].rect.Left;
                            float maxLabelW = Math.Max(0f, toolsLeft - labelX - 6f * _dpiScale);
                            g.DrawString(leftLabel, _fontBadge, lb, new RectangleF(labelX, cardY + 8f * _dpiScale, maxLabelW, btnSz), lsf);
                        }

                        // Icon buttons on top-right
                        for (int i = 0; i < _toolbarBtns.Count; i++)
                        {
                            ToolbarBtn b = _toolbarBtns[i];
                            bool isHov = !b.disabled && b.id == _hoverBtnId;
                            if (isHov || (b.id == "settings" && popupOpen))
                            {
                                Color pillBg = b.danger && isHov
                                    ? skin.Accent
                                    : Color.FromArgb(isHov ? 28 : 19, skin.Ink);
                                using (GraphicsPath bp = CreateRoundedRect(b.rect, 6f * _dpiScale))
                                using (var bb = new SolidBrush(pillBg))
                                {
                                    g.FillPath(bb, bp);
                                }
                            }
                            Color iconFg = b.disabled
                                ? Color.FromArgb(90, mutedFg)
                                : ((b.danger && isHov)
                                    ? skin.OnAccent
                                    : (isHov ? primaryFg : mutedFg));
                            DrawToolbarIcon(g, b.id, b.rect, iconFg, b.active);
                        }

                        // Subtle divider under toolbar
                        if (_cfg.opacity >= 60)
                        {
                            float tbSepY = cardY + toolbarH + 4f * _dpiScale;
                            using (var sp = new Pen(Color.FromArgb(dark ? 22 : 18, borderCol), 1f))
                                g.DrawLine(sp, cardX + 14f * _dpiScale, tbSepY, cardX + cardW - 14f * _dpiScale, tbSepY);
                        }
                    }
                    else if (_cfg.opacity > 0)
                    {
                        // Compact mark when the toolbar is hidden
                        float brandSz = (float)Math.Round(20f * _dpiScale);
                        float brandOp = _cfg.clickThrough ? (_lockedCardHover ? 0.80f : 0.58f) : 0.78f;
                        float brandY = singleLine ? (_bodyHeight - brandSz) * 0.5f : 9f * _dpiScale;
                        UiDraw.DrawBrandIcon(g, cardX + 11f * _dpiScale, cardY + brandY, brandSz, dark, brandOp);
                    }

                    // Subtitle text blocks
                    // Centre in the actual body, including the minimum height
                    // and the extra space retained while shrinking. A hover
                    // toolbar occupies its own slot and never shifts the text.
                    float curY = cardY + toolbarH + (_bodyHeight - totalContentH) * 0.5f;
                    using (var priBrush = new SolidBrush(captionInk))
                    using (var secBrush = new SolidBrush(secondaryInk))
                    using (var liveDotBrush = new SolidBrush(skin.Ink))
                    using (var shadowBrush = new SolidBrush(Color.FromArgb(cinema ? 185 : (dark ? 130 : 22), 0, 0, 0)))
                    {
                        for (int i = 0; i < blocks.Count; i++)
                        {
                            if (i > 0)
                            {
                                float divY = curY + itemGap * 0.48f;
                                if (_cfg.opacity > 0)
                                {
                                    int alpha = (int)((dark ? 24 : 18) * Math.Min(1f, _cfg.opacity / 60f));
                                    using (var divPen = new Pen(Color.FromArgb(alpha, borderCol), 1f))
                                        g.DrawLine(divPen, cardX + padX + innerW * 0.22f, divY, cardX + padX + innerW * 0.78f, divY);
                                }
                                curY += itemGap;
                            }

                            BlockLayout bl = blocks[i];
                            Font topFont = bl.topIsPrimary ? _fontPrimary : _fontSecondary;
                            Brush topBrush = bl.isMutedPlaceholder ? secBrush : priBrush;

                            if (!string.IsNullOrEmpty(bl.topText))
                            {
                                if (_cfg.opacity > 0 && bl.isLive && !bl.isMutedPlaceholder && (i > 0 || showToolbar))
                                {
                                    float liveDotSz = Math.Max(4f, 4.5f * _dpiScale);
                                    float liveDotX = cardX + 12f * _dpiScale;
                                    float liveDotY = curY + Math.Max(4f, (topFont.Height - liveDotSz) * 0.5f);
                                    g.FillEllipse(liveDotBrush, liveDotX, liveDotY, liveDotSz, liveDotSz);
                                }
                                float sOff = Math.Max(1f, 1.2f * _dpiScale);
                                var topRect = new RectangleF(cardX + padX, curY, innerW, bl.topHeight);
                                if (dark && strokePx == 0 && _cfg.opacity > 0 && !singleLine)
                                    g.DrawString(bl.topText, topFont, shadowBrush, new RectangleF(topRect.X, topRect.Y + sOff, innerW, bl.topHeight), sf);
                                SubtitleText.Draw(g, bl.topText, topFont, topBrush, topRect, sf, _cfg.outlineColor, strokePx, singleLine);
                                curY += bl.topHeight;
                            }

                            if (!string.IsNullOrEmpty(bl.bottomText))
                            {
                                curY += subGap;
                                var botRect = new RectangleF(cardX + padX, curY, innerW, bl.bottomHeight);
                                if (dark && strokePx == 0 && _cfg.opacity > 0)
                                    g.DrawString(bl.bottomText, _fontSecondary, shadowBrush, new RectangleF(botRect.X, botRect.Y + _dpiScale, innerW, bl.bottomHeight), sf);
                                SubtitleText.Draw(g, bl.bottomText, _fontSecondary, secBrush, botRect, sf, _cfg.outlineColor, strokePx);
                                curY += bl.bottomHeight;
                            }

                            if (!string.IsNullOrEmpty(bl.errorText))
                            {
                                curY += 2f * _dpiScale;
                                var errRect = new RectangleF(cardX + padX, curY, innerW, bl.errorHeight);
                                SubtitleText.Draw(g, bl.errorText, _fontBadge, priBrush, errRect, sf, _cfg.outlineColor, strokePx);
                                curY += bl.errorHeight;
                            }
                        }
                    }

                    CommitBitmapToLayeredWindow(bmp, dstX, dstY);
                }
            }
            if (_cfg.clickThrough)
            {
                SyncUnlockPill(force);
            }
        }

        private void CommitBitmapToLayeredWindow(Bitmap bmp, int dstX, int dstY)
        {
            if (!UiDraw.Publish(Handle, bmp, dstX, dstY)) _lastRenderSig = null;
            else if (Left != dstX || Top != dstY || Width != bmp.Width || Height != bmp.Height) UpdateBounds();
        }
    }

    internal static class Program
    {
        private static List<RenderItem> Rows(Dictionary<string, object> msg, string key)
        {
            var list = new List<RenderItem>();
            object rows;
            if (!msg.TryGetValue(key, out rows) || !(rows is IEnumerable)) return list;
            foreach (var item in (IEnumerable)rows)
            {
                var data = item as Dictionary<string, object>;
                if (data == null) continue;
                var row = new RenderItem();
                object v;
                if (data.TryGetValue("speaker", out v)) row.speaker = v as string;
                if (data.TryGetValue("sourceText", out v)) row.sourceText = v as string;
                if (data.TryGetValue("translatedText", out v)) row.translatedText = v as string;
                if (data.TryGetValue("error", out v)) row.error = v as string;
                if (data.TryGetValue("pending", out v)) row.pending = Object.Equals(v, true);
                if (data.TryGetValue("isLive", out v)) row.isLive = Object.Equals(v, true);
                list.Add(row);
            }
            return list;
        }

        [STAThread]
        private static void Main(string[] args)
        {
            if (args.Length == 2 && args[0] == "--capture-app")
            {
                ProcessAudio.Run(args[1]);
                return;
            }
            Win32.EnableDpiAwareness();

            IpcOut.Init();

            int parentPid = -1;
            bool noBridge = false;
            bool meetingOnly = Array.IndexOf(args, "--meeting-only") >= 0;
            bool waitForConfig = Array.IndexOf(args, "--defer-show") >= 0;
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "--parent-pid" && i + 1 < args.Length)
                {
                    int.TryParse(args[i + 1], out parentPid);
                    i++;
                }
                else if (args[i] == "--no-bridge")
                {
                    noBridge = true;
                }
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            if (Array.IndexOf(args, "--watch-meetings") >= 0)
            {
                MeetingWatch.Run();
                return;
            }

            var bridge = new LiveCaptionsBridge();
            CaptionOverlayForm form = null;
            form = new CaptionOverlayForm(
                delegate
                {
                    IpcOut.SendSimple("request_stop");
                },
                delegate
                {
                    IpcOut.SendSimple("request_refresh_models");
                }
            );
            var formReady = new ManualResetEventSlim(false);

            form.FormClosed += delegate
            {
                formReady.Set();
                Application.ExitThread();
            };

            Application.ApplicationExit += delegate
            {
                formReady.Set();
                bridge.StopAndCleanup();
            };

            if (parentPid > 0)
            {
                var watchdog = new Thread(delegate()
                {
                    while (true)
                    {
                        Thread.Sleep(2000);
                        try
                        {
                            using (Process p = Process.GetProcessById(parentPid))
                            {
                                if (p == null || p.HasExited) break;
                            }
                        }
                        catch
                        {
                            break;
                        }
                    }
                    bridge.StopAndCleanup();
                    ThreadPool.QueueUserWorkItem(delegate
                    {
                        Thread.Sleep(500);
                        Environment.Exit(0);
                    });
                    try
                    {
                        if (form.IsHandleCreated && !form.IsDisposed)
                        {
                            form.BeginInvoke((MethodInvoker)delegate { Application.Exit(); });
                        }
                        else
                        {
                            Environment.Exit(0);
                        }
                    }
                    catch { Environment.Exit(0); }
                });
                watchdog.IsBackground = true;
                watchdog.Start();
            }

            // Stdin JSON-lines command reader (raw UTF-8 pipe stream, safe under /target:winexe)
            var stdinThread = new Thread(delegate()
            {
                bool inMeeting = meetingOnly;
                bool capturing = false;
                bool awaitingMeeting = meetingOnly;
                bool hideSystem = true;
                var ser = new JavaScriptSerializer();
                ser.MaxJsonLength = 4 * 1024 * 1024;
                formReady.Wait(5000);
                try
                {
                    using (var reader = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false)))
                    {
                        string line;
                        while ((line = reader.ReadLine()) != null)
                        {
                            line = line.Trim();
                            if (line.Length == 0) continue;
                            Dictionary<string, object> msg = null;
                            try { msg = ser.Deserialize<Dictionary<string, object>>(line); } catch { continue; }
                            if (msg == null) continue;

                            object typeObj;
                            string type = msg.TryGetValue("type", out typeObj) && typeObj is string ? (string)typeObj : "";

                            if (type == "config")
                            {
                                object sObj;
                                var sDict = msg.TryGetValue("settings", out sObj) ? sObj as Dictionary<string, object> : null;
                                if (sDict != null)
                                {
                                    var cfg = new OverlayConfig();
                                    cfg.ApplyDict(sDict);
                                    hideSystem = cfg.hideSystemCaptions;
                                    bridge.SetHideSystemWindow(inMeeting || hideSystem);
                                    if (form.IsHandleCreated && !form.IsDisposed)
                                    {
                                        form.BeginInvoke((MethodInvoker)delegate {
                                            form.UpdateConfig(cfg);
                                        });
                                    }
                                }
                            }
                            else if (type == "catalog")
                            {
                                var cat = new CatalogState();
                                cat.ApplyDict(msg);
                                if (form.IsHandleCreated && !form.IsDisposed)
                                {
                                    form.BeginInvoke((MethodInvoker)delegate { form.UpdateCatalog(cat); });
                                }
                            }
                            else if (type == "render")
                            {
                                var list = Rows(msg, "items");
                                var captions = Rows(msg, "captionItems");
                                object statusObj;
                                string hint = msg.TryGetValue("statusHint", out statusObj) && statusObj is string ? (string)statusObj : null;
                                object recordingObj;
                                bool recording = msg.TryGetValue("recording", out recordingObj) && recordingObj is bool && (bool)recordingObj;
                                if (awaitingMeeting && !recording) continue;
                                awaitingMeeting = false;
                                object field;
                                bool show = msg.TryGetValue("captionsVisible", out field) ? Object.Equals(field, true) : !recording;
                                bool capture = !noBridge && (!msg.TryGetValue("systemAudio", out field) || Object.Equals(field, true));
                                string captionHint = msg.TryGetValue("captionHint", out field) ? field as string : hint;
                                bool paused = msg.TryGetValue("captionPaused", out field) && Object.Equals(field, true);
                                bool notesPaused = msg.TryGetValue("meetingPaused", out field) && Object.Equals(field, true);
                                bool collapsed = msg.TryGetValue("collapsed", out field) && Object.Equals(field, true);
                                string meetingId = msg.TryGetValue("meetingId", out field) ? field as string : null;
                                inMeeting = recording && !notesPaused;
                                if (capture != capturing)
                                {
                                    if (capture)
                                    {
                                        bridge = new LiveCaptionsBridge();
                                        bridge.SetHideSystemWindow(inMeeting || hideSystem);
                                        bridge.Start();
                                    }
                                    else bridge.StopAndCleanup();
                                    capturing = capture;
                                }
                                if (capturing) bridge.SetHideSystemWindow(inMeeting || hideSystem);
                                string title = msg.TryGetValue("title", out field) ? field as string : null;
                                string badge = msg.TryGetValue("badge", out field) ? field as string : null;
                                long startedAt;
                                long.TryParse(msg.TryGetValue("startedAt", out field) ? Convert.ToString(field) : "", out startedAt);
                                if (form.IsHandleCreated && !form.IsDisposed)
                                {
                                    form.BeginInvoke((MethodInvoker)delegate {
                                        form.SetListening(paused, notesPaused, collapsed, meetingId);
                                        form.UpdateContent(list, hint, recording, title, badge, startedAt, show, captions, captionHint);
                                    });
                                }
                            }
                            else if (type == "note_result")
                            {
                                string id = msg["id"] as string, error = msg["error"] as string;
                                form.BeginInvoke((MethodInvoker)delegate { form.NoteResult(id, error); });
                            }
                            else if (type == "action")
                            {
                                object actObj;
                                string act = msg.TryGetValue("action", out actObj) && actObj is string ? (string)actObj : "";
                                if (act == "quit")
                                {
                                    bridge.StopAndCleanup();
                                    if (form.IsHandleCreated && !form.IsDisposed)
                                    {
                                        form.BeginInvoke((MethodInvoker)delegate { Application.Exit(); });
                                    }
                                    return;
                                }
                                else if (act == "center-overlay")
                                {
                                    if (form.IsHandleCreated && !form.IsDisposed)
                                    {
                                        form.BeginInvoke((MethodInvoker)delegate { form.CenterBottomPosition(); });
                                    }
                                }
                                else if (act == "reveal-system-captions")
                                {
                                    bridge.RevealTemporarily();
                                }
                                else if (act == "hide-system-captions")
                                {
                                    bridge.SetHideSystemWindow(true);
                                }
                            }
                        }
                    }
                }
                catch { }

                bridge.StopAndCleanup();
                ThreadPool.QueueUserWorkItem(delegate
                {
                    Thread.Sleep(500);
                    Environment.Exit(0);
                });
                try
                {
                    if (form.IsHandleCreated && !form.IsDisposed)
                    {
                        form.BeginInvoke((MethodInvoker)delegate { Application.Exit(); });
                    }
                    else
                    {
                        Environment.Exit(0);
                    }
                }
                catch { Environment.Exit(0); }
            });
            stdinThread.IsBackground = true;
            stdinThread.Start();

            form.SetPresentation(true);
            var hiddenHandle = form.Handle;
            form.BeginInvoke((MethodInvoker)delegate
            {
                if (!meetingOnly && !waitForConfig) form.SetPresentation(false);
                formReady.Set();
                var ready = new Dictionary<string, object>();
                ready["type"] = "ready";
                ready["pid"] = Process.GetCurrentProcess().Id;
                IpcOut.Send(ready);
            });

            try { Application.Run(); }
            finally { form.Dispose(); }
        }
    }
}
