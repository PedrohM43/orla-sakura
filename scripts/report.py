"""Build an offline, linkable report from local test outputs. No network access."""
import argparse
import datetime as dt
import json
from html import escape
from pathlib import Path

HOME = Path(__file__).resolve().parents[1]
ROOT = HOME / 'artifacts'
REPORT = ROOT / 'resultado.html'


def load(name):
    p = ROOT / (name + '.json')
    return json.loads(p.read_text(encoding='utf-8')) if p.is_file() else None


def pretty(number, decimals=0):
    return f"{number:,.{decimals}f}".translate(str.maketrans(',.', '.,'))


def result_link(name, title):
    return f'<a href="{escape(name)}.json">{escape(title)}</a>'


def integration(folder, system):
    data = load(folder + 'integration')
    windows = load(folder + 'launcher') or []
    if not data:
        return f'<h3>{system}</h3><p>Aguardando bateria local.</p>'
    runs = data['checks']
    passed = sum(x['passed'] is True for x in runs)
    status = 'pass' if passed == len(runs) and data.get('ok') else 'attention'
    failed = ', '.join(escape(x['name']) for x in runs if not x['passed'])
    warning = ('<p>Rever ' + failed + '.</p>') if failed else ''
    components = load(folder + 'components') or {}
    notes = ""
    payload = components.get("fullPayload", {})
    if (components.get('ok') and payload.get("engineHash") == (data.get("installed") or {}).get("engineHash")
            and payload.get("extensionFiles", {}).get("worker.js") == data.get("workerSHA256")
            and payload.get("extensionFiles", {}).get("app.js") == data.get("appSHA256")):
        check = ' Pacote de teste do atualizador aprovado.' if components.get("fullPayload",{}).get("installerTest") else ""
        notes = f'<p>{result_link(folder+"components","Testes de componentes")} · {components["typescriptPassed"]} em TypeScript e {components["rustPassed"]} em Rust.{check}</p>'
    version = dt.datetime.fromisoformat(data['started'].replace('Z', '+00:00')).strftime('%d/%m às %Hh%M UTC')
    profiles = ', '.join(escape(i['profile']) for i in windows)
    passed_names = {item["name"] for item in runs if item["passed"]}
    links = [(key, title) for key, title in (("dock", "Barra"), ("customize", "Personalização"),
                                            ("exceptions", "Exceções por site"))
             if key in passed_names and (load(folder + key) or {}).get("ok")]
    more = "".join(" · " + result_link(folder + key, title) for key, title in links)
    return f"""<article><header><h3>{system}</h3>
    <strong class="{status}">{passed} / {len(runs)}</strong></header>
    <p>Suítes de integração aprovadas.</p>{warning}
    <small>Início em {version}</small>
    <p>Perfis verificados em janela real</p><b>{profiles or 'Em verificação'}</b>
    {notes}
    <footer>{result_link(folder+'integration','Suítes')} · {result_link(folder+'launcher','Perfis')}{more}</footer></article>"""


