using Microsoft.Web.WebView2.Core;
using System.Text;
using System.Text.Json;

namespace Orla.Painel;

// These are the same controller, navigation and message handlers as the Windows host.
// Only the window parent and source of the WebView2 environment differ. All URLs are
// served from memory, in a disposable profile. There is no connection to the accounts.
internal sealed partial class PanelHost {
    static CoreWebView2Environment? testEnv;
    static int waDocuments;
    static Task<CoreWebView2Environment> EnvironmentFor(Guid id,bool anonymous) =>
        Task.FromResult(testEnv ?? throw new InvalidDataException("Missing temporary profile"));

    static partial void RegisterResources(CoreWebView2 web) {
        var env=web.Environment;
        web.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
        web.WebResourceRequested+=(_,e)=>{
            var url=new Uri(e.Request.Uri);
            if(e.ResourceContext!=CoreWebView2WebResourceContext.Document) {
                e.Response=env.CreateWebResourceResponse(null,204,"No Content","");
                return;
            }
            string body=url.Host switch {
                "discord.com" => """
                    <a href='https://cdn.discordapp.com/attachments/test/image.png?test=secret' target='_blank'>Image</a>
                    <a href='https://media.discordapp.net/attachments/test/image.png'>Current</a>
                    <input id=message>
                    """,
                "x.com" => """
                    <button onclick="window.popup=window.open('about:blank');if(popup) popup.location='https://accounts.google.com/signin?test=secret'">Account</button>
                    <button onclick="window.popup=window.open('about:blank');if(popup) popup.location='https://accounts.google.com/empty'">Empty</button>
                    <script>window.onmessage=e=>{if(e.origin==='https://accounts.google.com' && e.data==='done') window.complete=true}</script>
                    """,
                "accounts.google.com" when url.AbsolutePath=="/empty" =>
                    "<body>   <script>void 0</script> <style>body{height:100vh}</style></body>",
                "accounts.google.com" => """
                    <button onclick="opener.postMessage('done','https://x.com');window.close()">Close</button>
                    """,
                "open.spotify.com" => """
                    <audio></audio><button onclick='document.querySelector("audio").play()'>Play</button>
                    <script>
                    const pcm=new Uint8Array(44+8000*75),v=new DataView(pcm.buffer);
                    pcm.fill(128,44);
                    for(const [at,code] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])
                       pcm.set(new TextEncoder().encode(code),at);
                    for(const [at,n] of [[4,pcm.length-8],[16,16],[24,8000],[28,8000],[40,pcm.length-44]])v.setUint32(at,n,true);
                    for(const [at,n] of [[20,1],[22,1],[32,1],[34,8]])v.setUint16(at,n,true);
                    document.querySelector('audio').src=URL.createObjectURL(new Blob([pcm],{type:'audio/wav'}));
                    navigator.mediaSession.metadata=new MediaMetadata({title:'Faixa local',artist:'Orla'});
                    </script>
                    """,
                "web.whatsapp.com" => "<input id=message>",
                _ => "<p>Teste</p>"
            };
            if(url.Host=="web.whatsapp.com") waDocuments++;
            string doc="<!doctype html><meta charset=utf-8><style>body{margin:0}a,button{display:block;width:200px;height:70px}</style>"+body;
            e.Response=env.CreateWebResourceResponse(new MemoryStream(Encoding.UTF8.GetBytes(doc)),200,"OK",
                "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store");
        };
        web.PermissionRequested+=(_,e)=>e.State=CoreWebView2PermissionState.Deny;
        web.DownloadStarting+=(_,e)=>e.Cancel=true;
    }

