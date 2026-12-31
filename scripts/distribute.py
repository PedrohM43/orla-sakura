"""Package the portable releases from known project roots, excluding profiles and caches."""
import argparse
import gzip
import hashlib
import json
import re
import shutil
import stat
import sys
import tarfile
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT/'release'
PROJECT = ('assets','core','docs','extensions','native','patches','scripts','shields','sync','tests','ui','updater')
FILES = ('.gitattributes','.gitignore','Abrir-Orla-Cenas.cmd','Abrir-Orla-Espacos.cmd','Cargo.lock','Cargo.toml','build.rs','README.md','NOTICE.md','package.json','package-lock.json','tsconfig.json')
IGNORE = {'node_modules', '.cache', '.git', '__pycache__','_metadata'}
FORBIDDEN = {'.key','.pem','.env','.sqlite','.log','.pyc','.pfx','.p12','.pvk','.snk','.crt','.bak'}
def allowed(f):
    parts=f.relative_to(ROOT).parts if f.is_relative_to(ROOT) else f.parts
    return (f.is_file() and not f.is_symlink() and not IGNORE.intersection(parts)
            and f.suffix.lower() not in FORBIDDEN
            and not any(p.casefold() == '.env' or p.casefold().startswith('.env.') for p in parts))

# A local browser profile, exported vault or raw NetLog can also be a JSON file.
# Only include known reports, even if someone saves another export in artifacts/.
REPORTS = frozenset("""
active-network app-sites app-sites-before-keyboard app-sites-run app-windows apps before-active-network before-network-gui-35s
eleven-network-gui-35s twelve-network-gui-35s before-newtab newtab dictionary before-dictionary thirteen-active-network thirteen-network-gui-35s thirteen-network-gui-300s
fourteen-active-network fourteen-network-gui-35s
initial-network-gui-35s initial-network-gui-300s initial-active-network initial-sidebar-session initial-fork
graphics-build graphics-fork graphics-network-gui-35s graphics-network-gui-300s graphics-active-network
graphics-network-gui-21600s graphics-sidebar-session graphics-idle-retest before-sidebar-window
chromium-frames chromium-frames-before chromium-frames-initial-runtime chromium-network-async native-objects-fifteen-revised
frames-trial-build frames-trial-objects frames-trial-pilot
worker-trial-build worker-trial-objects worker-trial-pilot worker-trial-idle worker-trial-window worker-trial-session worker-trial-network-gui-21600s sidebar-idle-confirmation
social-rail social-rail-pilot social-rail-passive
bench bench-idle bench-concurrent bench-concurrent-mixed bench-conditions bench-initial bench-mixed
bench-sakura bench-sakura-mixed bounce build chromium-network chromium-network-loopback chromium-network-before-completion compat compat-offline components customize
distributions dns dns-control dock doh doh-control exceptions features features-before filters
fingerprint fork fork-before-muse-button muse-linux-before-muse-button gallery https idle-packets integration integration-before integration-trial isolation launcher loopback
linux-archive muse-linux muse-prompt native-canvas native-canvas-control native-dock
native-objects native-objects-before native-objects-nine native-objects-ten native-objects-eleven native-objects-twelve native-objects-thirteen native-objects-fourteen native-objects-fifteen-initial native-pages native-pages-control network network-debian
network-flags network-gui network-sandbox network-sandbox-probe patchset permissions
panel-workflow processes protection repeated-newtab restart sandbox sidebar-session sidebar-confirmation sidebar-idle interrupted-sidebar-idle sidebar-window smoke source-rebuild speech transfer translation vault-concurrency
web-pair web-pair-before-keyboard whatsapp-layout whatsapp-split whatsapp-split-pilot window-panel windows-panel windows-archive
upgrade usage webview-check
""".split())


def report_name(name):
    return name.endswith('.json') and (name[:-5] in REPORTS or bool(
        re.fullmatch(r'network-gui-[1-9][0-9]{1,4}s(?:-(?:legacy|stage|eight))?\.json', name)))


def unique_fields(pairs):
    # Reject, rather than silently discard, a duplicate field. The original
    # bytes are what ultimately ship inside the evidence archive.
    data = dict(pairs)
    if len(data) != len(pairs):
        raise ValueError("Duplicate report field")
    return data