def build_block():
    tally = load('linux/build') or {}
    tests = load('linux/native-objects') or {}
    patches = load('patchset') or {}
    linked = tally.get('linked', False)
    note = ('O executável foi vinculado. Consulte os ensaios de janela para confirmar a execução.'
            if linked else 'O executável completo do fork ainda não foi validado.')
    body = ''
    native = load('linux-fork/fork') or {}
    info = ''
    if native and linked:
        tasks = native.get('checks', [])
        count = sum(c.get("passed") is True for c in tasks)
        passed = bool(tasks and native.get("ok") and count == len(tasks))
        note = ('O motor compilado passou pelos testes locais em uma sessão gráfica virtual.'
                if passed else 'O motor foi vinculado. A validação em janela ainda tem pendências.')
        items = [('fork','Registro do motor'),('native-pages','Páginas internas'),('native-canvas','Canvas'),
                 ('native-dock','Barra nativa'),('window-panel','Painel'),('sandbox','Isolamento'),
                 ('integration','Integração'),('muse-linux','Muse'),('dns','Resolução DNS'),
                 ('doh','DNS sobre HTTPS'),('https','HTTPS'),('speech','Reconhecimento de fala'),
                 ('newtab','Aba interna do Chromium'),
                 ('dictionary','Dicionário local'),
                 ('components','Atualizador e componentes'),
                 ('network-sandbox','Serviço de rede'),('exceptions','Exceções por site')]
        links = [result_link('linux-fork/'+file, label) for file, label in items if load('linux-fork/'+file)]
        info = f"""<p>Linux x64 · Chromium {escape(native['version'])} · {count} de {len(tasks)} etapas aprovadas.</p>
        <footer>{' · '.join(links)}</footer>"""
        packed = (load("distributions") or {}).get("fork") or {}
        dns = packed.get("dns") or {}
        portable = (load("distributions") or {}).get("packages", {}).get("linux", {}).get("dns") or {}
        if (passed and packed.get("receiptSHA256") == native.get("receiptSHA256") and
                dns.get("blocked") == 2 and portable.get("blocked") == 0):
            info += f"""<p>Em uma rede isolada, o motor próprio bloqueou os dois destinos de rastreamento por
            CNAME antes do pedido HTTP e preservou as outras quatro páginas. O {result_link('linux/dns-control','motor portátil')}
            abriu as seis. O teste usou DNS local, sem extensão e com DNS seguro desativado nesse perfil.</p>"""
        if passed and packed.get("receiptSHA256") == native["receiptSHA256"]:
            info += '<p>A conferência do pacote do fork encontrou a mesma extensão e o mesmo código das suítes de integração das edições portáteis.</p>'
            cold = packed.get("coldStarts", {})
            if cold.get("trials") == 6 and cold.get("webOrigins") == 0:
                info += f"""<p>Em {result_link('linux-fork/repeated-newtab','seis aberturas seguidas')}
                com perfis novos, o navegador permaneceu 45 segundos na nova aba a cada vez.
                Nenhuma sessão registrou consultas de resolução ou tentativas externas em TCP ou UDP.</p>"""
            if packed.get("speech", {}).get("explicitRequest"):
                info += ('<p>Em dois perfis isolados, apenas o perfil com legendas ativadas tentou '
                         'buscar o componente de fala. A rede de teste impediu a conexão. A medição '
                         'não usou o microfone nem avaliou a transcrição de áudio.</p>')
            dictionary = load('linux-fork/dictionary') or {}
            earlier = load('linux-fork/before-dictionary') or {}
            if (packed.get("dictionary", {}).get("retry")
                    and earlier.get("sources") == dictionary.get("sources")
                    and earlier.get("trials") and earlier["trials"][0].get("dictionary")
                    and earlier.get("engineHash") != packed["engineHash"] == dictionary.get("engineHash")):
                info += f"""<p>O {result_link('linux-fork/before-dictionary','teste inicial do corretor')}
                identificou uma busca automática do dicionário. Na {result_link('linux-fork/dictionary','versão corrigida')},
                apenas o comando de tentar novamente nas configurações iniciou a consulta.
                A rede isolada impediu a transferência.</p>"""
            upstream = packed.get("chromiumNetwork", {})
            if upstream.get("passed"):
                info += f"""<p>Passaram {pretty(upstream['passed'])} testes em {upstream['groups']} grupos do
                {result_link('linux-fork/chromium-network', 'net_unittests do Chromium')}, em uma rede
                isolada com loopback e uma placa virtual sem saída para a internet. A seleção cobre resolução de nomes, IP e chaves
                de isolamento de rede e cache. Cada caso foi executado uma vez.</p>"""
            if upstream.get("sameTests"):
                info += f"""<p>O {result_link('linux-fork/chromium-network-loopback','primeiro ensaio')}
                usou apenas loopback. Ao incluir uma placa virtual, a
                {result_link('linux-fork/chromium-network-before-completion','segunda tentativa')}
                revelou uma resposta síncrona inesperada. Após a correção da ordem de conclusão,
                todos os casos da mesma seleção passaram.</p>"""
            if packed.get("loopback", {}).get("local") == 3:
                info += f"""<p>O {result_link('linux-fork/loopback', 'teste de rotas em rede isolada')}
                abriu três páginas locais em 127.0.0.1, 127.0.0.2 e ::1. As três responderam com HTTP 200
                sem consulta DNS ou verificação de rota IPv6. Um endereço de controle fora da faixa local
                acionou a verificação e a rede isolada recusou a conexão.</p>"""
            control = (load("distributions") or {}).get("packages", {}).get("linux", {})
            old = load("linux-fork/before-newtab") or {}
            builtin = load("linux-fork/newtab") or {}
            same = ("sources", "preferencesHash", "localStateHash", "flagsHash", "idleSeconds")
            if (packed.get("builtInTab") and old.get("googleBar") and not old.get("ok")
                    and old.get("engineHash") != packed["engineHash"] == builtin.get("engineHash")
                    and all(old.get(k) == builtin.get(k) for k in same)):
                info += f"""<p>Ao abrir a nova aba padrão do Chromium sem a extensão, o
                {result_link('linux-fork/before-newtab','motor anterior')} solicitou a barra do Google.
                A {result_link('linux-fork/newtab','versão corrigida')} carregou o mesmo componente visual
                sem pedidos externos. Os dois testes usaram uma rede isolada e perfis novos.</p>"""
            kernel = [r.get("kernelPackets", {}) for r in (packed, control)]
            if all(k.get("controls") == 2 and k.get("observed") == 0 for k in kernel):
                info += f"""<p>Os contadores do Linux registraram zero pacotes desde a abertura pelo iniciador,
                passando por {min(k['seconds'] for k in kernel)} segundos de repouso, até o encerramento.
                O teste usou uma rede virtual sem acesso à internet e detectou os três pacotes de controle
                antes e depois de cada sessão. Resultados do {result_link('linux/idle-packets','portátil')}
                e do {result_link('linux-fork/idle-packets','motor próprio')}.</p>"""
            strict = [r.get("doh", {}) for r in (packed, control)]
            if (all(t.get("outage") and t.get("plainQueries") == 0 for t in strict) and
                    [t.get("blocked") for t in strict] == [2, 0]):
                info += f"""<p>Com DNS seguro no modo estrito, a proteção contra CNAME do motor próprio
                bloqueou os mesmos dois destinos. Quando o provedor simulado respondeu 503, os dois
                motores recusaram o acesso. O servidor DNS comum não recebeu consultas para os seis
                nomes do ensaio. Consulte o {result_link('linux/doh-control','controle com DNS seguro')}.
                Este ensaio usa uma opção explícita. O modo inicial é automático.</p>"""
            if all(r.get("https", {}).get("warningBeforeFallback") for r in (packed, control)):
                info += f"""<p>Na rede isolada, os dois motores Linux trocaram um link HTTP por HTTPS e
                bloquearam um script inseguro. Quando a validação do certificado falhou, o navegador
                registrou um aviso antes de usar HTTP. Nenhum pedido em texto aberto chegou ao servidor
                durante a sessão. Veja os resultados da {result_link('linux/https','edição portátil')}
                e do {result_link('linux-fork/https','motor próprio')}.</p>"""
            for session in (packed.get('idleNetwork'), packed.get('extendedIdleNetwork')):
                if not session:
                    continue
                s = session["seconds"]
                name = 'linux-fork/network-gui' + (f'-{s}s' if s != 60 else '')
                info += (f'<p>{result_link(name,"Rede do fork")} · {pretty(s)} segundos em repouso. '
                         f'Origens web observadas, {session["urls"]}. Destinos externos via TCP, '
                         f'{session["externalTCP"]}. Via UDP, {session["externalUDP"]}.</p>')
    if 'total' in tally:
        done, total = tally['completed'], tally['total']
        measured = dt.datetime.fromisoformat(tally['measured']).strftime('%d/%m às %Hh%M UTC')
        percent = pretty(100 * done / total, 1)
        body = f"""<header><b>Compilação no Linux</b><strong>{percent}%</strong></header>
        <progress max="{total}" value="{done}" aria-label="Tarefas de compilação concluídas"></progress>
        <p>{pretty(done)} de {pretty(total)} tarefas em {measured}. A estimativa usa a contagem inicial do Ninja e desconta as tarefas restantes após cada retomada. Cada tarefa tem uma duração diferente.</p>"""
    return f"""<section id="motor"><h2>Chromium próprio</h2>
    {body}<p>Foram conferidos {len(tests.get('objects', {}))} objetos C++ de uma série de {patches.get('patches',0)} patches em {len(patches.get('files',{}))} arquivos. {note}</p>
    <footer>{result_link('linux/native-objects','Objetos compilados')} · {result_link('patchset','Aplicação dos patches')}</footer>{info}</section>"""


def background_comparison():
    """Compare observations only when the trial and final test settings match."""
    packed = (load('distributions') or {}).get('fork') or {}
    if not packed.get('shortIdleNetwork') or not packed.get('engineHash'):
        return ''
    rows = []
    pilot = None
    for name, label, field in (('network-gui-35s', 'Nova aba, 35 s', 'urls'),
                               ('active-network', 'Barra e Muse', 'externalWeb')):
        previous = 'linux-fork/before-' + name
        current = 'linux-fork/' + name
        a, b = load(previous), load(current)
        if not a or not b or b['engineHash'] != packed['engineHash']:
            return ''
        if pilot is None:
            pilot = a['engineHash']
        settings = ('flagsHash', 'preferencesHash', 'localStateHash', 'workerHash', 'mode')
        if (pilot == b['engineHash'] or pilot != a['engineHash']
                or any(not a.get(k) or a[k] != b.get(k) for k in settings)):
            return ''
        if field == 'urls' and not a['seconds'] == b['seconds'] == 35:
            return ''
        if field == 'externalWeb' and not len(a['checks']) == len(b['checks']) == 5:
            return ''
        phases = [('8 patches', previous, a)]
        if field == 'urls':
            for count, prefix in ((11, 'eleven'), (12, 'twelve'), (13, 'thirteen'), (14, 'fourteen')):
                step = 'linux-fork/' + prefix + '-' + name
                trial = load(step)
                if (trial and trial.get('engineHash') not in (None, pilot, b['engineHash'])
                        and trial.get('seconds') == 35 and trial.get('unchangedInventory')
                        and all(trial.get(k) == b.get(k) for k in (*settings, 'extensionFiles'))):
                    phases.append((f'{count} patches', step, trial))
        else:
            for count, prefix in ((13, 'thirteen'), (14, 'fourteen')):
                step = 'linux-fork/' + prefix + '-' + name
                trial = load(step)
                if (trial and trial.get('engineHash') not in (None, pilot, b['engineHash'])
                        and trial.get('runtimeCount') == b.get('runtimeCount')
                        and len(trial.get('checks', [])) == 5
                        and all(trial.get(k) == b.get(k) for k in (*settings, 'extensionFiles'))):
                    phases.append((f'{count} patches', step, trial))
        phases.append((f"{len((load('linux-fork/fork') or {}).get('patches', {}))} patches", current, b))
        for phase, path, data in phases:
            rows.append(f'<tr><th>{label}</th><td>{result_link(path,phase)}</td>'
                        f'<td>{len(data[field])}</td><td>{len(data["externalTCP"])}</td>'
                        f'<td>{len(data["externalUDP"])}</td></tr>')
    return f"""<section><h2>Conexões de fundo no motor próprio</h2>
    <p>O primeiro teste no Linux detectou acessos externos. As revisões seguintes limitaram consultas
    automáticas de componentes, horário e modo de IA do Google, além de downloads antecipados do catálogo
    de modelos e do reconhecimento de fala. O teste com janela ainda detectou buscas do logotipo e da barra do
    Google. Ao digitar, o motor também buscava o dicionário do corretor ortográfico. Os patches limitam
    essas consultas quando a rede em segundo plano está desligada.</p>
    <p>Com 14 patches, abrir um artigo em 127.0.0.1 ainda provocava uma verificação da rota IPv6
    para um endereço público. O evento UDP não comprova o envio de dados. A edição atual dispensa
    essa verificação ao receber um IP literal de loopback.</p>
    <div class="scroll"><table><thead><tr><th>Ensaio</th><th>Versão</th><th>Web</th>
    <th>TCP</th><th>UDP</th></tr></thead><tbody>{''.join(rows)}</tbody></table></div>
    <p>As contagens são de origens web e destinos externos distintos. Os perfis começaram com as
    mesmas preferências, opções de rede e serviço de fundo da extensão. A interface também mudou
    entre os testes. O registro de conexões não revela o conteúdo criptografado nem comprova
    que a finalidade era telemetria.</p></section>"""


