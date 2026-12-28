// Synthetic fixture for screenshots and local reading tests. This content
// belongs to the page, not the browser. All requests are fulfilled in memory.
export const story = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<title>A última travessia</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" href="data:,">
<style>
*{box-sizing:border-box}
body{margin:0;background:#faf9f5;color:#1f332f;font:19px/1.65 Georgia,"DejaVu Serif",serif}
header{padding:0 5.8%;height:70px;border-bottom:1px solid #d8ded6;display:flex;justify-content:space-between;align-items:center}
header strong{font:italic 700 26px Georgia,"DejaVu Serif",serif;letter-spacing:-1.7px}
header small,aside,.caption{font:500 13px "DejaVu Sans",sans-serif}
header small{color:#54655e}
aside{margin-top:36px;letter-spacing:2.4px;color:#984925;text-transform:uppercase;font-size:11px;font-weight:700}
main{width:min(86%,800px);margin:auto}
h1{font-size:clamp(36px,5.2vw,60px);letter-spacing:-.047em;font-weight:400;line-height:1.1;margin:13px 0 17px}
h2{font-size:25px;line-height:1.5;letter-spacing:-.45px;font-weight:400;color:#51635e;margin:0 0 27px}
img{display:block;width:100%;height:clamp(175px,28vw,310px);object-fit:cover;object-position:50% 77%;border-radius:3px}
.caption{margin:10px 0 23px;font-size:12px;color:#586b67}
article{margin:0 auto;max-width:680px;padding-bottom:36px}
article p{margin:0 0 15px}
article p:first-letter{font-feature-settings:"kern"}
@media(max-width:760px){body{font-size:16px}header small{font-size:11px}h2{font-size:19px}header strong{font-size:22px}aside{margin-top:26px}}
</style></head>
<body><header><strong>Maré Alta</strong><small>Página de demonstração</small></header>
<main><aside>Crônica &nbsp; / &nbsp; Costa sul</aside>
<h1>A última travessia</h1>
<h2>O sol já tocava a linha do mar quando meu avô me passou o leme pela primeira vez.</h2>
<img src="/costa.png" alt="Um barco a vela se aproxima do farol ao entardecer">
<div class="caption">Ilustração da paisagem Costa, do Orla</div>
<article><p>Ao anoitecer, as primeiras estrelas apareceram junto ao farol. Meu avô soltou a corda da vela, tirou o boné e sentou na proa. Até então, eu só tinha visto aquele pedaço de mar do banco de trás.</p>
<p>O vento mudou. Apontei o barco para o píer, mas a correnteza me levava na direção das pedras. Esperei que ele dissesse alguma coisa.</p>
<p>Quando olhei de novo, meu avô sorria. Corrigi o rumo por conta própria.</p></article></main></body></html>`;

export const list = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Minha estante</title><link rel="icon" href="data:,">
<style>
*{box-sizing:border-box}body{margin:0;padding:46px 8%;background:#191725;color:#f6f2ff;font:15px/1.5 "DejaVu Sans",sans-serif}
header{display:flex;align-items:center;gap:10px;color:#ccabff;font-weight:bold}
svg{width:25px;height:25px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
h1{margin:50px 0 4px;font-size:30px;letter-spacing:-1.5px}p{margin:0 0 30px;font-size:13px;color:#b2abc2}
main{margin:auto;max-width:480px}
section{display:flex;gap:15px;align-items:center;border-bottom:1px solid #393248;padding:20px 8px}
section:first-of-type{padding:16px 13px;background:#322745;border:1px solid #544369;border-radius:11px}
b{display:block;font-size:15px;margin-bottom:4px}
small{display:block;color:#b7abc9}
i{height:63px;flex:none;width:46px;border-radius:4px;box-shadow:inset 3px 0 #fff2;background:linear-gradient(156deg,#362751,#b6688a)}
i.one{background: url("/costa.png") 80% 66%/cover}
i.two{background:linear-gradient(140deg,#f6c384,#dd5c3f)}
i.three{background:linear-gradient(30deg,#5c3999,#83acce)}
</style></head><body><main><header><svg viewBox="0 0 24 24"><path d="M4 3v18M8 3v18M12 5v16M16 4l4 16"/></svg>Minha estante</header>
<h1>Para ler</h1><p>Lista de demonstração</p>
<section><i class="one"></i><div><b>A última travessia</b><small>Maré Alta · Lendo agora</small></div></section>
<section><i></i><div><b>O trem das seis</b><small>Caderno de viagem · 4 min</small></div></section>
<section><i class="two"></i><div><b>Depois da colheita</b><small>Quintal · 7 min</small></div></section>
<section><i class="three"></i><div><b>Sete noites na serra</b><small>Trilhas · 5 min</small></div></section>
</main></body></html>`;
