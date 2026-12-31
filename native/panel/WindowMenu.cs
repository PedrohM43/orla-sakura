using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Text.Json;

namespace Orla.Painel;

// One non-top-level control for the lifetime of the browser window. Navigating
// or switching a tab never replaces the control, its focus or its scroll offset.
// No web page, WebView2 runtime or application URL is needed to render icons.
internal sealed class WindowMenu : Control {
    readonly BrowserChild browser;
    readonly Action<object> send;
    readonly Dictionary<string,Bitmap> art=new();
    readonly List<MenuItemButton> buttons=new();
    readonly ToolTip tip=new() { ShowAlways=true,InitialDelay=450,ReshowDelay=120 };
    Layout? spec;
    int revision,offset,maximum;
    MenuItemButton? target;
    void Highlight(MenuItemButton? next) {
        if(next==target)return;
        target?.Invalidate();
        target=next;
        target?.Invalidate();
    }
    bool updating;
    Color accent;
    const string PlayerTip="Clique com o botão direito em um vídeo e escolha “Enviar para o Orla Player”.";

    [DllImport("user32.dll")] static extern nint GetParent(nint child);
    [DllImport("user32.dll")] static extern bool SetWindowPos(nint hwnd,nint after,int x,int y,int w,int h,uint flags);

    protected override CreateParams CreateParams {
        get {
            var p=base.CreateParams;
            p.Parent=browser.ParentHandle;
            p.Caption="Orla · Barra de aplicativos";
            p.Style|=0x40000000|0x02000000|0x04000000;
            p.ExStyle|=0x00010000;
            return p;
        }
    }
    public WindowMenu(BrowserChild owner,Action<object> output) {
        browser=owner;
        send=output;
        TabStop=false;
        AccessibleRole=AccessibleRole.ToolBar;
        AccessibleName="Barra de aplicativos do Orla";
        BackColor=Color.FromArgb(16,11,24);
        Visible=false;
        DoubleBuffered=true;
        var path=Path.Combine(AppContext.BaseDirectory,"..","extension","menu-icons.json");
        if(new FileInfo(path).Length>1024*1024)throw new InvalidDataException();
        using var icons=JsonDocument.Parse(File.ReadAllBytes(path));
        foreach(var icon in icons.RootElement.EnumerateObject()) {
            using var data=new MemoryStream(icon.Value.GetBytesFromBase64());
            using var image=new Bitmap(data);
            if(image.Width>256 || image.Height>256)throw new InvalidDataException();
            art[icon.Name]=new Bitmap(image);
        }
    }
    static Color ColorField(JsonElement m,string key) {
        string text=m.GetProperty(key).GetString()!;
        if(text.Length!=7||text[0]!='#'||!text.Skip(1).All(char.IsAsciiHexDigit))throw new InvalidDataException();
        return ColorTranslator.FromHtml(text);
    }
    public bool UpdateMenu(JsonElement m,int rev) {
        var box=Orla.Painel.Layout.Parse(m.GetProperty("box"),menu:true);
        var list=m.GetProperty("buttons");
        int count=list.GetArrayLength();
        if(count<1 || count>128 || rev<1)throw new InvalidDataException();
        Highlight(null);
        updating=true;
        SuspendLayout();
        try {
            spec=box;
            revision=rev;
            BackColor=ColorField(m,"base");
            accent=ColorField(m,"accent");
            while(buttons.Count>count) {
                var old=buttons[^1];
                buttons.RemoveAt(buttons.Count-1);
                tip.SetToolTip(old,null);
                old.Dispose();
            }
            for(int index=0;index<count;index++) {
                var item=list[index];
                var icon=item.GetProperty("icon").GetString()!;
                var label=item.GetProperty("label").GetString()!;
                var group=item.GetProperty("group").GetInt32();
                if(group is <0 or >2 || label.Length>100||icon.Length>40)throw new InvalidDataException();
                if(index==buttons.Count) {
                    var b=new MenuItemButton(this,index);
                    buttons.Add(b);
                    Controls.Add(b);
                }
                var button=buttons[index];
                button.IconKey=icon;
                button.Graphic=art.GetValueOrDefault(icon);
                button.Group=group;
                button.Movable=group==1 && item.TryGetProperty("movable",out var movable) && movable.ValueKind==JsonValueKind.True;
                button.Child=item.TryGetProperty("child",out var child) && child.ValueKind==JsonValueKind.True;
                button.Active=item.GetProperty("active").GetBoolean();
                button.Resting=item.GetProperty("resting").GetBoolean();
                button.BackColor=BackColor;
                if(button.AccessibleName!=label){
                    button.AccessibleName=label;
                    button.Text=label;
                    tip.SetToolTip(button,icon=="spaces" ? label+" · Botão direito para os layouts do Player" :
                        icon=="video"&&!button.Active ? PlayerTip:label);
                }
                button.Invalidate();
            }
        } finally { ResumeLayout(false); updating=false; }
        Fit();
        return true;
    }
    public void SuspendMenu(){
        spec=null;
        Visible=false;
    }
    public void Fit() {
        if(spec is not {} area||updating)return;
        if(!browser.Alive||browser.Minimized){Visible=false;return;}
        var rect=browser.Locate(area,Handle);
        if(rect.IsEmpty){Visible=false;return;}
        if(GetParent(Handle)!=browser.ParentHandle)throw new InvalidDataException();
        if(Bounds!=rect||!Visible) {
            if(!SetWindowPos(Handle,0,rect.X,rect.Y,rect.Width,rect.Height,0x0010|0x0040))
                throw new InvalidOperationException("menu");
            Visible=true;
        } else browser.KeepAbovePage(Handle,rect);
        Arrange();
    }
    void Arrange() {
        if(updating||buttons.Count==0||Width<1||Height<1)return;
        if(buttons.Count==1) {
            buttons[0].Bounds=ClientRectangle;
            buttons[0].Visible=true;
            return;
        }
        int padding=Math.Max(2,Width/10);
        int space=Height-2*padding;
        int leading=buttons.Count(b=>b.Group==0), trailing=buttons.Count(b=>b.Group==2);
        int heading=Math.Min(leading,buttons.Count);
        int itemCount=Math.Max(0,buttons.Count-leading-trailing);
        // Keep the first and last groups fixed. If even those would not fit,
        // scroll the whole column with the mouse wheel or the arrow keys.
        int min=Math.Max(20,(int)Math.Round(Width*.65));
        int height=Math.Clamp(space/Math.Max(1,buttons.Count),min,Math.Max(min,(int)Math.Round(Width*1.06)));
        if(space<(leading+trailing+1)*height) {
            heading=trailing=leading=0;
            itemCount=buttons.Count;
        }
        int rows=Math.Max(1,space/height-heading-trailing);
        maximum=Math.Max(0,itemCount-rows);
        offset=Math.Clamp(offset,0,maximum);
        for(int i=0;i<buttons.Count;i++){
            var b=buttons[i];
            int row=i-leading-offset;
            bool first=i<leading, last=i>=buttons.Count-trailing;
            bool visible=first||last||(row>=0&&row<rows);
            int y=first?padding+i*height:last?Height-padding-(buttons.Count-i)*height:padding+(heading+row)*height;
            if(visible)b.Bounds=new Rectangle(0,y,Width,height);
            b.Visible=visible;
        }
    }
    void ScrollItems(int direction) {
        int next=Math.Clamp(offset+direction,0,maximum);
        if(next==offset)return;
        offset=next;
        Arrange();
    }
    void Go(int index, int delta) {
        int to=(index+delta+buttons.Count)%buttons.Count;
        for(int n=0;n<buttons.Count&&!buttons[to].Visible;n++){
            int last=offset;
            ScrollItems(delta);
            if(last==offset)break;
        }
        if(buttons[to].Visible)buttons[to].Focus();
    }
    void ActionAt(int index,bool edit) {
        if(!Visible||spec==null||updating||index<0||index>=buttons.Count)return;
        var button=buttons[index];
        if(button.IconKey=="video"&&!button.Active) {
            tip.Show(PlayerTip,button,Width/2,Height/22,4000);
            return;
        }
        send(new {type="menuAction",revision,index,edit});
    }
    protected override void OnMouseWheel(MouseEventArgs e)=>ScrollItems(-Math.Sign(e.Delta));
    protected override void Dispose(bool disposing) {
        if(disposing){
            tip.Dispose();
            foreach(var img in art.Values)img.Dispose();
            art.Clear();
        }
        base.Dispose(disposing);
    }

