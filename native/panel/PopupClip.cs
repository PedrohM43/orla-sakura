using System.Runtime.InteropServices;

namespace Orla.Painel;

// Chromium draws the suggestion list in its own frame. A native child can
// cover that drawing even when the popup renderer comes first in Z order.
// Exclude just the overlap from painting and hit testing. Do not change the
// WebView's bounds, visibility, playback, document or keyboard focus.
internal sealed class PopupClip {
    [DllImport("gdi32.dll")] static extern nint CreateRectRgn(int x1,int y1,int x2,int y2);
    [DllImport("gdi32.dll")] static extern int CombineRgn(nint dest,nint a,nint b,int mode);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(nint region);
    [DllImport("user32.dll")] static extern int SetWindowRgn(nint hwnd,nint region,bool redraw);

    nint applied;
    Rectangle cut;
    Size size;
    public bool Active => applied!=0;
    public bool CoversCenter => Active && cut.Contains(size.Width/2,size.Height/2);

    public bool Apply(nint control, Rectangle bounds, Rectangle popup) {
        var overlap=Rectangle.Intersect(bounds,popup);
        if (overlap.Width<=0 || overlap.Height<=0) {
            if (applied==control && SetWindowRgn(control,0,true)==0) return false;
            applied=0;
            return true;
        }
        overlap.Offset(-bounds.X,-bounds.Y);
        if (applied==control && size==bounds.Size && cut==overlap) return true;

        var visible=CreateRectRgn(0,0,bounds.Width,bounds.Height);
        var hole=CreateRectRgn(overlap.Left,overlap.Top,overlap.Right,overlap.Bottom);
        try {
            const int difference=4; // RGN_DIFF
            if (visible==0 || hole==0 || CombineRgn(visible,visible,hole,difference)==0)
                return false;
            if (SetWindowRgn(control,visible,true)==0) return false;
            visible=0; // Windows takes ownership on success only.
            applied=control;
            size=bounds.Size;
            cut=overlap;
            return true;
        } finally {
            if (hole!=0) DeleteObject(hole);
            if (visible!=0) DeleteObject(visible);
        }
    }
}