def privacy_signals():
    data = load("distributions") or {}
    rows, headers = [], []
    for folder, system, package in (
            ("", "Windows", data.get("packages", {}).get("win32", {})),
            ("linux/", "Linux portátil", data.get("packages", {}).get("linux", {})),
            ("linux-fork/", "Linux próprio", data.get("fork", {}))):
        checks = package.get("fingerprint")
        run = load(folder + "integration") or {}
        if not checks or package.get("receiptSHA256") != (run.get("installed") or {}).get("receiptSHA256"):
            continue
        worker = "Sim" if checks["workerFour"] else "Não"
        rows.append(f'<tr><th>{result_link(folder + "fingerprint", system)}</th>'
                    f'<td>{len(checks["standardChanges"])} / 5</td>'
                    f'<td>{len(checks["strictChanges"])} / 3</td><td>{worker}</td></tr>')
        https = package.get("https", {})
        if https.get("restored"):
            before = https["standardHints"]
            headers.append(f'<p>{result_link(folder + "https", system)} · O servidor recebeu '
                           f'{before["page"]} de 6 cabeçalhos no documento e {before["fetch"]} de 6 na '
                           'requisição da página em modo padrão. Nos modos rigoroso e agressivo, '
                           'nenhum dos seis chegou. A configuração padrão recuperou o resultado inicial.</p>')
    if not rows:
        return ''
    return f"""<section><h2>Identificação do dispositivo</h2>
    <div class="scroll"><table><thead><tr><th>Plataforma</th><th>Padrão</th>
    <th>Rigoroso</th><th>Worker</th></tr></thead><tbody>{''.join(rows)}</tbody></table></div>
    <p>Padrão indica quantas respostas mudaram com a proteção JavaScript ativa, entre CPU, memória,
    áudio, dados detalhados do navegador e WebGL. Rigoroso conta mudanças adicionais de fonte, fuso
    e deslocamento de horário. Um valor já normalizado permanece fora da contagem. Worker indica
    se o processo de teste também informou 4 núcleos e 4 GiB na tarefa em segundo plano.</p>
    <p>São observações locais. A contagem não estima a chance de identificar uma pessoa.</p>
    {''.join(headers)}</section>"""


def paired_pages(visits):
    def state(item):
        labels = {"rendered": "Abriu", "challenge": "Verificação", "inconclusive": "Inconclusivo",
                  "http": "Resposta recusada", "error": "Falha"}
        result = "Tempo esgotado" if item.get("error") == "TIMEOUT" else labels.get(item["result"], "Falha")
        code = item.get("status")
        return f"{result} · {int(code)}" if code else result

    rows = []
    totals = {k: 0 for k in ("orla", "reference")}
    for visit in sorted(visits, key=lambda v: all(v[k]["result"] == "rendered" for k in totals)):
        cells = []
        for key in totals:
            page = visit[key]
            blocked = int(page["blockedRequests"])
            totals[key] += blocked
            cells.append(f"<td>{state(page)}</td><td>{blocked}</td>")
        rows.append(f'<tr><th scope="row">{escape(visit["domain"])}</th>{"".join(cells)}</tr>')
    return f"""<details id="comparacao"><summary>Ver os {len(rows)} sites e os bloqueios por página</summary>
    <p>As páginas com alguma falha aparecem primeiro. Quando há resposta, o código HTTP aparece ao lado do resultado.
    Houve {totals['orla']} pedidos bloqueados pelo cliente no Orla e {totals['reference']} no controle.
    Uma página pode repetir pedidos. Esse total não indica quantos anúncios distintos foram bloqueados.</p>
    <div class="scroll" tabindex="0" role="region" aria-label="Comparação dos sites">
    <table><thead><tr><th scope="col">Site</th><th scope="col">Orla</th><th scope="col">Bloqueios no Orla</th>
    <th scope="col">Controle</th><th scope="col">Bloqueios no controle</th></tr></thead>
    <tbody>{''.join(rows)}</tbody></table></div></details>"""


