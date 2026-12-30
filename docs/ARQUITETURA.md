# Arquitetura do Orla

O navegador usa o modelo multiprocesso do Chromium. Há um iniciador local, uma série de patches no motor, um módulo de interface instalado pelo iniciador e ferramentas de compilação. A árvore está em [ARVORE.md](ARVORE.md). Os códigos originais do motor são reconstruídos com [a revisão fixada](../core/revision.json) e os [patches](../patches/).

```text
                         PC do usuário
 Orla (Rust) ── perfil ──► processo principal do Chromium
                                  │
                  ┌───────────────┼────────────────┐
                  ▼               ▼                ▼
          janelas / abas      renderizadores     rede / DNS
          UI nativa           isolados por site  DNR, cache, HTTPS
                  │               │                ▲
                  ▼               ▼                │
          extensão local     conteúdo isolado   regras locais
          ├─ nova aba        gestos / leitura      │
          ├─ painel          estado de uso         │
          ├─ cofre           contexto principal    │
          └─ worker MV3 ◄─── sinais de atividade ──┘
                 │
                 ├── storage.local · opções, contador, cofre cifrado
                 ├── storage.session · indicadores booleanos por aba e quadro
                 └── APIs nativas · grupos, divisão, permissões, descarte

 Compilação local, antes da execução
 Seis listas + HaGeZi TIF ─► orla-filter (Rust) ─► JSON DNR e seletores por site
 TS/React + arte + fontes     ─► esbuild             ─► extension/
 Revisão + patches            ─► GN + Ninja          ─► runtime/ do fork
```

## Processos e fronteiras

| Componente | Responsabilidade | Fronteira de confiança |
| --- | --- | --- |
| Iniciador | Seleciona um nome permitido, cria arquivos ausentes e inicia o executável localizado ao lado dele. | Depende da integridade da instalação e do diretório de perfil da conta local. |
| Processo principal | Janelas, abas, navegação, persistência e APIs do navegador. | Mantém sandbox, separação por site e permissões do Chromium. |
| Renderizador web | Executa conteúdo de uma página e scripts de conteúdo. | O site controla o DOM e o ambiente JavaScript principal. Nenhuma chave do cofre é enviada ao site. |
| Rede e DNS | Avaliam URLs e regras compiladas, conexões e cache. O fork também inspeciona aliases DNS. | Regras nativas funcionam mesmo que o worker de extensão esteja inativo. |
| Extensão | Renderiza interface local, processa ações da pessoa e configura APIs do navegador. | Possui permissões amplas. O cofre só é desbloqueado na interface local e as mensagens privilegiadas exigem origem interna. |
| Tradução | Um worker descartável executa Bergamot em WebAssembly e carrega o modelo local sob demanda. | Recebe texto limitado. O modelo e os scripts são locais. A tradução é renderizada como texto pelo React. |
| Verificador de atualização | Valida manifesto, assinatura, sistema, arquitetura, sequência, tamanho e conteúdo. | Processo separado. Canal e chave pública ausentes no build normal. |

O sexto patch permite três endereços fixos do fork para abrir a nova aba e os menus de preferências e privacidade. O caminho é limitado ao contexto comum com a extensão ativa, sem repassar parâmetros de URL. As páginas do módulo usam `chrome-extension://` com identidade pública fixa. O Chromium encaminha a nova aba pelo manifesto e fornece o painel lateral. Preferências nativas, extensões, descartes e auditoria de processos continuam nas superfícies próprias do Chromium. As páginas React não recebem privilégios de WebUI interna arbitrária.

## Ciclo de inicialização

