using System.Text.Json;
using Microsoft.Web.WebView2.Core;

namespace Orla.Painel;

// One native-messaging port per browser window. Only the selected WebView
// is visible. Switching apps or hiding the rail preserves the document.
internal sealed class PanelHost(Action<object> output, nint hint) : IDisposable {
    sealed class Page(string home) {
        public string Home { get; } = home;
        public CoreWebView2Controller? Control;
        public bool Loading = true;
        public string? Error;
        public string Host = new Uri(home).Authority;
    }
    readonly Dictionary<string,Page> pages = new();
    readonly System.Windows.Forms.Timer timer = new() { Interval = 360 };
    BrowserChild? child;
    Task<CoreWebView2Environment>? engine;
    Layout? box;
    string? selected;
    Rectangle last;
    bool stopped;
    bool prepared, clearing;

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

    void Init(string profile) {
        if(child!=null || !Guid.TryParseExact(profile,"D",out var id))
            throw new InvalidDataException();
        child=new BrowserChild(hint);
        var folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Orla","Painel",id.ToString("D"));
        engine=CoreWebView2Environment.CreateAsync(userDataFolder:folder);
        timer.Tick+=(_,_) => {
            if (!child.Alive) { Application.ExitThread(); return; }
            if (selected!=null) Fit();
        };
        timer.Start();
        output(new {type="ready", sessionControl=1});
    }

    public void Receive(JsonElement m) {
        if (stopped) return;
        try {
            var op=m.GetProperty("op").GetString();
            if (op=="init") { Init(m.GetProperty("profile").GetString()!); return; }
            if (op=="close") { Application.ExitThread(); return; }
            if (child==null || !child.Alive) { Error("window"); return; }
            if (clearing) return;
            if (op=="prepareClear") {
                Hide();
                foreach(var key in pages.Keys.ToArray()) Forget(key);
                prepared=true;
                output(new {type="prepared"});
                return;
            }
            if (op=="clearSessions" && prepared) {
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
                        if (pages.Count>=8) {
                            string retired=pages.Keys.First();
                            Forget(retired);
                            output(new {type="evicted",id=retired});
                        }
                        pages[id]=page=new Page(url);
                        _=Load(id,page);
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
    // The worker first closes the app documents in every window of this
    // profile. A blank, invisible controller gives access to this profile
    // even when the user has already removed all the icons.
    async Task ClearSessions() {
        bool ok=false;
        try {
            var env=await engine!;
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
            var env=await engine!;
            if(!Current(id,page) || child?.Alive!=true) return;
            var c=await env.CreateCoreWebView2ControllerAsync(child.Handle);
            if(!Current(id,page) || !child.Alive) { c.Close(); return; }
            page.Control=c;
            c.IsVisible=false;
            c.DefaultBackgroundColor=Color.FromArgb(255,18,12,26);
            c.ZoomFactor=.85;
            var web=c.CoreWebView2;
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
        if(last==bounds && c.IsVisible) return;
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
        timer.Dispose();
        Hide();
        foreach(var id in pages.Keys.ToArray()) Forget(id);
        child?.Dispose();
    }
}
