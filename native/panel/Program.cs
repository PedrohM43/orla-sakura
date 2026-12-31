using System.Buffers.Binary;
using System.Text.Json;
using Microsoft.Win32;

namespace Orla.Painel;

// The helper is a native messaging endpoint for the signed identity in
// extensions/identity.json. It never accepts arbitrary executable paths,
// window handles from web pages, or browser operations from a network socket.
internal static class Program {
    internal const string Origin = "chrome-extension://fnhkbhnpccokhpiiemdoolfeiamefcbh/";
#if ORLA_SPACES
    const string HostName = "org.orla.painel.espacos090";
#elif ORLA_PREVIEW
    const string HostName = "org.orla.painel.previa";
#else
    const string HostName = "org.orla.painel";
#endif
    const string RegistryPath = @"SOFTWARE\Chromium\NativeMessagingHosts\"+HostName;

    static int Register(bool on) {
        var dir = AppContext.BaseDirectory;
        var file = Path.GetFullPath(Path.Combine(dir, HostName+".json"));
        if (!File.Exists(file) || !File.Exists(Path.Combine(dir, "Orla.Painel.exe"))) return 2;
        using var data = JsonDocument.Parse(File.ReadAllBytes(file));
        var doc = data.RootElement;
        var allowed = doc.GetProperty("allowed_origins");
        if (allowed.GetArrayLength() != 1 || allowed[0].GetString() != Origin ||
            doc.GetProperty("name").GetString() != HostName ||
            doc.GetProperty("type").GetString() != "stdio" ||
            doc.GetProperty("path").GetString() != "Orla.Painel.exe") return 2;
        using var user = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, RegistryView.Registry64);
        using var registration = on ? user.CreateSubKey(RegistryPath) : user.OpenSubKey(RegistryPath, true);
        if (registration == null) return on ? 3 : 0;
        var prior = registration.GetValue(null, null, RegistryValueOptions.DoNotExpandEnvironmentNames);
        if (prior != null && !String.Equals(prior as string, file, StringComparison.OrdinalIgnoreCase)) return 4;
        if (on) registration.SetValue("", file, RegistryValueKind.String);
        else if (prior != null) {
            registration.DeleteValue("", false);
            if (registration.ValueCount == 0 && registration.SubKeyCount == 0) {
                registration.Close();
                user.DeleteSubKey(RegistryPath, false);
            }
        }
        return 0;
    }

    [STAThread]
    static int Main(string[] args) {
        try {
            if (args.Length == 1 && args[0] is "--register" or "--unregister")
                return Register(args[0] == "--register");
            if (args.Length is < 1 or > 2 || args[0] != Origin) return 5;
            long parent = 0;
            if (args.Length == 2 && (!args[1].StartsWith("--parent-window=", StringComparison.Ordinal) ||
                    !long.TryParse(args[1]["--parent-window=".Length..], out parent))) return 5;
            ApplicationConfiguration.Initialize();
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
            using var ui = new WindowsFormsSynchronizationContext();
            SynchronizationContext.SetSynchronizationContext(ui);
            using var protocol = new Protocol();
            using var panel = new PanelHost(protocol.Write, (nint)parent);
            Application.ThreadException += (_, _) => Application.ExitThread();
            // Do not construct or show a top-level form. The STA dispatches
            // WebView2 callbacks and the existing browser owns the child.
            _ = Task.Run(() => protocol.Read(ui, panel));
            Application.Run();
            return 0;
        } catch {
            // Never echo application URLs or private activity to a console.
            return 6;
        }
    }
}

internal sealed class Protocol : IDisposable {
    readonly Stream input = Console.OpenStandardInput();
    readonly Stream output = Console.OpenStandardOutput();
    readonly object gate = new();
    public void Write(object obj) {
        try {
            lock (gate) {
                byte[] bytes = JsonSerializer.SerializeToUtf8Bytes(obj);
                Span<byte> header = stackalloc byte[4];
                BinaryPrimitives.WriteInt32LittleEndian(header, bytes.Length);
                output.Write(header);
                output.Write(bytes);
                output.Flush();
            }
        } catch { Application.ExitThread(); }
    }
    public void Read(SynchronizationContext ui, PanelHost host) {
        var header = new byte[4];
        try {
            while (true) {
                input.ReadExactly(header, 0, 4);
                var n = BinaryPrimitives.ReadInt32LittleEndian(header);
                if (n is <= 0 or > 65536) break;
                var data = new byte[n];
                input.ReadExactly(data, 0, n);
                using var json = JsonDocument.Parse(data, new JsonDocumentOptions { MaxDepth = 6 });
                var cmd = json.RootElement.Clone();
                ui.Post(_ => host.Receive(cmd), null);
            }
        } catch (Exception e) when (e is IOException or JsonException or ObjectDisposedException) {
        } finally {
            try { ui.Post(_ => Application.ExitThread(), null); } catch { }
        }
    }
    public void Dispose() {
        output.Dispose();
        input.Dispose();
    }
}