    static void Must(bool value,string reason) { if(!value) throw new InvalidDataException(reason); }
    static async Task Await(Func<bool> condition,string where) {
        for(int n=0;n<240;n++) {
            if(condition())return;
            await Task.Delay(50);
        }
        throw new InvalidDataException("Timeout: "+where);
    }
    static async Task ClickLocal(CoreWebView2 view,int y=24) {
        await view.CallDevToolsProtocolMethodAsync("Runtime.evaluate",
            JsonSerializer.Serialize(new {expression=$"document.elementFromPoint(24,{y}).click()",userGesture=true}));
    }
    static async Task Js(CoreWebView2 view,string expression,string reason) {
        for(int i=0;i<75;i++) {
            if(await view.ExecuteScriptAsync(expression)=="true")return;
            await Task.Delay(50);
        }
        throw new InvalidDataException(reason);
    }
    internal static async Task CheckViews(CoreWebView2Environment env,nint parent,bool anon) {
        testEnv=env;
        waDocuments=0;
        var reports=new List<JsonElement>();
        using var host=new PanelHost(x=>reports.Add(JsonSerializer.SerializeToElement(x)),parent);
        void Send(object message)=>host.Receive(JsonSerializer.SerializeToElement(message));
        Send(new {op="init",profile=Guid.NewGuid(),inPrivate=anon,theme="dark"});
        var area=new {vw=1260,vh=880,x=46,y=75,w=435,h=785,right=false,pair=false,outside=0};
        var grid=new {vw=1260,vh=880,x=493,y=95,w=730,h=620,right=false,pair=false,outside=0};
        async Task<Page> Show(string id,string url){
            Send(new {op="show",id,url,box=area});
            await Await(()=>host.pages.TryGetValue(id,out var p) && !p.Loading && p.Control?.IsVisible==true,"show "+id);
            var p=host.pages[id];
            Must(p.Error==null && p.Control!.CoreWebView2.Profile.IsInPrivateModeEnabled==anon,"controller "+id);
            return p;
        }
        var d=await Show("discord","https://discord.com/app");
        var discord=d.Control!.CoreWebView2;
        await Js(discord,"matchMedia('(prefers-color-scheme:dark)').matches","Orla dark");
        Send(new {op="theme",theme="light"});
        await Js(discord,"matchMedia('(prefers-color-scheme:light)').matches","Orla light");
        Send(new {op="theme",theme="dark"});
        await Js(discord,"matchMedia('(prefers-color-scheme:dark)').matches","back to Orla dark");
        await discord.ExecuteScriptAsync("document.getElementById('message').value='rascunho'");
        foreach(int n in new[]{24,86}){
            await ClickLocal(discord,n);
            await Await(()=>d.Detail is {Loading:false, Control.IsVisible:true},"open attachment "+n);
            Must(d.Detail!.Host==(n==24?"cdn.discordapp.com":"media.discordapp.net") &&
                d.Detail.Control!.CoreWebView2.Profile.IsInPrivateModeEnabled==anon &&
                !d.Control.IsVisible,"attachment host and visibility");
            Send(new {op="back",id="discord"});
            await Await(()=>d.Detail==null && d.Control.IsVisible,"return to Discord");
            await Js(discord,"document.getElementById('message')?.value==='rascunho'","discarded draft");
        }
        var x=await Show("x","https://x.com/");
        var opener=x.Control!.CoreWebView2;
        await ClickLocal(opener);
        await Await(()=>x.Detail is {Loading:false,Control.IsVisible:true,Host:"accounts.google.com"},"account popup");
        var auth=x.Detail!.Control!.CoreWebView2;
        await Js(auth,"!!window.opener && !!document.querySelector('button')","no opener");
        await ClickLocal(auth);
        await Await(()=>x.Detail==null && x.Control.IsVisible,"account return");
        await Js(opener,"window.complete===true","callback not delivered");
        await ClickLocal(opener,86);
        await Await(()=>x.Detail is {Error:"account",Control.IsVisible:false},"empty sign-in recovery");
        Send(new {op="back",id="x"});
        await Await(()=>x.Detail==null && x.Control.IsVisible,"close blank account");
        await Js(opener,"window.complete===true","opener lost after blank document");
        Must(!reports.Any(r=>r.GetRawText().Contains("secret")),"query in reports");
        Console.WriteLine("OK tema claro/escuro, Discord em nova janela e na mesma página, rascunho e retorno do login simulado.");

        Send(new {op="hide"});
        void Grid() => Send(new {op="tile",slot=1,body=new {op="show",id="space-talk-1",url=WhatsAppHome,box=grid}});
        void App() => Send(new {op="show",id="whatsapp",url=WhatsAppHome,box=area});
        Grid();
        await Await(()=>host.whatsapp!=null && host.whatsapp.pages.TryGetValue("whatsapp",out var wa) && !wa.Loading,"initial conversation");
        var w=host.whatsapp!.pages["whatsapp"].Control!;
        await w.CoreWebView2.ExecuteScriptAsync("document.getElementById('message').value='antes'");
        for(int n=0;n<3;n++){
            App();
            Must(w.IsVisible && w.Bounds.Width==area.w,"drawer priority");
            Grid();
            Must(w.Bounds.Width==area.w && host.tiles[1]==null,"duplicate WhatsApp");
            Send(new {op="hide"});
            Must(w.IsVisible && w.Bounds.Width==grid.w,"regained grid");
            Send(new {op="hideGrid"});
            Must(!w.IsVisible,"hidden grid");
            App();
            Send(new {op="hide"});
            Grid();
        }
        Must(reports.Any(r=>r.GetRawText().Contains("\"shared\":true")),"shared label");
        Must(waDocuments==1,"second WhatsApp document");
        await Js(w.CoreWebView2,"document.getElementById('message')?.value==='antes'","WhatsApp reloaded");
        Send(new {op="closeGrid"});
        Console.WriteLine("OK uma instância do WhatsApp entre Conversa e lateral, três ciclos sem outra navegação.");

        var track=await Show("music-spotify","https://open.spotify.com/");
        await Js(track.Control!.CoreWebView2,"document.querySelector('audio')?.readyState>0","wave source");
        await ClickLocal(track.Control.CoreWebView2);
        await Js(track.Control.CoreWebView2,"!document.querySelector('audio').paused","start local track");
        await Js(track.Control.CoreWebView2,"document.querySelector('audio').currentTime>0.15","playing local track");
        Send(new {op="hide"});
        int serial=0;
        async Task<JsonElement> Music(string command,double value=0) {
            var sn=++serial;
            Send(new {op="music",id="music-spotify",serial=sn,command,value});
            JsonElement? result=null;
            await Await(()=>reports.Any(r=>r.TryGetProperty("serial",out var i)&& i.GetInt32()==sn),"music report");
            foreach(var r in reports)
                if(r.TryGetProperty("serial",out var i)&& i.GetInt32()==sn)result=r.GetProperty("result");
            Must(result?.ValueKind==JsonValueKind.Object,"no native music bridge");
            return result!.Value;
        }
        var before=await Music("status");
        Must(before.GetProperty("title").GetString()=="Faixa local" && !before.GetProperty("paused").GetBoolean(),"native metadata");
        await Task.Delay(1350);
        var after=await Music("status");
        Console.WriteLine("Playing before: "+before.GetProperty("time")+" after: "+after.GetProperty("time")+" paused: "+after.GetProperty("paused"));
        Must(after.GetProperty("time").GetDouble()>before.GetProperty("time").GetDouble()+0.5,"audio stopped when hidden");
        Must(Math.Abs((await Music("volume",0.31)).GetProperty("volume").GetDouble()-0.31)<0.02,"volume");
        Must((await Music("pause")).GetProperty("paused").GetBoolean(),"pause");
        Must(!reports.Any(r=>r.GetProperty("type").GetString()=="error"),"unexpected host error");
        Console.WriteLine("OK WebView2 "+(anon?"anônimo":"comum")+", música em segundo plano, tempo, volume e pausa.");
        testEnv=null;
    }
}
