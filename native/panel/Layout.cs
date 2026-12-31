using System.Text.Json;

namespace Orla.Painel;

internal readonly record struct Layout(int Width, int Height, int X, int Y, int W, int H, bool Right, bool Pair, int SideWidth) {
    public static Layout Parse(JsonElement e, bool menu=false) {
        static int N(JsonElement o, string key) => o.GetProperty(key).GetInt32();
        var layout = new Layout(N(e,"vw"), N(e,"vh"), N(e,"x"), N(e,"y"),
            N(e,"w"), N(e,"h"), e.GetProperty("right").GetBoolean(),
            e.GetProperty("pair").GetBoolean(), N(e,"outside"));
        if (layout.Width is < 100 or > 32768 || layout.Height is < 100 or > 32768 ||
            (menu ? layout.W is < 9 or > 300 : layout.W is < 100 or > 5000) ||
            layout.H < (menu?38:60) || layout.H > 32768 ||
            layout.X < 0 || layout.X > layout.Width - layout.W + 4 ||
            layout.Y < (menu?0:20) || layout.Y > layout.Height - layout.H + 4 ||
            (menu && layout.SideWidth!=0) ||
            layout.SideWidth is < 0 or > 5000)
            throw new ArgumentException("layout");
        return layout;
    }
}
