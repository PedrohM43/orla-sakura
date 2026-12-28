using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;

namespace Orla.Painel;

internal readonly record struct Layout(int Width, int Height, int X, int Y, int W, int H, bool Right, bool Pair, int SideWidth) {
    public static Layout Parse(JsonElement e) {
        static int N(JsonElement o, string key) => o.GetProperty(key).GetInt32();
        var layout = new Layout(N(e,"vw"), N(e,"vh"), N(e,"x"), N(e,"y"),
            N(e,"w"), N(e,"h"), e.GetProperty("right").GetBoolean(),
            e.GetProperty("pair").GetBoolean(), N(e,"outside"));
        if (layout.Width is < 100 or > 32768 || layout.Height is < 100 or > 32768 ||
            layout.W is < 100 or > 5000 || layout.H is < 60 or > 32768 ||
            layout.X < 0 || layout.X > layout.Width - layout.W + 4 ||
            layout.Y < 20 || layout.Y > layout.Height - layout.H + 4 ||
            layout.SideWidth is < 0 or > 5000)
            throw new ArgumentException("layout");
        return layout;
    }
}

// A WS_CHILD owned by this thread, clipped by Orla's browser. It can
// neither appear in the taskbar nor outlive its parent. Only the browser
// process that opened the native messaging pipe can be the parent.
internal sealed class BrowserChild : NativeWindow, IDisposable {
    [StructLayout(LayoutKind.Sequential)]
    struct Box {
        public int Left, Top, Right, Bottom;
        public readonly int Width => Right - Left;
        public readonly int Height => Bottom - Top;
    }
    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
    struct Entry {
        public uint Size, Usage, Id;
        public nuint Heap;
        public uint Module, Threads, ParentId;
        public int Priority;
        public uint Flags;
        [MarshalAs(UnmanagedType.ByValTStr,SizeConst=260)] public string Name;
    }

    delegate bool Visit(nint hwnd, nint data);
    [DllImport("kernel32.dll")] static extern nint CreateToolhelp32Snapshot(uint flags, uint id);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool Process32FirstW(nint h, ref Entry e);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool Process32NextW(nint h, ref Entry e);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(nint handle);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(nint hwnd, out uint pid);
    [DllImport("user32.dll")] static extern nint GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool IsWindow(nint hwnd);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(nint hwnd);
    [DllImport("user32.dll")] static extern bool IsIconic(nint hwnd);
    [DllImport("user32.dll")] static extern bool GetClientRect(nint hwnd, out Box box);
    [DllImport("user32.dll")] static extern bool GetWindowRect(nint hwnd, out Box box);
    [DllImport("user32.dll")] static extern bool ScreenToClient(nint hwnd, ref Point pt);
    [DllImport("user32.dll")] static extern bool EnumWindows(Visit visit, nint data);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(nint parent, Visit visit, nint data);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(nint hwnd, StringBuilder dest, int size);
    [DllImport("user32.dll")] static extern bool SetWindowPos(nint hwnd, nint after, int x, int y, int w, int h, uint flags);
    [DllImport("user32.dll")] static extern bool ShowWindow(nint hwnd, int show);
    [DllImport("user32.dll")] static extern nint GetAncestor(nint hwnd, uint flags);

