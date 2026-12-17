using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;

namespace DshCaptions
{
    // One worker per selected app. stdout is exclusively 16 kHz mono PCM16.
    // There is deliberately no default-device fallback on any error path.
    public static class ProcessAudio
    {
        [StructLayout(LayoutKind.Sequential, Pack = 2)]
        private struct Format
        {
            public ushort tag, channels;
            public uint rate, bytes;
            public ushort align, bits, extra;
        }

        // VT_BLOB containing AUDIOCLIENT_ACTIVATION_PARAMS (x64).
        [StructLayout(LayoutKind.Explicit, Size = 24)]
        private struct Variant
        {
            [FieldOffset(0)] public ushort type;
            [FieldOffset(8)] public int size;
            [FieldOffset(16)] public IntPtr data;
        }

        [ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioClient
        {
            void Initialize(int mode, uint flags, long duration, long period, ref Format format, IntPtr session);
            void GetBufferSize(out uint frames);
            void GetStreamLatency(out long latency);
            void GetCurrentPadding(out uint frames);
            void IsFormatSupported(int mode, IntPtr format, IntPtr closest);
            void GetMixFormat(out IntPtr format);
            void GetDevicePeriod(out long normal, out long minimum);
            void Start();
            void Stop();
            void Reset();
            void SetEventHandle(IntPtr handle);
            void GetService(ref Guid id, [MarshalAs(UnmanagedType.IUnknown)] out object service);
        }

        [ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface ICapture
        {
            void GetBuffer(out IntPtr data, out uint frames, out uint flags, IntPtr deviceTime, IntPtr clock);
            void ReleaseBuffer(uint frames);
            void GetNextPacketSize(out uint frames);
        }

        [ComImport, Guid("72A22D78-CDE4-431D-B8CC-843A71199B6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        public interface IOperation
        {
            void GetActivateResult(out int result, [MarshalAs(UnmanagedType.IUnknown)] out object client);
        }

        [ComVisible(true), Guid("41D949AB-9862-444A-80F6-C261334DA5EB"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        public interface ICompletion { void ActivateCompleted(IOperation operation); }

        [ComVisible(true), Guid("94EA2B94-E9CC-49E0-C0FF-EE64CA8F5B90"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        public interface IAgileObject { }

        [ComVisible(true), ClassInterface(ClassInterfaceType.None)]
        public sealed class Completion : ICompletion, IAgileObject
        {
            public readonly ManualResetEventSlim done = new ManualResetEventSlim();
            public int result;
            public object audio;
            public void ActivateCompleted(IOperation operation)
            {
                try { operation.GetActivateResult(out result, out audio); }
                catch (Exception e) { result = e.HResult; }
                finally { done.Set(); }
            }
        }

        [DllImport("Mmdevapi.dll", ExactSpelling = true, CharSet = CharSet.Unicode, PreserveSig = false)]
        private static extern void ActivateAudioInterfaceAsync(string device, ref Guid id, ref Variant args,
            ICompletion handler, out IOperation operation);

        private static IAudioClient Open(int pid)
        {
            var v = new Variant { type = 65, size = 12, data = Marshal.AllocCoTaskMem(12) };
            try
            {
                Marshal.Copy(new int[] { 1, pid, 0 }, 0, v.data, 3); // PROCESS_LOOPBACK, INCLUDE_TARGET_PROCESS_TREE
                Guid id = typeof(IAudioClient).GUID;
                var handler = new Completion();
                IOperation op;
                ActivateAudioInterfaceAsync(@"VAD\Process_Loopback", ref id, ref v, handler, out op);
                if (!handler.done.Wait(8000)) throw new TimeoutException();
                Marshal.ThrowExceptionForHR(handler.result);
                GC.KeepAlive(op);
                return (IAudioClient)handler.audio;
            }
            finally { Marshal.FreeCoTaskMem(v.data); }
        }

        private static readonly ManualResetEvent Quit = new ManualResetEvent(false);

        [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
        private class AudioDevices { }
        [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IDevices { void EnumAudioEndpoints(int flow, int flags, out IEndpoints devices); }
        [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IEndpoints { void GetCount(out int count); void Item(int i, out IEndpoint device); }
        [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IEndpoint
        {
            void Activate(ref Guid id, int context, IntPtr args, [MarshalAs(UnmanagedType.IUnknown)] out object result);
        }
        [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IManager
        {
            void GetAudioSessionControl(); void GetSimpleAudioVolume(); void GetSessionEnumerator(out ISessions sessions);
        }
        [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface ISessions { void GetCount(out int count); void GetSession(int i, out ISession session); }
        [ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface ISession
        {
            void GetState(out int state);
            void GetDisplayName(); void SetDisplayName(); void GetIconPath(); void SetIconPath();
            void GetGroupingParam(); void SetGroupingParam(); void Register(); void Unregister();
            void GetSessionIdentifier(); void GetSessionInstanceIdentifier(); void GetProcessId(out int pid);
        }

        private static void Release(object obj)
        {
            if (obj != null && Marshal.IsComObject(obj)) Marshal.ReleaseComObject(obj);
        }

        // Some audio renderers run in a separate job. Prefer the actual active
        // output PID when it belongs to the chosen executable. Never attach to
        // a session just because it uses the same endpoint.
        private static int Renderer(string name, int current)
        {
            var devices = (IDevices)new AudioDevices();
            IEndpoints outputs = null;
            int candidate = 0;
            try
            {
                devices.EnumAudioEndpoints(0, 1, out outputs);
                int count;
                outputs.GetCount(out count);
                for (int i = 0; i < count; i++)
                {
                    IEndpoint device = null;
                    object manager = null;
                    ISessions sessions = null;
                    try
                    {
                        outputs.Item(i, out device);
                        Guid id = typeof(IManager).GUID;
                        device.Activate(ref id, 23, IntPtr.Zero, out manager);
                        ((IManager)manager).GetSessionEnumerator(out sessions);
                        int n;
                        sessions.GetCount(out n);
                        for (int j = 0; j < n; j++)
                        {
                            ISession session = null;
                            try
                            {
                                sessions.GetSession(j, out session);
                                int state, pid;
                                session.GetState(out state);
                                if (state != 1) continue;
                                session.GetProcessId(out pid);
                                if (pid <= 0) continue;
                                if (pid == current) return current;
                                using (var p = Process.GetProcessById(pid))
                                    if (p.ProcessName.Equals(name, StringComparison.OrdinalIgnoreCase)) candidate = pid;
                            }
                            catch (COMException) { }
                            catch (ArgumentException) { }
                            finally { Release(session); }
                        }
                    }
                    catch (COMException) { }
                    finally { Release(sessions); Release(manager); Release(device); }
                }
            }
            catch (COMException) { }
            finally { Release(outputs); Release(devices); }
            return candidate;
        }

        // Chromium and WeMeet render through children. Prefer the window owner,
        // not a random renderer, and the oldest process when minimized to tray.
        private static Process FindRoot(string name)
        {
            int renderer = Renderer(name, 0);
            Process best = null;
            long rank = Int64.MinValue;
            foreach (var p in Process.GetProcessesByName(name))
            {
                try
                {
                    long score = p.Id == renderer ? Int64.MaxValue : (p.MainWindowHandle == IntPtr.Zero ? 0 : 1L << 62) - p.StartTime.Ticks;
                    if (!p.HasExited && score > rank)
                    {
                        if (best != null) best.Dispose();
                        best = p;
                        rank = score;
                        continue;
                    }
                }
                catch { }
                p.Dispose();
            }
            return best;
        }

        private static void Capture(Process app, Stream output)
        {
            var client = Open(app.Id);
            if (app.HasExited) return;
            var format = new Format { tag = 1, channels = 1, rate = 16000, bytes = 32000, align = 2, bits = 16 };
            client.Initialize(0, 0x80020000, 2000000, 0, ref format, IntPtr.Zero);
            Guid id = typeof(ICapture).GUID;
            object value;
            client.GetService(ref id, out value);
            var capture = (ICapture)value;
            var bytes = new byte[32000];
            client.Start();
            try
            {
                Console.Error.WriteLine("ready");
                var timer = Stopwatch.StartNew();
                var gap = new Stopwatch();
                var drain = new byte[12800]; // 400 ms at 16 kHz, including a partial block
                while (!Quit.WaitOne(15) && !app.HasExited)
                {
                    if (timer.ElapsedMilliseconds >= 1400)
                    {
                        timer.Restart();
                        int pid = Renderer(app.ProcessName, app.Id);
                        if (pid > 0 && pid != app.Id) return;
                    }
                    uint frames, flags;
                    capture.GetNextPacketSize(out frames);
                    // Some renderers stop producing packets as soon as playback
                    // pauses. Give the offline decoder one end-of-speech boundary
                    // without streaming synthetic silence throughout the pause.
                    if (frames == 0 && gap.IsRunning && gap.ElapsedMilliseconds >= 350)
                    {
                        output.Write(drain, 0, drain.Length);
                        gap.Reset();
                    }
                    while (frames > 0 && !Quit.WaitOne(0))
                    {
                        IntPtr data;
                        capture.GetBuffer(out data, out frames, out flags, IntPtr.Zero, IntPtr.Zero);
                        int n = checked((int)frames * 2);
                        try
                        {
                            if (n > bytes.Length) bytes = new byte[n];
                            if ((flags & 2) != 0 || data == IntPtr.Zero) Array.Clear(bytes, 0, n);
                            else Marshal.Copy(data, bytes, 0, n);
                        }
                        finally { capture.ReleaseBuffer(frames); }
                        if (n != 0)
                        {
                            output.Write(bytes, 0, n);
                            gap.Restart();
                        }
                        capture.GetNextPacketSize(out frames);
                    }
                }
            }
            finally
            {
                client.Stop();
                Marshal.ReleaseComObject(capture);
                Marshal.ReleaseComObject(client);
            }
        }

        public static void Run(string name)
        {
            if (name == "system" || !Regex.IsMatch(name, @"^[a-z0-9][a-z0-9_.-]{0,62}$")) return;
            var worker = new Thread(delegate()
            {
                try
                {
                    using (var output = Console.OpenStandardOutput())
                    {
                        while (!Quit.WaitOne(0))
                        {
                            Console.Error.WriteLine("waiting");
                            Process app = null;
                            while (app == null && !Quit.WaitOne(0))
                            {
                                app = FindRoot(name);
                                if (app == null) Quit.WaitOne(1000);
                            }
                            if (app == null) break;
                            using (app) Capture(app, output);
                            // Separate utterances across app restarts.
                            if (!Quit.WaitOne(0)) output.Write(new byte[19200], 0, 19200);
                        }
                    }
                }
                catch (Exception e) { Console.Error.WriteLine("unavailable " + e.HResult.ToString("X8")); }
            });
            worker.SetApartmentState(ApartmentState.MTA);
            worker.IsBackground = true;
            var reader = new Thread(delegate() {
                try { Console.OpenStandardInput().ReadByte(); } catch { }
                Quit.Set();
            });
            reader.IsBackground = true;
            reader.Start();
            worker.Start();
            while (!worker.Join(100)) if (Quit.WaitOne(0)) { worker.Join(300); break; }
        }
    }
}
