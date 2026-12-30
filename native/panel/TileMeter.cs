using System.Diagnostics;
using Microsoft.Web.WebView2.Core;

namespace Orla.Painel;

// Only renderer processes exclusively associated with a measured, visible
// slot contribute to that slot. No process IDs, URLs, titles or frame contents
// are sent to the UI. The OS supplies private bytes, not the system working set.
internal sealed class TileMeter {
    internal sealed record Sample(string id, long ram, double? cpu);
    readonly record struct Tick(long Time, long Started, TimeSpan Cpu, string Owner);
    readonly Dictionary<int,Tick> samples = new();

    public void Clear() => samples.Clear();

    static bool Visible(CoreWebView2Controller c) =>
        c.IsVisible && !c.CoreWebView2.Profile.IsInPrivateModeEnabled;

    public async Task<List<Sample>> Read(Dictionary<string,CoreWebView2Controller> controls) {
        Dictionary<uint,string> frames = new();
        CoreWebView2? first = null;
        foreach (var (id,c) in controls) {
            if (!Visible(c)) continue;
            var web=c.CoreWebView2;
            if (web.FrameId==0) continue;
            first??=web;
            if (web.BrowserProcessId==first.BrowserProcessId) frames.TryAdd(web.FrameId,id);
        }
        if (first==null || frames.Count==0) { Clear(); return []; }
        var snapshot=await first.Environment.GetProcessExtendedInfosAsync();
        var seen=new HashSet<int>();
        List<Sample> rows=new();
        foreach (var report in snapshot) {
            var info=report.ProcessInfo;
            if (info.Kind!=CoreWebView2ProcessKind.Renderer) continue;
            string? target=null;
            bool exclusive=true;
            foreach (var frame in report.AssociatedFrameInfos) {
                var parent=frame;
                for(int depth=0;depth<64 && parent.ParentFrameInfo is { } next;depth++) parent=next;
                if (!frames.TryGetValue(parent.FrameId,out var key) ||
                    (target!=null && key!=target)) { exclusive=false; break; }
                target=key;
            }
            if (!exclusive || target==null || !Visible(controls[target])) continue;
            int pid=checked((int)info.ProcessId);
            if (!seen.Add(pid)) continue;
            try {
                using var proc=Process.GetProcessById(pid);
                if(!String.Equals(proc.ProcessName,"msedgewebview2",StringComparison.OrdinalIgnoreCase)) continue;
                var now=new Tick(Stopwatch.GetTimestamp(),proc.StartTime.Ticks,proc.TotalProcessorTime,target);
                var existed=samples.TryGetValue(pid,out var prev);
                samples[pid]=now;
                var elapsed=existed?Stopwatch.GetElapsedTime(prev.Time,now.Time).TotalSeconds:0;
                double? cpu=null;
                if (existed && prev.Started==now.Started && prev.Owner==target &&
                    elapsed is >.2 and <6 && now.Cpu>=prev.Cpu)
                    cpu=(now.Cpu-prev.Cpu).TotalSeconds*100/elapsed;
                rows.Add(new(target,proc.PrivateMemorySize64,cpu));
            } catch (Exception) { /* renderer closed or unavailable */ }
        }
        foreach (var pid in samples.Keys.Where(i=>!seen.Contains(i)).ToArray()) samples.Remove(pid);
        return rows;
    }
}