def sites():
    apps = load('app-sites') or []
    online = (load('compat') or {}).get('online', [])
    ok = sum(r.get('result') == 'rendered' for r in online)
    simulated = (load("compat-offline") or {}).get("offlineSummary",{})
    trial = ""
    if simulated:
        trial = f'<p>Em {simulated["privacyHeadersOnly"]} de {simulated["distinctSites"]} origens simuladas, a navegação inicial acionou somente a regra de cabeçalhos de privacidade.</p>'
    pair = load("web-pair") or {}
    matches = (load("integration") or {}).get("installed") or {}
    comparison = ""
    if (pair.get("complete") and pair.get("receiptSHA256") and
            pair["receiptSHA256"] == matches.get("receiptSHA256") and len(pair.get("visits", [])) == 50):
        results = pair["summary"]
        windows = results["both"] + results["orlaOnly"]
        control = results["both"] + results["referenceOnly"]
        failed = [escape(v["domain"]) for v in pair["visits"] if
                  v["orla"]["result"] != "rendered" and v["reference"]["result"] == "rendered"]
        review = f'<p>Rever no Orla · {", ".join(failed)}.</p>' if failed else ""
        comparison = f"""<h3>Mesmos 50 sites, com e sem a extensão</h3>
        <p>O Orla renderizou {windows} páginas e o motor de controle renderizou {control}. Os dois usaram perfis novos do mesmo Chromium, alternando a ordem das visitas.</p>
        <div class="scroll"><table><thead><tr><th>Nos dois</th><th>Só no Orla</th><th>Só no controle</th><th>Em nenhum</th></tr></thead>
        <tbody><tr><td>{results['both']}</td><td>{results['orlaOnly']}</td><td>{results['referenceOnly']}</td><td>{results['neither']}</td></tr></tbody></table></div>
        {review}<p>Decisão por status HTTP, pintura inicial, presença de texto e ausência de sinais de desafio. A medida cobre a página inicial em um acesso. Variações de rede e conteúdo podem mudar o resultado.</p>
        {paired_pages(pair["visits"])}
        <footer>{result_link('web-pair','Dados da comparação em JSON')}</footer>"""
    badges = []
    for row in apps:
        code = int(row.get('http') or 0)
        status = f'HTTP {code}' if code else 'Sem resposta'
        if row.get('challenge'):
            status = 'Verificação'
        elif row.get('compatibilityWarning'):
            status = 'Aviso do site'
        elif code and code < 400 and (not row.get('rendered') or row.get('error')):
            status = 'Inconclusivo'
        passed = 200 <= code < 300 and status == f'HTTP {code}'
        badges.append(f"""<li><span>{escape(row['host'])}</span>
        <b class="{'pass' if passed else 'attention'}">{status}</b></li>""")
    badges = ''.join(badges)
    links = []
    checked = (load("distributions") or {}).get("packages", {}).get("win32", {})
    split = load("whatsapp-split") or {}
    split_note = ""
    if (split.get("receiptSHA256") and split.get("receiptSHA256") == matches.get("receiptSHA256")
            and split.get("http") == 200 and all(split.get(k) is True for k in (
                "online", "ok", "split", "appFirst", "login", "appSurvived", "homeSurvived"))):
        split_note = f"""<p>Em um {result_link('whatsapp-split','teste separado no Windows')},
        o botão do WhatsApp abriu a tela pública de entrada à esquerda da aba original.
        Ao desfazer a divisão, o Orla manteve as duas abas e devolveu o foco à original.
        Nenhuma conta foi vinculada.</p>"""
    social = checked.get("socialRail")
    if social:
        split_note += f"""<p>No {result_link('social-rail', 'teste com o app em foco')}, a barra
        reabriu a mesma aba em {social['reopened']} de {social['checked']} serviços. O teste procurou a
        tela de entrada de WhatsApp, Instagram, Discord e Telegram e a identificou em {social['signins']}.
        Não houve autenticação nem envio de mensagens.</p>"""
        if social.get("initialSignins") == 3:
            split_note += f"""<p>O {result_link('social-rail-pilot', 'ensaio inicial')} parou ao aguardar
            a tela de entrada do WhatsApp. Na {result_link('social-rail-passive', 'primeira volta pelos quatro sites')},
            todos retornaram à mesma aba. O WhatsApp respondeu com HTTP 200, mas a verificação não
            reconheceu a tela de entrada. As medições ocorreram em horários e perfis diferentes.</p>"""
    layout = checked.get("whatsappLayout")
    if layout:
        observations = []
        for key in ("split", "full"):
            view = layout[key]
            found = any(view[field] for field in ("loginText", "visibleActions", "instructions"))
            label = "com sinais de entrada" if found else "sem sinais de entrada reconhecidos"
            observations.append(f"{view['width']} px {label}")
        split_note += f"""<p>Na {result_link('whatsapp-layout', 'comparação de larguras do WhatsApp')},
        a mesma página foi exibida em {' e '.join(observations)}. O site respondeu com HTTP 200
        e a aba permaneceu aberta ao encerrar a divisão. A comparação não identifica a causa da diferença
        entre as visitas.</p>"""
    if checked.get("appSites") and load("app-sites-run"):
        links.append(result_link('app-sites-run', 'Versão testada nos seis serviços'))
    for path, name in [('muse-prompt','Janela do Windows'), ('linux/muse-linux','Conexão local no Linux'),
                       ('linux/window-panel','Atalhos e barra fixa')]:
        if load(path):
            links.append(result_link(path, name))
    more = f'<footer>{" · ".join(links)}</footer>' if links else ''
    return f"""<section id="apps"><h2>Aplicativos e navegação</h2><ul>{badges}</ul>
    <p>Uma visita a cada página pública em perfil de teste. A resposta HTTP não verifica mensagens, chamadas, autenticação nem respostas de IA. O painel do Muse prepara uma prévia local. A API opcional exige confirmação de cada envio. Os testes usaram respostas simuladas, sem consulta autenticada.</p>
    {split_note}{trial}<p>No primeiro ensaio online com a amostra ajustada, {ok} de {len(online)} páginas iniciais renderizaram. A simulação das regras de rede e os acessos reais são ensaios separados.</p>
    <footer>{result_link('app-sites','Serviços')} · {result_link('compat','Amostra online')} · {result_link('compat-offline','Simulação')}</footer>{more}{comparison}</section>"""


def audits():
    lines, details = [], []
    for folder, system in [('', 'Windows'), ('linux/', 'Linux'), ('linux-fork/', 'Linux próprio')]:
        paths = list((ROOT / folder).glob("network-gui*.json"))
        if not paths:
            continue
        files = [(load(folder + p.stem), p.stem) for p in paths]
        build = load(folder + 'integration') or {}
        def quality(pair):
            data, name = pair
            receipt = (build.get("installed") or {}).get("receiptSHA256")
            packaged = bool(receipt and data.get("receiptSHA256") == receipt)
            matches = data.get("appHash", "") == build.get("appSHA256") and data.get("workerHash", "") == build.get("workerSHA256")
            return (packaged, matches, data.get('seconds', 0), data.get("date",""))
        data, name = max(files, key=quality)
        identified = data.get('appHash') and data.get('workerHash') and build.get('appSHA256')
        same = identified and data['appHash'] == build['appSHA256'] and data['workerHash'] == build.get('workerSHA256')
        if same and data.get("receiptSHA256") and (build.get("installed") or {}).get("receiptSHA256") == data["receiptSHA256"]:
            detail = 'o inventário desta medição corresponde ao pacote testado.'
        elif same:
            detail = 'interface e serviço de fundo iguais aos da bateria local.'
        elif data.get('workerHash') and build.get('workerSHA256') and data['workerHash'] != build['workerSHA256']:
            detail = 'edição anterior, com outra versão do serviço de fundo.'
        else:
            detail = 'não foi possível confirmar a equivalência com a bateria local.'
        if any(host.lower().startswith("wpad:") for host in data.get("hosts", [])):
            detail += ' O resolvedor registrou WPAD, que participa da descoberta automática de proxy.'
        details.append(f'<p>{system} · {detail}</p>')
        urls = len(data.get('urls',[]))
        tcp = len(data.get('externalTCP',[]))
        udp = len(data["externalUDP"]) if "externalUDP" in data else '—'
        duration = data['seconds']
        time = f'{duration // 60} min' if not duration % 60 else f'{duration} s'
        lines.append(f'<tr><th>{result_link(folder+name,system)}</th><td>{time}</td><td>{urls}</td><td>{tcp}</td><td>{udp}</td></tr>')
    return f"""<section id="rede"><h2>Rede em repouso</h2>
    <p>Sessão mais longa com a interface testada, quando disponível. Perfil limpo e sem navegação.</p>
    <div class="scroll"><table><thead><tr><th>Plataforma</th><th>Tempo</th><th>Web</th><th>TCP</th><th>UDP</th></tr></thead>
    <tbody>{''.join(lines)}</tbody></table></div>
    {''.join(details)}
    <p>Contagem de origens web e destinos de conexão externos distintos no NetLog do navegador. Um traço indica dado ausente. A medição não cobre todos os processos do sistema nem comprova ausência permanente de telemetria.</p></section>"""