def check_app_summary(name, data):
    """Allow only fixture counts, public destinations and aggregate UI signals."""
    stem = name[:-5]
    sites = ("web.whatsapp.com", "www.instagram.com", "discord.com", "x.com", "web.telegram.org", "muse.ai")
    def require(condition):
        if not condition:
            raise ValueError("Unexpected application report data")
    def scalar(value):
        return type(value) in (int, bool) and 0 <= value <= 1000000
    def status(value):
        return value is None or (type(value) is int and 100 <= value <= 599)
    if stem == 'webview-check':
        require(type(data) is dict and data.keys() == {'cleared','preserved','sites'})
        require(data['cleared'] is True and data['preserved'] is True)
        rows=data['sites']
        require(type(rows) is list and len(rows) in (0,len(sites)))
        for item,site in zip(rows,sites):
            require(type(item) is dict and item.keys() == {'host','http','ok','rendered'})
            require(item['host']==site and status(item['http']))
            require(type(item['ok']) is bool and type(item['rendered']) is bool)
        return
    if stem == 'upgrade':
        require(type(data) is dict and data.keys()=={'ok','results'} and data['ok'] is True)
        results=data['results']
        require(type(results) is list and len(results)==6)
        flags=set('pending started confirmed policy saved cleanupError bookmark site cookie currentWorker'.split())
        for row in results:
            require(type(row) is dict and row.keys()==flags|{'step','version'})
            require(all(type(row[k]) is bool for k in flags))
            require(type(row['step']) is int and row['step'] in (0,1,2))
            require(type(row['version']) is str and re.fullmatch(r'\d+\.\d+\.\d+',row['version']))
        return
    if stem == 'usage':
        require(type(data) is dict and data.keys()=={'platform','engine','headless','rounds','interval','summary','readings'})
        require(data['platform'] in ('linux','win32','darwin') and data['headless'] is True)
        require(type(data['engine']) is str and re.fullmatch(r'\d+(?:\.\d+){3}',data['engine']))
        require(data['rounds']==3 and data['interval']==4000)
        for field,extra,count in [('summary',set(),6),('readings',{'round','seconds','processes'},18)]:
            require(type(data[field]) is list and len(data[field])==count)
            numbers=extra|{'ussMiB','cpuOneCorePct'}
            for row in data[field]:
                require(type(row) is dict and row.keys()==numbers|{'scenario','version'})
                require(type(row['version']) is str and re.fullmatch(r'\d+\.\d+\.\d+',row['version']))
                require(row['scenario'] in ('one','ten','split'))
                require(all(type(row[k]) in (int,float) and 0<=row[k]<1000000 for k in numbers))
        return
    if stem in ("app-sites", "app-sites-before-keyboard"):
        flags = {"rendered", "login", "compatibilityWarning", "challenge"}
        require(type(data) is list and len(data) == len(sites))
        for row, site in zip(data, sites):
            require(type(row) is dict and row.keys() == flags | {"host", "finalHost", "http", "error"})
            require(row["host"] == site and row["finalHost"] in (*sites, None))
            require(status(row["http"]) and type(row["rendered"]) is bool)
            require(all(type(row[k]) is bool or (not row["rendered"] and row[k] is None) for k in flags))
            error = row["error"]
            require(error is None or (type(error) is str and re.fullmatch(
                r"net::ERR_[A-Z0-9_]{1,64}|HTTP_[1-5]\d\d|RENDER_INCONCLUSIVE|TIMEOUT|NAVIGATION_INCOMPLETE", error)))
        return
    extra = {
        "app-windows": "offline launches loads unexpected crashes pageErrors ok sharedOrder independentSplits "
                       "unchangedDrafts separateProfile restoredOrder sessionReset",
        "app-sites-run": "reportSHA256",
        "windows-panel": "unexpected crashes loads singlePanel excerptOnly leftApp reused covers restored ok dismissedNewTabPrompt",
        "whatsapp-layout": "online ok sameTab sameDocument crashes split full",
        "whatsapp-split": "online ok http split appFirst login appSurvived homeSurvived",
        "social-rail": "online ok observations crashes sitesSHA256",
    }
    kind = stem.removesuffix("-pilot").removesuffix("-passive")
    if kind not in extra:
        return
    hashes = {"receiptSHA256", "engineHash", "sourceSHA256", "appsSHA256"}
    if kind == "app-sites-run":
        hashes.add("reportSHA256")
    if kind == "social-rail":
        hashes.add("sitesSHA256")
    metadata = {"started", "finished", "platform", "inputs"}
    numeric = {"runtimeCount", "extensionCount"} | set(extra[kind].split())
    if kind == "windows-panel":
        hashes = {"receiptSHA256", "engineHash"}
        metadata |= {"scripts", "images"}
        require(type(data) is dict and data.keys() == hashes | metadata | numeric)
        require(data["platform"] == "win32")
        for field, expected in (
            ("images", {"adicionar", "painel", "muse", "divisao"}),
            ("scripts", {"windows-panel.py", "windows-panel.mjs", "windows-launch.py", "article.mjs", "netlog.py"}),
        ):
            require(type(data[field]) is dict and data[field].keys() == expected)
            require(all(type(v) is str and re.fullmatch("[a-f0-9]{64}", v) for v in data[field].values()))
        counts = {"unexpected", "crashes", "loads", "covers", "runtimeCount", "extensionCount"}
        require(all(type(data[k]) is int for k in counts))
        require(all(type(data[k]) is bool for k in numeric - counts))
    require(type(data) is dict and data.keys() <= hashes | metadata | numeric)
    require(hashes | metadata <= data.keys() and data["platform"] in ("win32", "linux", "darwin"))
    inputs = data["inputs"]
    require(type(inputs) is dict and inputs.keys() == {
        "core/flags.json", "core/preferences.json", "core/local-state.json",
        "tests/browser.mjs", "tests/until.mjs", "tests/inventory.mjs"})
    for digest in [*(data[k] for k in hashes), *inputs.values()]:
        require(type(digest) is str and re.fullmatch("[0-9a-f]{64}", digest))
    for key in ("started", "finished"):
        require(type(data[key]) is str and re.fullmatch(
            r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z", data[key]))
    if kind == "whatsapp-layout":
        flags = {"painted", "loginText", "visibleActions", "instructions", "small",
                 "connectionError", "unsupported", "challenge"}
        for key in ("split", "full"):
            view = data.get(key)
            require(type(view) is dict and view.keys() == flags | {"width", "status"})
            require(scalar(view["width"]) and status(view["status"]) and all(type(view[k]) is bool for k in flags))
        numeric -= {"split", "full"}
    if kind == "social-rail":
        flags = {"login", "split", "restored", "reused", "focused", "painted", "unsupported", "challenge"}
        rows = data.get("observations")
        require(type(rows) is list and len(rows) <= 4)
        for row in rows:
            require(type(row) is dict and row.keys() <= flags | {"http", "id"})
            require(row.get("id") in ("whatsapp", "instagram", "discord", "telegram"))
            require(status(row.get("http")) and all(type(row[k]) is bool for k in flags & row.keys()))
        numeric.remove("observations")
    for key in (numeric - hashes) & data.keys():
        require(status(data[key]) if key == "http" else scalar(data[key]))


def check_report(name, raw):
    """Reject recognizable sensitive exports, never display or redact their contents."""
    if not report_name(name) or len(raw) > 16 * 1024**2:
        raise ValueError("Unexpected report name or size")
    data = json.loads(raw, object_pairs_hook=unique_fields)
    check_app_summary(name, data)
    if not isinstance(data, (dict, list)):
        raise ValueError("Expected an aggregate report")
    if isinstance(data, dict) and ('constants' in data and isinstance(data.get('events'), list)):
        raise ValueError("Use the aggregate network report, not a raw NetLog")
    # Parse before matching so that JSON escapes cannot hide a path or token.
    pending = [data]
    while pending:
        item = pending.pop()
        if isinstance(item, dict):
            pending.extend(item.keys())
            pending.extend(item.values())
        elif isinstance(item, list):
            pending.extend(item)
        elif isinstance(item, str) and re.search(
                r'(?i)LLM_[a-z0-9_-]{20,}|Bearer\s+[a-z0-9+/_.-]{15,}|'
                r'[a-z]:[\\/]users[\\/]|/(?:home|Users)/[^/]+/|/root/', item):
            raise ValueError("Report contains a possible credential or personal path")

def source_files():
    for name in FILES:
        yield ROOT/name
    # Ship the guides and only the images they reference. Avoid sweeping
    # local, unreviewed screenshots into a public archive.
    images=set()
    for name in ('README.md','GUIA.md','VIDEO.md','SECURITY.md','CONTRIBUTING.md'):
        doc=ROOT/'.github'/name
        yield doc
        images.update(re.findall(r'\((media/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\.(?:png|webp))\)',
                                 doc.read_text('utf-8')))
    for name in sorted(images):
        image = ROOT/'.github'/name
        if not allowed(image) or not image.resolve().is_relative_to(ROOT/'.github/media'):
            raise ValueError(f"Missing or invalid guide image: {name}")
        yield image
    for name in PROJECT:
        for f in sorted((ROOT/name).rglob('*')):
            if f.relative_to(ROOT).parts[:3] in (('native','panel','obj'), ('native','panel','bin'),
                                                 ('tests','panel','obj'), ('tests','panel','bin')):
                continue
            if allowed(f):
                yield f

def tree():
    file=ROOT/'docs/ARVORE.md'
    rels=sorted({file.relative_to(ROOT),*(p.relative_to(ROOT) for p in source_files())})
    root={}
    for path in rels:
        d=root
        for part in path.parts:d=d.setdefault(part,{})
    def lines(directory,indent=''):
        for i,name in enumerate(sorted(directory,key=lambda k:(not bool(directory[k]),k))):
            last=i==len(directory)-1
            child=directory[name]
            yield indent+('└── ' if last else '├── ')+name+('/' if child else '')
            if child:yield from lines(child,indent+('    ' if last else '│   '))
    text=['# Árvore de distribuição do código-fonte','',
      'Os arquivos abaixo formam a entrega de código do Orla. A árvore do Chromium é obtida da revisão indicada em [core/revision.json](../core/revision.json). As instruções em [BUILD.md](BUILD.md) permitem aplicar a série e gerar a pasta executável.','',
      '```text','Orla/',*lines(root),'```','',
      '## Diretórios gerados','',
      '| Diretório | Finalidade |','| --- | --- |',
      '| `dist/` | Extensão empacotada com JavaScript, CSS, ícones, modelo e listas. |',
      '| `target/release/` | Iniciador, auxiliar do Muse, compilador de filtros e verificador de atualizações em Rust. |',
      '| `release/` | Pacotes de distribuição e somas SHA-256. |',
      '| `artifacts/` | Resultados locais dos testes. O pacote de evidências contém os relatórios selecionados. |',
      '| `node_modules/` | Dependências reconstruídas com npm ci. |',
      '| `.cache/` | Arquivos de motores, caches e cópias de distribuições anteriores. |',
      '| `out/Orla/` na árvore do Chromium | Projeto GN, objetos, recursos e o motor produzido pelo Ninja. |','',
      '## Arquivos por caminho','']
    for p in rels:
        text.append(f'- [{p.as_posix()}](../{p.as_posix()})')
    file.write_text('\n'.join(text)+'\n',encoding='utf-8',newline='\n')

def sha256(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()

def release_hashes(folder):
    # Release assets have flat names on GitHub. Keep the two legacy sidecars
    # but make it possible to verify all eight downloads in the same folder.
    names=('OrlaSetup.exe','Orla-Windows-x64.zip','Orla-Linux-x64.tar.gz',
           'Orla-Linux-fork-x64.tar.gz','Orla-fontes.zip','Orla-evidencias.zip',
           'OrlaSetup-Dev.exe','Orla-Windows-x64-Dev.zip')
    checks=[]
    for name in names:
        file=folder/name
        if name.endswith(('-Dev.exe','-Dev.zip')) and not file.exists():
            file=folder/'dev'/name
        if file.is_symlink() or not file.resolve().is_relative_to(folder.resolve()):
            raise ValueError('Caminho inválido para '+name)
        if file.is_file():
            checks.append(sha256(file)+'  '+name)
    if not checks:
        raise ValueError('Nenhum pacote encontrado para conferir.')
    target=folder/'SHA256SUMS.txt'
    if target.is_symlink():raise ValueError('Caminho inválido para o índice.')
    target.write_text('\n'.join(checks)+'\n',encoding='ascii',newline='\n')
    print(*checks,sep='\n')

def make_zip(name,root,files,prefix):
    out=OUT/(name+'.zip')
    # Derive entry order and metadata from the relative path alone. A rebuild
    # should not expose the builder's time zone, umask or file timestamps.
    with tempfile.TemporaryDirectory(dir=OUT,prefix='.zip-') as work:
        temp=Path(work)/out.name
        names=set()
        with zipfile.ZipFile(temp,'x',allowZip64=True) as z:
            for f in sorted(files,key=lambda f:f.relative_to(root).as_posix()):
                if not allowed(f) or not f.resolve().is_relative_to(root.resolve()):raise ValueError(f)
                arc=prefix+'/'+f.relative_to(root).as_posix()
                if arc.casefold() in names or '..' in f.relative_to(root).parts or '\\' in arc:
                    raise ValueError('Unexpected archive path '+arc)
                names.add(arc.casefold())
                info=zipfile.ZipInfo(arc, date_time=(1980,1,1,0,0,0))
                info.create_system=3
                info.compress_type=zipfile.ZIP_DEFLATED
                mode=0o755 if f.suffix.lower() in ('.sh','.exe','.cmd') else 0o644
                info.external_attr=(stat.S_IFREG|mode)<<16
                info.file_size=f.stat().st_size
                with f.open('rb') as source, z.open(info,'w') as dest:
                    shutil.copyfileobj(source,dest,1024*1024)
        with zipfile.ZipFile(temp) as z:
            if z.testzip() is not None:raise IOError("Corrupt ZIP")
            if not z.namelist():raise IOError("Empty ZIP")
            if prefix == 'artifacts':
                for item in z.infolist():
                    if item.filename.endswith('.json'):
                        check_report(Path(item.filename).name, z.read(item))
        temp.replace(out)
    print('OK',out.name,out.stat().st_size,flush=True)


def reference_files(windows):
    """Files outside the binary, engine and extension inventory."""
    paths={p.relative_to(ROOT).as_posix():p for p in (ROOT/'docs').glob('*.md')}
    paths.update({p.relative_to(ROOT/'docs').as_posix():p for p in (ROOT/'docs/licenses').rglob('*')
                  if p.is_file()})
    paths.update({'README.md':ROOT/'README.md', 'NOTICE.md':ROOT/'NOTICE.md',
                  **{f'licenses/{n}.txt.gz': ROOT/f'shields/lists/{n}.txt.gz'
                     for n in ('ads','privacy','threat','portuguese','community','regional','servers')},
                  'licenses/cosmetic.rs':ROOT/'shields/cosmetic.rs',
                  'licenses/compiler.rs':ROOT/'shields/compiler.rs',
                  'licenses/en-pt.json':ROOT/'extensions/model/en-pt.json'})
    for source in ("extensions/identity.json", "extensions/manifest.json",
                   "extensions/prepare-private.html", "extensions/prepare-private.js",
                   "scripts/prepare-ublock.py", "extensions/ublock/README.md",
                   "extensions/ublock/identity.json", "extensions/ublock/bridge.js",
                   "extensions/ublock/private-storage.js", "extensions/ublock/LICENSE.txt",
                   "extensions/ublock/uBlock0_1.78.2.chromium.zip",
                   "extensions/ublock/uBlock-1.78.2-source.zip"):
        paths["licenses/ublock/" + source] = ROOT/source
    for file in paths.values():
        if not allowed(file) or not file.resolve().is_relative_to(ROOT):raise ValueError(file)
    expected={name:sha256(file) for name,file in paths.items()}
    guide=ROOT/'docs/COMECE-AQUI.html'
    if not allowed(guide) or not guide.resolve().is_relative_to(ROOT.resolve()):
        raise ValueError("Missing or linked quick guide")
    content=guide.read_text(encoding='utf8').replace('../assets/', './extension/')
    expected['COMECE-AQUI.html']=hashlib.sha256(content.encode('utf8')).hexdigest()
    for profile in ('estudo','trabalho'):
        if windows:
            name='Orla - '+profile+'.cmd'
            content='@echo off\r\nstart "" "%~dp0Orla.exe" '+profile+'\r\n'
        else:
            name='orla-'+profile
            content='#!/bin/sh\nexec "$(dirname "$0")/Orla" '+profile+'\n'
        expected[name]=hashlib.sha256(content.encode('ascii')).hexdigest()
    return expected


def package_files(root, windows):
    if root.is_symlink() or not root.resolve().is_relative_to(OUT.resolve()):
        raise ValueError('Invalid package location')
    record=json.loads((root/'BUILD.json').read_text(encoding='utf8'))
    suffix='.exe' if windows else ''
    binaries={'Orla'+suffix:'exeHash','orla-update'+suffix:'updaterHash','orla-muse'+suffix:'museHash'}
    dirs={'runtime','extension','docs','licenses'}
    if windows:
        dirs.add('painel')
    names={'BUILD.json','NOTICE.md','README.md','COMECE-AQUI.html',*binaries}
    names.update('Orla - '+p+'.cmd' if windows else 'orla-'+p for p in ('estudo','trabalho'))
    if {p.name for p in root.iterdir()} != dirs | names:
        raise ValueError('Use a clean package with only the application and documentation')
    for name in dirs:
        if not (root/name).is_dir() or (root/name).is_symlink():
            raise ValueError('Invalid package directory '+name)
    for name in names:
        if not allowed(root/name):
            raise ValueError('Invalid package file '+name)
    files=[]
    indexes={'extension':{},'runtime':{}}
    if windows:
        indexes['painel']={}
    extras=reference_files(windows)
    for f in sorted(root.rglob('*')):
        rel=f.relative_to(root)
        if f.is_symlink() or not f.resolve().is_relative_to(root.resolve()):
            raise ValueError('Linked distribution component')
        if rel.parts[:2]==('extension','_metadata') or f.is_dir():
            continue
        if not allowed(f):
            raise ValueError('Unsupported file '+str(f))
        key=rel.parts[0]
        if key in indexes:
            indexes[key][rel.relative_to(key).as_posix()]=sha256(f)
        elif key in binaries:
            if sha256(f)!=record[binaries[key]] or (not windows and not f.stat().st_mode & 0o111):
                raise ValueError('Changed executable '+key)
        elif key!='BUILD.json':
            if extras.pop(rel.as_posix(),None)!=sha256(f):
                raise ValueError('Unexpected or changed file '+str(rel))
            if not windows and key in ('orla-trabalho','orla-estudo') and not f.stat().st_mode & 0o111:
                raise ValueError('Profile launcher is not executable '+key)
        files.append(f)
    if extras:raise ValueError('Missing distribution files '+str(sorted(extras)))
    for name,actual in indexes.items():
        field = 'panelFiles' if name == 'painel' else name+'Files'
        if not actual or actual!=record.get(field):
            raise ValueError(name+' files differ from the build record')
    if windows and not {'Orla.Painel.exe','Orla.Painel.dll','WebView2Loader.dll',
                        'org.orla.painel.json','WebView2-LICENSE.txt','WebView2-NOTICE.txt'} <= indexes['painel'].keys():
        raise ValueError('Incomplete Windows panel')
    if indexes['runtime']['chrome'+suffix]!=record['engineHash'] or indexes['extension']['manifest.json']!=record['manifestHash']:
        raise ValueError('Inconsistent receipt')
    return files


def linux_archive(root, fork):
    if sys.platform!='linux':
        raise RuntimeError('Build the tarball on Linux to preserve executable permissions.')
    prefix='Orla-fork' if fork else 'Orla'
    name='Orla-Linux-fork-x64' if fork else 'Orla-Linux-x64'
    files=package_files(root, False)
    result=OUT/(name+'.tar.gz')
    # Exclude timestamps, uid/gid, permission escalation bits and builder names.
    with tempfile.TemporaryDirectory(dir=OUT,prefix='.archive-') as temp:
        path=Path(temp)/result.name
        with path.open('xb') as stream, gzip.GzipFile(filename='', mode='wb', fileobj=stream,
                                                     compresslevel=2,mtime=0) as packed:
            with tarfile.open(mode='w|',fileobj=packed,format=tarfile.PAX_FORMAT) as archive:
                for f in files:
                    info=tarfile.TarInfo(prefix+'/'+f.relative_to(root).as_posix())
                    st=f.stat()
                    info.size=st.st_size
                    info.mode=0o755 if st.st_mode & 0o111 else 0o644
                    with f.open('rb') as source:
                        archive.addfile(info,source)
        with tarfile.open(path,mode='r|gz') as archive:
            remaining={prefix+'/'+p.relative_to(root).as_posix():p for p in files}
            for member in archive:
                if not member.isfile() or member.name not in remaining:
                    raise ValueError('Unexpected entry in the archive')
                source=remaining.pop(member.name)
                with archive.extractfile(member) as entry:
                    h=hashlib.sha256()
                    for block in iter(lambda:entry.read(1024*1024),b''):
                        h.update(block)
                if h.hexdigest()!=sha256(source):
                    raise ValueError('Changed content '+member.name)
            if remaining:
                raise ValueError('Missing files in the archive')
        path.replace(result)
    line=sha256(result)+'  '+result.name
    (OUT/(name+'.sha256')).write_text(line+'\n',encoding='ascii',newline='\n')
    print('OK',len(files),'files',line,flush=True)


def main():
    p=argparse.ArgumentParser()
    p.add_argument('--tree',action='store_true')
    target=p.add_mutually_exclusive_group()
    target.add_argument('--windows',action='store_true')
    target.add_argument('--linux',action='store_true')
    target.add_argument('--linux-fork',action='store_true')
    windows_dir=p.add_mutually_exclusive_group()
    windows_dir.add_argument('--sakura',action='store_true')
    windows_dir.add_argument('--distribution',action='store_true')
    p.add_argument('--source',action='store_true')
    p.add_argument('--reports',action='store_true')
    p.add_argument('--hashes',action='store_true')
    p.add_argument('--hashes-dir',type=Path,help='Pasta com os pacotes finais desta versão')
    args=p.parse_args()
    if args.hashes_dir and not args.hashes:
        p.error('--hashes-dir exige --hashes')
    if args.distribution and not args.windows:
        p.error('--distribution requires --windows')
    if args.sakura and not (args.windows or args.linux):
        p.error('--sakura requires --windows or --linux')
    OUT.mkdir(exist_ok=True)
    if args.tree or args.source:tree()
    if args.windows:
        root=OUT/('Orla-Windows-x64' if args.distribution else 'Orla-Sakura' if args.sakura else 'Orla')
        make_zip('Orla-Windows-x64',root,package_files(root, True),'Orla')
    if args.linux or args.linux_fork:
        root=OUT/('Orla-fork' if args.linux_fork else 'Orla-Sakura' if args.sakura else 'Orla')
        linux_archive(root, args.linux_fork)
    if args.source:make_zip('Orla-fontes',ROOT,source_files(),'Orla')
    if args.reports:
        root=ROOT/'artifacts'
        files=sorted(f for f in root.rglob('*.json')
                     if f.parent in [root,root/'linux',root/'linux-fork',root/'bench-audit']
                     and report_name(f.name) and allowed(f))
        if any(file.stat().st_size > 16 * 1024**2 for file in files):
            raise ValueError("Oversized report")
        for name in ('orla','sakura','sakura-home','luar','orla-conceito','rail','opcoes','painel','privacidade','permissions','controls','window-pessoal','sessoes'):
            if (root/(name+'.png')).is_file():files.append(root/(name+'.png'))
        panel = root / "windows-panel.json"
        if panel in files:
            raw = panel.read_bytes()
            check_report(panel.name, raw)
            report = json.loads(raw)
            if not report["ok"]:
                raise ValueError("Incomplete panel run")
            for key, digest in report["images"].items():
                img = root / ("janela-" + key + ".png")
                if not allowed(img) or sha256(img) != digest:
                    raise ValueError("Panel image changed")
                files.append(img)
        for folder in ('linux','linux-fork'):
            for name in ('aplicativos','leitura','previa','divisao','nativa'):
                img=root/folder/('janela-'+name+'.png')
                if img.is_file():files.append(img)
        if (root/'resultado.html').is_file():files.append(root/'resultado.html')
        make_zip('Orla-evidencias',root,files,'artifacts')
    if args.hashes:
        release_hashes(args.hashes_dir or OUT)

if __name__=='__main__':
    main()
