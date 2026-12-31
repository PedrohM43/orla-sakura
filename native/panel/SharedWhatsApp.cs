using System.Text.Json;
using System.Text.Json.Nodes;

namespace Orla.Painel;

internal sealed partial class PanelHost {
    // A window has exactly one WhatsApp Web document. A slot is only a
    // destination rectangle; moving it must not reload the page or replace
    // the service worker. The owner is scoped to one native port and profile.
    const int Drawer=-1;
    const string WhatsAppHome="https://web.whatsapp.com/";
    readonly record struct Destination(int Slot,string Id,JsonElement Box);
    readonly Dictionary<int,Destination> whatsappTargets=new();
    PanelHost? whatsapp;
    Destination? shownWhatsApp;

    void RelayWhatsApp(object message) {
        if(shownWhatsApp is not { } target || stopped) return;
        var report=JsonSerializer.SerializeToNode(message)!.AsObject();
        report["id"]=target.Id;
        if(target.Slot==Drawer) output(report);
        else output(new {type="tile",slot=target.Slot,report});
    }
    void PositionWhatsApp() {
        if(whatsappTargets.Count==0) {
            shownWhatsApp=null;
            whatsapp?.Hide();
            return;
        }
        // An explicitly opened drawer wins over its duplicate in a grid.
        // The grid recovers the document automatically when it is closed.
        var dest=whatsappTargets.MinBy(kv=>kv.Key).Value;
        foreach(var other in whatsappTargets.Values.Where(o=>o.Slot!=dest.Slot))
            output(new {type="tile",slot=other.Slot,report=new {
                type="status",id=other.Id,host="web.whatsapp.com",loading=false,shared=true
            }});
        if(whatsapp==null) {
            var panel=new PanelHost(RelayWhatsApp,child!.Handle,true);
            try { panel.Init(profileId.ToString("D"),inPrivate,scheme); }
            catch { panel.Dispose(); throw; }
            whatsapp=panel;
        }
        shownWhatsApp=dest;
        whatsapp.Receive(JsonSerializer.SerializeToElement(new {
            op="show",id="whatsapp",url=WhatsAppHome,box=dest.Box
        }));
    }
    void ReleaseWhatsAppTiles(HashSet<string?>? keep=null) {
        bool changed=false;
        foreach(var d in whatsappTargets.Values.ToArray())
            if(d.Slot!=Drawer && keep?.Contains(d.Id)!=true)
                changed|=whatsappTargets.Remove(d.Slot);
        if(changed) PositionWhatsApp();
    }
    void StopWhatsApp() {
        whatsappTargets.Clear();
        shownWhatsApp=null;
        whatsapp?.Dispose();
        whatsapp=null;
    }
    bool RouteWhatsApp(int slot,JsonElement m,string? op) {
        if(tile || clearing) return false;
        if(op=="show" && string.Equals(m.GetProperty("url").GetString(),WhatsAppHome,StringComparison.OrdinalIgnoreCase)) {
            string id=m.GetProperty("id").GetString()!;
            if(!ValidId(id)) throw new InvalidDataException();
            var area=m.GetProperty("box");
            Layout.Parse(area);
            prepared=false;
            (slot==Drawer?this:tiles[slot])?.Hide();
            whatsappTargets[slot]=new Destination(slot,id,area.Clone());
            PositionWhatsApp();
            return true;
        }
        if(!whatsappTargets.TryGetValue(slot,out var target)) return false;
        if(op is "hide" or "release" or "show" ||
            (op=="forget" && m.GetProperty("id").GetString()==target.Id)) {
            whatsappTargets.Remove(slot);
            PositionWhatsApp();
            return op=="hide";
        }
        if(op is not ("layout" or "home" or "reload" or "back" or "larger" or "smaller") ||
            m.GetProperty("id").GetString()!=target.Id)return false;
        if(op=="layout") {
            var area=m.GetProperty("box");
            Layout.Parse(area);
            whatsappTargets[slot]=target with {Box=area.Clone()};
            PositionWhatsApp();
        } else if(shownWhatsApp?.Slot==slot) {
            whatsapp?.Receive(JsonSerializer.SerializeToElement(new {op,id="whatsapp"}));
        }
        return true;
    }
}