def platform_notes():
    matched = load("distributions")
    status = ''
    if matched and matched.get("ok"):
        for name, directory in [('win32',''), ('linux','linux/')]:
            meta = matched.get('packages',{}).get(name, {})
            tests = load(directory+'integration') or {}
            if (not tests.get('ok') or not meta.get('tested') or meta['tested'] != tests.get('finished') or
                    meta.get('extensionFiles',{}).get('app.js') != tests.get('appSHA256') or
                    meta.get('extensionFiles',{}).get('worker.js') != tests.get('workerSHA256')):
                return '<p>A comparação dos pacotes com a última bateria ainda está pendente.</p>'
        n = matched.get('identicalAssets', 0)
        count = matched.get('identicalSuites', 0)
        verified = (f' As duas baterias usaram as mesmas {count} suítes. Os arquivos de interface, '
                    f'manifesto e serviço de fundo conferem com os registros de teste.') if count else ''
        engines = [matched['packages'][k].get('runtimeCount') for k in ('win32','linux')]
        if all(engines):
            verified += f' A conferência também cobriu {engines[0]} arquivos do motor no Windows e {engines[1]} no Linux.'
        status = f'<p>Os {n} arquivos da extensão coincidem entre Windows e Linux.{verified} {result_link("distributions","Verificação dos pacotes")}</p>'
        source = matched.get("source")
        if source:
            references = []
            for key, folder, name in [('win32', '', 'Windows'), ('linux', 'linux/', 'Linux')]:
                rebuild = load(folder + "source-rebuild") or {}
                receipted = matched["packages"][key].get("rebuild") or {}
                if (rebuild.get("identicalBinaries") and rebuild.get("sha256") == source["sha256"] and
                        rebuild.get("finished") == receipted.get("finished") and receipted.get("executables") == 3):
                    references.append(result_link(folder+"source-rebuild", name))
            if len(references) == 2:
                status += f"""<h3>Recompilação em pastas limpas</h3>
                <p>Os dois sistemas usaram o mesmo ZIP com {source['files']} arquivos de código, recursos e documentação.
                Cada compilação reproduziu os {n} arquivos da extensão e os três executáveis do Orla byte por byte
                com as ferramentas registradas. O teste não recompilou o Chromium.</p>
                <footer>{' · '.join(references)}</footer>"""
    return status


def sidebar_sessions():
    results = load("distributions") or {}
    packages = results.get("packages", {})
    rows = []
    editions = ((packages.get("win32"), "", "Windows"),
                (packages.get("linux"), "linux/", "Linux portátil"),
                (results.get("fork"), "linux-fork/", "Linux próprio"))
    runs = [(pkg, folder, name, "sidebarSession", "sidebar-session") for pkg, folder, name in editions]
    runs.append((results.get("fork"), "linux-fork/", "Linux próprio, repetição",
                 "sidebarConfirmation", "sidebar-confirmation"))
    for package, folder, title, key, filename in runs:
        session = (package or {}).get(key)
        data = load(folder + filename) or {}
        if not session or not data.get("ok") or package["receiptSHA256"] != data.get("receiptSHA256"):
            continue
        if not all(data.get(name) == value for name, value in session.items()):
            continue
        rows.append(f"""<tr><th>{result_link(folder + filename, title)}</th>
        <td>{session['elapsedSeconds'] // 60} min</td><td>{session['splits']}</td>
        <td>{session['draftChecks']}</td><td>{session['previews']}</td><td>{session['crashes']}</td></tr>""")
    if not rows:
        return ''
    evidence = []
    windows = []
    idle = []
    for package, folder, title in editions:
        trial = (package or {}).get("sidebarIdle")
        if trial and trial.get("unchangedDraft") and trial.get("controlReloaded"):
            age = trial["draftAge"]
            idle.append(f'<tr><th>{result_link(folder + "sidebar-idle", title)}</th>'
                        f'<td>{age // 60} min {age % 60} s</td><td>Preservado</td><td>Recarregada</td></tr>')
        test = (package or {}).get("appWindows")
        if test and test.get("independentSplits") and test.get("separateProfile") and test.get("restoredOrder"):
            windows.append(result_link(folder + "app-windows", title))
        session = (package or {}).get("panelWorkflow")
        if session and session.get("excerptOnly") and session.get("restored"):
            evidence.append(result_link(folder + "panel-workflow", title))
    panel = ""
    if evidence:
        panel = f"""<p>Com a barra aberta durante a leitura, a prévia do Muse incluiu o trecho
        selecionado do artigo. Os campos de formulário e a conversa simulada do outro lado da tela
        ficaram de fora. A mensagem digitada permaneceu na aba após desfazer a divisão.</p>
        <footer>{' · '.join(evidence)}</footer>"""
    demo = (packages.get("win32") or {}).get("windowsPanel")
    if demo and demo.get("reused") and demo.get("excerptOnly"):
        panel += f"""<h3>Onde abrir o painel no Windows</h3>
        <p>Na nova aba, use o <b>+</b> da coluna esquerda e escolha <b>Manter barra ao navegar</b>.
        Use <b>Alt+Shift+O</b> para abrir o painel ou <b>Alt+Shift+M</b> para o Muse.
        O teste usou um artigo e uma lista de leitura locais. Ao abrir a divisão, o Orla
        reaproveitou a aba da lista. Clique para ampliar cada etapa.</p>
        <footer><a href="janela-adicionar.png">Adicionar um app</a> ·
        <a href="janela-painel.png">Fixar a barra</a> ·
        <a href="janela-muse.png">Preparar o resumo</a> ·
        <a href="janela-divisao.png">Dividir a tela</a> ·
        {result_link('windows-panel', 'Teste da janela')}</footer>"""
    prior = (results.get("fork") or {}).get("previousSidebar")
    note = ""
    if prior:
        note = f"""<p>Na {result_link('linux-fork/initial-sidebar-session', 'compilação Linux anterior')},
        duas páginas de teste fecharam de forma inesperada após {prior['cycles']} ciclos completos.
        O teste registrou {prior['crashes']} falhas de página. A causa continua em aberto.</p>"""
    pause = ""
    if idle:
        pause = f"""<h3>O que acontece depois de meia hora sem usar a barra?</h3>
        <p>O teste deixou duas conversas simuladas em segundo plano. Ao voltar à barra, a mensagem
        digitada no WhatsApp continuava na mesma aba. O Orla suspendeu a aba do Discord sem rascunho e
        a recarregou quando o teste voltou a abri-la. O relógio e o prazo padrão de suspensão foram mantidos.</p>
        <div class="scroll"><table id="pausa"><thead><tr><th>Edição</th><th>Tempo do rascunho em segundo plano</th>
        <th>Rascunho</th><th>Aba sem edição</th></tr></thead><tbody>{''.join(idle)}</tbody></table></div>"""
    compiled = results.get("fork") or {}
    if windows:
        panel += f"""<h3>O mesmo aplicativo em duas janelas</h3>
        <p>As duas janelas usaram o mesmo atalho e mantiveram rascunhos diferentes.
        Desfazer a divisão em uma delas preservou a outra. Ao reiniciar, o Orla recuperou
        o atalho e a posição escolhida. Um segundo perfil não tinha o atalho nem os dados locais do site
        de teste.</p><footer>{' · '.join(windows)}</footer>"""
    if compiled.get("sidebarIdleConfirmation"):
        pause += f"""<p>Na {result_link('linux-fork/sidebar-idle-confirmation','segunda pausa de meia hora')}
        com o motor próprio, um perfil novo voltou a preservar o rascunho e a suspender a aba vazia.</p>"""
    interrupted = compiled.get("interruptedSidebarIdle")
    if interrupted:
        pause += f"""<p class="attention">A edição anterior do motor compilado completou
        {result_link('linux-fork/graphics-sidebar-session', 'uma hora de alternância ativa')}, mas falhou em
        {result_link('linux-fork/interrupted-sidebar-idle', 'dois ensaios de repouso')}.
        Na {result_link('linux-fork/graphics-idle-retest', 'segunda tentativa')}, duas páginas falharam
        ao acumular 61 quadros pendentes. Outra falhou ao reagendar uma tarefa em segundo plano.
        O {result_link('linux-fork/before-sidebar-window','teste curto com janela')} também registrou a fila de 61 quadros.</p>"""
    if compiled.get("presentationTrials"):
        pause += f"""<p>Passaram os testes curtos com o
        {result_link('linux-fork/frames-trial-pilot', 'ajuste na fila de quadros')} e com o
        {result_link('linux-fork/worker-trial-pilot', 'primeiro ajuste no temporizador')}.
        Uma página ainda falhou no {result_link('linux-fork/worker-trial-idle', 'ensaio mais longo')},
        antes dos cinco minutos. O mesmo problema interrompeu a
        {result_link('linux-fork/worker-trial-window', 'janela gráfica anterior')} após a verificação de 25 minutos.
        Essa revisão completou {result_link('linux-fork/worker-trial-session', 'uma hora de uso ativo')}.
        A falha em repouso exigiu um teste separado.
        O motor agora também preserva o prazo de repouso durante
        o período em que o navegador mantém a tarefa ativa sem novos eventos.</p>"""
    audits = compiled.get("presentationTrials", {}).get("audits", {})
    if len(audits) == 2:
        pause += f"""<p>As janelas com a nova aba ociosa por seis horas, tanto
        {result_link('linux-fork/graphics-network-gui-21600s','com 15 patches')} quanto
        {result_link('linux-fork/worker-trial-network-gui-21600s','com o primeiro ajuste no temporizador')},
        não mostraram conexões externas no registro do navegador.
        Essas sessões de rede não incluíam os aplicativos abertos.</p>"""
    blink = compiled.get("chromiumFrames")
    if blink:
        pause += f"""<p>No {result_link('linux-fork/chromium-frames-initial-runtime', 'primeiro ensaio de controle')},
        o programa de testes não carregou os dados de inicialização do V8. Dos 46 casos, 26 passaram,
        dois foram interrompidos e 18 ficaram sem execução.</p>
        <p>Em um ensaio isolado com o V8 carregado, o ambiente dos testes gráficos ainda era
        incompatível com a fila de eventos dos service workers. Usando o programa original do
        Chromium para cada grupo, passaram
        {result_link('linux-fork/chromium-frames', str(blink['passed']) + ' testes do Blink')},
        incluindo os {result_link('linux-fork/chromium-frames-before', str(blink['before']) + ' casos anteriores')}
        e seis testes novos. Os ensaios usam páginas simuladas e não medem a estabilidade de sites com login.</p>"""
    desktop = compiled.get("sidebarWindow")
    if desktop:
        pause += f"""<p>Na {result_link('linux-fork/sidebar-window', 'sessão com janela gráfica do Linux')},
        o teste abriu os aplicativos pela barra nativa de {desktop['width']} px. Após a pausa, a aba sem edição
        foi recarregada. O texto no outro aplicativo permaneceu intacto, inclusive após voltar à tela dividida
        e completar uma hora de uso. As páginas eram simuladas e a janela rodou em Xvfb.</p>"""
    return f"""<section id="barra"><h2>Uma hora alternando aplicativos</h2>
    <p>Em cada ciclo, o teste abriu dois aplicativos pela barra e voltou à página inicial.
    Conferiu os textos digitados e revisou uma pergunta no Muse sem enviar.
    As cinco páginas simuladas carregaram uma vez cada. A sessão terminou com as seis abas originais.</p>
    <div class="scroll"><table><thead><tr><th>Edição</th><th>Tempo</th><th>Divisões</th>
    <th>Rascunhos conferidos</th><th>Prévias</th><th>Falhas de página</th></tr></thead>
    <tbody>{''.join(rows)}</tbody></table></div>
    <p>Cada verificação releu um dos cinco rascunhos de teste. Essas sessões não usaram contas
    nem serviços reais. Clique no nome de uma edição para ver os registros dos ciclos.</p>{note}{panel}{pause}</section>"""


