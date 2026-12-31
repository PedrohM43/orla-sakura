using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace Orla.Painel;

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
    [DllImport("user32.dll")] static extern nint GetActiveWindow();
    [DllImport("user32.dll")] static extern nint GetFocus();
    [DllImport("user32.dll")] static extern nint SetFocus(nint hWnd);
    [DllImport("user32.dll")] static extern bool IsChild(nint hWndParent,nint hwnd);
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
    [DllImport("user32.dll")] static extern nint GetParent(nint hwnd);
    [DllImport("user32.dll")] static extern nint ChildWindowFromPointEx(nint hwnd, Point pt, uint flags);
    delegate void LayoutEvent(nint hook, uint kind, nint window, int obj, int child, uint thread, uint time);
    [DllImport("user32.dll")] static extern nint SetWinEventHook(uint min, uint max, nint module, LayoutEvent proc, uint pid, uint tid, uint flags);
    [DllImport("user32.dll")] static extern bool UnhookWinEvent(nint hook);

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
    internal static uint CallingBrowser() {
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
    readonly PopupClip viewClip=new(), menuClip=new();
    public bool NeedsPopupRefresh(bool menuVisible, bool viewVisible) =>
        (menuVisible && menuClip.Active) || (viewVisible && viewClip.Active);
    public nint ParentHandle => parent;
    readonly uint ownerPid;
    LayoutEvent? onLayout;
    nint orderListener, sizeListener;
    bool fitting;
    int previousTop;
    bool IsOwner(nint h) => h != 0 && GetWindowThreadProcessId(h, out var pid) != 0 && pid==ownerPid
        && WindowClass(h)=="Chrome_WidgetWin_1" && GetAncestor(h,2)==h;
    public bool Alive => Handle != 0 && IsWindow(Handle) && IsOwner(parent);
    public bool Minimized => IsIconic(parent) || !IsWindowVisible(parent);
    // The WebView and WinForms rail share the browser's input queue via
    // WS_CHILD. A Blink caret alone does not return Win32 focus to Chromium.
    // Hand it back only when it is still in a child owned by this very host.
    public void ReturnKeyboard(bool thisViewOnly=false) {
        if(!Alive || Minimized) return;
        // Global foreground can be null during an activation transition.
        // Only change focus inside the already active browser input queue.
        var foreground=GetForegroundWindow();
        if(GetActiveWindow()!=parent || (foreground!=0 && foreground!=parent)) return;
        var focus=GetFocus();
        if(focus==0 || focus==parent || !IsChild(parent,focus)) return;
        if(thisViewOnly && focus!=Handle && !IsChild(Handle,focus)) return;
        for(var h=focus;h!=0 && h!=parent;h=GetParent(h)) {
            GetWindowThreadProcessId(h,out var pid);
            if(pid!=(uint)Environment.ProcessId) continue;
            SetFocus(parent);
            return;
        }
    }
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
    // Navigation can place a new Chromium renderer above an unchanged
    // child. Watch only layout events of the owning browser's UI thread.
    // The normal timer remains a fallback when notifications are unavailable.
    public void WatchLayout(Action sync) {
        uint tid=GetWindowThreadProcessId(parent,out uint pid);
        if (tid==0 || pid!=ownerPid || onLayout!=null) return;
        onLayout=(_,kind,window,obj,item,_,_) => {
            if (fitting || item!=0 || window==0 || obj!=0 && obj!=-4) return;
            if (window!=parent &&
                (GetParent(window)!=parent || WindowClass(window)!="Chrome_RenderWidgetHostHWND")) return;
            if (!Alive) return;
            fitting=true;
            try { sync(); }
            catch (Exception) { /* Fall back to the regular layout pass. */ }
            finally { fitting=false; }
        };
        // OUTOFCONTEXT, SKIPOWNPROCESS. No other process or thread is observed.
        orderListener=SetWinEventHook(0x8002,0x8004,0,onLayout,pid,tid,2);
        sizeListener=SetWinEventHook(0x800B,0x800B,0,onLayout,pid,tid,2);
    }
    public void KeepAbovePage(nint control, Rectangle bounds) {
        if (GetParent(control)!=parent || bounds.IsEmpty) return;
        var point=new Point(bounds.Left+bounds.Width/2,bounds.Top+bounds.Height/2);
        if ((control==Handle ? viewClip : menuClip).CoversCenter) return;
        var covering=ChildWindowFromPointEx(parent,point,1);
        if (covering==0 || covering==control || GetParent(covering)!=parent ||
            GetWindowThreadProcessId(covering,out uint pid)==0 || pid!=ownerPid ||
            WindowClass(covering)!="Chrome_RenderWidgetHostHWND") return;
        // HWND_TOP within this parent only, no activation, movement or resizing.
        SetWindowPos(control,0,0,0,0,0,0x0010|0x0002|0x0001|0x0200);
    }
    public Rectangle Locate(Layout spec, nint menuHandle=0) {
        if(!Alive || !GetClientRect(parent,out var client))return Rectangle.Empty;
        bool menu=menuHandle!=0;
        nint control=menu?menuHandle:Handle;
        if(GetParent(control)!=parent)return Rectangle.Empty;
        // The tabs and navigation controls occupy the top of the client.
        // Browser zoom is already accounted for in the physical-pixel box.
        int deltaX=Math.Max(0, client.Width-spec.Width);
        int left=spec.Pair ? (spec.Right?deltaX:0) : (deltaX<38?deltaX/2:deltaX);
        int viewportTop=Math.Max(0,client.Height-spec.Height);
        int top=viewportTop;
        int score=int.MaxValue;
        var popup=Rectangle.Empty;
        EnumChildWindows(parent,(h,_) => {
            if(h==Handle || !IsWindowVisible(h) || WindowClass(h)!="Chrome_RenderWidgetHostHWND" ||
               GetWindowThreadProcessId(h,out var pid)==0 || pid!=ownerPid ||
               !GetWindowRect(h,out var b))return true;
            int diff=Math.Abs(b.Width-spec.Width)+Math.Abs(b.Height-spec.Height);
            var pt=new Point(b.Left,b.Top);
            if(!ScreenToClient(parent,ref pt))return true;
            // Omnibox suggestions have their own shorter renderer, starting
            // in the toolbar, inset horizontally and ending above the page
            // bottom. Only use sibling geometry from this browser. Never
            // inspect the typed text, the results or an embedded WebView.
            if (GetParent(h)==parent && pt.Y>0 && pt.Y<=viewportTop+8 &&
                pt.X>0 && pt.X+b.Width<client.Width && b.Width>=client.Width/5 &&
                b.Height>=16 && pt.Y+b.Height<client.Height-16 &&
                diff>20 && (!spec.Pair || Math.Abs(b.Height-spec.Height)>8)) {
                var overlay=new Rectangle(pt.X,pt.Y,b.Width,b.Height);
                popup=popup.IsEmpty?overlay:Rectangle.Union(popup,overlay);
                return true;
            }
            if(diff>20 && (!spec.Pair || Math.Abs(b.Height-spec.Height)>8))return true;
            // During interactive resize, an old renderer may still match
            // the previous viewport exactly while extending off the new
            // client area. It no longer describes either edge of the window.
            if(menu && !spec.Pair && (pt.Y<22 || pt.X< -2 ||
                pt.X+b.Width>client.Width+2 || pt.Y+b.Height>client.Height+2)) return true;
            // Chromium may expose two renderer HWNDs of identical size.
            // One starts at the window origin, above the address bar. Use
            // the viewport whose bottom lines up with the client area,
            // allowing for gutters around a split or native side panel.
            if(pt.Y<0 || (pt.Y==0 && viewportTop>24))return true;
            if(spec.Pair) {
                // When a tab is swapped, Chromium can park the unfocused
                // renderer at (0,0). Its sibling still tells us the outside
                // gutter. Never attach the menu to the central divider.
                int rightGap=client.Width-pt.X-b.Width;
                bool opposite=(pt.X>rightGap)!=spec.Right;
                if(opposite) {
                    int gutter=spec.Right?pt.X:rightGap;
                    int separation=client.Width-spec.Width-b.Width-2*gutter;
                    if(gutter<0 || separation<0 || separation>160)return true;
                    int mirrorCost=200+Math.Abs(client.Height-pt.Y-b.Height);
                    if(mirrorCost<score) {
                        left=spec.Right?deltaX-gutter:gutter;
                        top=pt.Y;
                        score=mirrorCost;
                    }
                    return true;
                }
                if(diff>20)return true;
            }
            int cost=diff+Math.Abs(client.Height-pt.Y-b.Height)
                +(spec.Right ? Math.Abs(client.Width-pt.X-b.Width):Math.Abs(pt.X));
            if(cost<score){left=pt.X;top=pt.Y;score=cost;}
            return true;
        },0);
        // The OS-hosted side panel has its own viewport. Anchor that
        // viewport on the edge selected in the browser's own layout.
        if(spec.SideWidth!=0 && score==int.MaxValue)
            left=spec.Right ? Math.Max(0,client.Width-spec.SideWidth) : 0;
        // During a resize, the window may already have its new dimensions
        // while the extension still reports the previous viewport. Keep
        // the selected outside edge until the renderer supplies the new box.
        bool resizing=menu && !spec.Pair && previousTop>=22 && score==int.MaxValue &&
            (client.Width!=spec.Width || Math.Abs(viewportTop-previousTop)>2);
        if(resizing) {
            top=previousTop;
            left=spec.Right ? client.Width-spec.Width : 0;
        }
        if(menu && !spec.Pair && !resizing && top>=22) previousTop=top;
        // A full-height rail can start below the Scenes toolbar. Retain
        // that inset while Chromium is still reporting the previous size.
        bool extendsToBottom = spec.H + spec.Y == spec.Height;
        int h2=resizing && extendsToBottom ? Math.Max(0,client.Height-top-spec.Y) : spec.H;
        int y=resizing && !extendsToBottom && spec.H<spec.Height ? Math.Max(0,(client.Height-top-h2)/2) : spec.Y;
        var desired=new Rectangle(left+spec.X,top+y,spec.W,h2);
        var safe=Rectangle.Intersect(desired,new Rectangle(0,Math.Max(0,top),client.Width,client.Height-Math.Max(0,top)));
        // Never draw a menu in the browser's navigation strip if the
        // measured page has gone stale while the window was being resized.
        if(menu && top<22)return Rectangle.Empty;
        if(safe.Width<(menu?9:100) || safe.Height<(menu?38:60))return Rectangle.Empty;
        return (menu?menuClip:viewClip).Apply(control,safe,popup) ? safe : Rectangle.Empty;
    }
    public void Place(Rectangle r) {
        if (!SetWindowPos(Handle,0,r.Left,r.Top,r.Width,r.Height,0x0010|0x0040))
            throw new InvalidOperationException("placement");
    }
    public void Hide() {
        if(Handle!=0 && IsWindow(Handle))ShowWindow(Handle,0);
    }
    public void Dispose() {
        if(orderListener!=0)UnhookWinEvent(orderListener);
        if(sizeListener!=0)UnhookWinEvent(sizeListener);
        orderListener=sizeListener=0;
        onLayout=null;
        if(Handle!=0)DestroyHandle();
    }
}
