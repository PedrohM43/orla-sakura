using Microsoft.Web.WebView2.Core;

namespace Orla.Painel;

internal sealed partial class PanelHost {
    // Keep the opener loaded. NewWindow must be a fresh controller in the
    // same environment and profile, including when the opener is InPrivate.
    // It occupies the existing WS_CHILD, never a second desktop window.
    void CloseDetail(string id, Page root) {
        if(!Current(id,root) || root.Detail is not { } detail) return;
        if(selected==id) Conceal();
        root.Detail=null;
        try { detail.Control?.Close(); } catch { }
        if(selected==id) { Fit(); Report(id,root); }
    }

    static bool DiscordMedia(string origin,string target) =>
        Allowed(origin) && new Uri(origin).IdnHost is "discord.com" or "www.discord.com" or "ptb.discord.com" or "canary.discord.com" &&
        Allowed(target) && new Uri(target).IdnHost is "cdn.discordapp.com" or "media.discordapp.net";

    async Task OpenDetail(string id,Page root,string url,CoreWebView2NewWindowRequestedEventArgs? request=null) {
        using var wait=request?.GetDeferral();
        if(root.Opening || root.Detail!=null || selected!=id || !Current(id,root)) return;
        root.Opening=true;
        CoreWebView2Controller? view=null;
        try {
            var env=await engine!.Value;
            if(!Current(id,root) || selected!=id || child?.Alive!=true) return;
            view=await PanelData.CreateViewAsync(env,child.Handle,privateSession);
            if(!Current(id,root) || selected!=id || !child.Alive) return;
            // Do not retain an attachment query or an authorization URL.
            var detail=new Page(root.Home) { Host=Allowed(url)?new Uri(url).Authority:root.Host };
            Configure(id,root,detail,view,request);
            Conceal();
            root.Detail=detail;
            if(request==null) view.CoreWebView2.Navigate(url);
            view=null;
            Report(id,root);
            Fit();
            _=CheckDetail(id,root,detail);
        } catch {
            if(root.Detail!=null) { CloseDetail(id,root); view=null; }
        } finally {
            root.Opening=false;
            try { view?.Close(); } catch { }
        }
    }

    async Task CheckDetail(string id,Page root,Page detail) {
        // Some sign-in providers request about:blank first, then assign
        // location on the returned WindowProxy. Never leave a blank frame.
        await Task.Delay(12000);
        if(!Current(id,root) || root.Detail!=detail || detail.Control is not { } c) return;
        if(Allowed(c.CoreWebView2.Source) || detail.Error!=null) return;
        detail.Loading=false;
        detail.Error="empty";
        if(selected==id) Conceal();
        Report(id,root);
    }

    // A completed, empty Google sign-in document may otherwise leave the
    // panel black. Only inspect a boolean about the layout. Do not copy
    // markup, addresses, inputs, account details or login state.
    async Task CheckAccount(string id,Page root,Page page) {
        bool Same() => Current(id,root) && root.Front==page && page.Error==null &&
            page.Host=="accounts.google.com" && !page.Loading;
        if(id!="x" || !Same() || page.Control==null) return;
        try {
            await Task.Delay(5500);
            if(!Same())return;
            var core=page.Control.CoreWebView2;
            if(core.Source is not { } source || !Allowed(source) ||
               new Uri(source).IdnHost!="accounts.google.com")return;
            var blank=await core.ExecuteScriptAsync(
                "location.origin==='https://accounts.google.com' && document.readyState==='complete' && " +
                "(!document.body || (!document.body.innerText.trim() && " +
                "!Array.from(document.body.querySelectorAll('input,button,a,iframe,img,svg,canvas,[role]'))" +
                ".some(n=>n.getClientRects().length)))");
            if(blank!="true" || !Same() || core.Source!=source)return;
            page.Error="account";
            if(selected==id)Conceal();
            Report(id,root);
        }catch { /* The app left this document. */ }
    }