def active_network():
    rows = []
    for folder, system in [('', 'Windows'), ('linux/', 'Linux'), ('linux-fork/', 'Linux próprio')]:
        test = load(folder+'active-network')
        current = load(folder+'integration') or {}
        if not test or test.get('appHash') != current.get('appSHA256') or test.get('workerHash') != current.get('workerSHA256'):
            continue
        rows.append(f"""<tr><th>{result_link(folder+'active-network',system)}</th>
            <td>{len(test['checks'])}</td><td>{len(test['externalWeb'])}</td>
            <td>{len(test['externalTCP'])}</td><td>{len(test['externalUDP'])}</td></tr>""")
    if not rows:
        return ''
    return f"""<section><h2>Rede ao usar a barra e o Muse</h2>
    <p>O teste trocou a paisagem, adicionou e retirou um site da barra, revisou uma pergunta e preparou duas prévias. Uma página local serviu de controle. Nenhuma pergunta foi enviada.</p>
    <div class="scroll"><table><thead><tr><th>Plataforma</th><th>Etapas</th><th>Web</th><th>TCP</th><th>UDP</th></tr></thead>
    <tbody>{''.join(rows)}</tbody></table></div>
    <p>Os números da rede contam destinos externos no NetLog em sessão sem janela, controlada localmente. A página de teste e as consultas de resolução de nomes aparecem nos registros de cada sistema.</p></section>"""


