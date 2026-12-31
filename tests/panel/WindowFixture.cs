namespace Orla.Painel;

// This test runs on a non-visible form. It never binds to desktop browsers.
// BrowserChild's Win32 placement and input are exercised separately in windows-panel.py.
internal sealed class BrowserChild : NativeWindow, IDisposable {
    public nint ParentHandle { get; }
    public bool Alive => Handle!=0;
    public bool Minimized => false;
    public static uint CallingBrowser() => throw new InvalidOperationException();
    public BrowserChild(nint parent) {
        ParentHandle=parent;
        CreateHandle(new CreateParams {Parent=parent,Width=1200,Height=800,Style=0x40000000});
    }
    public Rectangle Locate(Layout box,nint menuHandle=0)=>new(box.X,box.Y,box.W,box.H);
    public bool NeedsPopupRefresh(bool menuVisible,bool viewVisible)=>false;
    public void Place(Rectangle unused) {}
    public void Hide() {}
    public void ReturnKeyboard(bool thisViewOnly=false) {}
    public void KeepAbovePage(nint control,Rectangle area) {}
    public void WatchLayout(Action callback) {}
    public void Dispose()=>DestroyHandle();
}
