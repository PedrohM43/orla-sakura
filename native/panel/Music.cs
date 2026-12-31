using System.Text.Json;

namespace Orla.Painel;

internal sealed partial class PanelHost {
    string? musicSource;
    static bool IsPlaying(Page p) {
        try { return p.Control?.CoreWebView2.IsDocumentPlayingAudio==true; }
        catch { return false; }
    }
    static readonly Lazy<string> musicScript=new(()=>{
        using var resource=typeof(PanelHost).Assembly.GetManifestResourceStream("Orla.MusicBridge.js");
        using var reader=new StreamReader(resource!);
        const string prefix="export function musicBridge(";
        var body=reader.ReadToEnd();
        return "("+body[body.IndexOf(prefix,StringComparison.Ordinal)..].Substring("export ".Length).Trim()+")";
    });
    static bool ServicePage(string id,string? url) {
        if(!Allowed(url)) return false;
        var uri=new Uri(url!);
        return uri.IsDefaultPort && (id,uri.IdnHost) switch {
            ("music-spotify","open.spotify.com") or ("music-deezer","www.deezer.com" or "deezer.com") or
            ("music-youtube","music.youtube.com") or ("music-apple","music.apple.com") or
            ("music-amazon","music.amazon.com" or "music.amazon.com.br") or
            ("music-soundcloud","soundcloud.com") => true,
            _ => false
        };
    }
    // This protocol has no script, selector, URL or arbitrary text input.
    // Both the currently loaded document and the app home must be the same
    // provider. No access to login popups, other tabs or other profiles.
    async Task ControlMusic(JsonElement request) {
        int serial=0;
        JsonElement? result=null;
        try {
            serial=request.GetProperty("serial").GetInt32();
            var id=request.GetProperty("id").GetString()!;
            var cmd=request.GetProperty("command").GetString();
            var value=request.GetProperty("value").GetDouble();
            if(clearing || !double.IsFinite(value) || cmd is not ("status" or "toggle" or "next" or "previous"
                or "shuffle" or "repeat" or "like" or "volume" or "seek" or "queue" or "pause"))return;
            if(!pages.TryGetValue(id,out var p) || !ServicePage(id,p.Home) || p.Control==null)return;
            var view=p.Control.CoreWebView2;
            if(!ServicePage(id,view.Source) || (p.Detail!=null && cmd!="pause"))return;
            musicSource=id;
            var args=JsonSerializer.Serialize(new object?[]{id[6..],cmd,value});
            var response=await view.ExecuteScriptAsync(musicScript.Value+"(..."+args+")");
            if(!Current(id,p) || !ServicePage(id,view.Source) || response.Length>20000)return;
            using var doc=JsonDocument.Parse(response);
            if(doc.RootElement.ValueKind==JsonValueKind.Object) result=doc.RootElement.Clone();
        } catch { /* the document navigated, or the media is unavailable */ }
        finally { if(!stopped)output(new {type="music",serial,result}); }
    }
}