    static partial void RegisterResources(CoreWebView2 web);
    void Configure(string id,Page root,Page page,CoreWebView2Controller c,
        CoreWebView2NewWindowRequestedEventArgs? popup=null) {
        bool detail=page!=root;
        bool Live()=>Current(id,root) && (!detail || root.Detail==page);
        bool Active()=>Live() && root.Front==page && selected==id;
        page.Control=c;
        c.IsVisible=false;
        c.ZoomFactor=detail?root.Control!.ZoomFactor:tile && id!="whatsapp"?1:.85;
        ApplyScheme(c,scheme);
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
        // WebView2 transfers its document here. Settings must be set first.
        // Resource handlers registered before the handoff are discarded.
        if(popup!=null)popup.NewWindow=web;
        if(popup!=null && inPrivate)_=DocumentScheme(c,scheme);
        RegisterResources(web);
        c.AcceleratorKeyPressed+=(_,e)=>{
            if(e.VirtualKey!=27 || e.KeyEventKind!=CoreWebView2KeyEventKind.KeyDown ||
               e.PhysicalKeyStatus.WasKeyDown!=0 || Control.ModifierKeys!=Keys.None ||
               !Active() || !c.IsVisible || web.ContainsFullScreenElement) return;
            if(detail) {
                e.Handled=true;
                SynchronizationContext.Current?.Post(_=>{if(Active()) CloseDetail(id,root);},null);
            } else if(!tile || id=="whatsapp") output(new {type="focusEscape",id});
        };
        web.NavigationStarting+=(_,e)=>{
            if(detail && e.Uri=="about:blank" && !Allowed(web.Source)) return;
            if(!Allowed(e.Uri)) {e.Cancel=true;return;}
            if(!detail && Active() && e.IsUserInitiated && !e.IsRedirected && DiscordMedia(web.Source,e.Uri)) {
                e.Cancel=true;
                _=OpenDetail(id,root,e.Uri);
                return;
            }
            page.Loading=true;
            page.Error=null;
            Report(id,root);
        };
        web.SourceChanged+=(_,_)=>{
            if(!Live())return;
            if(Allowed(web.Source)) page.Host=new Uri(web.Source).Authority;
            Report(id,root);
        };
        web.NavigationCompleted+=(_,e)=>{
            if(!Live())return;
            if(detail && !Allowed(web.Source) && e.IsSuccess) return;
            page.Loading=false;
            if(e.IsSuccess) {
                page.Error=null;
                if(page.Host=="accounts.google.com") _=CheckAccount(id,root,page);
            }
            else if(e.WebErrorStatus!=CoreWebView2WebErrorStatus.OperationCanceled)
                page.Error=detail?"subview":"navigation";
            if(Active() && page.Error!=null) Conceal();
            Report(id,root);
            if(Active()) Fit();
        };
        web.HistoryChanged+=(_,_)=>Report(id,root);
        c.ZoomFactorChanged+=(_,_)=>Report(id,root);
        web.NewWindowRequested+=(_,e)=>{
            e.Handled=true;
            if(!Active() || !e.IsUserInitiated || detail ||
                !(Allowed(e.Uri) || e.Uri is "" or "about:blank"))return;
            // Attachments never need a WindowProxy back to the conversation.
            // Use the same independent reader for both kinds of Discord link.
            _=OpenDetail(id,root,e.Uri,DiscordMedia(web.Source,e.Uri)?null:e);
        };
        web.LaunchingExternalUriScheme+=(_,e)=>e.Cancel=true;
        web.WindowCloseRequested+=(_,_)=>{
            if(!Live())return;
            if(detail) { CloseDetail(id,root);return; }
            if(Active()){Hide();output(new {type="hidden",id});}
        };
        web.ProcessFailed+=(_,e)=>{
            if(!Live())return;
            if(detail && e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited) {
                CloseDetail(id,root);
                return;
            }
            if(e.ProcessFailedKind is CoreWebView2ProcessFailedKind.BrowserProcessExited or
                CoreWebView2ProcessFailedKind.RenderProcessExited) {
                Error("engine",id);
                Application.ExitThread();
            }
        };
    }
}