def sandbox():
    findings = []
    for folder, system in [('', 'Windows'), ('linux/', 'Linux')]:
        evidence = load(folder + 'sandbox')
        if not evidence:
            continue
        label = result_link(folder + 'sandbox', system)
        if not evidence.get('rendererChecksPassed'):
            findings.append(f'<p>{label} · Diagnóstico de renderização inconclusivo.</p>')
        elif system == 'Windows':
            win = evidence['windows']
            network = ('O serviço de rede não tem sandbox próprio nesta execução.' if win['network'] == 'Not Sandboxed'
                       else 'Categoria do serviço de rede segundo o Chromium — ' + escape(win['network']) + '.')
            findings.append(f'<p>{label} · O motor isolou os sites por processo e indicou restrição de execução nos {win["renderers"]} renderizadores registrados. {network}</p>')
        else:
            linux = evidence['linux']
            findings.append(f'<p>{label} · Isolamento por site e filtro Seccomp-BPF ativos. A primeira camada informada foi {escape(linux["firstLayer"])}.</p>')
    verified = []
    packages = load("distributions") or {}
    for folder, code, name in [('', 'win32', 'Windows'), ('linux/', 'linux', 'Linux'),
                               ('linux-fork/', 'fork', 'Linux próprio')]:
        meta = packages.get('fork') if code == 'fork' else packages.get('packages', {}).get(code)
        if not packages.get("ok") or not meta:
            continue
        tests = load(folder + "integration") or {}
        installed = tests.get("installed") or {}
        if (not tests.get("ok") or meta.get("tested") != tests.get("finished") or
                meta.get("receiptSHA256") != installed.get("receiptSHA256")):
            continue
        sandboxed = meta.get("networkSandbox") or {}
        diag = load(folder + "network-sandbox") or {}
        network = 'AppContainer' if code == 'win32' else 'Seccomp e NoNewPrivs'
        if not (sandboxed.get("profiles") == 3 and diag.get("isolated") and diag.get("ok") and
                not diag.get("probe") and diag.get("engineHash") == meta.get("engineHash")):
            continue
        links = [result_link(folder+"network-sandbox", "Controle HTTP")]
        file = folder + ("windows-archive" if code == "win32" else "linux-archive")
        check = load(file) or {}
        if (meta.get("extractionTest", {}).get("profiles") == 3 and check.get("ok") and
                check.get("archiveSHA256") == meta.get("archiveSHA256")):
            links.append(result_link(file, "Primeira abertura após extração"))
        repeat = " O teste em repouso repetiu a verificação no início e no fim." if sandboxed.get("samples") == 2 else ""
        verified.append(f'<p><b>{name}</b> · {network} nos três perfis.{repeat}</p><footer>{" · ".join(links)}</footer>')
    if verified:
        findings += ['<h3>Serviço de rede nos pacotes conferidos</h3>', *verified]
    if not findings:
        return ''
    return '<section id="isolamento"><h2>Isolamento</h2>' + ''.join(findings) + '<p>Leitura das páginas de diagnóstico do Chromium em perfis descartáveis. O teste cobre os processos visíveis naquele momento.</p></section>'


def memory():
    rows, refs, times, opens, pairs = [], [], [], [], []
    tested = load('integration') or {}
    sessions = [load(name) or {} for name in ('bench-sakura', 'bench-sakura-mixed')]
    current = all(data.get('summary', {}).get('Brave') and
                  data.get('appSHA256') == tested.get('appSHA256') and
                  data.get('workerSHA256') == tested.get('workerSHA256') for data in sessions)
    builds = load('bench-conditions') or {}
    if tested and (not current or not builds.get("runtimeInventoryHash")):
        return '<section id="memoria"><h2>Memória com dez abas</h2><p>Comparação da versão atual ainda pendente.</p></section>'
    prefix = 'bench-sakura' if current else 'bench'
    for suffix, scenario in [('', 'Mesmo site'), ('-mixed','Sites distintos')]:
        name = prefix+suffix
        report = load(name) or {}
        result = report.get('summary')
        if not result:
            continue
        a, b = result['Orla'], result['Brave']
        difference = (a['uss']/b['uss'] - 1)*100
        delta = ('+' if difference > 0 else '') + pretty(difference,1)
        rows.append(f"""<tr><th>{escape(scenario)}</th>
        <td>{pretty(a['uss']/2**20,1)}</td><td>{pretty(b['uss']/2**20,1)}</td>
        <td>{delta}%</td></tr>""")
        times.append(f"""<tr><th>{escape(scenario)}</th>
        <td>{pretty(a['launchMs'])}</td><td>{pretty(b['launchMs'])}</td>
        <td>{pretty(a['loadMs'])}</td><td>{pretty(b['loadMs'])}</td></tr>""")
        if report.get('reopen'):
            opens.append(f"""<tr><th>{escape(scenario)}</th>
            <td>{pretty(a['firstMs'])}</td><td>{pretty(b['firstMs'])}</td>
            <td>{pretty(a['reopenFirstMs'])}</td><td>{pretty(b['reopenFirstMs'])}</td></tr>""")
        refs.append(result_link(name,scenario))
        by_round = {}
        for row in report.get("runs", []):
            by_round.setdefault(row["i"], {})[row["name"]] = row
        if len(by_round) == report.get("rounds") and all(set(r) == {"Orla","Brave"} for r in by_round.values()):
            series = []
            lower = 0
            for i, trials in sorted(by_round.items()):
                o, b = trials["Orla"], trials["Brave"]
                lower += o["uss"] < b["uss"]
                series.append(f"""<tr><th scope="row">{int(i)}</th>
                <td>{pretty(o["uss"]/2**20, 2)}</td><td>{pretty(b["uss"]/2**20, 2)}</td>
                <td>{pretty(o["launchMs"])}</td><td>{pretty(b["launchMs"])}</td>
                <td>{pretty(o["loadMs"])}</td><td>{pretty(b["loadMs"])}</td></tr>""")
            pairs.append(f"""<details><summary>{escape(scenario)} · Ver {len(by_round)} rodadas</summary>
            <p>O Orla usou menos memória exclusiva em {lower} de {len(by_round)} rodadas. O primeiro navegador alternou a cada rodada.</p>
            <div class="scroll"><table><thead><tr><th rowspan="2">Rodada</th>
            <th colspan="2">Memória (MiB)</th><th colspan="2">Abertura (ms)</th><th colspan="2">Lote (ms)</th></tr>
            <tr>{'<th>Orla</th><th>Brave</th>'*3}</tr></thead><tbody>{''.join(series)}</tbody></table></div></details>""")
    conditions = load('bench-conditions') if current else None
    detail = ''
    if conditions and conditions.get('ok'):
        refs.append(result_link('bench-conditions', 'Carga do computador'))
        detail = f"""<p>Foram {conditions['roundsPerBrowser']} rodadas por navegador em cada cenário. Antes do teste, a máquina registrou {pretty(conditions['before']['cpuPercent'], 1)}% de utilização da CPU. O valor inclui outros processos. O teste iniciou cada motor diretamente e deixou de fora o tempo do iniciador e do preparo de permissões.</p>"""
        if any(num for key in ("existingBefore", "existingAfter") for num in conditions.get(key,{}).values()):
            detail += '<p>Havia outros processos de pelo menos um desses executáveis. O compartilhamento de páginas de memória pode reduzir o valor de memória exclusiva.</p>'
    stage = 'Sakura' if current else 'antes da inclusão do tema de anime'
    repeat = ''
    if opens:
        repeat = f"""<h3>Até a primeira página, em milissegundos</h3>
        <p>O primeiro uso começa com um perfil novo. A reabertura usa o mesmo perfil temporário após o ensaio de memória. As duas medições terminam quando a página local carrega.</p>
        <div class="scroll"><table>
        <thead><tr><th rowspan="2">Cenário</th><th colspan="2">Primeiro uso</th><th colspan="2">Reabertura</th></tr>
        <tr><th>Orla</th><th>Brave</th><th>Orla</th><th>Brave</th></tr></thead>
        <tbody>{''.join(opens)}</tbody></table></div>"""
    return f"""<section id="memoria"><h2>Memória com dez abas</h2>
    <p>Mediana de memória privada em MiB, medida no Windows com páginas locais idênticas. Avaliação {stage}.</p>
    <div class="scroll"><table><thead><tr><th>Cenário</th><th>Orla</th><th>Brave</th><th>Diferença</th></tr></thead>
    <tbody>{''.join(rows)}</tbody></table></div>
    <p>Valores negativos indicam menor uso no Orla. O resultado depende dos sites e da carga da máquina.</p>
    <h3>Tempo em milissegundos</h3>
    <p>Abertura mede o início do contexto de navegação. O lote mede o carregamento das dez páginas locais em sequência. A medição usa um perfil novo sem janela visível.</p>
    <div class="scroll"><table>
    <thead><tr><th rowspan="2">Cenário</th><th colspan="2">Abertura</th><th colspan="2">Lote</th></tr>
    <tr><th>Orla</th><th>Brave</th><th>Orla</th><th>Brave</th></tr></thead>
    <tbody>{''.join(times)}</tbody></table></div>{repeat}{detail}{''.join(pairs)}
    <footer>{' · '.join(refs)}</footer></section>"""


