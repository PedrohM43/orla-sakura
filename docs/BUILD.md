# Compilação reproduzível e distribuição

A distribuição de Windows inclui [Espaços](ESPACOS.md). A opção `--spaces-preview` cria uma variante isolada para desenvolvimento, com iniciador, perfis e registro do painel próprios.

## Continuidade da nova guia

No Windows, o iniciador e o painel incorporam [os mesmos nomes de perfil](../core/windows-profiles.json). A pasta da prévia continua sendo `%LOCALAPPDATA%\Orla-Cenas-080` nas versões seguintes. O sufixo identifica a pasta existente desde a 0.8.0. Ele permanece fixo quando o número da versão muda. O canal estável continua em `%LOCALAPPDATA%\Orla`. Pessoal, Trabalho e Estudo têm escolhas próprias. Feche o navegador antes de substituir os binários e preserve os dados do perfil.

Mantenha a chave pública de `extensions/identity.json`. O Chromium registra a confirmação da nova guia por perfil e por ID de extensão. A compilação confere a identidade e o empacotamento verifica se os dois componentes nativos incluem a mesma configuração. Se a extensão estiver desativada, o iniciador deixa o Chromium escolher a página e respeita a preferência de restaurar a sessão. O iniciador preserva a escolha sobre a nova guia. A preparação dos dois componentes integrados para a navegação anônima está descrita no [guia do Escudo](ESCUDO.md#guias-anônimas).

Para conferir uma atualização no Windows, use uma extensão anterior de identidade igual e versão diferente. Aponte `ORLA_PREVIOUS_EXTENSION` para a pasta `extension` anterior e `ORLA_TEST_PACKAGE` para a raiz do novo pacote. Execute `python tests/windows-newtab.py` com as dependências dos testes do Windows. O teste cria dois perfis descartáveis em uma área de trabalho isolada e verifica o aviso do Chromium, as duas escolhas, a troca de versão e a reabertura. O resultado fica em `artifacts/windows-newtab.json`.

Com `ORLA_ENGINE` e `ORLA_EXTENSION` apontando para o executável do Chromium e a extensão do pacote, execute `node tests/newtab-fallback.mjs` para simular uma falha na abertura. Para conferir os dados de exemplo, favoritos e limpeza pendente, execute `node tests/upgrade.mjs`. Acrescente `--spaces-preview` a esse último comando se compilou com essa opção.

Todas as linhas abaixo partem da raiz do repositório, salvo indicação contrária. Os arquivos de bloqueio fixam as dependências. Isso não atesta que duas compilações independentes gerem arquivos binários idênticos.

## Painel integrado no Windows 0.9.1

Use o SDK .NET 8 ou superior com suporte ao Windows Desktop e mantenha o runtime de desktop 8 x64 e o WebView2 Runtime instalados. O comando `npm run build` publica `native/panel/Orla.Painel.csproj` em `target/panel-win` com as dependências de `packages.lock.json`. O empacotador leva os arquivos para `painel` e inclui seus hashes em `BUILD.json`. A instalação por usuário é separada da compilação. Veja [como ativar e remover o painel](PAINEL.md).

O iniciador do Windows usa o documento local `extension/inicio-orla.html` quando o perfil inicia em uma nova aba. O documento não precisa de rede nem de APIs privilegiadas. A extensão substitui o conteúdo da mesma aba ao ficar disponível. O iniciador preserva a restauração de sessão e listas personalizadas de URLs.

Desde a versão 0.4.3, o perfil Pessoal usa a pasta `extension` da instalação. Quando você abre Trabalho ou Estudo, o iniciador prepara uma cópia própria da interface em `%LOCALAPPDATA%\Orla\<perfil>\OrlaUI\extension`. Assim cada processo mantém o próprio índice de regras em `_metadata`. A chave da extensão é a mesma. A lista de arquivos e os hashes vêm de `BUILD.json`. Arquivos inalterados são reutilizados. Na prévia para Windows, cada perfil adicional usou aproximadamente 42 MiB para a interface e 8 MiB para o índice, além dos dados de navegação.

### Revisão e integridade da prévia

Faça o commit antes da compilação. O recibo BUILD.json tem campos distintos para a revisão do motor e para o commit do Orla (sourceCommit). No Windows, o empacotador confere a revisão gravada pelo .NET no EXE e na DLL do painel. O gerador do instalador repete a conferência do pacote com commit declarado. Em uma cópia extraída das fontes, use ORLA_SOURCE_REVISION somente se já verificou a correspondência com o commit completo de 40 dígitos hexadecimais. A variável precisa ser a mesma ao compilar e empacotar. Sem comprovação, deixe o campo nulo.

O iniciador exige o recibo e verifica o conteúdo da pasta extension antes de abrir o perfil. O índice _metadata gerado pelo Chromium fica de fora. Para corrigir uma divergência, repare a instalação ou extraia o pacote completo em uma nova pasta. Essa conferência identifica uma instalação inconsistente. A autenticidade da distribuição ainda depende da procedência dos arquivos.

No Linux, o iniciador recusa execução como administrador. Use uma conta comum em sessão gráfica. Caso o motor encerre logo após iniciar, confira no terminal o diagnóstico do Chromium, as bibliotecas e o suporte ao sandbox na distribuição. Mantenha o isolamento habilitado.

Para gerar os dois pacotes da 0.9.1 no Windows x64, use uma cópia limpa com as dependências instaladas. Na sessão de compilação, use os parâmetros abaixo para evitar que os caminhos do usuário e do repositório apareçam nas mensagens internas dos binários Rust. Comece em um PowerShell novo, sem opções de compilação personalizadas. Confira os arquivos e o índice de hashes antes de publicar.

```powershell
$env:CARGO_ENCODED_RUSTFLAGS = ("--remap-path-prefix=" + $env:USERPROFILE + "=/build/user") + [char]31 + ("--remap-path-prefix=" + (Get-Location).Path + "=/build/orla")
node scripts/build.mjs
node scripts/package.mjs --distribution
python scripts/distribute.py --windows --distribution --hashes
python scripts/windows-setup.py --release release --iscc "C:\Ferramentas\Inno Setup 7\ISCC.exe"
python scripts/distribute.py --hashes
```

## Atualizar a barra em um perfil existente

Desde a 0.2.1 o manifesto gerado aponta para um arquivo de entrada identificado pela versão e por parte do hash de `worker.js`. O nome muda quando o código de fundo muda. A identidade da extensão continua a mesma para preservar as preferências. O arquivo de entrada solicita a ativação do novo serviço e importa o código empacotado.

Ao recarregar a extensão, o serviço reconecta a barra aos documentos HTTP e HTTPS abertos. A atualização ignora abas anônimas e descartadas. Se o serviço ainda estiver indisponível, use **Reconectar barra** na nova aba. O botão consulta o serviço novamente. Para aplicar uma atualização do pacote portátil, feche o navegador e inicie-o pelo executável do Orla. Recarregar o módulo por meio de chrome.runtime.reload() pode mudar sua origem de instalação e deixá-lo inativo.

## Ícone no Windows

No pacote portátil Windows 0.2.0, o [empacotador](../scripts/package.mjs) valida o arquivo de origem e o [script de recursos](../scripts/windows-icon.py) confere os hashes do executável e da biblioteca antes de aplicar os cinco tamanhos de `assets/orla.ico`. O Explorer usa o grupo `IDR_MAINFRAME` de `chrome.exe` e a janela ativa usa o grupo 101 de `chrome.dll`. A etapa opera na pasta temporária de montagem, preservando o arquivo de origem, o ícone anônimo e os ícones de documentos. Os dois resultados precisam coincidir com [o inventário de rede](../core/windows-network.json). Motores personalizados não passam por essa etapa.

Para conferir o ícone efetivo dos três perfis e o isolamento da rede após empacotar, rode `python tests/windows-launch.py --verify-icon --verify-network`. O teste usa janelas em uma área de trabalho descartável.

## Ferramentas

- Node.js 24.12 ou mais recente com npm. O build importa TypeScript sem transformação em Node, empacota o restante com esbuild e gera ícones com resvg.
- Rust estável compatível com a edição 2024, Cargo e linker da plataforma. O teste local também compilou com Rust 1.85.1 no Debian. Windows requer `windres` no ambiente GNU ou as ferramentas de recursos correspondentes no MSVC.
- Git, Python 3.11 ou mais recente, curl e tar. Para Linux por arquivo, instale também xz-utils, unzip e ninja-build. O auxiliar do Muse no Linux requer a biblioteca GTK 3 (`libgtk-3.so.0`) e usa `/usr/bin/curl` para consultas explícitas. No Windows, usa CredUI e o curl da pasta System32. Compilar o código do motor exige as bibliotecas do Chromium.
- Para testar as janelas no Windows, instale `psutil` e `Pillow` em um ambiente virtual. Para Linux use Xvfb, xauth, x11-utils, xdotool, D-Bus e as dependências gráficas. Os testes de memória usam psutil. Os testes C++ isolados aceitam g++ ou clang++ com C++20.
- Os [ensaios de DNS e HTTPS](TESTES.md#resolução-de-nomes-e-cname-no-linux) exigem Linux com namespaces de usuário habilitados, `iproute2`, `util-linux`, `python3-cryptography` e `libnss3-tools`. Essas ferramentas são exclusivas do laboratório de testes.
- Para o motor no Windows, siga as [instruções oficiais do Chromium](https://chromium.googlesource.com/chromium/src/+/main/docs/windows_build_instructions.md), inclusive Visual Studio, MSVC, ATL/MFC e SDK compatível com a revisão. No Linux, consulte o [guia de dependências](https://chromium.googlesource.com/chromium/src/+/main/docs/linux/build_instructions.md). No macOS, use [Xcode e o SDK da versão exigida pelo projeto](https://chromium.googlesource.com/chromium/src/+/main/docs/mac_build_instructions.md).
- Reserve uma unidade com espaço para o checkout completo e para os objetos. Recomenda-se uma pasta curta fora do repositório. O caminho do pacote final não pode ter vírgulas porque `--load-extension` separa diretórios por vírgula.

## 1. Avaliação com motor pronto

A rota Windows x64 verifica o SHA-256 do ZIP fixado em `core/windows.json`. A rota Linux x64 portátil faz o mesmo com `core/linux.json`. O cache só é extraído após conferir os bytes do arquivo. Cada pacote inclui `BUILD.json`. As edições portáteis Windows e Linux e o motor próprio para Linux têm inventário SHA-256 de todos os arquivos regulares do motor em `runtimeFiles` e da extensão em `extensionFiles`. Pacotes de atualização dessas plataformas exigem os dois inventários. Refaça pacotes antigos com `node scripts/package.mjs` antes de preparar uma atualização. A edição de sistema com link simbólico e os frameworks do macOS ficam fora da verificação integral do motor. A origem do binário de avaliação é de terceiros. A verificação do hash assegura igualdade com a entrada fixada pelo repositório.

```powershell
.\scripts\build.ps1
.\release\Orla\Orla.exe
.\release\Orla\Orla.exe trabalho
```

```sh
sh scripts/build-linux.sh --portable
./release/Orla/Orla
./release/Orla/Orla estudo
```

O [inventário do serviço de rede](../core/windows-network.json) é específico do motor portátil do Windows. Ao trocar sua versão, confira a origem e o ZIP, revise os nomes permitidos em `native/src/network.rs`, atualize os 11 resumos do inventário e recompile o iniciador. A alteração do servidor de atualização por si só não atualiza esse inventário. O teste de [extração independente](TESTES.md#verificar-a-primeira-abertura) confirma as permissões depois de extrair o pacote.

Para usar o Chromium instalado pela distribuição no Debian, execute os comandos abaixo.

```sh
sh scripts/build-linux.sh --system
./release/Orla-Debian/Orla
```

O script cria um link simbólico para `/usr/lib/chromium/chromium`. O Debian gerencia os patches, os codecs e a política de conexões desse motor. Não use a opção `--no-sandbox`. Se o ambiente não fornecer um sandbox funcional, corrija o ambiente ou use o pacote suportado pela distribuição.

É possível empacotar uma árvore já preparada por você com `.\scripts\build.ps1 -Runtime 'D:\motores\chromium'` ou `sh scripts/build-linux.sh --runtime /opt/meu-chromium`. Em macOS use `sh scripts/build-macos.sh --runtime /caminho/para/pasta`. A pasta fornecida deve conter `chrome.exe`, `chrome` ou um bundle `Chromium.app` ou `Orla.app`. O script confia nessa árvore e cria `release/Orla-custom`. Use somente a pasta de distribuição, sem chaves, cache ou dados pessoais.

### Conferir as preferências incorporadas

O iniciador inclui diretamente os arquivos `core/flags.json`, `core/preferences.json` e `core/local-state.json`. No Windows inclui também `core/windows-network.json`. O empacotador confere os bytes desses arquivos antes de montar o pacote e após copiar o executável. A verificação dos arquivos de distribuição repete a conferência.

Se uma restauração preservou datas de modificação antigas e o empacotador indicou `Stale core/…`, recompile o pacote local com `cargo clean --release -p orla` e `cargo build --locked --release --bins`. Depois, use `python tests/package-inputs.py` e repita a montagem. O teste modifica somente cópias temporárias dos arquivos.

## 2. Compilar o fork com depot_tools

A revisão é `159.0.8154.112`, commit `320e043c27115e490236803d38a3bac84239eff5`. O repositório inclui os patches, não os gigabytes de fontes de terceiros. O helper executa `gclient config`, sincroniza a revisão, executa os hooks, valida a versão, aplica os patches, gera o projeto GN e solicita o alvo `chrome`. Instale primeiro [depot_tools](https://chromium.googlesource.com/chromium/tools/depot_tools.git/) seguindo a documentação da plataforma e confira se `gclient`, `gn` e `autoninja` estão no PATH.

A primeira execução com `--fetch` precisa de uma pasta pai vazia e caminho terminando em `src`. No Windows, o parâmetro correspondente chama-se `-Fetch`.

```powershell
.\scripts\build.ps1 -Fetch -ChromiumSource "D:\orla-engine\src" -Jobs 4
.\release\Orla-fork\Orla.exe
```

Linux ou macOS, escolhendo um dos dois scripts na plataforma correspondente:

```sh
sh scripts/build-linux.sh --src "$HOME/orla-engine/src" --fetch -j 4
sh scripts/build-macos.sh --src "$HOME/orla-engine/src" --fetch -j 4
./release/Orla-fork/Orla
```

Ao retomar, omita `--fetch` ou `-Fetch`. O script não executa reset, não troca uma revisão modificada e se recusa a substituir argumentos GN divergentes. No caso de aplicação parcial da série, confira as diferenças e resolva o estado da árvore. No modo normal, `npm start` prefere Orla-fork se estiver disponível. Para evitar ambiguidades, invoque diretamente o pacote desejado.

### Comandos separados

```sh
npm ci --no-fund
npm run check
npm test
cargo test --release --locked
python3 scripts/chromium.py --src "$HOME/orla-engine/src" --check
python3 scripts/chromium.py --src "$HOME/orla-engine/src" --patch-only
REPO="$PWD"
cd "$HOME/orla-engine/src"
mkdir -p out/Orla
cp "$REPO/core/args.gn" out/Orla/args.gn
gn gen out/Orla
autoninja -C out/Orla -j 4 chrome
cd "$REPO"
npm run build
node scripts/package.mjs --source "$HOME/orla-engine/src/out/Orla"
```

`core/args.gn` desativa os símbolos de depuração, ThinLTO e execução remota na configuração de avaliação. `orla_enable_metrics = false` adiciona uma barreira em tempo de compilação à consulta de consentimento para métricas do Chromium. O valor `true` restaura o caminho normal de consulta do motor. Não há coletor de telemetria próprio.

## 3. Arquivo oficial e toolchain fixada, Linux x86-64

Esta é a rota usada para a construção nativa em Debian 13. O arquivo de origem é grande. A verificação consulta `core/revision.json` e `core/toolchain.sha256`. As ferramentas incluem GN, runtime Node, Clang, Rust e sysroot. O script assume compilação com usuário comum.

```sh
REPO="$PWD"
BASE="$HOME/orla-source"
mkdir -p "$BASE/packages" "$BASE/src"
python3 scripts/components.py --dir "$BASE/packages"
python3 scripts/components.py --dir "$BASE/packages" --verify-only
tar -xJf "$BASE/packages/chromium-159.0.8154.112.tar.xz" --strip-components=1 -C "$BASE/src"
cd "$BASE/src"
JOBS=5 bash "$REPO/scripts/linux-archive.sh" "$REPO" "$BASE/packages"
cd "$REPO"
npm ci --no-fund
npm run build
node scripts/package.mjs --source "$BASE/src/out/Orla"
```

Para continuar uma compilação interrompida, preserve todo o diretório `out/Orla`. Não é necessário extrair tudo de novo.

```sh
cd "$HOME/orla-source/src"
ninja -C out/Orla -j 5 chrome
```

## 4. Verificação, dados e patches

Entre edições do mesmo sistema, use `node scripts/package.mjs --compare-extension /caminho/BUILD.json` para exigir a igualdade de todos os arquivos da extensão antes de substituir a pasta de saída. O empacotador ignora o diretório `_metadata` gerado pelo Chromium.

Entre Windows e Linux, execute `python tests/distributions.py --packages release` com os dois arquivos portáteis. O teste confere os inventários completos de cada pacote, incluindo `panelFiles` no Windows. O manifesto pede `nativeMessaging` na instalação para o painel WebView2 do Windows. No Linux a permissão é opcional para o auxiliar do Muse. A comparação exige que o restante dos manifestos seja equivalente e que os demais arquivos da extensão sejam idênticos. Compare pacotes compilados em pastas limpas para evitar arquivos de versões anteriores.

```sh
python3 scripts/models.py
python3 scripts/licenses.py
npm run build
npm run smoke
node tests/features.mjs
node tests/permissions.mjs
node tests/translation.mjs
node tests/fingerprint.mjs
node tests/audit.mjs
```

O script de modelo apenas baixa componentes ausentes e valida os resumos dos bytes comprimidos e descomprimidos. O script de licenças usa o arquivo Chromium.txt fornecido. Para atualizá-lo, passe a árvore de código-fonte do motor como primeiro argumento. Defina `ORLA_ENGINE` quando houver mais de um motor e for necessário testar um caminho específico.

| Patch | Arquivos centrais | Resultado esperado |
| --- | --- | --- |
| [0001](../patches/0001-brand-tabs.patch) | BRANDING, chromium_strings.grd e tab_strip_prefs.cc | Nome Orla em caminhos da interface e abas verticais habilitadas por padrão. |
| [0002](../patches/0002-partition.patch) | preloading_prefs.cc, cookie_settings.cc e net/base/features.cc | Pré-carregamento desligado, terceiros bloqueados e partição de cache e conexões. |
| [0003](../patches/0003-metrics.patch) | components/metrics/BUILD.gn e metrics_service_accessor.cc | Argumento GN e bloqueio do caminho de autorização de métricas. |
| [0004](../patches/0004-blink.patch) | navigator_concurrent_hardware.cc e navigator_device_memory.cc | Valores menos específicos de CPU e RAM no Blink. |
| [0005](../patches/0005-cname.patch) | net/dns/BUILD.gn, host_resolver_manager_job.cc e orla_alias.h | Bloqueio limitado por alias em respostas do resolvedor interno. |
| [0006](../patches/0006-orla-url.patch) | chrome_content_browser_client.cc | Roteamento de `chrome://orla/`, `chrome://orla/privacy` e `chrome://orla/settings` à extensão habilitada. |
| [0007](../patches/0007-native-dock.patch) | frame/BUILD.gn, browser_view.cc, browser_view_layout.h e browser_view_tabbed_layout_impl.cc | Faixa de 46 pixels lógicos à esquerda dos sites. Ao ocultar ou mover os ícones, o motor devolve o espaço à página. |
| [0008](../patches/0008-canvas.patch) | base_rendering_context_2d.cc | Experimento `OrlaCanvas2DReadbackNoise` para ruído em leituras sRGB de documentos e workers. Desligado por padrão. |
| [0009](../patches/0009-background-network.patch) | component_updater_service.cc, network_time_tracker.cc e aim_eligibility_service_features.cc | Respeitar a opção de rede em segundo plano ao agendar consultas de componentes, solicitar hora de rede apenas sob demanda e iniciar com o modo de IA do Google desligado. |
| [0010](../patches/0010-model-manifest.patch) | optimization_guide_on_device_model_installer.cc | Evitar que o cadastro local do catálogo de modelos inicie um download e impedir pedidos automáticos de recursos de modelos com a rede de fundo desligada. |
| [0011](../patches/0011-speech-download.patch) | components/soda/soda_installer.cc | Impedir a instalação antecipada do reconhecimento de fala no perfil novo sem remover a inicialização pelas legendas. |
| [0012](../patches/0012-search-logo.patch) | components/search_provider_logos/logo_service_impl.cc | Impedir que o serviço de logotipos consulte o provedor de busca para decorar a nova aba quando a rede em segundo plano está desligada. |
| [0013](../patches/0013-newtab-bar.patch) | chrome/browser/new_tab_page/one_google_bar/one_google_bar_loader_impl.cc | Concluir a atualização da barra do Google sem consulta externa nem reaproveitamento de conteúdo da conta no mesmo modo. |
| [0014](../patches/0014-spellcheck-download.patch) | chrome/browser/spellchecker/spellcheck_hunspell_dictionary.cc | Manter dicionários locais e impedir o download no primeiro campo de texto quando a rede de fundo está desligada. A ação de tentar novamente continua disponível. |
| [0015](../patches/0015-loopback-route.patch) | net/dns/host_resolver_manager_request_impl.cc e host_resolver_manager_service_endpoint_request_impl.cc | Evitar a sondagem de rota IPv6 para endereços literais de loopback nos dois caminhos de resolução e preservar a conclusão assíncrona dos pedidos comuns de endpoints. |
| [0016](../patches/0016-presentation-batches.patch) | Blink, LayerTreeView | Preservar a ordem de apresentação quando a resposta do compositor demora mais de 60 quadros. Inclui teste de 181 quadros com duas notificações por quadro. |
| [0017](../patches/0017-worker-idle.patch) | Blink, ServiceWorkerEventQueue | Guardar a duração de repouso enquanto o temporizador está cancelado, inclusive com a atividade mantida pelo navegador. Inclui cinco testes do temporizador. |
| [0018](../patches/0018-detached-font-settings.patch) | Blink, Page | Ignorar documentos inativos quando as ferramentas de desenvolvimento restauram fontes ao fechar um painel. |

Os endereços próprios são atalhos do fork para páginas internas de menor privilégio. Eles não alteram o acesso de sites a APIs internas. Para conferir as três rotas com o pacote compilado, execute `node tests/native-pages.mjs` com `ORLA_ENGINE` e `ORLA_EXTENSION` apontando para o motor e a extensão do fork. Nas edições portáteis, a mesma interface fica disponível pela nova aba e pelo painel, e o teste equivalente usa `--control`.

### Manutenção

Depois de modificar os documentos, copie a nova versão para a pasta de avaliação ou refaça a montagem. O empacotador exige a mesma documentação, licenças e atalhos de perfil da árvore de fontes. O ZIP ordena os nomes e usa datas e permissões fixas para que os horários do computador não alterem os bytes. No Windows com Rust GNU, a vinculação também omite o horário nos executáveis. O [roteiro de recompilação](TESTES.md#recompilar-a-partir-do-zip) explica como conferir o resultado.

Para preparar a distribuição Linux, execute `python3 scripts/distribute.py --linux` no próprio Linux. Use `--linux --sakura` se a edição estiver em `release/Orla-Sakura`, ou `--linux-fork` para o motor compilado em `release/Orla-fork`. O empacotador confere os arquivos da instalação limpa, grava um TAR.GZ sem os dados do usuário que o criou e relê o conteúdo antes de substituir o arquivo anterior. Cada arquivo TAR.GZ fica acompanhado da sua soma SHA-256. Não inclua arquivos de perfil na instalação.

No Windows, para manter a edição de trabalho separada da distribuição, use `node scripts/package.mjs --distribution` após o build. O destino é `release/Orla-Windows-x64`. Confira com `python tests/windows-launch.py --distribution --verify-network` e gere os pacotes com `python scripts/distribute.py --windows --distribution --source --reports --hashes`.

Empacote o motor que contém 0007 com a extensão gerada pela mesma revisão. O host nativo exige `rail.html` sob o ID de `extensions/identity.json`. Um pacote antigo com aquele ID pode reservar espaço sem apresentar os controles. A opção `node scripts/package.mjs --sakura` cria a segunda pasta de testes `release/Orla-Sakura` com o mesmo tema do build portátil padrão. O comando `python scripts/distribute.py --windows --sakura --source --reports --hashes` verifica o pacote e gera os arquivos ZIP e somas em `release/`. O registro `BUILD.json` inclui o SHA-256 de cada recurso da extensão. O inventário permite conferir os pacotes produzidos no mesmo processo de build. Para comprovar a origem de um pacote baixado ainda é necessária uma assinatura com chave confiável.

Ao mudar de versão, verifique o arquivo e o commit do canal estável, atualize o conjunto de ferramentas, refaça cada patch isoladamente, confira os nomes das preferências, reexecute os testes e repita a auditoria de rede. Nunca aplique a série às cegas sobre outra versão. Mantenha o arquivo `shields/orla_alias.h` idêntico ao cabeçalho do patch. Para revisar listas novas, compare versão, licença, contagem de domínios, regras omitidas, exceções e os testes de navegação antes de publicar.

### Canal de atualização

O build comum não recebe chave nem URL. Quando ambos são definidos no ambiente **de compilação** (`ORLA_RELEASE_KEY` como chave pública Ed25519 de 32 bytes em hexadecimal e `ORLA_RELEASE_URL` como uma base HTTPS), o iniciador tenta acionar o verificador no máximo uma vez a cada 24 horas em que for aberto. A chave privada nunca deve estar no repositório ou nos binários.

O canal atualiza o motor e a interface no Windows e no Linux. `ORLA_BUILD` estabelece o número crescente da versão embutida. O padrão é 1. A máquina de produção deve usar uma compilação limpa e separar o canal do fork do canal portátil por chave e diretório. O iniciador e o próprio verificador seguem na instalação original e exigem atualização externa. É necessário espaço para baixar, descompactar e conservar as versões anteriores. Não existe serviço de distribuição publicado nesta entrega.

```sh
python3 scripts/release.py --app release/Orla --build 2 --out release/canal-2
cargo test --locked --release --test updater complete_portable_payload -- --ignored --exact
```

O primeiro comando gera um arquivo `orla-2.tar.gz` e um `manifest.json` novo. O segundo executa uma verificação independente com chave de teste e pasta descartável. Ele não publica arquivos, não inicia o executável e não acessa a rede.

Assine apenas os bytes exatos de `manifest.json` em ambiente de assinatura controlado, com uma chave Ed25519 da distribuição. O resultado `manifest.sig` deve ter 64 bytes binários. O manifesto identifica `product`, `format`, `os`, `arch`, `build`, `size`, `sha256` do arquivo e `tree_sha256` da árvore instalada. Distribua os três arquivos na base HTTPS configurada. Não reutilize chaves de teste.

O verificador aceita apenas builds superiores. Ele grava em pasta temporária, verifica a assinatura, confere o tamanho e o resumo, lê os [membros do TAR](https://docs.rs/tar/latest/tar/struct.Archive.html#method.entries) sequencialmente e aceita somente arquivos comuns com caminhos validados. O conjunto extraído precisa corresponder à árvore assinada. A renomeação local para `updates/release-<build>` torna a versão elegível no próximo início. O navegador já aberto continua na versão anterior até o fechamento completo.

O iniciador verifica assinatura e árvore antes de usar a versão mais recente. Se houver dano detectável, tenta a cópia íntegra anterior ou a instalação original. O cache gerado pelo Chromium em `extension/_metadata` é excluído do índice. A validação adicional aumenta o tempo de abertura em builds com canal. A recuperação não detecta regressões funcionais em binários íntegros, não desfaz migrações do perfil e não oferece rotação de chaves. O administrador deve manter o diretório de distribuição protegido e preparar uma atualização de emergência que substitua o próprio iniciador.