    static string WindowClass(nint h) {
        var b = new StringBuilder(128);
        return GetClassName(h, b, b.Capacity) == 0 ? "" : b.ToString();
    }
    static uint ParentOf(uint id) {
        var snapshot=CreateToolhelp32Snapshot(2,0);
        if (snapshot == -1) return 0;
        try {
            var entry = new Entry { Size=(uint)Marshal.SizeOf<Entry>(), Name="" };
            if (Process32FirstW(snapshot, ref entry)) do {
                if (entry.Id == id) return entry.ParentId;
            } while (Process32NextW(snapshot, ref entry));
            return 0;
        } finally { CloseHandle(snapshot); }
    }
    static uint CallingBrowser() {
        uint pid=(uint)Environment.ProcessId;
        // Chrome versions may launch the host directly or through cmd.exe.
        for (int i=0; i<3; i++) {
            pid=ParentOf(pid);
            if (pid==0) break;
            using var process=Process.GetProcessById((int)pid);
            var exe=process.MainModule?.FileName;
            if (String.Equals(exe,Path.GetFullPath(Path.Combine(AppContext.BaseDirectory,"..","runtime","chrome.exe")),
                StringComparison.OrdinalIgnoreCase)) return pid;
            if (!String.Equals(Path.GetFileName(exe),"cmd.exe",StringComparison.OrdinalIgnoreCase)) break;
        }
        throw new InvalidOperationException("browser");
    }
    readonly nint parent;
    readonly uint ownerPid;
    bool IsOwner(nint h) => h != 0 && GetWindowThreadProcessId(h, out var pid) != 0 && pid==ownerPid
        && WindowClass(h)=="Chrome_WidgetWin_1" && GetAncestor(h,2)==h;
    public bool Alive => Handle != 0 && IsWindow(Handle) && IsOwner(parent);
    public bool Minimized => IsIconic(parent) || !IsWindowVisible(parent);
    public BrowserChild(nint hint) {
        ownerPid=CallingBrowser();
        nint active=hint!=0 ? GetAncestor(hint,2) : GetForegroundWindow();
        if(!IsOwner(active)) {
            var candidates = new List<nint>();
            EnumWindows((h,_) => {
                if (IsOwner(h) && IsWindowVisible(h) && !IsIconic(h)) candidates.Add(h);
                return true;
            },0);
            if(candidates.Count!=1) throw new InvalidOperationException("focus");
            active=candidates[0];
        }
        parent=active;
        CreateHandle(new CreateParams {
            Caption="Orla · Painel", Parent=parent, X=0,Y=0,Width=1,Height=1,
            Style=0x40000000|0x02000000|0x04000000, // CHILD, CLIPCHILDREN, CLIPSIBLINGS
            ExStyle=0x00010000 // CONTROLPARENT
        });
    }
    public Rectangle Locate(Layout spec) {
        if(!Alive || !GetClientRect(parent,out var client))return Rectangle.Empty;
        // The tabs and navigation controls occupy the top of the client.
        // Browser zoom is already accounted for in the physical-pixel box.
        int deltaX=Math.Max(0, client.Width-spec.Width);
        int left=spec.Pair ? (spec.Right?deltaX:0) : (deltaX<38?deltaX/2:deltaX);
        int viewportTop=Math.Max(0,client.Height-spec.Height);
        int top=viewportTop;
        int score=int.MaxValue;
        EnumChildWindows(parent,(h,_) => {
            if(h==Handle || !IsWindowVisible(h) || WindowClass(h)!="Chrome_RenderWidgetHostHWND" ||
               GetWindowThreadProcessId(h,out var pid)==0 || pid!=ownerPid ||
               !GetWindowRect(h,out var b))return true;
            int diff=Math.Abs(b.Width-spec.Width)+Math.Abs(b.Height-spec.Height);
            if(diff>20)return true;
            var pt=new Point(b.Left,b.Top);
            if(!ScreenToClient(parent,ref pt))return true;
            // Chromium may expose two renderer HWNDs of identical size.
            // One starts at the window origin, above the address bar. Use
            // the viewport whose bottom lines up with the client area,
            // allowing for gutters around a split or native side panel.
            if(pt.Y<0 || (pt.Y==0 && viewportTop>24))return true;
            int cost=diff+Math.Abs(client.Height-pt.Y-b.Height)
                +(spec.Right ? Math.Abs(client.Width-pt.X-b.Width):Math.Abs(pt.X));
            if(cost<score){left=pt.X;top=pt.Y;score=cost;}
            return true;
        },0);
        // The OS-hosted side panel has its own viewport. Anchor that
        // viewport on the edge selected in the browser's own layout.
        if(spec.SideWidth!=0 && score==int.MaxValue)
            left=spec.Right ? Math.Max(0,client.Width-spec.SideWidth) : 0;
        var desired=new Rectangle(left+spec.X,top+spec.Y,spec.W,spec.H);
        var safe=Rectangle.Intersect(desired,new Rectangle(0,Math.Max(0,top),client.Width,client.Height-Math.Max(0,top)));
        return safe.Width>=100 && safe.Height>=60 ? safe : Rectangle.Empty;
    }
    public void Place(Rectangle r) {
        if (!SetWindowPos(Handle,0,r.Left,r.Top,r.Width,r.Height,0x0010|0x0040))
            throw new InvalidOperationException("placement");
    }
    public void Hide() {
        if(Handle!=0 && IsWindow(Handle))ShowWindow(Handle,0);
    }
    public void Dispose() {
        if(Handle!=0)DestroyHandle();
    }
}