    sealed class MenuItemButton : Button {
        readonly WindowMenu bar;
        readonly int index;
        internal Bitmap? Graphic;
        internal string IconKey="";
        internal bool Active,Resting,Movable,Child;
        internal int Group;
        bool hover;
        Point origin;
        int dragRevision;
        bool dragging;
        public MenuItemButton(WindowMenu owner,int id) {
            bar=owner;index=id;
            SetStyle(ControlStyles.AllPaintingInWmPaint|ControlStyles.OptimizedDoubleBuffer|ControlStyles.UserPaint,true);
            FlatStyle=FlatStyle.Flat;
            FlatAppearance.BorderSize=0;
            Margin=Padding.Empty;
            Cursor=Cursors.Hand;
            TabIndex=id;
            UseMnemonic=false;
        }
        // Keep drags inside this toolbar. The host sends only two button
        // positions from the same revision, never clipboard or page data.
        protected override void OnMouseDown(MouseEventArgs e) {
            dragging=false;
            dragRevision=e.Button==MouseButtons.Left && Movable ? bar.revision : 0;
            origin=e.Location;
            base.OnMouseDown(e);
        }
        MenuItemButton? Hit(Point here) {
            var p=bar.PointToClient(PointToScreen(here));
            return bar.buttons.Find(b=>b!=this && b.Visible && b.Movable && b.Bounds.Contains(p));
        }
        bool Moved(Point here)=>Math.Abs(origin.X-here.X)+Math.Abs(origin.Y-here.Y)>=5;
        protected override void OnMouseMove(MouseEventArgs e) {
            base.OnMouseMove(e);
            // WinForms derives MouseMove.Button from current keyboard state,
            // which can be ahead of the queued movement. A left press and
            // this control's capture are the authoritative drag lifetime.
            if(dragRevision==0 || !Capture)return;
            if(!dragging && !Moved(e.Location))return;
            dragging=true;
            Cursor=Cursors.SizeNS;
            bar.Highlight(dragRevision==bar.revision ? Hit(e.Location) : null);
        }
        protected override void OnClick(EventArgs e){
            if(dragging || (dragRevision>0 && dragRevision!=bar.revision))return;
            base.OnClick(e);
            bar.ActionAt(index,false);
        }
        protected override void OnMouseUp(MouseEventArgs e) {
            // Very short gestures can reach MouseUp with no MouseMove.
            var destination=dragRevision>0 && dragRevision==bar.revision &&
                e.Button==MouseButtons.Left && (dragging || Moved(e.Location))
                ? Hit(e.Location) : null;
            base.OnMouseUp(e);
            if(destination!=null && bar.Visible && bar.spec!=null)
                bar.send(new { type="menuDrop", revision=dragRevision, index, onto=destination.index });
            dragRevision=0;
            dragging=false;
            Cursor=Cursors.Hand;
            bar.Highlight(null);
            if(e.Button==MouseButtons.Right&&(Movable||IconKey=="spaces"))
                bar.ActionAt(index,true);
        }
        protected override void OnMouseCaptureChanged(EventArgs e) {
            base.OnMouseCaptureChanged(e);
            if(!Capture) { dragRevision=0; dragging=false; bar.Highlight(null); Cursor=Cursors.Hand; }
        }
        protected override bool ProcessCmdKey(ref Message msg, Keys keyData) {
            if(keyData==Keys.Down||keyData==Keys.Up){
                bar.Go(index,keyData==Keys.Down?1:-1);
                return true;
            }
            return base.ProcessCmdKey(ref msg,keyData);
        }
        protected override void OnMouseEnter(EventArgs e){base.OnMouseEnter(e);hover=true;Invalidate();}
        protected override void OnMouseLeave(EventArgs e){base.OnMouseLeave(e);hover=false;Invalidate();}
        protected override void OnMouseWheel(MouseEventArgs e)=>bar.ScrollItems(-Math.Sign(e.Delta));
        protected override void OnPaint(PaintEventArgs e) {
            Graphics g=e.Graphics;
            g.Clear(bar.BackColor);
            g.SmoothingMode=SmoothingMode.AntiAlias;
            g.InterpolationMode=InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode=PixelOffsetMode.HighQuality;
            int size=Math.Min(Width,Height);
            if(Active||hover||Focused&&ShowFocusCues||bar.target==this) {
                int gap=Math.Max(2,size/12),d=Math.Max(2,(size-gap*2)/2);
                var r=Rectangle.Inflate(ClientRectangle,-gap,-gap);
                using var path=new GraphicsPath();
                path.AddArc(r.Left,r.Top,d,d,180,90);
                path.AddArc(r.Right-d,r.Top,d,d,270,90);
                path.AddArc(r.Right-d,r.Bottom-d,d,d,0,90);
                path.AddArc(r.Left,r.Bottom-d,d,d,90,90);
                path.CloseFigure();
                using var fill=new SolidBrush(Active?Color.FromArgb(106,bar.accent):Color.FromArgb(30,235,212,255));
                g.FillPath(fill,path);
                if(Focused&&ShowFocusCues||bar.target==this)g.DrawPath(Pens.White,path);
            }
            if(Child) {
                using var pen=new Pen(Color.FromArgb(170,bar.accent),Math.Max(1,Width/22));
                int x=bar.spec?.Right==true ? Width-Width/7 : Width/7;
                g.DrawLine(pen,x,Height/6,x,Height*5/6);
                size=size*9/10;
            }
            if(Active||Resting) {
                int stripe=Math.Max(2,Width/16),h=Active?Height/2:stripe+1;
                using var brush=new SolidBrush(Color.FromArgb(224,177,255));
                g.FillRectangle(brush,bar.spec?.Right==true?Width-stripe:0,(Height-h)/2,stripe,h);
            }
            if(Graphic!=null) {
                double ratio=IconKey=="wave"?.73:IconKey.StartsWith("app-")?.54:.40;
                if(bar.buttons.Count==1)ratio=.85;
                int w=Math.Max(1,(int)Math.Round(size*ratio)),h=w*Graphic.Height/Graphic.Width;
                g.DrawImage(Graphic,(Width-w)/2,(Height-h)/2,w,h);
            }else if(Text.Length>0) {
                int d=(int)(size*.60);
                using var brush=new SolidBrush(Color.FromArgb(191,139,236));
                g.FillEllipse(brush,(Width-d)/2,(Height-d)/2,d,d);
                TextRenderer.DrawText(g,Text.EnumerateRunes().First().ToString().ToUpperInvariant(),Font,ClientRectangle,
                    Color.FromArgb(32,12,44),TextFormatFlags.HorizontalCenter|TextFormatFlags.VerticalCenter|TextFormatFlags.NoPrefix);
            }
            if(IconKey=="panel"){
                using var pen=new Pen(Color.FromArgb(48,255,240,255));
                g.DrawLine(pen,Width/5,Height-1,Width-Width/5,Height-1);
            }
        }
    }
}