def memory_idle():
    win = (load("distributions") or {}).get("packages", {}).get("win32", {})
    test = win.get("idleBenchmark")
    if not test or win.get("receiptSHA256") != (load("bench-idle") or {}).get("receiptSHA256"):
        return ""
    rows = []
    for browser in ("Orla", "Brave"):
        series = test["summaries"][browser]
        values = "".join(f"<td>{pretty(x / 2**20, 1)}</td>" for x in series["uss"])
        counts = " e ".join(map(str, series["suspended"]))
        rows.append(f"<tr><th>{browser}</th>{values}<td>{counts}</td></tr>")
    return f"""<section id="memoria-repouso"><h2>Dez abas após meia hora</h2>
    <p>No Windows, cada navegador ficou sozinho com dez cópias de uma página local do mesmo site.
    A tabela mostra a mediana de memória exclusiva em MiB nas duas rodadas de 32 minutos por navegador.</p>
    <div class="scroll"><table><thead><tr><th>Navegador</th><th>1 min</th><th>29 min</th>
    <th>32 min</th><th>Abas suspensas no fim de cada rodada</th></tr></thead>
    <tbody>{''.join(rows)}</tbody></table></div>
    <p>A última coluna mostra quantas das dez abas precisavam de recarga.
    Uma aba suspensa pode demorar mais para voltar a exibir a página. A medição de 32 minutos
    inclui essa política de suspensão e deve ser analisada separadamente da abertura inicial.</p>
    <footer>{result_link("bench-idle", "Conferir amostras, carga do computador e horários")}</footer></section>"""


def render():
    icons = (HOME / 'assets/mark.svg').read_text(encoding='utf8')
    images = [
        ('sakura','Sakura com Muse','A estrela abre o Muse. O rascunho pode ser revisado antes de qualquer envio.'),
        ('sakura-home','Sakura','Feche o painel para usar a área inteira da nova aba.'),
        ('luar','Luar','As setas da nova aba alternam as paisagens salvas na instalação.'),
    ]
    gallery = load("linux/gallery") or {}
    if gallery.get("ok"):
        for key,label,description in [
            ('aplicativos','Adicionar app','Ao escolher uma aba aberta, o Orla preenche apenas o endereço base.'),
            ('leitura','Ao navegar','A janela do Linux mostra o painel aberto com Alt+Shift+M ao lado de um artigo de exemplo.'),
            ('previa','Revisar texto','Prévia do texto da página no Muse. Nenhuma pergunta foi enviada à IA.'),
            ('divisao','Tela dividida','A lista de leitura foi adicionada pela barra. As duas páginas de demonstração funcionam em abas separadas.'),
        ]:
            file = "linux/janela-" + key
            if key in gallery.get("views",[]) and (ROOT / (file+".png")).is_file():
                images.append((file,label,description))
    if (ROOT / "linux-fork/janela-nativa.png").is_file() and (load("linux-fork/gallery") or {}).get("ok"):
        images.append(('linux-fork/janela-nativa','Barra nativa','A faixa de aplicativos do motor compilado reserva espaço ao lado da página de exemplo.'))
    choices = [f'<input type="radio" id="shot{i}" name="paisagem" {"checked" if i == 0 else ""}>' for i in range(len(images))]
    labels = [f'<label for="shot{i}">{label}</label>' for i, (_,label,_) in enumerate(images)]
    frames = []
    for i, (file,label,description) in enumerate(images):
        w,h = (1480,920) if '/' in file else (1672,834)
        frames.append(f'<figure class="s{i}"><a href="{file}.png"><img src="{file}.png" alt="Orla · {label}" width="{w}" height="{h}"></a><figcaption>{description}</figcaption></figure>')
    window = (' <a href="window-pessoal.png">Ver a janela completa no Windows</a>.' if (ROOT/'window-pessoal.png').is_file() else '')
    date = dt.datetime.now(dt.timezone.utc).strftime('%d/%m/%Y às %Hh%M UTC')
    style = (HOME/'scripts/report.css').read_text(encoding='utf8')
    for i in range(len(images)):
        style += f"""
#shot{i}:focus-visible ~ .switch [for="shot{i}"] {{ outline:2px solid #fff }}
#shot{i}:checked ~ .switch [for="shot{i}"] {{ background:#452b5d;color:#fff;box-shadow:inset 0 0 0 1px #c795ff4d }}
#shot{i}:checked ~ .s{i} {{ display:block }}
"""
    blocks = [("motor", "Motor", build_block()), ("apps", "Apps e sites", sites()),
              ("barra", "Barra e Muse", sidebar_sessions()), ("isolamento", "Isolamento", sandbox()),
              ("", "", privacy_signals()), ("rede", "Rede", audits()),
              ("", "", background_comparison()), ("", "", active_network()),
              ("memoria", "Memória", memory()), ("", "", memory_idle())]
    links = ''.join(f'<a href="#{anchor}">{label}</a>' for anchor, label, body in blocks if anchor and body)
    html = f"""<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Orla · Relatório de validação</title><style>{style}</style></head>
<body><main>
<header class="head" id="inicio"><b>{icons} Orla</b><span>Relatório local<br>{date}</span></header>
<h1>Orla Sakura</h1><p class="lead">Avaliação do navegador para Windows e Linux. As edições portáteis usam ungoogled-chromium. A edição Linux também foi testada com o motor compilado pelo projeto.</p>
<nav aria-label="Seções do relatório"><a href="#edicoes">Versões</a>{links}</nav>
<div class="gallery" role="radiogroup" aria-label="Telas do Orla">{''.join(choices)}<div class="switch">{''.join(labels)}</div>{''.join(frames)}</div>
<p>Use o <b>+</b> da coluna esquerda para fixar sites. Escolha <b>Manter barra ao navegar</b> para usar os aplicativos nesta janela. <kbd>Alt + Shift + O</kbd> abre o painel e <kbd>Alt + Shift + M</kbd> abre o Muse.{window}</p>
<section id="edicoes"><h2>Versões portáteis</h2><div class="platforms">{integration('','Windows')}{integration('linux/','Linux')}</div>{platform_notes()}</section>
{''.join(body for _, _, body in blocks)}
<footer class="end">Uso com dados de teste. Sem assinatura de distribuição, canal público de atualizações ou certificação independente. <a href="#inicio">Voltar ao início</a></footer>
</main></body></html>"""
    tmp = REPORT.with_suffix('.tmp')
    tmp.write_text(html,encoding='utf8',newline='\n')
    tmp.replace(REPORT)
    print('OK',REPORT)


if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--progress',nargs=2,type=int,metavar=('DONE','TOTAL'))
    parser.add_argument('--linked',action='store_true')
    args=parser.parse_args()
    if args.progress:
        done,total=args.progress
        if not 0<=done<=total or total < 1 or (args.linked and done!=total):
            parser.error('Invalid Ninja count')
        folder=ROOT/'linux'
        folder.mkdir(parents=True,exist_ok=True)
        (folder/'build.json').write_text(json.dumps({
            'completed':done, 'total':total, 'linked':args.linked,
            'measured':dt.datetime.now(dt.timezone.utc).isoformat()
        },indent=2),encoding='utf8')
    render()
