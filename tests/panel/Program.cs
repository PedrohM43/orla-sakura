using Microsoft.Web.WebView2.Core;
using System.Text.Json;
using Orla.Painel;

// No browser registration or user profile. An invisible host exercises the
// same routine as the packaged app. Public home pages require --online.
internal static class Program {
    static readonly List<string> testFolders = new();
    static readonly string[] destinations = [
        "https://web.whatsapp.com/", "https://www.instagram.com/", "https://discord.com/app",
        "https://x.com/", "https://web.telegram.org/", "https://muse.ai/"
    ];
    static async Task<CoreWebView2Environment> Temporary() {
        var folder = Directory.CreateTempSubdirectory("orla-view-check-").FullName;
        testFolders.Add(folder);
        var env = await CoreWebView2Environment.CreateAsync(userDataFolder:folder);
        if (!Path.GetFullPath(env.UserDataFolder).TrimEnd('\\').Equals(folder,StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("unexpected WebView2 directory");
        return env;
    }
    static async Task<CoreWebView2Controller> View(CoreWebView2Environment env, nint parent, Guid? session=null) {
        var control = await PanelData.CreateViewAsync(env,parent,session);
        if(control.CoreWebView2.Profile.IsInPrivateModeEnabled != session.HasValue)
            throw new InvalidOperationException("unexpected session mode");
        control.Bounds = new Rectangle(0,0,430,780);
        control.ZoomFactor = .85;
        var web = control.CoreWebView2;
        web.Settings.IsPasswordAutosaveEnabled = false;
        web.Settings.IsGeneralAutofillEnabled = false;
        web.Settings.AreHostObjectsAllowed = false;
        web.Settings.IsWebMessageEnabled = false;
        web.Settings.IsBuiltInErrorPageEnabled = false;
        web.PermissionRequested += (_,e) => e.State = CoreWebView2PermissionState.Deny;
        web.LaunchingExternalUriScheme += (_,e) => e.Cancel = true;
        web.DownloadStarting += (_,e) => e.Cancel = true;
        web.NewWindowRequested += (_,e) => e.Handled = true;
        web.BasicAuthenticationRequested += (_,e) => e.Cancel = true;
        web.NavigationStarting += (_,e) => {
            if (!Uri.TryCreate(e.Uri,UriKind.Absolute,out var u) || u.Scheme != "https") e.Cancel=true;
        };
        return control;
    }
    static async Task<CoreWebView2NavigationCompletedEventArgs> Visit(CoreWebView2 web,string url) {
        var ready = new TaskCompletionSource<CoreWebView2NavigationCompletedEventArgs>(
            TaskCreationOptions.RunContinuationsAsynchronously);
        void Complete(object? o, CoreWebView2NavigationCompletedEventArgs e) => ready.TrySetResult(e);
        web.NavigationCompleted += Complete;
        try {
            web.Navigate(url);
            return await ready.Task.WaitAsync(TimeSpan.FromSeconds(30));
        } finally { web.NavigationCompleted -= Complete; }
    }
    static async Task Local(CoreWebView2Environment env, nint parent, bool write, bool expected, Guid? session=null) {
        var control = await View(env,parent,session);
        try {
            var web = control.CoreWebView2;
            web.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
            web.WebResourceRequested += (_,e) => {
                var body = new MemoryStream("<!doctype html><title>Orla local</title><p>Perfil temporário</p>"u8.ToArray());
                e.Response = env.CreateWebResourceResponse(body,200,"OK","Content-Type: text/html; charset=utf-8");
            };
            if (!(await Visit(web,"https://painel.orla.test/")).IsSuccess) throw new Exception("local navigation");
            if (write)
                await web.ExecuteScriptAsync("document.cookie='orlaDemo=1;path=/;secure;max-age=300';localStorage.setItem('orlaDemo','1');");
            var result = await web.ExecuteScriptAsync("[document.cookie.includes('orlaDemo=1'),localStorage.getItem('orlaDemo')==='1']");
            if (result != (expected?"[true,true]":"[false,false]")) throw new Exception("session state");
        } finally { control.Close(); }
    }
    static async Task Public(CoreWebView2Environment env,nint parent,string url) {
        var control = await View(env,parent);
        var host = new Uri(url).Host;
        try {
            var web = control.CoreWebView2;
            var e = await Visit(web,url);
            bool rendered = false;
            if(e.IsSuccess && e.HttpStatusCode is >= 200 and < 400) {
                // Only a boolean crosses the boundary. Never export page contents.
                for(int i=0; i<10 && !rendered; i++) {
                    await Task.Delay(850);
                    rendered = await web.ExecuteScriptAsync(
                        "Boolean(document.body && (document.body.innerText.trim().length>=15 || document.querySelector('button,input,main,canvas')))"
                    ).WaitAsync(TimeSpan.FromSeconds(5))=="true";
                }
            }
            Console.WriteLine(JsonSerializer.Serialize(new {
                host,http=e.HttpStatusCode,ok=e.IsSuccess,rendered,error=e.IsSuccess?null:e.WebErrorStatus.ToString()
            }));
        } catch (TimeoutException) {
            Console.WriteLine(JsonSerializer.Serialize(new {host,rendered=false,error="timeout"}));
        } finally { control.Close(); }
    }
    static async Task Test(nint parent,bool online) {
        var first=await Temporary();
        var second=await Temporary();
        await Local(first,parent,true,true);
        var session=Guid.NewGuid();
        var keep=await View(first,parent,session);
        try {
            await Local(first,parent,false,false,session);
            await Local(first,parent,true,true,session);
            await Local(first,parent,false,true,session);
            await Local(first,parent,false,false,Guid.NewGuid());
        } finally { keep.Close(); }
        await Local(first,parent,false,true);
        Console.WriteLine("OK WebView2: InPrivate separado do perfil comum e de outra sessão privada.");
        await Local(second,parent,true,true);
        await Local(first,parent,false,true);
        await PanelData.ClearAsync(first,parent);
        await Local(first,parent,false,false);
        await Local(second,parent,false,true);
        Console.WriteLine("OK WebView2: perfil limpo e perfil de controle preservado.");
        if(online)
            foreach (var url in destinations) await Public(first,parent,url);
    }
    [STAThread]
    static int Main(string[] args) {
        if (!string.IsNullOrEmpty(Environment.GetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER")) ||
            !string.IsNullOrEmpty(Environment.GetEnvironmentVariable("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"))) return 3;
        ApplicationConfiguration.Initialize();
        using var form = new Form { ShowInTaskbar=false, ClientSize=new Size(430,780) };
        int result=1;
        _=form.Handle;
        form.BeginInvoke(async () => {
            try {
                await Test(form.Handle,args.Contains("--online"));
                result=0;
            } catch(Exception e) {
                Console.Error.WriteLine("WebView2: "+e.GetType().Name+" "+e.HResult);
            } finally { Application.ExitThread(); }
        });
        Application.Run();
        foreach(var path in testFolders) {
            var dir=new DirectoryInfo(path);
            if (dir.Parent?.FullName.TrimEnd('\\')!=Path.GetFullPath(Path.GetTempPath()).TrimEnd('\\') ||
                !dir.Name.StartsWith("orla-view-check-") || dir.LinkTarget!=null) return 4;
            for (int i=0; i<30 && Directory.Exists(path); i++) {
                try { Directory.Delete(path,true); }
                catch(IOException) { Thread.Sleep(200); }
                catch(UnauthorizedAccessException) { Thread.Sleep(200); }
            }
            if(Directory.Exists(path)) return 5;
        }
        return result;
    }
}
