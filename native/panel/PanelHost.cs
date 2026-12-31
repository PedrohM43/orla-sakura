using System.Text.Json;
using Microsoft.Web.WebView2.Core;

namespace Orla.Painel;

// One native-messaging port per browser window. Only the selected WebView
// is visible. Switching apps or hiding the rail preserves the document.
internal sealed class PanelHost(Action<object> output, nint hint, bool tile = false) : IDisposable {
    // The launcher and WebView2 must follow the same profile across upgrades.
    static string ProfileRoot() {
        using var file = typeof(PanelHost).Assembly.GetManifestResourceStream("Orla.WindowsProfiles.json")
            ?? throw new InvalidDataException("Canais de perfil ausentes.");
        using var profiles = JsonDocument.Parse(file);
#if ORLA_SPACES
        const string channel = "preview";
#else
        const string channel = "stable";
#endif
        var name = profiles.RootElement.GetProperty(channel).GetString();
        if (name == null || !name.StartsWith("Orla", StringComparison.Ordinal) ||
            !name.All(ch => char.IsAsciiLetterOrDigit(ch) || ch == '-'))
            throw new InvalidDataException("Canal de perfil inválido.");
        return name;
    }
    // All workspace views live in the calling browser's existing window.
    // They share the same profile, lifecycle and clearing protocol as the app panel.
    readonly PanelHost?[] tiles = new PanelHost?[4];
    Guid profileId;
    readonly TileMeter meter = new();
    bool measuring;
    async Task MeasureTiles() {
        measuring=true;
        try {
            Dictionary<string,CoreWebView2Controller> active=new();
            foreach(var part in tiles) {
                if(part?.selected is not { } id || part.stopped ||
                    !part.pages.TryGetValue(id,out var page) || page.Control is not { } view) continue;
                active[id]=view;
            }
            var rows=await meter.Read(active);
            if(!stopped && !clearing && !inPrivate) output(new {type="gridUsage",rows});
        } catch (Exception) {
            // Older runtimes may lack frame mapping. Monitoring is optional.
            meter.Clear();
        } finally { measuring=false; }
    }
    void CloseTiles() {
        meter.Clear();
        for (var i=0;i<tiles.Length;i++) {
            tiles[i]?.Dispose();
            tiles[i]=null;
        }
    }
    // The extension only supplies the ids of slots that are still sites.
    // A change of space is not a request to dispose a live document.
    void TrimTiles(JsonElement m) {
        var keep=m.GetProperty("keep");
        // Six built-in entries and eight custom spaces, four slots each.
        if (keep.GetArrayLength()>14*tiles.Length) throw new InvalidDataException();
        var keys=keep.EnumerateArray().Select(k=>k.GetString()).ToHashSet();
        foreach(var part in tiles) {
            if(part==null) continue;
            foreach(var key in part.pages.Keys.Where(id=>!keys.Contains(id)).ToArray()) part.Forget(key);
        }
    }
    // Lower only the background memory target. Never mute or discard a
    // playing page, and return the view to normal before presenting it.
    void Economy(bool active) {
        foreach(var part in tiles) {
            if(part==null) continue;
            foreach(var (id,page) in part.pages) {
                if(page.Control is not { } view) continue;
                try {
                    var web=view.CoreWebView2;
                    var target=active && id!=part.selected && !web.IsDocumentPlayingAudio
                        ? CoreWebView2MemoryUsageTargetLevel.Low : CoreWebView2MemoryUsageTargetLevel.Normal;
                    if(web.MemoryUsageTargetLevel!=target) web.MemoryUsageTargetLevel=target;
                } catch { /* Optional on older WebView2 runtimes. */ }
            }
        }
    }
    void RouteTile(JsonElement m) {
        int slot=m.GetProperty("slot").GetInt32();
        var request=m.GetProperty("body");
        var action=request.GetProperty("op").GetString();
        if(slot is <0 or >3 || tile || child==null || clearing ||
            action is not ("release" or "show" or "layout" or "hide" or "forget" or "reload" or "back" or "home"))
            throw new InvalidDataException();
        if(action=="release") {
            if(tiles[slot]!=null) {
                tiles[slot]!.Dispose();
                tiles[slot]=null;
                output(new {type="tile",slot,report=new {type="released"}});
            }
            return;
        }
        if(tiles[slot]==null) {
            if(action!="show")return;
            var target=new PanelHost(report=>output(new {type="tile",slot,report}),child.Handle,true);
            try { target.Init(profileId.ToString("D"),inPrivate); }
            catch { target.Dispose(); throw; }
            tiles[slot]=target;
        }
        prepared=false;
        tiles[slot]!.Receive(request);
    }
    sealed class Page(string home) {
        public string Home { get; } = home;
        public CoreWebView2Controller? Control;
        public bool Loading = true;
        public string? Error;
        public string Host = new Uri(home).Authority;
        public long LastShown;
    }
    readonly Dictionary<string,Page> pages = new();
    readonly System.Windows.Forms.Timer timer = new() { Interval = 360 };
    BrowserChild? child;
    WindowMenu? menu;
    Lazy<Task<CoreWebView2Environment>>? engine;
    Layout? box;
    string? selected;
    Rectangle last;
    bool stopped;
    bool inPrivate;
    Guid? privateSession;
    bool prepared, clearing;
    CancellationTokenSource? localRequest;

