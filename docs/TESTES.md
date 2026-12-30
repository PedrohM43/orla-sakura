# Plano de testes

Use perfis novos e dados sintéticos. Nunca selecione uma pasta de sincronização real ou envie credenciais pessoais. Execute os comandos da raiz. As verificações do navegador usam Playwright Core contra o executável local. Aponte `ORLA_ENGINE` para o motor específico quando necessário.

## Escudo e guias anônimas · prévia 0.4.3.11

Na verificação de 30 de dezembro de 2026, os 74 testes de TypeScript passaram. No Rust, passaram dois testes da biblioteca e 13 do compilador de filtros. O painel .NET compilou sem erros ou avisos. A reconstrução do componente uBlock Origin conferiu os 670 arquivos da adaptação. A verificação do Escudo em perfis temporários passou três vezes seguidas. Os testes de filtros pessoais, de navegação anônima com o componente completo e com as listas de reserva e do filtro do player também passaram.

O contador da página chega ao painel depois da consulta assíncrona à aba ativa. O teste aguarda o valor exato nos dois tipos de janela e verifica separadamente quais scripts chegaram ao servidor local. Essa verificação não inclui a geração de instaladores nem resolve o [alerta sobre o iniciador](PREVIA-0.4.3.md#estado-da-verificação).

Use `python tests/ublock-package.py` para reconstruir o componente em uma pasta temporária só com os arquivos incluídos na distribuição. O teste compara os inventários de fontes para Windows e Linux e confere se a verificação detecta uma alteração sem sobrescrever o arquivo. Quando `ORLA_UBLOCK` está definido, também compara cada arquivo com a instalação indicada.

Antes de conceder acesso anônimo, confira a primeira abertura e a reabertura no mesmo perfil descartável com `node tests/shield-boot.mjs`. O roteiro verifica o estado do motor, as regras de reserva e os erros nos dois componentes. No Windows, rode também `python tests/windows-shield-boot.py` com `ORLA_ENGINE`, `ORLA_EXTENSION` e `ORLA_UBLOCK` apontando para o Chromium e os componentes. Esse teste abre a interface em uma área de trabalho isolada, sem porta de depuração ou opções de automação. Ele confere se os dois componentes continuam carregados pelo iniciador com o modo de desenvolvedor desligado e as permissões de guias anônimas intactas.

Compile o projeto e use um Chromium compatível com o Manifest V2 da edição completa. Se os componentes estiverem fora de `dist` e `dist/ublock`, defina `ORLA_EXTENSION` e `ORLA_UBLOCK`. Os testes abaixo criam perfis descartáveis, permitem o acesso nas telas do navegador de teste e bloqueiam a resolução de endereços externos. Não utilizam contas nem o perfil pessoal.

- `node tests/ublock.mjs` verifica inicialização sem abrir o Escudo, atalho das permissões, controle negativo com o bloqueio desligado, três pedidos de publicidade, um recurso legítimo, ocultação visual, exceção por domínio, contadores, quatro comandos avançados e retorno às listas locais.
- `node tests/ublock-filters.mjs` edita filtros no painel completo. Confere o resultado das requisições em cada janela, fecha as anônimas e abre outra sessão.
- `node tests/private.mjs` verifica página inicial, barra, player, filtragem inicial e dinâmica, divisão de páginas, proteção de formulário, histórico, permissões temporárias e encerramento da sessão anônima. Repita com `--fallback` para o cenário em que apenas o Orla recebeu a permissão.
- No Windows, `dotnet run --project tests/panel/Orla.Check.csproj --configuration Release` usa o WebView2 e dados de demonstração para verificar a separação de cookies e armazenamento local entre controladores comuns e privados. Requer as bibliotecas do painel em `target/panel-win`.

## Instagram pelo Facebook · 0.4.3

Depois de compilar, execute `node tests/instagram-login.mjs` para simular as duas origens HTTPS em um perfil temporário. O roteiro verifica o clique na página de entrada, a navegação na mesma aba e a remoção da permissão temporária. Também confere os modos de proteção, a saída do fluxo e o reinício do navegador. O comando `node tests/instagram-login.mjs --real-time` aguarda o prazo completo de cinco minutos.

O roteiro cobre português, inglês, espanhol e francês, duas tentativas simultâneas e o primeiro aviso. O prazo real é medido a partir do instante registrado na permissão. O tempo total inclui o clique e a navegação. A suíte de integração inclui o roteiro curto. Os testes locais dispensam contas e não verificam a disponibilidade dos serviços externos. Veja o [escopo da permissão](SEGURANCA.md#instagram-pelo-facebook).

Use `node tests/instagram-login.mjs --private` em uma execução separada. O roteiro cria um perfil descartável, permite que a extensão de teste observe a política em uma janela anônima vazia e confere as decisões antes, durante e depois do login simulado em uma aba comum. O resultado descreve o perfil que autorizou a extensão na navegação anônima.

## Bloqueador de anúncios

Use o motor e a extensão de teste indicados em `ORLA_ENGINE` e `ORLA_EXTENSION`. O compilador lê as cópias locais de `shields/lists`.

- `cargo test --locked --offline --bin orla-filter` verifica agrupamento, condições, exceções, limites da sintaxe e descarte de código.
- `npm run check` e `npm test` cobrem tipos, filtros pessoais, contagem, seleção de estilos e ações do menu nativo.
- `node tests/shield.mjs` usa um servidor de loopback e perfis descartáveis. Confere os pedidos que chegaram ao servidor, conteúdo preservado, quadros de origens diferentes, pausa e retomada, troca de listas, filtros pessoais, remoção com o mouse e inserção tardia em páginas simuladas. Para capturas, indique uma pasta em `ORLA_SHIELD_SHOTS`.
- `node tests/compat.mjs` simula 50 navegações. `node tests/exceptions.mjs` verifica o domínio principal, subdomínios e as prioridades da lista de ameaças e dos bloqueios manuais.
- `node tests/youtube-ads.mjs` simula as páginas e os dados do player com a rede externa desligada. Confere a primeira instrução da página, a troca de vídeo pela busca, as leituras JSON, texto e fluxo, as cópias de resposta, os controles do escudo e as exceções por domínio. `tests/youtube-ads.test.ts` verifica também a entrega do primeiro objeto antes das recomendações e a passagem de formatos desconhecidos.
- `node tests/upgrade.mjs` aceita uma cópia anterior em `ORLA_PREVIOUS_EXTENSION` e confirma a persistência de escolhas do escudo, inclusive uma exceção para a versão móvel do YouTube e a opção do player, após uma nova abertura.

Para repetir a [comparação de domínios](ESCUDO.md#fontes-e-verificação), use `python tests/shield-compare.py caminho/para/uBOLite_2026.1228.1533.chromium.zip`. O ZIP é o [arquivo oficial para Chromium](https://github.com/uBlockOrigin/uBOL-home/releases/tag/2026.1228.1533). O teste verifica o SHA-256 publicado, seleciona apenas dados de bloqueio e permissão e monta um manifesto local sem código do arquivo. A comparação anterior é opcional. O simulador rejeita a medição se o pedido de controle positivo não for bloqueado. Não há acesso aos domínios avaliados.

## Atualização, sessões e consumo na 0.4.3

Para repetir os testes com uma versão anterior, extraia o ZIP anterior em uma pasta de teste. Aponte `ORLA_PREVIOUS_EXTENSION` para a subpasta `Orla/extension`. Use o mesmo motor em toda a comparação. Para verificar o pacote atual, indique também os caminhos correspondentes em `ORLA_ENGINE` e `ORLA_EXTENSION`.

- `node tests/upgrade.mjs` faz três aberturas em cada um de dois perfis temporários. No primeiro verifica se o favorito, o tema, os lados da barra e os dados de exemplo persistem. No segundo, desativa apenas o worker usado para preparar os dados da versão anterior e simula uma limpeza de cookies e armazenamento interrompida. A versão nova executa o código normal com a página inicial do pacote. O teste confere a limpeza e a reabertura.
- `node tests/usage.mjs` usa o Python com psutil. Compara uma página, dez sites locais e os mesmos dez com duas páginas em divisão nativa. Alterna a ordem das versões, mede três rodadas sem janela visível, descarta amostras com troca de processos e grava as medianas em `artifacts/usage.json`. A memória é a soma de USS em MiB. A CPU soma o tempo dos processos medidos por intervalo de quatro segundos. 100% representa um núcleo lógico. A amostra curta não mede consumo de longo prazo. A opção `--smoke` só verifica o funcionamento do roteiro.
- `node tests/dock.mjs` usa um componente simulado para conferir o pedido de confirmação, a navegação por teclado em larguras compactas, o cancelamento, a falha comunicada e a reabertura. O teste do WebView2 real abaixo usa dois perfis temporários e confere os cookies e o armazenamento local de demonstração após a limpeza de um perfil. Acrescentar `--online` ao último comando visita as seis páginas públicas sem fazer login.

```powershell
npm run build
dotnet build tests/panel/Orla.Check.csproj -c Release --artifacts-path target/webview-check
$teste = Get-ChildItem -LiteralPath target/webview-check/bin -Recurse -Filter Orla.Check.dll | Select-Object -First 1
dotnet $teste.FullName
```

## Acesso direto ao Muse no Windows

Depois de compilar, rode `node tests/dock.mjs` e `node tests/panes.mjs`. Os dois roteiros usam um componente simulado em uma cópia temporária. Eles verificam o destino `https://muse.ai/` na nova aba e em um site de demonstração, comparam os identificadores de abas e janelas e conferem o recolhimento pelo segundo clique. O primeiro também verifica a abertura pelo teclado e o acesso separado às ferramentas locais.

Para conferir o WebView2 real, use o [painel registrado](PAINEL.md#ativar-e-remover-no-windows) em um perfil de teste com internet. Essa etapa acessa o serviço e fica fora da suíte offline.

1. Abra uma janela nova e confira que a barra mostra os ícones sem iniciar o chat.
2. Clique na estrela. Confira o domínio no cabeçalho e a página do serviço no painel. Em uma sessão nova, pare na tela de entrada. Recolha o site pela estrela.
3. Repita em uma página de demonstração com um rascunho. Mova a barra, inverta a posição do painel e alterne entre **Lado a lado** e **Sobreposição**.
4. Recolha o painel e confirme que o rascunho e as abas continuam no lugar. Verifique separadamente **Configurações da barra → Ferramentas do Muse**.

No Windows, a conferência online desta alteração alcançou a página de entrada do Muse na nova aba e no site de demonstração. A verificação terminou sem autenticação nem envio de mensagem. Os pacotes 0.4.1 mantêm o fluxo anterior.

## Orla Player 0.4.1

A prévia passou pela conferência visual inicial e por testes locais no Windows. Os resultados se aplicam ao vídeo de demonstração. YouTube, Netflix, DRM, áudio real e desempenho em sessões longas continuam fora desta verificação.

`node --import tsx --test tests/player.test.ts` cobre os cálculos e as preferências. `node tests/player.mjs` cria um vídeo silencioso local, envia pelo menu de contexto e compara quadros distintos na página de leitura e na nova aba. Confere o encaixe padrão, o modo flutuante, o estado de mudo, a posição do painel, os capítulos opcionais, o retorno à origem, a recarga e a alternativa de divisão para `srcObject`. Os perfis são descartáveis. Nenhum serviço de vídeo real é acessado.

Para verificar **Baixar vídeo**, execute `node tests/video-download.mjs`. A suíte abre um perfil descartável e um servidor local, gera um WebM silencioso e compara os bytes dos arquivos salvos. Inclui nomes repetidos, outro domínio local, quadro incorporado, mudança de fonte, clique no player e recusa de uma resposta HTML. Para incluir MP4, HLS e DASH, defina `ORLA_FFMPEG` com o caminho de um FFmpeg local que tenha libx264 e `ORLA_FFPROBE` com o caminho do FFprobe. Apenas os testes usam esses programas. As amostras de 180p e 360p cobrem áudio separado, seleção de qualidade e decodificação até o fim. Listas protegidas ou ao vivo devem ser recusadas antes de buscar as partes.

Para testar o download em segundo plano, defina as mesmas variáveis e execute `node tests/video-background.mjs`. O teste desativa a resolução de nomes externos e usa mídia sintética local. Ele deixa o vídeo pausado no instante zero, clica em **Baixar vídeo** e fecha a aba antes de entregar o primeiro byte ao receptor. Confere a ausência de um segundo player, a rejeição de pedidos duplicados, o arquivo final com H.264 e AAC, o cancelamento no painel, a resposta de acesso negado sem nova tentativa e o encerramento do documento auxiliar. Com `ORLA_TEST_WORKER_RESTART=1`, encerra também o serviço da extensão no perfil temporário e verifica se a fila sobrevive à reinicialização. Com `ORLA_TEST_QUEUE=1`, solicita oito vídeos e confirma a recusa do nono, o isolamento de um pedido grande pelo tamanho estimado, dois downloads pequenos simultâneos e o cancelamento de itens em espera.

Para verificar a união de faixas na prévia, mantenha as duas variáveis definidas e execute `node tests/video-parts.mjs`. O navegador usa uma página de teste interceptada localmente, com DNS desligado. A mídia é gerada no diretório temporário. A suíte compara a sequência e o conteúdo dos pacotes de áudio e vídeo, o desvio das marcas de tempo e a duração. Também decodifica os arquivos, testa cancelamento, recarga confirmada, troca de vídeo, anúncio e transmissão ao vivo. Defina `ORLA_TEST_LARGE=1` para incluir um arquivo que excede a reserva inicial de 16 MiB. Os testes não usam uma conta do YouTube nem salvam arquivos na pasta pessoal de downloads.

`node tests/site-insets.mjs` simula localmente a estrutura de uma página de vídeo com o contêiner principal em posição absoluta. Verifica os dois lados da barra e o painel encaixado, inclusive após trocar de página e sair da tela cheia.

Para ampliar a conferência manual em ambientes diferentes, use o roteiro a seguir.

1. Use duas abas comuns com conteúdo de demonstração. Envie o vídeo pelo menu do botão direito e confirme a troca para a última página compatível, sem criação de aba ou janela. Verifique a imagem em movimento, uma única saída de áudio, pausa e retomada.
2. Confira se o menu original permanece acessível com Shift. Clique fora do vídeo, em campos de formulário e em links. O menu do player deve ficar restrito à área do vídeo.
3. Confira o modo inicial minimalista, abas e capítulos desligados, cada lista isolada e ambas ligadas. Confira os controles de tempo, volume, velocidade, foco e teclado.
4. Mude os ícones e o app de lado. Abra e feche o Muse e um app local. Mude de aba, redimensione, arraste para cada canto, encaixe e volte à origem. Verifique o alinhamento do WebView2 abaixo do player e ausência de áudio duplicado.
5. Troque o vídeo, feche ou mova a aba de origem e recarregue a página. Confira a liberação do canal, a suspensão automática e o isolamento entre janelas. Uma imagem restrita deve oferecer a divisão sem tentar extrair o vídeo.

## Painel integrado do Windows 0.4.1

No pacote instalado, execute os comandos abaixo a partir da raiz. O painel precisa estar [registrado para o usuário](PAINEL.md). Os dois testes do Windows usam uma área de trabalho separada e perfis temporários. Mantenha o Orla fechado durante essa verificação para evitar que duas instâncias escrevam no mesmo índice de regras do perfil Pessoal.

```powershell
$env:ORLA_ENGINE = (Resolve-Path 'release/Orla/runtime/chrome.exe').Path
$env:ORLA_EXTENSION = (Resolve-Path 'release/Orla/extension').Path
npm run integration
python tests/windows-panel.py --integrated
python tests/windows-profiles.py --verify-icon
```

| Verificação | Escopo |
| --- | --- |
| `tests/dock.mjs` e `tests/panes.mjs` | Uma cópia temporária da extensão usa o componente simulado de `tests/integrated-fixture.mjs`. Confere a barra compacta, a persistência das preferências, os endereços de destino e os identificadores de abas e janelas. |
| `tests/workspace.mjs` | Abre três páginas locais, divide duas, inverte os lados e fixa uma delas. Troca a página livre e verifica que o rascunho e as abas continuam presentes. |
| `windows-panel.py --integrated` | No Windows, compara o retângulo da janela filha WebView2 com o espaço abaixo do vídeo nas duas bordas e nas duas ordens, além da sobreposição. Verifica zoom, tratamento de falha de navegação e recolhimento. A conexão local de teste é interrompida de propósito, sem conta nem exceção de certificado. As cinco capturas e o registro ficam em `artifacts/integrated`. |
| `windows-profiles.py --verify-icon` | Inicia Pessoal, Trabalho e Estudo simultaneamente, fecha as instâncias temporárias e repete. Verifica o título, o ícone, as regras de rede indexadas e as preferências iniciais. Os resultados ficam em `artifacts/windows-startup`. |

O teste do Muse usa respostas simuladas. Execute `node tests/muse.mjs --optional` para verificar também a permissão opcional em uma instalação que compartilha a conexão nativa com o painel. O funcionamento das contas de aplicativos externos requer uma conferência separada.

## Histórico da barra do Windows 0.2.0

- A edição 0.2.0 usava janelas auxiliares para os sites sintéticos. A versão atual de `tests/panes.mjs` cobre o painel integrado.
- O roteiro antigo de nove vistas em `artifacts/windows-panes` corresponde à arquitetura da versão 0.2.0. Ele esperava três janelas auxiliares na composição de quatro páginas.
- Use `python tests/windows-launch.py --verify-icon --verify-network` para comparar o ícone do iniciador, do motor e da janela com os recursos de 16 e 32 px e verificar o isolamento do serviço de rede.
- Os resultados publicados para a versão 0.1.0 correspondem ao fluxo anterior de divisão nativa. A série 0.2 usava o teste de painéis como parte da integração.

## Sequência básica

```sh
npm ci --no-fund
npm run check
npm test
cargo test --locked --release
npm run build
npm run smoke
node tests/dock.mjs
node tests/apps.mjs --report
node tests/panes.mjs
node tests/player.mjs
node tests/video-download.mjs
node tests/video-parts.mjs
node tests/site-insets.mjs
node tests/workspace.mjs
node tests/muse.mjs
node tests/features.mjs
node tests/exceptions.mjs
node tests/processes.mjs
node tests/customize.mjs
node tests/restart.mjs
node tests/transfer.mjs
node tests/vault-concurrency.mjs
node tests/isolation.mjs
node tests/sandbox.mjs
node tests/bounce.mjs
node tests/protection.mjs
node tests/permissions.mjs
node tests/wasm.mjs
node tests/translation.mjs
node tests/fingerprint.mjs
node tests/compat.mjs
node tests/audit.mjs
```

```sh
c++ -std=c++20 -Wall -Wextra -Werror tests/alias.cc -o /tmp/orla-cname
/tmp/orla-cname
python3 scripts/chromium.py --src "$HOME/orla-engine/src" --check
```

| Área | Arquivo | Aceite |
| --- | --- | --- |
| Sakura e Luar | `tests/dock.mjs` | Verificar persistência da paisagem, sete tamanhos da página inicial, ícones locais, atalhos HTTPS, navegação pelo teclado e controles em 390 × 460. |
| Aplicativos | `tests/apps.test.ts`, `tests/apps.mjs`, `tests/panes.mjs` | Adicionar, remover e reordenar em duas abas. Conferir sugestões pela origem, recusa de endereços inseguros e ausência de novas abas ao usar o painel. |
| Muse | `tests/muse.test.ts`, `tests/muse.mjs` | Conferir leitura limitada, abas privadas, prévia, limite e cópia em cinco tamanhos. Testar o protocolo do auxiliar real sem chave e simular autorização, resposta, cancelamento e texto contendo HTML sem executá-lo. |
| Densidade dos filtros | `tests/filter-inventory.py` | Comparar os diretórios de regras antigo e novo. Expandir grupos de domínio e conferir cada combinação de ação, tipo, prioridade, origem e exceções. A simulação de DNS precisa cobrir o ponto final do nome. |
| Muse nativo | `tests/muse-prompt.py`, `tests/muse-linux.mjs` | No Windows, cancelar a janela do sistema em desktop descartável. Em Xvfb no Linux, testar registro, permissão opcional, janela GTK, conexão com uma chave fictícia sem consulta, revogação e desativação. |
| URLs e abas | `tests/unit.test.ts` | Esquemas ativos e credenciais na URL recusados. Fragmentos, parâmetros úteis e assinaturas conservados. Abas protegidas não descartadas. |
| Encriptação e união | `tests/unit.test.ts` e `tests/sync.test.ts` | Novos IVs e sais, autenticação, falha segura com senha errada, arquivos alterados e troca de finalidade. União idempotente e preservação de credenciais conflitantes. |
| Filtragem | `shields/compiler.rs` | Recusar modificadores e seletores perigosos. Validar domínios, exceções e escopo de iniciador. Confirmar que um feed só de domínios não pode criar outras ações. |
| CNAME | `tests/alias.cc` | Canonicalização de ponto final, limites entre domínios, diferenciação entre registro de dados e alias. Confirmar compilação do arquivo de integração em `net/dns`. |
| Iniciador | `native/src/main.rs` | Perfis explicitamente aceitos, tentativa de caminho recusada e preferências já existentes preservadas. |
| Atualizações | `updater/release.rs` e `tests/updater.rs` | Verificar assinatura, nomes de arquivo, pacote do mesmo comprimento adulterado, alvo incorreto, versão repetida, nova versão e recuperação de cópia anterior. Para o pacote completo use `cargo test --locked --release --test updater complete_portable_payload -- --ignored --exact`. Executar sem canal e conferir ausência de rede. |
| Fluxo principal | `tests/smoke.mjs` | Nova aba, preferências efetivas, atalhos, limpeza pré-rede, cofre, formulário, temas, troca dos níveis, painel, leitor, teclado, quatro tamanhos e ausência de erros de manifesto. |
| Exceções de site | `tests/exceptions.mjs` | O servidor local observa dez ciclos de navegação na mesma aba em três modos, duas páginas com iframes de terceiros e mudanças sem recarregar. A exceção usa `topDomains` e cobre o domínio e seus subdomínios. Bloqueio manual e regra de ameaça prevalecem. O domínio de ameaça é testado só no simulador. |
| Interações | `tests/features.mjs` | Preservar GET assinado, exceção explícita, bloqueio manual, grupo, divisão, descarte de aba real com relógio do worker adiantado, proteção de rascunhos e dados seletivamente removidos. |
| Personalização | `tests/customize.mjs` | Rejeitar CSS externo, aplicar medidas, persistir remapeamento, responder ao gesto simulado e abrir um link fixado lado a lado sem duplicar a aba. |
| Recursos | `tests/processes.mjs` | Medir CPU, memória e taxa de rede. Garantir que o compartilhamento não aciona descarte. Repetir com RAM acima da meta em processo próprio. O modo sem janela concede a permissão numa cópia temporária do manifesto. Em Xvfb o teste concede e revoga a permissão pelo fluxo real. Nos dois casos a visibilidade de uma página comum simula a do painel. |
| Três aberturas | `tests/restart.mjs` | No mesmo perfil, conferir permanência antes de selecionar limpeza e remoção posterior de cookies e armazenamento sem perder favoritos e preferências. |
| Cópia cifrada | `tests/transfer.mjs` | Transferir entre dois perfis, recusar senha errada e importar de novo sem duplicar dados ou instalar extensões. |
| Sandbox | `tests/sandbox.mjs` | Conferir argumentos sensíveis em memória, isolamento por site e o estado informado pelo motor para cada classe observada. O campo `rendererChecksPassed` refere-se à renderização. Inspecione separadamente as limitações ou serviços sem sandbox. |
| Particionamento | `tests/isolation.mjs` | Incorporar o mesmo terceiro sob dois sites. Verificar requisições ao servidor, localStorage e separação de iframe. |
| Redirecionamento | `tests/bounce.mjs` | Após cadeia sintética, pedir a execução do mitigador pelo protocolo de depuração. Preservar cookie da origem e remover o intermediário. |
| Captura | `tests/features.mjs` | Sem gesto não salvar imagem. No Xvfb, executar o atalho real e conferir as dimensões da página inteira e do recorte. A chamada final de download é substituída para não abrir um seletor de arquivos. |
| Edição simultânea | `tests/vault-concurrency.mjs` | Em duas abas descartáveis, tentar criar um cofre ao mesmo tempo. Depois tentar gravar sobre uma cópia antiga. Aceitar apenas uma gravação por vez e recuperar os registros após reabrir. |
| Ameaças e cofre | `tests/protection.mjs` | Simulação de regra sem DNS ou acesso a host de risco, ativação por conjunto, avisos de senha comum e reutilizada e bloqueio do cofre ao trocar de aba. |
| Permissões | `tests/permissions.mjs` | Câmera, microfone, localização, clipboard e notificações sob escopo exato. Recusar permissão silenciosa e restaurar o estado anterior após expiração antecipada no perfil de teste. |
| Tradução | `tests/translation.mjs` | Texto inglês local traduzido com o contexto offline. Excluir campos e texto de formulário. Fechar a visualização. |
| Identificação | `tests/fingerprint.mjs` | Comparar sinais booleanos nos modos Padrão, Rigoroso, Agressivo e sem normalização JS, inclusive em um quadro da mesma origem. Conservar o fuso explicitamente solicitado. Registrar separadamente o comportamento do canvas e do worker. |
| Rede | `tests/audit.mjs` | Observar ociosidade de nova aba, preferências iniciais e switches reais. Contar serviços solicitados e conexões. Um teste de 30 segundos não comprova ausência permanente de telemetria. |

O comando `npm run integration` reúne as suítes locais de interface, compatibilidade simulada, isolamento e comportamento. A auditoria de rede, o teste específico do WebAssembly e as navegações externas têm comandos separados. O relatório `integration.json` registra o resultado de cada suíte e os hashes SHA-256 do teste, do manifesto, do código de interface e do serviço de fundo. Em máquinas virtuais sob carga, `ORLA_TEST_SLOW=1` amplia o prazo para interações da barra, sem alterar os resultados esperados. Em `tests/until.mjs` o processo de teste confere o resultado de consultas assíncronas à extensão. Uma promessa ainda pendente pode produzir um falso positivo em `waitForFunction` nesta versão do Playwright.

## Janelas reais e Linux sem tela física

```powershell
python tests/windows-launch.py --verify-network
python tests/windows-panel.py
node tests/network-sandbox.mjs
python tests/windows-launch.py --audit --verify-network
```

O teste Win32 usa uma área de trabalho separada e um diretório temporário. Confere PID, caminho e perfil antes de fechar a janela. As capturas limitam-se ao próprio navegador de teste. A opção `--audit` executa o motor empacotado com os mesmos arquivos iniciais e chaves do iniciador. Adiciona o NetLog em perfil temporário, sem porta de depuração, e observa a janela por 60 segundos.

O roteiro separado `python tests/windows-panel.py` requer Node, Playwright Core, psutil e Pillow. Use a pasta extraída em `release/Orla`. O roteiro cria uma área de trabalho Win32 isolada, abre o motor com perfil descartável e bloqueia a resolução dos sites. Confere se a porta temporária de depuração pertence ao processo de teste e aceita só o endereço de loopback. O Playwright atende em memória dois documentos e a ilustração dos domínios `.test`. Se aparecer a confirmação em português sobre a nova aba, o roteiro fecha apenas esse aviso na janela de teste. Nenhuma tecla é enviada ao sistema.

O teste adiciona um site já aberto à barra. Confere o painel à esquerda, a seleção de um único parágrafo para o Muse e a divisão com a aba original do app. Registra quatro capturas da área cliente e um resumo em `artifacts/windows-panel.json`. O verificador de distribuições compara as imagens, os cinco arquivos do teste e o inventário da instalação. A verificação do pacote de evidências compara os resumos SHA-256 com as próprias imagens do ZIP. Essa sessão com depuração fica fora dos ensaios de rede.

```sh
xvfb-run -a dbus-run-session -- python3 tests/linux-launch.py release/Orla/Orla --verify-network
node tests/network-sandbox.mjs
xvfb-run -a -s "-screen 0 1680x1050x24" dbus-run-session -- node tests/window-panel.mjs
ORLA_TEST_XVFB=1 xvfb-run -a -s "-screen 0 1800x1250x24" dbus-run-session -- node tests/features.mjs
node tests/exceptions.mjs
ORLA_TEST_XVFB=1 xvfb-run -a -s "-screen 0 1800x1250x24" dbus-run-session -- node tests/processes.mjs
ORLA_TEST_XVFB=1 xvfb-run -a -s "-screen 0 1800x1250x24" dbus-run-session -- node tests/customize.mjs
ORLA_GUI=1 xvfb-run -a dbus-run-session -- node tests/audit.mjs
```

`tests/window-panel.mjs` abre o painel pela combinação de teclas em uma sessão Xvfb descartável, verifica a posição, a redução da área, a leitura de uma notícia simulada e a divisão real. Use `ORLA_EXTENSION` para indicar a pasta de extensão empacotada, junto com `ORLA_ENGINE` para seu motor. `tests/windows-launch.py --distribution` valida a pasta `release/Orla-Windows-x64`.

No Windows, acrescente `--sakura` ao comando de `windows-launch.py` para testar a pasta `release/Orla-Sakura`. No Linux, passe o caminho do iniciador dessa pasta. Para validar as alterações nativas, use o binário compilado e a extensão da mesma árvore. O ensaio de canvas compara o estado inicial com os estados ativado e desativado.

```sh
export ORLA_ENGINE="$PWD/release/Orla-fork/runtime/chrome"
export ORLA_EXTENSION="$PWD/release/Orla-fork/extension"
ORLA_TEST_SPLIT=1 xvfb-run -a -s "-screen 0 1800x1250x24" dbus-run-session -- node tests/native-dock.mjs
node tests/native-canvas.mjs
node tests/native-pages.mjs
```

O roteiro da barra nativa mede a janela e o espaço efetivo do documento. Ele verifica se os ícones ocupam apenas 46 px, se a página recebe a largura de volta ao ocultar a barra e se a posição direita funciona. O teste do Muse no Linux usa dois perfis temporários. O primeiro exercita a permissão opcional. O segundo autoriza a comunicação com o auxiliar local e verifica o protocolo sem chave de API.

Repita o teste de inicialização com `release/Orla-Debian/Orla` ou `release/Orla-fork/Orla` se essas distribuições existirem. Verifique `chrome://sandbox/`, `chrome://version/`, carregamento de `chrome://orla/` no fork e ausência de argumentos de desativação do sandbox. Teste o painel com a janela estreita. Revise atalhos reservados de cada sistema operacional.

Com o executável portátil, rode `node tests/native-pages.mjs --control`. Ele deve recusar os três atalhos internos. Com o motor do fork, rode o comando sem esse argumento. A suíte verifica o destino de início, privacidade e ajustes. O documento deve conservar a origem da extensão, sem acesso à API interna da WebUI. Endereços com caminhos extras, fragmentos ou parâmetros ficam de fora. Outra janela sem a extensão confere a normalização de hardware em página e worker locais.

### Verificar a primeira abertura

Rode `node tests/guide.mjs release/Orla/COMECE-AQUI.html` para conferir o guia local. O teste abre o arquivo em modo offline, alterna as duas paisagens por teclado e mouse, abre cada instrução e verifica o tamanho da página em quatro larguras. Sem argumento, testa o guia da árvore de fontes.

Na pasta de trabalho do Windows, execute o teste de abertura sem `--audit` antes de usar o motor diretamente com Playwright ou NetLog. O iniciador aplica as permissões de leitura para o serviço de rede no diretório de instalação. O diagnóstico headless usa duas respostas HTTP de loopback e confirma a leitura de um cookie sintético. A opção `--probe` serve apenas para diagnóstico com configuração modificada e fica fora do aceite. Em cada plataforma, use os pacotes recém-criados em `release/` e uma instalação de referência que corresponda ao inventário.

```powershell
python tests/windows-archive.py
```

```sh
python3 tests/linux-archive.py --package Orla
python3 tests/linux-archive.py --package Orla-fork
```

Os ensaios comparam a extração em um caminho com espaços aos arquivos de referência, iniciam os três perfis em uma sessão gráfica separada e examinam o serviço de rede em cada um. O navegador da própria pasta extraída também abre o guia local e verifica a navegação sem internet. No Windows o teste também verifica as permissões antes e depois da primeira abertura. Execute a última linha no Linux quando o pacote do motor próprio estiver disponível.

### Auditoria prolongada sem DevTools

Use um pacote pronto e mantenha a pasta sem alterações durante o ensaio. A variável `ORLA_AUDIT_SECONDS` escolhe entre dez segundos e seis horas. A verificação usa as preferências do iniciador e adiciona a gravação local do NetLog. O arquivo bruto fica no perfil temporário. O resumo guarda origens sem caminho, nomes resolvidos, conexões e contagens de eventos, com motor e hash do serviço local. As capturas não incluem outros programas ou tráfego anterior ao início do registro.

```powershell
$env:ORLA_AUDIT_SECONDS="21600"
python tests/windows-launch.py --audit --verify-network
Remove-Item Env:ORLA_AUDIT_SECONDS
```

```sh
ORLA_AUDIT_SECONDS=21600 xvfb-run -a dbus-run-session -- python3 tests/linux-launch.py release/Orla/Orla --audit --verify-network
```

### Tráfego durante o uso local

Execute `python tests/active-audit.py release/Orla` com um pacote que inclua `runtimeFiles` em `BUILD.json`. O roteiro confere os arquivos, cria um perfil temporário e abre um artigo sintético em 127.0.0.1. Troca a paisagem, adiciona e remove um atalho e prepara prévias do Muse. Ele encerra o navegador antes de analisar o NetLog e exclui o perfil ao terminar. O teste falha quando o tráfego local de controle está ausente ou há destinos web, TCP ou UDP externos. O resumo guarda origens, nomes consultados no resolvedor, contagens e hashes. Não guarda o artigo, a pergunta ou a captura bruta.

### Atalhos em duas janelas e dois perfis

Rode `node tests/app-windows.mjs` com `ORLA_ENGINE` e `ORLA_EXTENSION` apontando para o mesmo pacote. O ensaio cria dois diretórios temporários e abre o navegador três vezes. Na primeira, adiciona um aplicativo pela interface, muda sua posição e usa o mesmo site simulado em duas janelas. Cada janela deve reabrir a própria aba e preservar o rascunho ao desfazer a divisão na outra. O teste confirma o compartilhamento de uma marca de armazenamento local entre janelas do mesmo perfil.

Na segunda abertura, outro perfil não deve oferecer o atalho nem ter a marca do site. O teste grava uma marca diferente nesse perfil. Ao voltar ao primeiro, a ordem dos ícones e a marca inicial devem permanecer. O controle de divisão da sessão anterior precisa ter sido descartado. O ensaio fecha as abas de teste antes de reiniciar e não pressupõe que textos sem enviar sobrevivam ao fechamento de um site. Verifique `app-windows.json`.

### Usar o Muse entre duas páginas

Com `ORLA_ENGINE` e `ORLA_EXTENSION` definidos para o mesmo pacote, rode `node tests/panel-workflow.mjs`. O teste sem janela usa um perfil temporário, bloqueia a resolução de nomes e atende duas navegações com documentos sintéticos em memória. Ele abre **Abrir painel de abas**, exibe o aplicativo à esquerda do artigo, digita um rascunho no aplicativo e seleciona um trecho do artigo. Na prévia de **Resumir esta página**, procura o trecho e verifica a ausência de marcadores colocados na outra página, no formulário, no parágrafo fora da seleção e no endereço. Desfaz a divisão, confere foco e rascunho, fecha o painel e verifica a volta dos ícones na nova aba. O relatório `panel-workflow.json` registra apenas o resultado das verificações e a identificação da compilação.

### Sessão longa da barra de aplicativos

Com `ORLA_ENGINE` e `ORLA_EXTENSION` definidos para o mesmo pacote, execute `node tests/sidebar-session.mjs` para cinco ciclos rápidos. Acrescente `--hour` para rodar 60 ciclos distribuídos ao longo de uma hora em perfil temporário, com o sandbox e sem janela. Preserve o resultado anterior ao repetir a execução longa. O teste recusa substituí-lo.

A resolução de nomes fica bloqueada e as páginas dos cinco apps são formulários de teste preparados em memória. A cada ciclo a automação usa dois ícones da barra, exige que o aplicativo selecionado esteja à esquerda da página inicial, desfaz a divisão e confere os identificadores das abas, o foco e os textos digitados. Depois abre o Muse, revisa o texto fictício, volta e fecha o assistente. Exige uma única carga por aplicativo e nenhuma requisição web não prevista nas rotas do teste. Verifica as abas e os rascunhos mais uma vez após o último intervalo. Os registros são `sidebar-session.json` e, para o pacote compilado, `linux-fork/sidebar-session.json` em `artifacts/`. A versão rápida fica em `.cache/`. É uma prova de navegação e estado da interface. Para medir tráfego do motor use os ensaios de rede.

Na confirmação do motor compilado, a segunda execução de `--hour` usa outro perfil e inicia depois da primeira. Dentro de `artifacts/linux-fork/`, mantenha o primeiro resultado como `sidebar-session.json` e o segundo como `sidebar-confirmation.json`. O verificador compara os horários, os hashes e a contagem dos 60 ciclos. Os registros de compilações anteriores ficam separados.

### Rascunho e suspensão automática

Use `node tests/sidebar-idle.mjs` com as mesmas variáveis de instalação. Dois cliques na barra abrem conversas simuladas, uma por vez. A primeira recebe um texto em um campo editável. A segunda fica vazia. A automação desfaz a divisão e mantém a nova aba em foco. O alarme normal de um minuto e o limite original de 30 minutos ficam ativos. Nenhum comando força a suspensão.

A rotina observa o estado antes da pausa e após 5, 15, 25 e 29 minutos. Depois consulta o estado a cada cinco segundos até observar a suspensão da aba sem edição, com limite de 34 minutos. O tempo registrado indica a observação e pode incluir parte do período do alarme. Para passar, a aba com texto precisa exibir o mesmo rascunho sem mudar de identificador ou recarregar. A aba vazia precisa ser recarregada na divisão. Veja `sidebar-idle.json`. Use `--pilot` para um ensaio com preferência de um minuto, gravado em `.cache/` e fora das evidências de meia hora.

### Janela com barra nativa durante uma hora

Com o pacote compilado no Linux e as duas variáveis de ambiente indicando o mesmo pacote, execute o comando abaixo. O roteiro confere se o servidor gráfico é Xvfb antes de abrir a janela de teste.

```sh
xvfb-run -a -s "-screen 0 1680x1050x24 -noreset" dbus-run-session -- node tests/sidebar-window.mjs
```

O teste compara a largura da nova aba com a de um artigo local. Usa os botões da barra nativa para abrir duas conversas sintéticas à esquerda do artigo, preserva um texto e retorna ao artigo. Depois da suspensão automática da aba sem rascunho, verifica a recarga dessa aba e abre a outra na divisão. Confere a mesma mensagem após 35, 45, 55 e 60 minutos. Termina a divisão e confere o foco, quatro abas e uma barra. O relatório fica em `artifacts/linux-fork/sidebar-window.json`. A opção `--pilot` usa uma pausa reduzida e grava em `.cache/`.

### Resolução de nomes e CNAME no Linux

Use um usuário comum em um Linux de testes que permita namespaces de usuário, rede e montagem. São necessários iproute2, util-linux com `unshare --keep-caps`, Python, Node e as dependências do projeto. O programa confirma o isolamento e a ausência de rota padrão. Dentro da rede temporária, associa o DNS e o servidor web a dois endereços de documentação, prepara arquivos locais de resolução e remove as capacidades adicionais antes de abrir o Chromium com sandbox. Não há mudanças persistentes no DNS do sistema. Se o ambiente não admitir esses namespaces, registre a limitação e mantenha as proteções do host.

```sh
python3 tests/dns-local.py release/Orla --control
python3 tests/dns-local.py release/Orla-fork
python3 tests/dns-local.py release/Orla --control --secure
python3 tests/dns-local.py release/Orla-fork --secure
```

A primeira dupla usa DNS comum e a segunda usa o modo estrito de DNS sobre HTTPS (DoH). O arquivo `tests/localtls.py` usa os requisitos de certificados descritos na seção seguinte. Os perfis de DNS não carregam a extensão. O servidor HTTPS local recebe um corpo binário em [formato DNS](https://www.rfc-editor.org/rfc/rfc8484.html#section-4.1) por POST. Cada rede oferece também um servidor DNS comum. A última página funciona no DNS comum, mas seu provedor DoH responde 503. O modo estrito deve falhar sem consultar o servidor comum. O perfil padrão do Orla usa o modo automático, que permite retorno ao DNS comum.

Guarde `dns-control.json` e `doh-control.json` em `artifacts/linux/`. Os ensaios do motor próprio fazem parte de `linux-fork.py` e podem ser repetidos separadamente. O resolvedor interno deve obter um endereço direto, um alias legítimo e um nome que contém parte do sufixo. As duas outras páginas de teste têm alvos da lista do patch 0005, direto e em cadeia. O controle precisa abrir as cinco nas duas modalidades. Para cada bloqueio, o teste exige uma consulta A e associa o início e o fim da mesma operação `HOST_RESOLVER_MANAGER_JOB` pelo identificador. O registro interno deve indicar `ERR_BLOCKED_BY_CLIENT` (−20), a página deve receber `ERR_NAME_NOT_RESOLVED` e o servidor deve receber zero documentos. A conversão do erro ocorre em `HostResolver::SquashErrorCode`. Uma simples falha de resolução reprova o teste. O ensaio não cobre o resolvedor do sistema nem provedores externos de DoH.

### HTTPS e conteúdo misto no Linux

Além dos requisitos do teste DNS, instale `python3-cryptography` e `libnss3-tools` no ambiente de teste. Execute `python3 tests/https-local.py release/Orla` como usuário comum. Guarde `artifacts/https.json` na pasta de evidências da respectiva edição. A bateria `linux-fork.py` executa a mesma prova no motor próprio.

O teste cria uma rede temporária sem rota externa e um diretório pessoal descartável. Gera uma autoridade de teste e um certificado válido por uma hora para dois nomes reservados. A confiança fica restrita ao [banco NSS do usuário de teste](https://chromium.googlesource.com/chromium/src/+/HEAD/docs/linux/cert_management.md). Uma solicitação HTTP feita pelo programa antes da abertura do navegador confirma que o servidor responde em texto aberto. A contagem recomeça em zero para a sessão do Orla.

O site HTTPS carrega um script seguro e tenta carregar um script HTTP. O segundo não deve chegar ao servidor ou executar. O primeiro clique em um link HTTP deve carregar o destino por HTTPS. Outro clique tenta um nome fora do certificado. O teste confere a tentativa TLS pelo nome solicitado, o cancelamento da navegação e um novo evento local `SHOW` no histograma `interstitial.https_first_mode.decision` do Chromium. O aviso é uma caixa de diálogo do navegador sobre uma página vazia. O teste não autoriza a continuação por HTTP. Por fim, um acesso HTTPS direto com outro nome inválido precisa falhar por incompatibilidade do certificado. A prova não cobre todos os modos de falha de TLS ou a escolha de continuar feita pelo usuário.

### Cabeçalhos de identificação no servidor HTTPS

O servidor de `tests/https-local.py` solicita seis campos com `Accept-CH` na página inicial. Ele verifica se a versão da plataforma, arquitetura, memória, modelo, tamanho da palavra e lista completa de versões chegam a esse mesmo site no pedido de um documento e em `fetch`. Apenas os nomes dos campos recebidos entram no relatório. Os nomes de domínio terminam em `.test` e a rede não tem rota para a internet.

O navegador visita a mesma origem em modo padrão, rigoroso, agressivo e padrão novamente. Cada etapa aguarda a ativação das regras correspondentes. O teste exige uma amostra inicial não vazia, nenhuma das seis informações nos dois modos reforçados e o retorno ao conjunto inicial no fim. A prova mede estes cabeçalhos HTTP. Acesso por JavaScript, workers e canvas têm ensaios distintos. Nenhuma dessas medidas, sozinha, estabelece se o usuário é único em uma população.

## Compatibilidade

O conjunto de referência usa o [ranking mundial da Similarweb](https://www.similarweb.com/blog/research/market-research/most-visited-websites/) de novembro de 2026. `node tests/compat.mjs` avalia os 50 documentos principais pelas regras nativas, sem visitá-los. Salva em `artifacts/compat-offline.json`. Isso detecta bloqueio direto do documento principal. Não detecta falha posterior de um subrecurso.

Para comparar o módulo do Orla com o motor de controle, aponte `ORLA_ENGINE` e `ORLA_EXTENSION` para os arquivos da mesma instalação do Windows. Primeiramente abra o perfil de teste com `python tests/windows-launch.py --verify-network`. O comando opcional `node tests/web-pair.mjs --online` visita a amostra ajustada em dois perfis temporários. Motor, preferências e chaves de lançamento são os mesmos. Só o perfil do Orla carrega a extensão. A ordem dos dois perfis alterna a cada site. O teste visita cada combinação uma vez, sem repetir erros HTTP, resolver desafios ou enviar formulários.

O resultado de renderização exige resposta de 200 a 399, primeira pintura de conteúdo detectada e ao menos 30 caracteres de texto, sem sinais conhecidos de desafio. O teste guarda códigos, indicadores e contagens de pedidos recusados pelo cliente, sem o conteúdo da página. `web-pair.json` separa os resultados em ambos, somente Orla, somente controle e nenhum dos dois. Um acesso isolado pode variar com o tempo e a rede. Se o JSON estiver presente, o verificador de pacotes confere a versão, as opções, o código dos testes e as contagens.

O ensaio separado `node tests/app-sites.mjs --online` visita somente os seis endereços padrões da barra em perfil temporário no Windows. Registra status HTTP, presença de conteúdo e sinais de tela de login. Não guarda QR, títulos, texto da página ou credenciais. A execução não autentica contas nem confere chamadas de áudio, envio de mensagens ou respostas de IA.

O ensaio `node tests/social-rail.mjs` simula quatro serviços e muda o caminho da página já aberta. A opção `--online` usa apenas as páginas de entrada do WhatsApp, Instagram, Discord e Telegram quando a medição pública anterior detectou conteúdo e login sem bloqueio nos quatro destinos. O teste abre um app por vez pela barra, encerra a divisão e a abre novamente. A aba do app precisa conservar o identificador e a janela precisa ter somente duas abas. O teste registra separadamente o status HTTP, a pintura de conteúdo, os sinais de entrada e o retorno à mesma aba. Não digita nos sites, não lê códigos QR e não grava os endereços após a navegação.

O ensaio `node tests/whatsapp-layout.mjs` compara duas larguras da mesma página. A versão local simula um botão que fica oculto abaixo de 901 px. A versão `--online` exige uma observação prévia de HTTP 200 em `social-rail.json` e usa um perfil vazio. Ela observa a página com foco durante 20 segundos de cada lado da mudança de largura, confere se a aba e o documento continuam os mesmos e registra largura, status e sinais booleanos. Nenhum texto, atributo, código QR ou imagem do site fica no resultado. O sucesso do ensaio indica que a comparação foi concluída. O conteúdo e o tempo de carregamento do serviço podem variar.

O ensaio `node tests/whatsapp-split.mjs` testa o clique e a divisão com uma página local de demonstração e a resolução externa desativada. O modo `--online` usa um perfil de teste limpo, a interface empacotada e a página pública do WhatsApp Web. Aguarda a aba criada pela extensão, exige que os dois identificadores de divisão sejam iguais e que o aplicativo esteja à esquerda, confere o status de navegação e procura sinais de entrada já na página exibida. Em seguida pede ao Orla para encerrar a divisão. As duas abas precisam manter seus identificadores, com o foco de volta à original. O teste não vincula um dispositivo, não extrai identificadores de sessão e não guarda imagens do serviço. Só o ensaio online grava `artifacts/whatsapp-split.json`.

Os três ensaios online são opcionais. Para reproduzi-los, use os executáveis da pasta extraída e um ambiente de teste com acesso à internet. Os destinos veem os acessos e o IP da rede utilizada. Cada teste confere o inventário completo do motor e da extensão antes e depois das visitas. O verificador compara também as preferências incorporadas, os scripts, as origens previstas e o resumo de `app-sites.json` com `app-sites-run.json`.

```powershell
$env:ORLA_ENGINE = (Resolve-Path 'release/Orla/runtime/chrome.exe').Path
$env:ORLA_EXTENSION = (Resolve-Path 'release/Orla/extension').Path
node tests/app-sites.mjs --online
node tests/whatsapp-split.mjs --online
node tests/social-rail.mjs --online
node tests/whatsapp-layout.mjs --online
node tests/web-pair.mjs --online
```

O modo online visita 50 páginas iniciais públicas em uma amostra ajustada. Seis domínios adultos foram substituídos por eBay, Discord, Ozon, Zoom, Apple e Threads. `--online` gera tráfego real e sobrescreve apenas a amostra online. Faça cópia do relatório prévio se precisar conservá-lo. `--retry` retoma apenas estados inconclusivos e trocas de contexto, preservando o registro anterior. Nunca tente resolver desafios automáticos ou fazer login durante esta bateria.

```sh
node tests/compat.mjs --online
node tests/compat.mjs --online --retry
```

Critério mínimo automatizado de renderização inicial: resposta HTTP bem-sucedida, primeira pintura de conteúdo, pelo menos 30 caracteres de texto útil e ausência de um título ou início de página identificado como desafio. Para aprovar um site, complete ainda navegação interna, formular uma busca, mídia, acessibilidade e interações típicas autorizadas, com a mesma versão do motor de controle, em pelo menos duas plataformas. Um HTTP 403 não permite concluir se o filtro causou quebra.

## Memória e abertura

```powershell
$env:BRAVE_ENGINE = 'C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe'
$env:ORLA_BENCH_EDITION = 'sakura'
$env:ROUNDS = '6'
$env:ORLA_MIXED = '0'
node tests/bench.mjs
$env:ORLA_MIXED = '1'
node tests/bench.mjs
```

Para conferir o pacote e registrar a carga agregada do computador antes, durante e depois das 24 rodadas, incluindo uma reabertura por rodada, use `python tests/bench-session.py --package release/Orla --rounds 6` no lugar dos dois comandos de teste acima. Instale `psutil` no Python da máquina de testes. O script mede CPU total e memória disponível do host. Ele conta processos que usam os mesmos executáveis nos limites da sessão. A existência de outra instância pode reduzir a memória classificada como exclusiva. Evite rodar esta comparação junto com as auditorias de rede. Os valores dos navegadores são medidos separadamente pelos PIDs do contexto em teste. O arquivo `bench-conditions.json` contém as condições, os horários e os hashes dos arquivos medidos. O roteiro confere todos os arquivos do motor Orla, o executável do Brave, as opções, os scripts e a extensão antes e depois das medições. A reabertura usa o mesmo perfil sintético, 800 ms depois de fechar o contexto. O teste verifica a primeira página de novo e confirma que os quatro conjuntos de regras padrão do Orla continuam ativos. Os valores de `reopenMs` e `reopenFirstMs` separam a reabertura do primeiro uso.

O servidor de loopback entrega o mesmo HTML sem cache e sem recursos remotos. Cada rodada inicia um perfil temporário em modo headless, aguarda o mesmo título em dez abas e confirma a presença do worker do Orla. Cada navegador é aberto sozinho, com ordem alternada a cada rodada. Após quatro segundos de estabilização, há três leituras por rodada separadas por aproximadamente 900 ms.

O Chrome DevTools Protocol fornece os PIDs do navegador sob teste. `tests/memory.py` mede processos únicos via psutil. O coletor repete a amostra quando a lista muda ou uma leitura fica indisponível. A estatística é a mediana das três leituras, seguida da mediana entre rodadas. USS representa memória física exclusiva. O somatório de RSS pode contar páginas compartilhadas várias vezes. As duas medidas são registradas. MiB equivale a 1.048.576 bytes.

Os testes iniciam o executável do motor diretamente no Playwright. No Windows, o ensaio usa a instalação com o preparo de permissões já feito. O tempo de preparação do pacote pelo iniciador Rust fica fora da medida.

**Abertura** mede o tempo do início de lançamento pelo Playwright até o retorno do contexto persistente. **Primeira página** mede a duração desde o início até o primeiro carregamento. **Lote** começa logo antes da primeira navegação e inclui a abertura sequencial das outras nove páginas. Esses tempos não são métricas de pintura de uma janela nativa. A suíte mede o motor com as chaves e a extensão do Orla. Não mede o custo do executável Rust, não iguala as políticas dos produtos e não representa o cotidiano de todos os usuários.

### Memória com as abas em repouso

No Windows, use `python tests/bench-idle.py --package release/Orla`. É uma prova adicional de cerca de duas horas e dez minutos. A sequência é Orla, Brave, Brave e Orla. Cada rodada usa um perfil novo, o motor com sandbox, dez cópias da mesma página de teste em um servidor de loopback e resolução externa bloqueada no navegador. Os dois produtos rodam separadamente. O iniciador Rust não entra na medida. A opção `--pilot` reduz o intervalo e altera o prazo de suspensão do Orla somente no perfil descartável. Esse resultado não participa da comparação.

Durante a pausa não há interação com as páginas. Após 1, 29 e 32 minutos, o teste recolhe três amostras de memória dos processos da instância medida, com a mesma conferência de PIDs da bateria curta. A mediana das três amostras define cada ponto. A tabela agrega os dois resultados por produto em cada instante. Após a última coleta, a automação consulta as dez abas via API da extensão no Orla e pela tabela de descarte no Brave. Se encontrar abas suspensas no Orla, reativa uma delas e exige nova resposta do servidor. A contagem final não indica a hora exata da suspensão.

Os perfis da série prolongada usam os parâmetros explícitos do teste, sem as opções padrão do Playwright. O Orla recebe as preferências do iniciador. Os contextos da série curta usam as opções do Playwright descritas acima. Compare os navegadores dentro de cada série. O arquivo `bench-idle.json` guarda as amostras e a carga do computador. O verificador exige os mesmos executáveis nas duas séries e separa os resultados do teste de dez abas carregadas dos resultados após a pausa.

## Correspondência dos pacotes

Com uma edição portátil já montada, execute `python tests/component-checks.py --package Orla` nas duas plataformas, trocando `Orla` por `Orla-Sakura` ou `Orla-Windows-x64` se necessário. O script roda a checagem de tipos, os testes TypeScript e Rust e o ensaio completo de atualização sobre uma cópia temporária. O arquivo `components.json` identifica o motor e os recursos da extensão usados. Nenhuma chave de produção é necessária.

Para as duas versões portáteis, guarde o ZIP do Windows e o TAR.GZ do Linux em `release/`. Execute `python tests/distributions.py`. O teste lê os arquivos sem executá-los, verifica os hashes do iniciador, atualizador, motor e interface em cada `BUILD.json` e compara todos os recursos da extensão entre plataformas. Para conferir a interface, o manifesto e o serviço de fundo em relação às duas baterias locais, execute `python tests/distributions.py --evidence artifacts --out artifacts/distributions.json`. Os arquivos de resultado devem estar em `artifacts/` e `artifacts/linux/`. As baterias devem ter usado o mesmo código de teste. A conferência também exige que os dois ensaios completos do atualizador tenham usado os componentes de cada pacote. Acrescente `--active` para vincular o ensaio de uso da barra e do Muse ao inventário do motor e da extensão de cada plataforma. Acrescente `--benchmark` para conferir os arquivos da comparação no Windows. O validador recalcula os resultados a partir das 72 amostras em uma série de seis rodadas e rejeita mudança de versão, ordem desequilibrada, processo ausente ou mediana incorreta. Acrescente `--network-seconds 21600` para conferir também as duas sessões gráficas de seis horas. O valor precisa corresponder à duração realmente utilizada. Nas sessões com inventário integral, o programa confere todos os arquivos do motor e da interface antes e depois da medição. O verificador confere a identidade da instalação e da configuração. Nas provas de repouso e de uso local, ele também recusa tráfego web externo ou tentativas externas TCP e UDP registradas. O verificador confere também os nomes registrados pelo resolvedor. Em repouso, admite apenas `wpad:80` no Windows e exige os contadores de envio e de transporte zerados. Na sessão local, admite também o servidor de teste no próprio computador. Consulte [as limitações](SEGURANCA.md#conexões-de-fundo-e-evidências). Uma sessão sem esses eventos não comprova ausência de tráfego em outras condições.

O inventário detecta divergências entre os componentes e os registros disponíveis. Ele não comprova autoria. A distribuição pública exige um canal independente de confiança.

### Recompilar a partir do ZIP

Depois de montar uma pasta de distribuição, rode os comandos em cada sistema com a mesma cópia de `Orla-fontes.zip`. Gere o arquivo uma vez com `python scripts/distribute.py --source`. Faça a verificação apenas com fontes de confiança. O roteiro rejeita arquivos que não correspondam ao diretório de trabalho. Em uma pasta temporária, reinstala dependências, executa os testes e compara os arquivos gerados com o `BUILD.json` do pacote fornecido.

```sh
python tests/source-rebuild.py --archive release/Orla-fontes.zip --package release/Orla --offline --require-identical
```

Use `python3` no Linux. A opção `--offline` exige as dependências já baixadas nos caches do npm e do Cargo. A igualdade byte por byte depende da versão do compilador, do alvo e das ferramentas. Confira `source-rebuild.json` para ver os comandos de versão e os hashes dos três executáveis Rust. Esse ensaio não reconstrói o Chromium. Para a validação dos pacotes, inclua `--rebuild` em `tests/distributions.py`. O verificador cruza os resultados dos dois sistemas com o mesmo ZIP, compara também atalhos, licenças e documentação e recusa resultados que usem apenas `target/release` como referência.

### Evidências do motor compilado no Linux

Depois da vinculação, use a pasta de fontes do Chromium que contém `out/Orla`. Execute como usuário comum. Mantenha a versão portátil em `release/Orla` para comparar os arquivos da extensão.

```sh
node scripts/package.mjs --source "$HOME/chromium/out/Orla" --compare-extension release/Orla/BUILD.json
python3 tests/component-checks.py --package Orla-fork
python3 tests/linux-fork.py "$HOME/chromium" --network-seconds 300
python3 tests/repeated-newtab.py
```

O ensaio de aberturas consecutivas roda seis vezes no motor próprio. Cada rodada usa um perfil novo, Xvfb independente e a configuração normal do iniciador. Aguarda 45 segundos após localizar a nova aba, fecha a janela e verifica o NetLog e duas observações do isolamento do processo de rede. As saídas resumidas de cada tentativa ficam em `artifacts/linux-fork/repeated-newtab.json`. O verificador compara os inventários, as fontes, a duração e a ordem das seis sessões. Esta prova complementa a visita direta à página interna do Chromium.

Para medir também seis horas em repouso no motor próprio, use o mesmo pacote e execute o comando abaixo. Ele usa outro perfil e outra tela virtual, verifica os arquivos antes e depois e preserva o registro da bateria de cinco minutos.

```sh
python3 tests/linux-fork.py "$HOME/chromium" --idle-only --network-seconds 21600
```

O ensaio adicional grava `artifacts/linux-fork/network-gui-21600s.json` e recusa a substituição de uma medição anterior. Para repetir a janela de observação da primeira compilação, use `--idle-only --network-seconds 35`. O verificador das distribuições confere os dois arquivos adicionais quando presentes, inclusive os registros de isolamento do serviço de rede no início e no fim de cada sessão.

A bateria completa compara a versão, as opções GN, os objetos C++, os patches, o log de vinculação do Ninja e os hashes do executável e do pacote. Ela roda em um diretório temporário e grava os resultados em `artifacts/linux-fork/`, separados dos registros do motor portátil. O arquivo `fork.json` identifica o motor, as etapas e os resumos dos relatórios. O ensaio de canvas usa formas sintéticas e guarda os resultados das verificações sem salvar pixels ou identificadores do dispositivo.

Para conferir também o arquivo `Orla-Linux-fork-x64.tar.gz`, com a pasta raiz `Orla-fork/`, acrescente `--fork --fork-network-seconds 300` à verificação das duas distribuições. Use o número de segundos realmente medido. A comparação do atualizador completo se aplica às três edições. Para selecionar o pacote compilado, a rotina de componentes usa `ORLA_TEST_FORK=1` apenas no processo do teste. O instalador trabalha em uma pasta temporária com chave de teste.

O teste de reconhecimento de fala usa `python3 tests/speech-local.py release/Orla-fork`. Ele cria uma rede temporária sem rota externa e dois perfis. Força a experiência de download antecipado nos dois e ativa as legendas em apenas um deles. O primeiro deve ficar sem pedidos de rede. O segundo deve solicitar somente a origem do atualizador sem estabelecer conexão. Apenas nesse segundo perfil, se o resolvedor verificar a rota de IPv6, o par de eventos UDP precisa se referir ao endereço de teste de `HostResolverManager` e terminar com `ERR_ADDRESS_UNREACHABLE` (−109). Qualquer envio de bytes, início de TCP, transação de DNS ou sessão de QUIC reprova o ensaio. O ensaio confirma a tentativa de instalar o componente. Ele não usa o microfone, não baixa o pacote e não avalia a precisão das legendas.

### Testes do próprio Chromium

A compilação opcional de `net_unittests` usa as mesmas fontes e opções GN do navegador. O pacote do navegador e seu inventário já devem existir. Em um checkout completo com dependências sincronizadas, confira se `third_party/test_fonts/test_fonts/Ahem.ttf` está presente. Para o arquivo oficial de fontes do motor que não inclui essa dependência, obtenha o pacote de testes fixado por `DEPS` da revisão de `core/revision.json`. Estes comandos são para a revisão atual, em uma árvore de compilação descartável do Linux. Não distribua as fontes de teste no pacote do navegador.

```sh
set -eu
SRC="$HOME/chromium"
FONTS="$SRC/third_party/test_fonts/test_fonts"
if [ ! -f "$FONTS/Ahem.ttf" ]
then
    CACHE="$(mktemp -d)"
    FILE="$CACHE/fonts.tar.gz"
    curl --proto '=https' -fsS https://storage.googleapis.com/chromium-fonts/9c07d19d9c5ee1ff94f717e6fb17e0c8c354e6f9 -o "$FILE"
    echo "f0e9628f9e43e3f3476cde06a1849058de460e0e037b7449ce0d42b9a73c37d5  $FILE" | sha256sum -c -
    mkdir -p "$FONTS"
    python3 - "$FILE" "$FONTS" <<'PY'
import sys, tarfile
with tarfile.open(sys.argv[1]) as archive:
    assert all(m.isdir() or m.isreg() for m in archive)
    archive.extractall(sys.argv[2], filter="data")
PY
fi
ninja -C "$SRC/out/Orla" -j 3 net_unittests
export PATH="$PATH:/usr/sbin:/sbin"
unshare --user --map-current-user --net --keep-caps -- bash -eu -c '
    ip link set lo up
    ip link add orlatest type dummy
    ip addr add 192.0.2.80/32 dev orlatest
    ip link set orlatest up
    exec setpriv --bounding-set=-all --inh-caps=-all --ambient-caps=-all -- python3 tests/chromium-network.py "$1"
' orla "$SRC"
```

Use Python com o filtro de extração `data` de tar, por exemplo Python 3.13. Execute a partir do repositório Orla como usuário comum. O teste requer a interface de loopback e uma placa virtual de descarte sem rota externa. Sem a segunda interface, o resolvedor do Linux pode reconhecer que só existe loopback durante a execução e mudar os sinalizadores usados pelas simulações de DNS. A seleção inclui as duas rotas do resolvedor, tarefas DNS, caches de nomes, IPs e chaves de isolamento. A revisão fixada tem 827 casos em 30 grupos nessa seleção. Os 83 casos referentes a requisições de endpoints estão distribuídos por seis grupos, dos quais 52 no grupo principal. O programa grava o nome e o resultado de cada caso em `artifacts/linux-fork/chromium-network.json`. Confere os objetos do motor, a série aplicada, o binário de testes e o pacote antes de aceitar os resultados. Uma nova tentativa automática, uma falha ou um caso ignorado impede a aprovação.

### Apresentação de quadros e repouso de service workers

Na árvore da seção anterior, compile os dois executáveis originais do Chromium com o Ninja. `blink_platform_unittests` executa os testes de apresentação e `blink_unittests` executa os de fila de eventos no ambiente completo do Blink. O [verificador dos alvos](../tests/blink-target.py) confere as regras geradas pelo GN, os pontos de entrada e os dados iniciais do V8. Cada caso roda em um processo próprio, sem repetição automática. Os executáveis de testes ficam fora da distribuição.

```sh
ninja -C "$SRC/out/Orla" -j 2 blink_platform_unittests blink_unittests
unshare --user --map-current-user --net --keep-caps -- bash -eu -c '
    ip link set lo up
    ip link add orlatest type dummy
    ip addr add 192.0.2.80/32 dev orlatest
    ip link set orlatest up
    exec setpriv --bounding-set=-all --inh-caps=-all --ambient-caps=-all -- python3 tests/chromium-frames.py "$1"
' orla "$SRC"
```

O [teste do Blink](../tests/chromium-frames.py) exige uma execução por caso, sem novas tentativas. O controle usa o pacote e a árvore com os 15 primeiros patches, com a opção `--baseline` e o inventário de objetos dessa revisão. A segunda execução usa os 17 patches. O comparador confere os nomes dos casos, os hashes dos objetos de produção, as regras de compilação e a identidade de cada navegador.

O caso de apresentação acumula 181 quadros, com duas notificações por quadro. Verifica que apresentações malsucedidas preservam a fila e que as confirmações posteriores entregam as notificações na ordem correta. Cinco casos de service worker verificam a última duração definida antes do início, o prazo zero com evento aguardando, a mudança de duração enquanto um evento termina de forma síncrona e duas situações em que o navegador mantém o worker ativo. Quando o navegador libera o worker, o novo prazo pode ser positivo ou zero.

### Nova aba interna do Chromium

A bateria do motor próprio inclui `python3 tests/newtab-local.py release/Orla-fork`. Uma sessão isolada, sem a extensão do Orla e sem rota para a internet, carrega diretamente `chrome://new-tab-page/`. O teste espera o elemento `#oneGoogleBar`, mantém a página aberta por mais 20 segundos e lê o NetLog. Não pode haver origem web, host no resolvedor, operação de rede entre as monitoradas ou destino externo. Só ficam os totais, o inventário e dois indicadores das consultas conhecidas de logotipo e barra. Essa prova força a página do Chromium mesmo se a interface do Orla carregar primeiro em todas as aberturas normais.

### Dicionário de ortografia

`python3 tests/dictionary-local.py release/Orla-fork` abre duas sessões sem rota externa, com o corretor local em inglês e sem dicionário instalado. Cada sessão edita uma frase fictícia e abre a configuração de idiomas. A primeira deve permanecer sem pedido de rede. Na segunda, o teste chama a mesma operação do botão de tentar novamente em Configurações. Espera-se uma tentativa para o dicionário de inglês da versão fixada. Os dois perfis devem permanecer sem transferências. Apenas uma verificação de rota IPv6 rejeitada pelo sistema é admitida no segundo caso, conforme a mesma verificação usada no teste de reconhecimento de fala. O ensaio não instala o arquivo nem avalia sugestões.

### Resolução de endereços locais

Execute `python3 tests/loopback-local.py release/Orla-fork` como usuário comum. O teste cria uma rede sem rota padrão. A cada tentativa, abre um perfil vazio com o sandbox, as preferências e a extensão do pacote. Três servidores HTTP temporários respondem em `127.0.0.1`, `127.0.0.2` e `::1`. Exige-se conexão TCP ao endereço correto, resposta 200 e título esperado, sem DNS ou sondagem de rota pública. Para o controle, o supervisor reserva uma porta sem escuta em `192.0.2.80` numa interface virtual. A navegação HTTPS deve registrar a consulta de rota IPv6 rejeitada pelo sistema, uma tentativa TCP local com recusa e nenhum envio HTTP. O relatório agregado fica em `artifacts/linux-fork/loopback.json`. O teste protege a distinção entre endereços de loopback e outros IPs literais. Os testes DNS e DoH cobrem nomes.

### Contadores do Linux com o iniciador real

Execute os dois comandos como usuário comum no Linux, na raiz das fontes. Requer os mesmos recursos de isolamento dos testes DNS, além de Xvfb, xauth, xdotool e dbus-run-session.

```sh
python3 tests/idle-packets.py release/Orla
python3 tests/idle-packets.py release/Orla-fork
```

Cada execução cria espaços de nomes descartáveis para usuário, processos, montagens e rede. Só há duas interfaces. A primeira é a de retorno local, que também recebe consultas de DNS destinadas ao endereço de teste. A outra é uma interface virtual do tipo `dummy`. Ela descarta localmente os pacotes IPv4 e IPv6 das rotas padrão. O teste desativa a criação automática do endereço de enlace somente nessa interface e instala um endereço IPv6 de documentação. O navegador é executado sem privilégios, em um Xvfb isolado, com o iniciador do pacote, sem DevTools e sem gravar NetLog.

O teste lê os contadores de pacotes e bytes do kernel em `/proc/net/dev`. Primeiro exige dez segundos sem atividade. Em seguida transmite um datagrama local e dois pela interface virtual, um de cada família de endereços. A medição do navegador começa depois dessa calibração, antes de abrir o perfil novo. Ela cobre a abertura, 90 segundos na nova aba, o fechamento por atalho e mais dois segundos. O teste exige zero pacotes e repete a calibração ao final. Também verifica o isolamento do serviço de rede no início e no fim do repouso. Nenhum pacote de controle sai da rede descartável. Os resultados ficam em `artifacts/idle-packets.json` e `artifacts/linux-fork/idle-packets.json`.

O ensaio mede o conjunto dos processos na rede artificial. Não reproduz todas as condições de uma conexão real e não identifica por si só a finalidade do tráfego. As sessões em rede normal usam NetLog e perfis diferentes.

## Relatório offline

Para produzir as capturas de uma janela Linux de teste, indique `ORLA_ENGINE` e `ORLA_EXTENSION` da mesma instalação, inicie uma sessão Xvfb dedicada como usuário comum e execute `xvfb-run -a -s "-screen 0 1680x1050x24" dbus-run-session -- node tests/window-gallery.mjs`. Use `--native` com o motor compilado. A galeria usa um artigo e uma lista de leitura fictícios, atendidos em memória, e a ilustração local de costa. A captura por GDK confere o processo, o perfil temporário, o servidor gráfico e a janela em foco. Ela usa GTK 3, xdotool e xprop. Guarde os PNGs `janela-*.png` e `gallery.json` em `artifacts/linux/`. Para a edição nativa, guarde a imagem `janela-nativa.png` e o registro em `artifacts/linux-fork/` separadamente.

Após reunir os JSONs e as capturas na pasta `artifacts`, rode `python scripts/report.py` e `node tests/report.mjs` com um motor instalado. A primeira etapa cria `artifacts/resultado.html`. A segunda confere o índice por teclado, os links locais, a troca das imagens e a largura da página de 320 a 1.300 pixels sem rede. Na conferência final, também compara as tabelas de rascunhos e de memória após meia hora com os resultados em JSON. Mantenha os arquivos juntos ao mover o relatório. O comando `python scripts/distribute.py --reports --hashes` gera o ZIP de evidências.

Antes de compartilhar as evidências, confira as imagens e o conteúdo dos relatórios. O empacotador exige nomes de relatório conhecidos e recusa NetLogs brutos, campos JSON duplicados, caminhos pessoais e alguns padrões de credenciais. Ele verifica os campos permitidos em `app-sites`, `app-sites-run`, `app-windows`, `social-rail`, `whatsapp-layout` e `whatsapp-split`, incluindo os ensaios iniciais. Um texto no lugar de um indicador, um endereço completo de uma conversa ou um campo com o conteúdo da página impede a geração do ZIP. Esses controles não detectam todos os dados sensíveis. Rode `python tests/evidence-privacy.py` para testar os filtros e a preservação do arquivo anterior com dados fictícios. Guarde perfis, exportações particulares e registros brutos fora de `artifacts`.

Para registrar o progresso real de compilação, informe `--progress CONCLUIDAS TOTAL` ao gerador. Se o Ninja tiver sido reiniciado, subtraia do total original o número de tarefas que ainda faltam no registro mais recente. O horário é o da coleta. Use `--linked` com as contagens iguais somente após a saída bem-sucedida do alvo final. Uma compilação terminada ainda precisa de testes de execução.

### Conferência final dos arquivos entregues

Com resultados de seis horas em repouso, seis rodadas por cenário de memória, rede em uso e as recompilações limpas nas duas plataformas, rode a sequência abaixo na árvore das fontes. Os comandos consideram cinco arquivos de entrega. No motor próprio, a prova de cinco minutos faz parte da bateria de integração e a prova independente de seis horas entra na conferência do pacote final. Para uma entrega apenas com as duas versões portáteis, retire `--fork` e `--fork-network-seconds 300` e use um diretório sem o pacote do motor próprio.

```sh
python tests/distributions.py --evidence artifacts --active --network-seconds 21600 --benchmark --network-sandbox --extracted --rebuild --fork --fork-network-seconds 300 --out artifacts/distributions.json
python scripts/report.py
node tests/report.mjs
python scripts/distribute.py --reports --hashes
python tests/bundle.py --fork
```

O último comando também funciona com uma cópia confiável das fontes e os arquivos de entrega na pasta indicada por `--packages`. Ele relê `SHA256SUMS.txt`, confere os arquivos da galeria e repete a comparação dos pacotes diretamente com os JSONs arquivados. Não extrai nem executa os binários. As somas distribuídas junto dos arquivos detectam mudanças acidentais. A distribuição ainda precisa de assinatura pública.

## Testes ainda exigidos para produção

1. Comparar com o motor de controle em hardware ocioso, perfis novos e usados, janelas reais, cache frio e quente, redes distintas e cenários pesados. Medir mediana e percentis 90/95 de abertura, LCP, INP, consumo depois de 30 minutos, descarte e retomada.
2. Auditar DNS, TCP, UDP, QUIC, proxies, atualizações, relatórios de falha e encerramento em captura independente de NetLog, incluindo falhas de rede e uma sessão prolongada. Não guardar credenciais ou tráfego de usuários reais.
3. Repetir as provas de particionamento, bounce tracking e CNAME com redes reais, diferentes resolvedores do sistema, provedores externos de DoH, falhas parciais, diferentes plataformas e políticas corporativas.
4. Testar os três modos de identificação digital com um conjunto amplo de navegadores de referência e consentimento informado antes de enviar informações a um serviço externo. Distinguir superfície modificada de redução de unicidade.
5. Ampliar o ensaio de concorrência de gravação do cofre para várias janelas e testar perda de energia, arquivos de entrada grandes, corrupção de apenas um perfil, importação da cópia de outro dispositivo, restauração de backups e validação de rollback do atualizador.
6. Rodar o conjunto oficial de testes pertinente do Chromium para cada alteração de Blink, rede, DNS, métricas, permissões e interface. Verificar as distribuições finais assinadas em Windows, Linux e macOS.
