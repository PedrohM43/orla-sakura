# Orla Sakura

[Orla Sakura 0.9.1 para Windows x64 · Instalador e ZIP portátil](https://github.com/PedrohM43/orla-sakura/releases/tag/v0.9.1)

[Apresentação no GitHub](https://github.com/PedrohM43/orla-sakura/tree/v0.9.1#readme) · [Primeiros passos](https://github.com/PedrohM43/orla-sakura/blob/v0.9.1/.github/GUIA.md) · [Espaços](docs/ESPACOS.md) · [Orla Player](docs/PLAYER.md)

O Orla Sakura é um navegador experimental para Windows e Linux, baseado no Chromium e com interface em português. Combina tela dividida, player de vídeo e uma nova aba com ilustrações de anime. No Windows, os aplicativos e o Muse podem abrir em um painel integrado à janela.

> **Prévia de avaliação sem assinatura digital.** Confira o SHA-256 nas notas da versão e use um perfil de teste. Um iniciador anterior da 0.4.3 gerou um [alerta do Defender](docs/PREVIA-0.4.3.md#estado-da-verificação). Se houver um alerta, interrompa a instalação e mantenha a proteção ativa.

## Qual versão estou vendo?

- **[Novidades da 0.9.1 para Windows x64](docs/ORLA-0.9.1.md)**. O Orla Music acompanha a navegação no Player, no rodapé ou em segundo plano. A aba ativa ganha uma faixa lilás. A lateral reserva espaço para a página, devolve o teclado ao campo clicado e compartilha o WhatsApp com Conversa na mesma janela.
- **[0.9.0 para Windows x64](https://github.com/PedrohM43/orla-sakura/releases/tag/v0.9.0)**. Cenas e Espaços compartilham um único menu. Escolha Conversa, Trabalho, Cinema, Gaming ou Estudos e use **Voltar à aba** para retomar a página original. Conheça os [cinco modos](docs/ESPACOS.md), os [layouts do Player](docs/CENAS.md) e o [Foco Inteligente](docs/FOCO.md).
- A [versão 0.5.0](https://github.com/PedrohM43/orla-sakura/releases/tag/v0.5.0) continua disponível para quem procura a edição anterior dos Espaços.
- **[0.4.2 para Linux](https://github.com/PedrohM43/orla-sakura/releases/tag/v0.4.2)**. Os pacotes Linux continuam disponíveis na edição anterior. A 0.9.1 inclui somente os dois pacotes para Windows.

### Recursos da prévia para Windows

| Recurso | Guia |
| --- | --- |
| Espaços | [Cinco modos, apps e sites, retorno à aba anterior](docs/ESPACOS.md) |
| Player e personalização da barra | [Trocar de layout, salvar uma divisão e organizar pastas](docs/CENAS.md) |
| Barra persistente e sessões dos apps | [Posição, sobreposição e tamanho](docs/INTERFACE.md#barra-da-janela) · [Encerrar sessões do painel](docs/PAINEL.md#sessões-e-limites) |
| Nova aba | [Temas e papel de parede](docs/INTERFACE.md#temas-e-papel-de-parede) · [Previsão do tempo](docs/INTERFACE.md#previsão) · [Mascote opcional, desligado por padrão](docs/INTERFACE.md#meu-muse) |
| Orla Music | [Escolher um serviço e alternar entre Player, rodapé e segundo plano](docs/ORLA-0.9.1.md#orla-music) |
| Vídeo | [Assistir no Orla Player](docs/PLAYER.md#como-assistir) · [Baixar vídeos compatíveis e aguardar o aviso antes de fechar a aba](docs/PLAYER.md#baixar-vídeo) |
| Escudo | [uBlock Origin completo 1.78.2](docs/ESCUDO.md) · [Permissões em guias anônimas](docs/ESCUDO.md#guias-anônimas) · [Adaptação e licença](extensions/ublock/README.md) |
| Extensões | [Instalar extensões compatíveis da Chrome Web Store](docs/INTERFACE.md#instalar-extensões) |

O código também inclui a verificação dos arquivos da interface e ajustes para o login do Instagram pelo Facebook em abas simultâneas. [Histórico da 0.4.3](docs/PREVIA-0.4.3.md) · [Testes](docs/TESTES.md)

### Experimentar a 0.9.1

[Instalador EXE](https://github.com/PedrohM43/orla-sakura/releases/download/v0.9.1/OrlaSetup.exe) · [Portátil ZIP](https://github.com/PedrohM43/orla-sakura/releases/download/v0.9.1/Orla-Windows-x64.zip) · [Fontes](https://github.com/PedrohM43/orla-sakura/releases/download/v0.9.1/Orla-fontes.zip) · [Relatório de testes](https://github.com/PedrohM43/orla-sakura/releases/download/v0.9.1/Orla-evidencias.zip) · [SHA-256](https://github.com/PedrohM43/orla-sakura/releases/download/v0.9.1/SHA256SUMS.txt)

Feche as janelas do Orla antes de executar o [instalador](https://github.com/PedrohM43/orla-sakura/releases/download/v0.9.1/OrlaSetup.exe). Para usar o [portátil](https://github.com/PedrohM43/orla-sakura/releases/download/v0.9.1/Orla-Windows-x64.zip), extraia toda a pasta e abra `Orla\Orla.exe`. A grade de sites e os aplicativos usam o .NET Desktop Runtime 8 x64 e o WebView2. O instalador oferece o registro do painel. No ZIP, siga o [registro manual](docs/PAINEL.md#ativar-e-remover-no-windows).

## Arquitetura

O iniciador Rust abre uma instância do Chromium com o diretório de um perfil, políticas iniciais e o módulo de interface Manifest V3. A nova aba e o painel são páginas locais React. O compilador Rust converte listas em regras avaliadas no motor nativo de rede do Chromium. Os patches C++ alteram o próprio navegador quando ele é compilado das fontes. Consulte o [fluxo de dados e modelo de processos](docs/ARQUITETURA.md).

Abra `COMECE-AQUI.html` na pasta do aplicativo para consultar o guia offline. Os arquivos de código e os testes ficam nas [fontes da 0.9.1](https://github.com/PedrohM43/orla-sakura/tree/v0.9.1).

| Caminho | Implementação |
| --- | --- |
| `core/` | Versão, GN, preferências, serviço de fundo, permissões, leitor, captura, tradução e gestos |
| `native/src/main.rs` | Iniciador e criação dos três perfis |
| `native/src/network.rs` | Preparo do acesso a arquivos públicos do motor para o serviço de rede no Windows |
| [native/panel/](native/panel/) | Painel integrado do Windows, em .NET 8 com WebView2 |
| `native/muse/` | Auxiliar opcional para o [Muse Spark](docs/MUSE.md), com chave em janela do sistema |
| `shields/` | Compilador, listas, regras de rede, limpeza de parâmetros, CNAME e proteção de identificação |
| `ui/` | Nova aba, barra de apps, painel do Muse, paleta, painel de abas, preferências, tradução e cofre em React |
| `sync/` | Cofre autenticado, importação, exportação e união de arquivos cifrados |
| `extensions/` | Manifesto, identidade pública e arquivos do modelo EN → PT |
| `updater/` | Instalação paralela, verificação de atualizações assinadas e recuperação por integridade |
| `patches/` | Alterações aplicáveis à versão fixada do Chromium |
| `scripts/` | Compilação, empacotamento, ilustração, verificações e licenças |
| `tests/` | Testes de unidade, integração, janelas, rede, compatibilidade e memória |
| `docs/` | [Árvore e arquivos](docs/ARVORE.md), construção, segurança, resultados e licenças |

Para localizar uma função, seu arquivo de código e o teste correspondente, consulte [Recursos por edição](docs/RECURSOS.md).

## Abrir o navegador

A edição de Windows usa a pasta de perfis `%LOCALAPPDATA%\Orla`. Instalador e portátil compartilham os perfis. Feche uma cópia antes de abrir a outra. A variante isolada de desenvolvimento usa uma pasta própria.

Abra **COMECE-AQUI.html** na pasta extraída para ver o guia visual de perfis, atalhos, WhatsApp e Muse. A prévia das paisagens funciona offline. O arquivo correspondente nas fontes é `docs/COMECE-AQUI.html`.

**Windows x64** — extraia a pasta completa em um caminho sem vírgula e abra `Orla.exe`. Não separe o executável das pastas `runtime` e `extension`. A distribuição de avaliação usa ungoogled-chromium 159.0.8154.112-1.1. O arquivo não tem assinatura Authenticode. Compare o SHA-256 com o relatório distribuído pelo mesmo canal e respeite os avisos do sistema.

Na primeira abertura no Windows, o iniciador confere os arquivos necessários ao serviço de rede antes de conceder acesso à capacidade do Chromium. Use uma pasta local onde a sua conta possa ajustar as permissões desses arquivos. O procedimento pode levar alguns segundos. Veja os [limites do isolamento](docs/SEGURANCA.md).

**Linux x64** — para a edição portátil, use `tar -xzf Orla-Linux-x64.tar.gz` e execute `./Orla/Orla` em uma sessão gráfica como usuário comum. O motor é ungoogled-chromium 159.0.8154.112-1. Não desative o sandbox se a distribuição bloquear a execução. Use o pacote do sistema caso necessário.

**Alternativa Debian** — a edição `Orla-Debian` utiliza `/usr/lib/chromium/chromium` fornecido pela distribuição. Instale os pacotes `chromium` e `chromium-sandbox` do Debian e use conta comum com sessão gráfica. Para esta edição é necessário Chromium 155 ou mais recente que aceite extensões descompactadas. Extraia o arquivo com `tar -xzf Orla-Debian-x64.tar.gz` e execute `./Orla-Debian/Orla`. O pacote inclui um link simbólico para o navegador do sistema.

**Linux x64 com motor próprio** — extraia com `tar -xzf Orla-Linux-fork-x64.tar.gz` e execute `./Orla-fork/Orla`. A compilação do motor a partir das fontes produz `release/Orla-fork`. Esse pacote incorpora as mudanças de `patches/`, incluindo a barra lateral nativa. Ao alternar entre as duas edições, feche a anterior e use perfis de teste diferentes. Veja o resultado de cada plataforma em [Validação](docs/RESULTADOS.md). No macOS há scripts de build, sem distribuição assinada.

Em janelas do Chromium, a nova aba pode exibir um rodapé com o nome da extensão e o botão **Personalizar o Chromium**. Para trocar a paisagem do Orla, use **Personalizar** sobre a imagem. Se aparecer **Você quis modificar esta página?**, confira se o aviso identifica a extensão **Orla**. Escolha **Manter assim** para continuar com a nova aba ou **Mudar para configuração anterior** para restaurar a anterior. Se o menu indicar **Ação necessária**, abra-o para revisar o aviso e confira a origem da instalação antes de aceitar permissões.

No motor compilado no Linux, se o dicionário ortográfico estiver ausente, abrir um campo de texto não inicia o download. Para solicitar o arquivo, abra `chrome://settings/languages` e use a opção de tentar novamente no idioma desejado. Isso pode consultar o servidor de dicionários.

### Perfis

O perfil padrão é `pessoal`. No Windows, use os atalhos `Orla - trabalho.cmd` e `Orla - estudo.cmd`. Em sistemas Unix, use `./Orla trabalho` ou `./Orla estudo`. Os cookies, extensões, favoritos, históricos e cofres ficam em diretórios distintos.

| Sistema | Diretório por perfil |
| --- | --- |
| Windows | `%LOCALAPPDATA%\Orla\<perfil>` |
| Linux | `~/.config/orla/<perfil>` |
| macOS | `~/Library/Application Support/Orla/<perfil>` |

Executar de uma pasta portátil ainda cria dados nesses diretórios. Ao experimentar outro motor, mantenha um perfil de teste separado e não abra o mesmo perfil em versões diferentes ao mesmo tempo.

### Sakura e Luar

O perfil pessoal novo abre com a paisagem **Sakura**. As setas no canto inferior esquerdo percorrem as cinco paisagens. **Personalizar → Luar** escolhe a vista noturna. Imagens, ícones e fontes da nova aba ficam na instalação. Os perfis pessoal e estudo começam com abas horizontais. O perfil trabalho começa com abas verticais. Use o menu da faixa de abas para mudar a disposição. As preferências de perfis existentes permanecem intactas. No Windows, Trabalho e Estudo usam uma [cópia local da interface](docs/BUILD.md) de cerca de 50 MiB por perfil aberto, incluindo o índice de regras.

### Orla Player

Clique com o botão direito em um vídeo em reprodução e escolha **Enviar para o Orla Player**. Mantenha a aba do vídeo aberta. A imagem acompanha a navegação ao lado da barra e o áudio continua na origem. Use **Flutuar** para mover o vídeo a um canto ou **Encaixar** para reservá-lo junto à barra. As listas de abas e capítulos são opcionais e começam desligadas. Para conhecer os controles e os limites de reprodução, veja o [guia do Orla Player](docs/PLAYER.md).

### Barra de aplicativos

1. Na nova aba, escolha **+** na barra lateral ou clique com o botão direito em um ícone. O sinal **+** na fileira da busca cria atalhos da página inicial.
2. Digite um nome e um endereço HTTPS ou use **Usar site aberto**. Essa lista aparece quando há sites elegíveis nesta janela. Ela preenche apenas a origem do site para evitar guardar uma conversa ou um código de acesso. Confira o endereço e escolha **Adicionar à barra**. As setas mudam a ordem e a lixeira retira o atalho.
3. A barra começa à esquerda, com o app entre os ícones e a página. A seta no topo do app permite colocá-lo à esquerda dos ícones. A seta na base move o conjunto para a outra borda. A engrenagem salva a ordem escolhida. Nos sites compatíveis, a barra tem 46 px. Para recuperá-la após ocultar, use a alça na mesma borda.
4. No Windows, clique no ícone de um app para abri-lo dentro da janela. Outro clique recolhe o painel. Por padrão, **Lado a lado** mantém a página e o app em espaços separados. Escolha **Sobreposição** para colocar o app sobre o site. O alfinete alterna entre os modos. Arraste a borda para ajustar a largura de 300 a 740 px. Clique no nome do app para ajustar o zoom.
5. Abra os dois sites em abas comuns da mesma janela. Em **Dividir páginas**, escolha a segunda aba. Na lista de **Meu espaço**, escolha qual página fica fixa, troque a outra por uma aba disponível, inverta os lados ou selecione **Desfazer divisão**. A dupla precisa estar no mesmo grupo, com a mesma condição de fixação. Os apps da barra continuam fora da fileira de abas.
6. Na barra, use ↑ e ↓ para percorrer os ícones, Home e End para ir às pontas e Enter para ativar. Use **Alt+Shift+O** para abrir o painel de abas nativo do Chromium.

O painel web desta prévia usa o WebView2 do Windows e uma sessão por perfil, separada das abas comuns. Os sites podem pedir login novamente. Retirar o ícone mantém a sessão. Para sair da conta, use o menu do próprio serviço. A limpeza de dados do Chromium não apaga os dados do WebView2. Consulte [instalação, dados e remoção](docs/PAINEL.md). A partir da 0.4.3, use **Configurações da barra → Sessões do painel → Encerrar sessões do painel** para apagar os dados locais dos apps deste perfil. Salve os rascunhos antes de confirmar.

As páginas internas e os sites que limitam extensões podem restringir a barra compacta. No Windows, o iniciador prepara a barra e o Escudo para [guias anônimas](docs/ESCUDO.md#guias-anônimas) e respeita as permissões revogadas. Os sites abertos dentro do painel usam o WebView2 e têm sessão separada das abas comuns.

Em janelas estreitas, o símbolo de comando à direita da busca abre a paleta quando a caixa está vazia.

### Muse

No Windows, a estrela violeta e **Alt+Shift+M** abrem [muse.ai](https://muse.ai/) diretamente no painel integrado. Outro clique recolhe o site. Para usar as ferramentas locais, escolha **Configurações da barra → Ferramentas do Muse**. No Linux, a estrela abre as ferramentas locais.

Selecione **Resumir esta página** ou **Organizar minhas abas**. Na nova aba, escolha a página de origem quando solicitado. Revise o texto e retire possíveis dados sensíveis. **Copiar e abrir o Muse** coloca o rascunho na área de transferência e abre o site no painel do Windows. Cole no chat e envie se quiser.

Para receber a resposta **no próprio painel**, ative o auxiliar local na pasta do Orla. No Windows abra `orla-muse.exe` e escolha **1**. No Linux use `./orla-muse --ativar`. Escolha **API → Conectar Muse Spark** no painel e autorize a comunicação nativa. A [API da Meta](https://dev.meta.ai/docs/authentication) exige uma chave separada e pode gerar cobrança. A chave é digitada na janela do sistema. Revise a prévia antes de clicar em **Enviar à Meta**. Veja [ativação, limites e remoção](docs/MUSE.md).

A preparação do texto é local. Abrir a nova aba não aciona a API. O Orla não injeta perguntas no site nem cria grupos automaticamente a partir da resposta. Feche o painel com **×** para encerrar a sessão e lembrar a preferência na nova aba.

### Usar os recursos

- Na nova aba, escolha **Proteção ativa** para alternar entre Padrão, Rigoroso e Agressivo. Recarregue as páginas depois de mudar. Se um site parar de funcionar, use Padrão ou adicione o domínio às exceções de rede. A lista de ameaças é independente.
- **Personalizar** muda aparência, atalhos e busca da nova aba. A caixa de endereço do Chromium tem configurações próprias. O mecanismo solicitado inicialmente pelo módulo é DuckDuckGo e pode depender da aceitação do navegador.
- **Ctrl+K** abre a paleta na página do Orla. Use **Ctrl+Shift+K** no navegador. No macOS, use ⌘ no lugar de Ctrl. Em **Personalizar → Atalhos, gestos e CSS**, grave combinações para dez ações nas páginas do Orla, configure os quatro gestos e escolha a largura da busca e do painel, espaçamento e tamanho do texto. Por exemplo, `--tile-gap: 16px;` muda a distância entre atalhos. Em `chrome://extensions/shortcuts`, ajuste comandos que funcionam em outros sites. O sistema e o Chromium podem reservar algumas combinações.
- **Alt+Shift+O** abre o painel. O botão de duas colunas ao lado de uma aba inativa faz a divisão com a ativa. O botão de pasta cria um grupo. Em **Fixados**, o botão de duas colunas também abre um link ao lado da página atual, reutilizando a aba quando possível.
- **Alt+Shift+L** abre o modo de leitura. Esc fecha. Em **Foco**, F11 permite sair da tela cheia, conforme a plataforma.
- Para capturar uma página, abra o painel pelo ícone do Orla ou por **Alt+Shift+O** na própria aba. Escolha **Capturar** ou **Recortar**. Durante a captura, não troque de aba. Esc cancela o recorte. Páginas internas e abas em divisão ficam excluídas.
- Para traduzir, selecione texto em inglês ou abra uma página com parágrafos em inglês e use **Traduzir**. O modo local trabalha no painel com até 16 mil caracteres por vez. Requer WebAssembly SIMD. É possível escolher tradução online nas preferências. Cada envio da URL exige confirmação.
- Em **Privacidade → Permissões por site**, uma regra temporária limita um recurso a **Bloquear** ou **Perguntar** para uma origem HTTPS exata. Escolha 15 minutos, uma, oito ou 24 horas. A expiração restaura a regra prévia do navegador. Para encerrar um acesso já em andamento use os controles nativos.
- Em **Personalizar → Desempenho**, escolha o tempo de suspensão e as metas de abas e heap de JavaScript. **Medição por processo** solicita permissão para mostrar CPU, RAM privada e rede no painel. Com ela é possível definir metas de RAM e quantidade de processos por aba. A suspensão antecipada só afeta abas elegíveis sem uso há pelo menos dois minutos. **Shift+Esc** abre o gerenciador nativo. Em alguns motores, **Diagnóstico de abas** abre uma página interna de depuração desativada. O painel do Orla identifica abas suspensas com o ícone de lua, mesmo com a depuração desativada.
- Em **Proteção ativa → Limpar dados**, escolha o que apagar ao fechar a última janela. A remoção interrompida é tentada novamente na inicialização. Para dados sensíveis, use **Limpar seleção agora** e confira o resultado antes de sair.
- No **Cofre**, crie uma frase de teste com 12 ou mais caracteres. Use **Verificar senhas neste dispositivo** para ver avisos locais. A exportação do cofre mantém sua frase. O arquivo completo possui uma frase de sincronização separada. Não há recuperação de chaves.

## Construir a partir deste repositório

Requer Node.js 24.12 ou mais recente, npm, Rust com Cargo (edição 2024) e as ferramentas nativas de cada plataforma. Os scripts conferem tipos, executam testes e geram os pacotes. Veja os [pré-requisitos, os comandos GN/Ninja e a restauração do código do motor](docs/BUILD.md).

```powershell
.\scripts\build.ps1
.\release\Orla\Orla.exe
```

```sh
sh scripts/build-linux.sh --portable
./release/Orla/Orla
```

Para compilar o fork em Linux ou macOS com `depot_tools` disponível e um diretório pai vazio, use o script correspondente.

```sh
sh scripts/build-linux.sh --fetch --src "$HOME/orla-engine/src" -j 4
sh scripts/build-macos.sh --fetch --src "$HOME/orla-engine/src" -j 4
```

## Verificar

O [plano de testes](docs/TESTES.md) detalha as condições de reprodução. Leia a [matriz de aceite e as medições](docs/RESULTADOS.md), o [modelo de ameaças](docs/SEGURANCA.md) e as [licenças de terceiros](NOTICE.md) antes de avaliar a distribuição. Um resultado local de memória ou rede só caracteriza as condições do teste descrito.