1. `native/src/main.rs` aceita `pessoal`, `trabalho` ou `estudo`. Os arquivos `Preferences` e `Local State` são criados uma vez com escrita em arquivo novo, sincronização e criação de link sem sobrescrita. As preferências já existentes são preservadas.
2. No Windows, [o iniciador](../native/src/network.rs) prepara permissões para a capacidade `lpacChromeInstallFiles`. Só adiciona entradas nos objetos previstos da edição portátil e confere o conteúdo pelo inventário embutido quando é preciso criar uma permissão de arquivo. O motor recebe `--user-data-dir`, `--load-extension` e as chaves de [flags.json](../core/flags.json). O sandbox permanece ativo. A chave de processo por site permite compartilhar o renderizador entre páginas do mesmo site. Uma aba pode envolver múltiplos processos se houver quadros de outras origens.
3. O Chromium carrega as listas estáticas do manifesto. `core/worker.ts` serializa a ativação dos conjuntos, configura scripts persistentes e usa as [APIs de privacidade](https://developer.chrome.com/docs/extensions/reference/api/privacy). A proteção da nova aba de inicialização só troca uma página nativa vazia elegível.
4. A nova aba carrega a imagem local, fontes e atalhos. As sugestões de pesquisa remotas ficam desabilitadas. Os links dos atalhos e as buscas exigem ação do usuário.
5. O relógio da nova aba atualiza na mudança de minuto e suspende o temporizador quando a aba está oculta. A barra agrupa eventos de abas antes de conferir a divisão. Mudar a paisagem ou a disposição dos atalhos preserva as regras de rede e o alarme de suspensão.
6. O worker mantém alarmes de manutenção. Ele pode ser suspenso pelo próprio Chromium. O navegador continua responsável por janelas, rede, abas e sessões.

## Barra e assistente

- [ui/dock.tsx](../ui/dock.tsx) compõe a nova aba, o painel e a faixa do [motor próprio](../patches/0007-native-dock.patch). No motor próprio, a faixa nativa ocupa 46 px à esquerda quando os ícones ficam visíveis e o painel abre para a direita. A página hospeda o painel e o vídeo, sem reservar novamente o espaço dos ícones. Quando o usuário muda a barra de lado, a oculta ou inverte o painel, a extensão assume o posicionamento. O motor observa a indicação de posição somente no documento local da própria barra. Nos motores portáteis, [core/site-rail.ts](../core/site-rail.ts) monta uma faixa de 46 px em uma raiz de sombra fechada no documento principal de sites HTTP e HTTPS. O navegador mostra uma superfície por vez. A faixa compacta sai durante a impressão e a tela cheia de conteúdo. O botão de ocultar mantém uma alça e devolve a largura ao site.
- O conteúdo recebe nomes e domínios de exibição. Os SVG são locais e entram na compilação, sem consulta a redes sociais. Os comandos exigem eventos de usuário, o documento principal e o remetente da própria extensão. A página visitada continua controlando o documento. A barra web serve para navegação e nunca pede credenciais.
- [core/apps.ts](../core/apps.ts) valida atalhos HTTPS e serializa a edição por perfil. [core/panes.ts](../core/panes.ts) confere a origem e a janela remetente, resolve os IDs na lista salva e mantém o painel por janela. Os links fixados precisam constar nas preferências. [core/frame.ts](../core/frame.ts) valida o acesso à interface da extensão em sites, com um identificador de uso único vinculado à aba e ao documento principal.
- No Windows, [core/native-pane.ts](../core/native-pane.ts) liga a extensão ao [componente local](../native/panel/) por mensagens nativas. A área WebView2 pertence à janela do Chromium que abriu o canal. A sessão dos aplicativos fica separada das abas comuns. Consulte [armazenamento, permissões e remoção](PAINEL.md).
- [core/pane-layout.ts](../core/pane-layout.ts) determina o espaço do painel e converte as coordenadas da interface para pixels físicos. O modo de trabalho de [core/split.ts](../core/split.ts) organiza duas abas existentes com a API de divisão do Chromium. Cada dupla mantém a seleção da página fixa na sessão.
- O [painel lateral do Chromium](../core/side-panel.ts) oferece acesso às ferramentas de abas em páginas restritas. A sinalização para abrir o assistente nesse painel usa um horário de abertura que expira em vinte segundos. Fechar a interface do Muse encerra o canal opcional da API.
- [ui/muse.tsx](../ui/muse.tsx) mantém o texto em memória na interface. A ação de leitura em [core/muse.ts](../core/muse.ts) exige uma página HTTP(S) elegível e ignora documentos privados ou em navegação. Extrai até 10 mil caracteres do texto de leitura ou da seleção. A ação de organizar usa até 50 títulos tratados. O usuário vê e edita a prévia. A cópia para a área de transferência e a navegação para a raiz oficial ocorrem por ação explícita. Para receber a resposta na interface, a pessoa precisa ativar o [auxiliar local](MUSE.md). O modo pelo site não exige comunicação nativa.
- [core/muse-channel.ts](../core/muse-channel.ts) conecta a página de extensão ao [auxiliar Rust](../native/muse/main.rs) por mensagens nativas. A extensão solicita autorização por clique e valida a versão do protocolo. O processo coleta a chave na janela do sistema e encerra a sessão após 15 minutos de inatividade. Só a ação **Enviar à Meta** solicita uma resposta. O auxiliar limita o tamanho da pergunta, usa endpoint e modelo fixos e devolve texto simples, sem criar ações de navegador. A comunicação é independente do perfil web. O serviço de fundo não recebe a chave.

## Vídeo na barra

A partir da prévia 0.4.0, `core/player-source.ts` reconhece o vídeo sob um clique direito real em um documento HTTP ou HTTPS. O envio exige uma escolha explícita no menu. A origem recusa mídia protegida, objetos de captura e imagens que o canvas não pode ler. `core/player-host.ts` mantém uma seleção por janela comum, associa aba, quadro e documento e vincula o receptor visível a essa seleção. Uma janela privada fica de fora.

O vídeo segue na página original. O player solicita uma imagem por vez, limitada a 960 × 600 pixels. O serviço intermediário encaminha o quadro ao receptor visível via mensagens locais. A interface desenha a imagem e libera o bitmap. O áudio segue na origem. O painel interrompe as solicitações quando fica oculto. A extensão isenta a aba de origem da rotina própria de suspensão enquanto o player está ativo. O navegador e o serviço de origem ainda podem pausar uma aba. O funcionamento, os controles e as restrições estão no [guia do player](PLAYER.md).

## Interceptação de rede

[O compilador Rust](../shields/compiler.rs) lê instantâneos GZIP e reconhece âncoras ABP, exceções, origem, tipos de recurso, sensibilidade a maiúsculas e restrições de domínio. Regras desconhecidas são ignoradas por inteiro. Domínios simples são agrupados em blocos de 512. A avaliação usa [declarativeNetRequest](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest) no Chromium. Esse desenho evita enviar cada URL a um serviço externo ou a um processo JavaScript.

| Prioridade no próprio módulo | Ação |
| --- | --- |
| 200 | Lista local de ameaças. Bloqueia documentos e alguns recursos, inclusive em sites com exceção para publicidade. |
| 110 | Bloqueio manual de domínio. |
| 105 | Enviar os sinais GPC e DNT em requisições HTTPS selecionadas, inclusive nas exceções de publicidade. |
| 100 | Permitir requisições cujo site principal esteja nas exceções, incluindo subdomínios. |
| 51 e 50 | Permitir e bloquear subrecursos pelas regras pessoais. |
| 31 e 30 | Preservar campos comuns de assinatura ou autenticação, depois remover parâmetros de campanha conhecidos de GET no documento principal. |
| 26 | Reduzir determinados Client Hints no modo rigoroso. |
| 22 | Bloqueio de lista marcado como importante. |
| 20 | Exceções reconhecidas de listas. |
| 16, 15 e 10 | Bloqueio agressivo, rigoroso e filtros básicos de anúncios e rastreamento. |

A regra dinâmica de exceção usa [`topDomains`](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest#property-RuleCondition-topDomains). O motor decide por requisição com base no endereço principal da aba. Um quadro de um site autorizado dentro de outra página não transfere a exceção ao site que o incorporou. A remoção da exceção vale para os próximos pedidos da aba aberta. Uma regra manual de bloqueio ou uma regra de ameaça aplicável tem prioridade.

Na prévia 0.4.3.11 o [uBlock Origin 1.78.2](../extensions/ublock/README.md) funciona num processo de extensão separado. Seu manifesto MV2 mantém o motor completo. A interface do Orla usa MV3. O iniciador inclui os dois após conferir o inventário. Cada componente aceita mensagens apenas do ID do outro. O [serviço](../shields/ublock.ts) sincroniza o botão e os domínios em pausa e pede contagens agregadas. O protocolo não envia o histórico nem o conteúdo dos sites.

Enquanto o motor carrega ou se ficar indisponível, o Escudo usa as listas locais. Com o motor pronto, o Orla mantém seus filtros pessoais, a lista de ameaças, a proteção de parâmetros, o filtro complementar do player e as regras do nível selecionado. Se só o Orla puder atuar em modo anônimo, as listas locais de rede continuam disponíveis em ambos os contextos, pois o Chromium compartilha essa configuração. **Rigoroso** acrescenta bloqueios de telemetria e limites de identificação. **Agressivo** restringe quadros, objetos, fontes e WebSockets de terceiros.

O modo `split` separa os processos das extensões. Como a área de sessão do Chromium é compartilhada, o [armazenamento do Orla](../core/session.ts) usa IndexedDB da origem privada para contagens, divisões e estado dos painéis anônimos. No uBlock, o armazenamento temporário herda os filtros comuns e mantém as alterações privadas em memória. Os apps da barra usam o perfil InPrivate do WebView2 no Windows, com identificador próprio para cada sessão. A abertura falha se o componente não confirmar o modo privado.

O serviço registra o [filtro do YouTube](../shields/youtube-player.ts) em `document_start` apenas nos documentos principais HTTPS de `youtube.com`, `www.youtube.com` e `m.youtube.com` sem exceção. O código roda no contexto da página, sem acesso privilegiado. Verifica a atribuição inicial de `ytInitialPlayerResponse` e os leitores das respostas JSON locais de `/youtubei/v1/player` e `/youtubei/v1/get_watch`. Para o segundo caso, o [leitor incremental](../shields/youtube-stream.ts) libera o primeiro objeto assim que ele chega e repassa os bytes seguintes. O limite de retenção é de 2 MiB ou 1.024 blocos. Os pedidos, controles de acesso e arquivos de mídia permanecem intactos.

O [filtro de dados](../shields/youtube-data.ts) remove apenas os vetores de publicidade `adPlacements`, `adSlots` e `playerAds` de respostas reconhecidas com conteúdo reproduzível. A filtragem não executa código das listas nem registra vídeos ou respostas. O botão do player, o bloqueador geral e as exceções por domínio determinam quais registros estarão ativos na próxima carga da página.

O compilador trata `badfilter` por correspondência exata antes de agrupar domínios. Regras de outras listas canceladas pelo uAssets ficam em conjuntos `_standalone`, ativados quando o usuário desliga uAssets e mantém a fonte de origem. Essas correções não alteram as regras pessoais, o bloqueio explícito de domínios ou a lista de ameaças.

O [módulo visual](../shields/visual.ts) combina seletores gerais com os do domínio de cada quadro e as exceções locais. O serviço aplica o resultado pelo identificador do documento com [scripting.insertCSS](https://developer.chrome.com/docs/extensions/reference/api/scripting#method-insertCSS). Seletores simples de classe e ID permitem indexação direta. O seletor manual usa um mundo isolado e só salva após confirmação.

O [contador](../shields/stats.ts) agrega correspondências de bloqueio informadas pela edição descompactada. Ignora permissões, redirecionamentos, ajustes de cabeçalhos e atividade privada. Guarda apenas totais por categoria no perfil e totais por aba na sessão. Uma impressão de anúncio pode gerar vários pedidos. Consulte o [guia e a metodologia](ESCUDO.md).

`shields/params.ts` conserva a codificação original e o fragmento ao filtrar links e usa uma lista de padrões para proteger URLs assinadas. Parâmetros `utm_*` arbitrários também são removidos ao clicar em um link elegível. O ajuste posterior do histórico visível não altera um pedido que já saiu pela rede. O módulo não promete reconhecer todos os esquemas de assinatura. Não reescreve corpos POST.

O patch CNAME examina respostas de DNS já disponíveis no resolvedor do Chromium. Ele reconhece uma lista limitada de alvos e evita uma segunda consulta. Caminhos que só devolvem um IP, endpoints já em cache ou aliases fora da lista podem escapar. O bloqueio ocorre abaixo das exceções da extensão.

### Consultas de fundo do motor próprio

O [patch 0009](../patches/0009-background-network.patch) separa as solicitações iniciadas no arranque das ações explícitas. O Orla passa `--disable-background-networking` ao Chromium. Nessa configuração o serviço de componentes deixa de programar consultas periódicas. A consulta sob demanda e as rotinas de verificação continuam no código. O relógio de rede opera sob demanda e o modo de IA da busca do Google começa desativado. O painel Muse funciona de forma independente.

Ao registrar o catálogo de modelos locais, o Chromium também dispara uma consulta com prioridade de primeiro plano. Isso pode acontecer sem ação do usuário. O [patch 0010](../patches/0010-model-manifest.patch) mantém a descoberta dos arquivos instalados, mas evita a consulta no registro e os downloads de modelos em segundo plano quando essa opção de rede está ativa. O código de instalação explícita e a verificação dos componentes permanecem. Recursos do Chromium que dependam de modelos ainda ausentes podem ficar indisponíveis.

O Chromium pode antecipar o download de reconhecimento de fala e pacotes de idioma por meio de um experimento. O [patch 0011](../patches/0011-speech-download.patch) impede essa antecipação quando a rede em segundo plano está desligada. Ele conserva os caminhos de inicialização para recursos ativos, como as legendas, e para instalações usadas recentemente.

O [patch 0012](../patches/0012-search-logo.patch) faz o serviço de logotipos sinalizar que a decoração remota está desligada quando `--disable-background-networking` está presente. Esse caminho também é chamado em janelas com a nova aba substituída pela extensão. A paisagem de anime e o símbolo do Orla vêm do pacote local. A busca iniciada pelo usuário continua disponível.

A nova aba padrão do Chromium pode começar a carregar enquanto a página local da extensão ainda está sendo preparada. Ela também pode aparecer quando a extensão está ausente. O [patch 0013](../patches/0013-newtab-bar.patch) faz o carregador da barra do Google devolver uma resposta vazia nesse modo de rede. A entrega continua assíncrona e a referência fraca cancela a tarefa se o carregador for destruído. O serviço deixa o conteúdo de conta em cache fora da página. Essa barra do provedor de pesquisa é independente da barra de aplicativos do Orla.

O corretor Hunspell pode carregar sob demanda quando uma página ou a interface cria um campo de edição. No motor próprio, o [patch 0014](../patches/0014-spellcheck-download.patch) preserva a abertura e a validação dos dicionários locais. Se o arquivo estiver ausente ou inválido e a rede de fundo estiver desligada, ele sinaliza que o dicionário está indisponível e conclui a inicialização. A ação de tentar novamente na configuração de idiomas ainda pode consultar o serviço de distribuição do dicionário. A consulta identifica o idioma e a versão do dicionário.

O [patch 0015](../patches/0015-loopback-route.patch) evita uma consulta de rota IPv6 ao acessar um endereço IP literal da própria máquina. O resolvedor normal e o resolvedor de endpoints de serviço usam `IPAddress::IsLoopback()` após a análise do literal. Endereços como `127.0.0.1` e `[::1]` dispensam a sondagem. No caminho de endpoints de serviço, requisições normais concluem a etapa em uma tarefa enfileirada. Uma referência fraca protege o retorno se o pedido for destruído. A consulta `LOCAL_ONLY` continua síncrona. A mudança deixa intactos o cache de disponibilidade de IPv6, a resolução de nomes e a detecção de NAT64 para destinos públicos. Um registro `UDP_CONNECT` informa uma tentativa de associar um socket a um endereço. Por si só, não demonstra que um datagrama saiu da máquina.

Essas escolhas reduzem a frequência com que componentes externos recebem atualizações automáticas. O atualizador do Orla é separado e exige canal assinado, ainda ausente nesta edição. Antes de uma distribuição pública, é preciso fornecer atualizações seguras e tempestivas, incluindo correções de componentes. Uma lista local de ameaças não substitui a manutenção do navegador.

## Identificação digital

O script `fingerprint.ts` é aplicado no início de documentos HTTP e HTTPS. Ele reduz campos de CPU, RAM, WebGL, Client Hints e precisão de áudio offline. O perfil rigoroso também generaliza algumas consultas de fonte e fuso. As chaves de canvas e WebGL do iniciador dependem da implementação do motor. A série nativa altera duas superfícies compartilhadas do Blink. Veja [Resultados](RESULTADOS.md) para diferenças observadas em workers.

Alterar respostas JavaScript pode ser detectado pelo site e pode tornar a combinação mais singular. O modo rigoroso não transforma todas as operações de data em UTC. Áudio ao vivo e dados de microfone não são usados. Não há garantia de anonimato.

O [patch 0008](../patches/0008-canvas.patch) disponibiliza um experimento adicional para o fork. A opção `--enable-features=OrlaCanvas2DReadbackNoise` vale para o processo inteiro e começa desativada. É independente do controle da extensão. A intervenção do Blink altera a cópia RGBA8 sRGB entregue por `getImageData` de Canvas 2D e OffscreenCanvas. Usa o token do Blink ou uma semente temporária por contexto. Aplica-se a origens HTTP(S) válidas, de 64 a 262.144 pixels, com limite de 4.096 por eixo. Mantém as verificações de origem e não escreve na superfície exibida. Sites de edição que redesenhem a cópia podem apresentar diferenças de pixels. O experimento não cobre codificadores, HDR, WebGL ou WebGPU.

## Suspensão, medição e ferramentas

- Um alarme de um minuto inicia a verificação de idade, atividade, som, fixação, seleção, divisão, autorização de descarte, URL e exceções. Ao ultrapassar as metas de abas, heap de JavaScript, processos ou RAM privada, o prazo mínimo cai para dois minutos. O worker revalida a aba antes de chamar [chrome.tabs.discard](https://developer.chrome.com/docs/extensions/reference/api/tabs). A API pode trocar o identificador da aba descartada.
- Os scripts isolados enviam indicadores de atividade de mídia e de edição. Não enviam ao worker os campos dos formulários. Uma aba com estado incerto é preservada. Aplicações que mantêm alterações apenas em memória devem entrar em **Nunca suspender**.
- O painel consulta a aba ativa em intervalos de quatro segundos. Mede duração de tarefas longas, tamanho de heap exposto e bytes observáveis por Resource Timing. Eventos de terceiros sem cabeçalhos de autorização podem aparecer zerados. O gerenciador nativo mostra a visão por processo. As metas são flexíveis.
- Com permissão opcional, [core/processes.ts](../core/processes.ts) obtém CPU, memória privada e taxa de rede via [API de processos do Chromium](https://developer.chrome.com/docs/extensions/reference/api/processes). A assinatura contínua só existe com o painel de abas visível. A soma considera uma vez cada renderizador com tarefa associada à aba. Um processo compartilhado aparece no total, com aviso. A suspensão antecipada por RAM ou contagem considera somente processos exclusivos. O alarme lê uma amostra sob demanda quando há metas e candidatos. O módulo não persiste títulos de tarefas, não encerra processos e continua a operar sem essa API em canais incompatíveis.
- A limpeza seletiva tenta apagar dados web ao fechar a última janela. Cada alteração da seleção grava as categorias junto da preferência. Se a operação for interrompida, o primeiro evento de sessão ou de instalação descompactada repete somente as categorias ainda selecionadas. Favoritos e dados da extensão ficam fora do escopo. O mecanismo é assíncrono. Uma navegação iniciada antes do fim da limpeza pode encontrar dados antigos.
- Leitura usa Mozilla Readability sobre uma cópia e apresenta texto em Shadow DOM. A captura confere a aba, rola por trechos e restaura a posição quando possível. Limites de 40 telas, 32.000 pixels de altura e 64 milhões de pixels evitam imagens excessivas. Elementos fixos podem aparecer várias vezes.
- A tradução padrão usa o pacote Bergamot e um modelo local EN → PT. O texto selecionado tem prioridade. O painel descarta o worker ao terminar ou cancelar. O modo online, se escolhido, confirma o envio da URL a cada uso.
- A [API de configurações de conteúdo](https://developer.chrome.com/docs/extensions/reference/api/contentSettings) recebe regras de até 24 horas por origem HTTPS para cinco categorias. Um alarme e a inicialização recalculam a lista. As regras podem pedir confirmação ou bloquear. Nenhuma cria uma autorização silenciosa.

### Repouso de páginas no motor próprio

Em páginas ocultas, pode haver vários quadros à espera de confirmação do compositor. O [patch 0016](../patches/0016-presentation-batches.patch) reúne até 60 identificadores distintos por lote. Um quadro pode ter mais de uma notificação. Uma apresentação que falha mantém as notificações pendentes. Quando o compositor confirma uma apresentação, o motor retira cada item elegível da fila antes de chamar as funções registradas, na ordem em que chegaram. O tamanho total da fila ainda pode crescer se nenhuma apresentação for bem-sucedida.

O [patch 0017](../patches/0017-worker-idle.patch) trata o prazo de repouso de um service worker. Se o prazo mudar enquanto não há um intervalo de repouso em curso, a fila registra o novo valor. Isso inclui o período em que o navegador mantém o worker ativo sem enfileirar eventos. Ao terminar o processamento sem eventos em andamento, o motor usa esse prazo para programar o temporizador. A política do Orla para suspender uma aba e proteger campos em edição continua separada desse mecanismo.

## Comandos, gestos e aparência

A interface oferece dez ações remapeáveis nas páginas locais. O módulo [customize.ts](../core/customize.ts) normaliza modificadores e recusa atalhos repetidos. Comandos globais são registrados no manifesto e podem ser atribuídos na interface do Chromium. As ações de limpeza e cofre apenas abrem suas respectivas telas. O navegador e a plataforma podem interceptar atalhos reservados.

Os gestos só são reconhecidos em eventos de mouse confiáveis com o botão direito e deslocamento relevante. A consulta ao worker indica uma das quatro direções. A resposta é uma ação de navegação ou rolagem na própria página. A interface pode fixar endereços web e abrir um endereço ao lado da aba atual pela divisão nativa do motor.

O editor valida quatro variáveis de tamanho em pixels antes de armazená-las. A renderização repete a validação, sem passar texto de CSS arbitrário ao DOM. URLs, expressões, regras de importação, seletores, propriedades repetidas e medidas fora das faixas não são aceitos.

## Cofre e transporte

`sync/crypto.ts` deriva uma chave de 256 bits com Argon2id (64 MiB, três passagens, paralelismo 1 e sal aleatório de 16 bytes). Web Crypto importa a chave como não exportável. AES-GCM usa um IV aleatório de 12 bytes por gravação e dados associados que identificam versão, parâmetros e propósito. O envelope JSON contém versão, finalidade, sal, IV, texto cifrado e tag incorporada. A tela limpa o estado ao mudar de aba, ao se ocultar ou após dois minutos de inatividade. Strings e cópias internas da máquina virtual JavaScript podem sobreviver até coleta de lixo.

As gravações usam um bloqueio entre abas e confrontam IV e conteúdo anteriores para detectar alterações concorrentes. A revisão de senhas calcula localmente uma impressão SHA-256 e verifica um prefixo de 128 bits numa lista ordenada de senhas comuns. Não consulta serviços de vazamentos.

A sincronização é iniciada por uma pessoa. O backup completo usa outra frase. Pode ser transportado como arquivo ou por pasta autorizada. Cada perfil grava seu próprio arquivo cifrado. A união elimina duplicatas de favoritos, histórico e identificadores de extensões. Credenciais conflitantes são preservadas. A restauração não instala extensões e não recupera cookies. Um arquivo antigo pode reintroduzir entradas removidas. Os nomes dos arquivos, horários, tamanhos e frequência de alteração podem ser observados pelo provedor da pasta.

## Atualização em diretório separado

Ao preparar uma versão, `scripts/release.py` verifica os inventários da extensão e do motor, incluindo bibliotecas, idiomas e recursos. O programa confere os arquivos em relação a `BUILD.json` e calcula o resumo da árvore com os mesmos bytes enviados ao arquivo de atualização. A assinatura do manifesto é uma operação independente.

O iniciador e o verificador compartilham [as rotinas de verificação](../updater/release.rs). Sem canal fixado, nenhum diretório externo substitui o motor empacotado. Em builds com canal, uma consulta diária no início da sessão pode baixar motor e interface assinados. O recebimento não altera a versão em uso. No próximo início, o lançador verifica os arquivos das versões em ordem decrescente e seleciona a primeira íntegra. Uma cópia defeituosa é ignorada. [BUILD.md](BUILD.md) descreve a preparação, os limites e o formato de publicação.

## Limites de distribuição

A interface, as listas de rede e o cofre são entregues em arquivos locais descompactados. Quem puder modificar a instalação pode alterar os módulos. A versão pública exigiria empacotamento assinado, revalidação de cada atualização de motor e uma política operacional para correções críticas. Consulte [SEGURANCA.md](SEGURANCA.md).