    static bool Allowed(string? address) =>
        Uri.TryCreate(address, UriKind.Absolute, out var u) &&
        u.Scheme == Uri.UriSchemeHttps && !string.IsNullOrEmpty(u.Host) &&
        string.IsNullOrEmpty(u.UserInfo) && address.Length <= 16384;

    void Error(string reason,string? id=null) => output(new {type="error",code=reason,id});
    void Report(string id, Page page) {
        if (!Current(id, page) || selected != id) return;
        var c=page.Control;
        output(new {
            type="status", id, host=page.Host, loading=page.Loading,
            canBack=c?.CoreWebView2.CanGoBack==true,
            zoom=(int)Math.Round((c?.ZoomFactor ?? 1) * 100),
            error=page.Error
        });
    }

    bool Current(string id, Page page) =>
        !stopped && pages.TryGetValue(id,out var existing) && existing==page;

    void Init(string profile, bool anonymous) {
        if(child!=null || !Guid.TryParseExact(profile,"D",out var id))
            throw new InvalidDataException();
        child=new BrowserChild(hint);
        profileId=id;
        inPrivate=anonymous;
        privateSession=anonymous ? id : null;
        var folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            ProfileRoot(),"Painel",anonymous ? "Anonimo" : id.ToString("D"));
        // A persistent menu needs no web engine or network connection.
        engine=new(()=>CoreWebView2Environment.CreateAsync(userDataFolder:folder));
        void LayoutViews() {
            if(stopped)return;
            if (!child.Alive) { Application.ExitThread(); return; }
            menu?.Fit();
            if (selected!=null) Fit();
            // A popup renderer can be destroyed before its hide event is
            // dispatched. Only poll faster while a visible child is clipped.
            int idle=child.NeedsPopupRefresh(menu?.Visible==true,!last.IsEmpty) &&
                !child.Minimized ? 65 : 360;
            if(timer.Interval!=idle) timer.Interval=idle;
        }
        child.WatchLayout(LayoutViews);
        timer.Tick+=(_,_) => LayoutViews();
        timer.Start();
        if(!tile) output(new {type="ready", sessionControl=1, windowMenu=1, grid=1, gridCache=1, gridMonitor=1, inPrivate});
    }

    public void Receive(JsonElement m) {
        if (stopped || localRequest!=null) return;
        try {
            var op=m.GetProperty("op").GetString();
            if(op=="localAI" && child==null) {
                BrowserChild.CallingBrowser();
                localRequest=new CancellationTokenSource();
                _=AnswerLocal(m,localRequest.Token);
                return;
            }
            if (op=="init") {
                Init(m.GetProperty("profile").GetString()!,
                    m.TryGetProperty("inPrivate",out var privacy) && privacy.GetBoolean());
                return;
            }
            if (op=="close") { Application.ExitThread(); return; }
            if (child==null || !child.Alive) { Error("window"); return; }
            if (!tile && op=="closeGrid") { CloseTiles(); return; }
            if (!tile && op=="hideGrid") { foreach(var part in tiles) part?.Hide(); return; }
            if (!tile && op=="trimGrid") { TrimTiles(m); return; }
            if (!tile && op=="economyGrid") { Economy(m.GetProperty("active").GetBoolean()); return; }
            if (!tile && op=="measureGrid") {
                if (!inPrivate && !clearing && !measuring) _=MeasureTiles();
                return;
            }
            if (!tile && op=="tile") { RouteTile(m); return; }
            if (op=="hideMenu") { menu?.SuspendMenu(); return; }
            if (op=="menu") {
                int revision=m.GetProperty("revision").GetInt32();
                bool ok=false;
                try {
                    menu??=new WindowMenu(child,output);
                    ok=menu.UpdateMenu(m,revision);
                } catch {
                    menu?.Dispose();
                    menu=null;
                }
                output(new {type="menuShown",revision,ok});
                return;
            }
            if (clearing) return;
            if (op=="prepareClear") {
                CloseTiles();
                Hide();
                foreach(var key in pages.Keys.ToArray()) Forget(key);
                prepared=true;
                output(new {type="prepared"});
                return;
            }
            if (op=="clearSessions" && prepared && !inPrivate) {
                prepared=false;
                clearing=true;
                _=ClearSessions();
                return;
            }
            if (op=="hide") { Hide(); return; }
            var id=m.GetProperty("id").GetString()!;
            if (id.Length is < 1 or > 128 || id.Any(c=>!(char.IsAsciiLetterOrDigit(c)||c=='-'||c=='_')))
                throw new InvalidDataException();
            switch (op) {
                case "show": {
                    prepared=false;
                    var url=m.GetProperty("url").GetString()!;
                    if (!Allowed(url)) { Error("address",id); return; }
                    var area=Layout.Parse(m.GetProperty("box"));
                    if (id!=selected) Hide();
                    if (pages.TryGetValue(id,out var old) && old.Home!=url) Forget(id);
                    box=area;
                    selected=id;
                    if(!pages.TryGetValue(id,out var page)) {
                        // A small bounded set keeps switching instant. Cookies and
                        // local sessions survive even when an idle view is evicted.
                        if (pages.Count>=(tile?2:8)) {
                            string retired=pages.MinBy(pair=>pair.Value.LastShown).Key;
                            Forget(retired);
                            output(new {type="evicted",id=retired});
                        }
                        pages[id]=page=new Page(url);
                        _=Load(id,page);
                    }
                    page.LastShown=Environment.TickCount64;
                    if(tile && page.Control is { } loaded) {
                        try {
                            var web=loaded.CoreWebView2;
                            if(web.MemoryUsageTargetLevel!=CoreWebView2MemoryUsageTargetLevel.Normal)
                                web.MemoryUsageTargetLevel=CoreWebView2MemoryUsageTargetLevel.Normal;
                        } catch { /* optional */ }
                    }
                    Fit();
                    Report(id,page);
                    break;
                }
                case "forget": Forget(id); break;
                case "layout":
                    if (id==selected) { box=Layout.Parse(m.GetProperty("box")); Fit(); }
                    break;
                default:
                    if(id!=selected || !pages.TryGetValue(id,out var item) ||
                        item.Control is not { } view) return;
                    var core=view.CoreWebView2;
                    switch(op) {
                        case "reload": if (Allowed(core.Source)) core.Reload(); else core.Navigate(item.Home); break;
                        case "back": if(core.CanGoBack)core.GoBack(); break;
                        case "home": core.Navigate(item.Home); break;
                        case "smaller":
                        case "larger":
                            view.ZoomFactor = Math.Clamp(view.ZoomFactor + (op == "larger" ? .1 : -.1), .45, 2);
                            // Updates initiated by the host need their own
                            // acknowledgement, even while the site is loading.
                            Report(id,item);
                            break;
                        default: return;
                    }
                    break;
            }
        } catch (Exception) {
            Hide();
            Error(child==null?"window":"layout");
        }
    }
    async Task AnswerLocal(JsonElement request,CancellationToken stop) {
        var result=await LocalAssistant.Run(request,stop);
        if(!stopped && !stop.IsCancellationRequested) output(result);
    }
    // The worker first closes the app documents in every window of this
    // profile. A blank, invisible controller gives access to this profile
    // even when the user has already removed all the icons.
    async Task ClearSessions() {
        bool ok=false;
        try {
            var env=await engine!.Value;
            if(stopped || child?.Alive!=true) return;
            await PanelData.ClearAsync(env,child.Handle);
            ok=true;
        } catch {
            // Do not return site names, storage paths or raw errors to the UI.
        } finally {
            clearing=false;
            if(!stopped) output(new { type="sessionsCleared", ok });
        }
    }
    async Task Load(string id, Page page) {
        try {
            var env=await engine!.Value;
            if(!Current(id,page) || child?.Alive!=true) return;
            // Private controllers must never attach to an ordinary profile,
            // even on a runtime without InPrivate support.
            var c=await PanelData.CreateViewAsync(env,child.Handle,privateSession);
            if(!Current(id,page) || !child.Alive) { c.Close(); return; }
            page.Control=c;
            c.IsVisible=false;
            c.DefaultBackgroundColor=Color.FromArgb(255,18,12,26);
            c.ZoomFactor=tile?1:.85;
            var web=c.CoreWebView2;
            // Keep Escape available to the site. Only relay the first physical
            // keystroke of the selected app, never page script or grid events.
            if(!tile) c.AcceleratorKeyPressed+=(_,e)=>{
                if(e.VirtualKey==27 && e.KeyEventKind==CoreWebView2KeyEventKind.KeyDown &&
                   e.PhysicalKeyStatus.WasKeyDown==0 && Control.ModifierKeys==Keys.None &&
                   Current(id,page) && selected==id && c.IsVisible && !web.ContainsFullScreenElement)
                    output(new {type="focusEscape",id});
            };
            var settings=web.Settings;
            settings.IsWebMessageEnabled=false;
            settings.AreHostObjectsAllowed=false;
            settings.AreDevToolsEnabled=false;
            settings.IsGeneralAutofillEnabled=false;
            settings.IsPasswordAutosaveEnabled=false;
            settings.IsStatusBarEnabled=false;
            settings.AreBrowserAcceleratorKeysEnabled=false;
            settings.IsBuiltInErrorPageEnabled=false;
            // Keep the origin visible in the Orla header, even on redirects.
            // Nothing is injected into a site's scripts or network responses.
            web.NavigationStarting+=(_,e)=>{
                if (!Allowed(e.Uri)) { e.Cancel=true; return; }
                page.Loading=true;
                page.Error=null;
                Report(id,page);
            };
            web.SourceChanged+=(_,_)=>{
                if (Allowed(web.Source)) page.Host=new Uri(web.Source).Authority;
                Report(id,page);
            };
            web.NavigationCompleted+=(_,e)=>{
                if(!e.IsSuccess && e.WebErrorStatus==CoreWebView2WebErrorStatus.OperationCanceled) {
                    if(Allowed(web.Source))page.Host=new Uri(web.Source).Authority;
                    page.Loading=false;
                    Report(id,page);
                    return;
                }
                page.Loading=false;
                page.Error=e.IsSuccess ? null : "navigation";
                if (page.Error!=null && selected==id) Conceal();
                Report(id,page);
                if (selected==id) Fit();
            };
            web.HistoryChanged+=(_,_)=>Report(id,page);
            c.ZoomFactorChanged+=(_,_)=>Report(id,page);
            web.NewWindowRequested+=(_,e)=>{
                e.Handled=true;
                if(e.IsUserInitiated && selected==id && Allowed(e.Uri)) web.Navigate(e.Uri);
            };
            web.LaunchingExternalUriScheme+=(_,e)=>e.Cancel=true;
            web.WindowCloseRequested+=(_,_)=>{
                if(Current(id,page) && selected==id) {
                    Hide();
                    output(new {type="hidden",id});
                }
            };
            web.ProcessFailed+=(_,e)=>{
                if (e.ProcessFailedKind is CoreWebView2ProcessFailedKind.BrowserProcessExited or
                    CoreWebView2ProcessFailedKind.RenderProcessExited) {
                    Error("engine",id);
                    Application.ExitThread();
                }
            };
            web.Navigate(page.Home);
            if(selected==id) Fit();
        } catch {
            if (!Current(id,page)) return;
            bool active=selected==id;
            Forget(id);
            if(active) Error("engine",id);
        }
    }

    void Fit() {
        if (child==null || box is not { } b || selected==null ||
            !pages.TryGetValue(selected,out var page) || page.Control is not { } c) return;
        if(child.Minimized || page.Error!=null) { if(!last.IsEmpty) Conceal(); return; }
        var bounds=child.Locate(b);
        if(bounds.IsEmpty) { Conceal(); return; }
        if(last==bounds && c.IsVisible) {
            child.KeepAbovePage(child.Handle,bounds);
            return;
        }
        child.Place(bounds);
        c.Bounds=new Rectangle(Point.Empty,bounds.Size);
        c.NotifyParentWindowPositionChanged();
        c.IsVisible=true;
        last=bounds;
    }
    void Conceal() {
        child?.Hide();
        if (selected!=null && pages.TryGetValue(selected,out var p) && p.Control is { } c)
            try { c.IsVisible=false; } catch { }
        last=Rectangle.Empty;
    }
    void Hide() {
        Conceal();
        selected=null;
        box=null;
    }
    void Forget(string id) {
        if(id==selected) Hide();
        if(pages.Remove(id,out var page)) {
            try { page.Control?.Close(); } catch { }
        }
    }
    public void Dispose() {
        stopped=true;
        CloseTiles();
        localRequest?.Cancel();
        localRequest?.Dispose();
        timer.Dispose();
        Hide();
        foreach(var id in pages.Keys.ToArray()) Forget(id);
        menu?.Dispose();
        child?.Dispose();
    }
}
