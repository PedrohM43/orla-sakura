# Primeiros passos no Orla Sakura

[Voltar à apresentação](https://github.com/PedrohM43/orla-sakura#readme) · [Trailer e capítulos](VIDEO.md) · [Baixar a prévia 0.9.1](https://github.com/PedrohM43/orla-sakura/releases/tag/v0.9.1) · [Solução de problemas](#se-algo-não-abrir)

Os pacotes de Windows x64 são da prévia **0.9.1**. O Linux e a edição Dev continuam na 0.4.2. Use dados de demonstração. Um iniciador anterior gerou um [alerta do Defender](../docs/PREVIA-0.4.3.md#estado-da-verificação). Se houver alerta, interrompa a instalação.

Clique nas camadas de **Espaços de trabalho** e escolha **Conversa**, **Trabalho**, **Cinema**, **Gaming** ou **Estudos**. Em Conversa e Cinema, edite a seleção de um a quatro serviços. Para reencontrar sua página sem recarregá-la, use **Voltar à aba**. Se a aba original for fechada ou movida para outra janela, o botão fica indisponível. [Configurar a grade e o Orla Control](../docs/ESPACOS.md).

[Barra e apps](#barra-de-aplicativos) · [Orla Music](#orla-music) · [Orla Player](#assistir-enquanto-navega) · [Janela anônima](#janela-anônima) · [Tela dividida](#tela-dividida) · [Muse](#muse) · [Temas e perfis](#temas-e-perfis) · [Atalhos](#atalhos)

## Conferir o download

Compare o SHA-256 do arquivo com a linha de mesmo nome em [SHA256SUMS.txt](https://github.com/PedrohM43/orla-sakura/releases/download/v0.9.1/SHA256SUMS.txt) ou nas [notas da versão 0.9.1](https://github.com/PedrohM43/orla-sakura/releases/tag/v0.9.1).

No PowerShell, abra a pasta do download e execute o comando correspondente. Confira se o resultado coincide com o valor publicado, ignorando maiúsculas e minúsculas.

**[Instalador Windows x64](https://github.com/PedrohM43/orla-sakura/releases/download/v0.9.1/OrlaSetup.exe)**

```powershell
Get-FileHash -LiteralPath .\OrlaSetup.exe -Algorithm SHA256
```

**[Portátil Windows x64](https://github.com/PedrohM43/orla-sakura/releases/download/v0.9.1/Orla-Windows-x64.zip)**

```powershell
Get-FileHash -LiteralPath .\Orla-Windows-x64.zip -Algorithm SHA256
```

**Linux x64** · Para a 0.4.2, use o [SHA256SUMS.txt](https://github.com/PedrohM43/orla-sakura/releases/download/v0.4.2/SHA256SUMS.txt) da mesma versão e confira se o nome do pacote escolhido aparece entre os aprovados.

```sh
sha256sum --ignore-missing -c SHA256SUMS.txt
```

Se o resultado divergir, interrompa a instalação e confira a versão e a origem do download. Um resumo igual indica que o conteúdo corresponde ao arquivo listado. Os pacotes originais do Orla continuam sem assinatura de distribuição.

**Edição Dev** · Os nomes dos arquivos dessa edição terminam em `-Dev.exe` e `-Dev.zip`. Para esses dois downloads, use [SHA256SUMS-Dev.txt](https://github.com/PedrohM43/orla-sakura/releases/download/v0.4.2/SHA256SUMS-Dev.txt) e o [guia da assinatura de desenvolvimento](../native/setup/ASSINATURA.md). O instalador, o desinstalador e cinco arquivos próprios do Orla têm uma assinatura de teste. O Windows pode exibir avisos de confiança. A edição Dev tem nome e atalhos próprios e compartilha os perfis com a prévia original.

## Instalar no Windows

| Assistente em português | Quando outra cópia já usa o painel |
| --- | --- |
| ![Tela inicial do instalador do Orla Sakura](media/041-instalador.png) | ![Opções de atalhos e transferência do painel](media/041-opcoes.png) |

1. Feche as janelas do Orla e execute `OrlaSetup.exe`. A pasta sugerida é `%LOCALAPPDATA%\Programs\Orla Sakura`. Para mudar, escolha uma pasta vazia, sem vírgulas.
2. Escolha os atalhos do menu Iniciar e da área de trabalho. Para usar WhatsApp e outros sites na barra, selecione **Ativar os apps da barra lateral**.
3. Se outra cópia já usa o painel, marque **Transferir o painel da outra cópia do Orla para esta** para abrir o WhatsApp e os outros apps nesta instalação. Se o assistente perguntar onde usar os apps, escolha **Usar nesta instalação** ou **Manter na outra cópia**. Só a cópia escolhida poderá abrir os apps na barra.
4. Se faltar o .NET Desktop Runtime 8 x64 ou o WebView2, você pode autorizar o WinGet a instalar os componentes necessários. Isso requer internet. Se preferir, instale os componentes à parte e execute o assistente novamente.
5. Confira as opções, clique em **Instalar** e depois em **Concluir**. Para remover o programa, abra **Configurações → Aplicativos**, procure **Orla Sakura** e escolha **Desinstalar**.

O instalador e o ZIP usam os perfis da linha pública, incluindo a 0.5.0, em `%LOCALAPPDATA%\Orla`. Feche uma cópia antes de abrir a outra. A desinstalação preserva os perfis e restaura o painel transferido se a cópia anterior ainda for válida e o registro continuar apontando para esta instalação.

## Abrir o navegador

- **Windows portátil** · Extraia todo o [ZIP](https://github.com/PedrohM43/orla-sakura/releases/download/v0.9.1/Orla-Windows-x64.zip) para uma pasta sem vírgulas. Abra `Orla\Orla.exe`. Mantenha as subpastas ao lado do executável. Para usar sites no painel integrado, siga o [registro por usuário](../docs/PAINEL.md#ativar-e-remover-no-windows) com o navegador fechado.
- **Linux portátil** · Execute `tar -xzf Orla-Linux-x64.tar.gz` e depois `./Orla/Orla`.
- **Linux com motor próprio** · Execute `tar -xzf Orla-Linux-fork-x64.tar.gz` e depois `./Orla-fork/Orla`.

No Linux, os sites abrem em abas comuns e podem ser colocados em uma divisão. O painel de sites com WebView2 está disponível no Windows. Use o Linux em uma sessão gráfica com uma conta comum. As edições compartilham os diretórios de perfil do sistema. Feche a primeira edição antes de testar outra e use perfis diferentes para cada uma. A instalação portátil também grava dados de perfil no computador.

Se o Chromium perguntar **“Você quis modificar esta página?”**, confira a origem do pacote e o nome da extensão. Escolha **Manter assim** para usar a página inicial do Orla.

## Janela anônima

Abra o Orla pelo atalho no Windows ou execute `Orla.exe` no portátil. Use **Ctrl+Shift+N**. A nova janela mostra o indicador **Anônima**. A barra, o Escudo, o Player e o Music funcionam com sessões separadas das janelas comuns.

Na primeira abertura de cada perfil, o iniciador prepara o acesso da interface do Orla e do uBlock Origin incluído no pacote. Esses dois componentes podem ler e modificar páginas anônimas compatíveis. Permissões recusadas continuam desativadas. As demais extensões mantêm as escolhas anteriores. Veja como [conferir o acesso no Escudo](../docs/ESCUDO.md#guias-anônimas).

## Barra de aplicativos

| Adicionar e organizar apps | Mover a barra e o painel |
| :---: | :---: |
| [![Botão de adição e controles de ordem dos aplicativos com a barra à esquerda](media/041-aplicativos.png)](media/041-aplicativos.png) | [![Engrenagem da barra com os ícones à direita, o app à esquerda e o modo Lado a lado](media/041-barra.png)](media/041-barra.png) |

1. No Windows, a prévia 0.9.1 usa o [componente integrado do painel](../docs/PAINEL.md). Clique no **+** lateral e informe nome e endereço HTTPS ou escolha **Usar site aberto**. Confira o domínio e clique em **Adicionar à barra**.
2. A barra começa à esquerda. A seta no topo do app alterna entre **Ícones → App → Página** e **App → Ícones → Página**. A seta na base muda a borda do conjunto. A engrenagem salva a ordem para as próximas janelas.
3. Em **Lado a lado**, o app abre em uma área reservada. Use **Sobreposição** para posicioná-lo sobre a página. Alterne pelo alfinete. Arraste a borda ou clique no nome do app para ajustar o zoom. Outro clique no ícone recolhe o painel.
4. Use as setas duplas na base da barra para ocultá-la. Para reabrir, clique na alça na borda da janela. Use **Alt+Shift+O** para o painel de abas do navegador.

O painel de sites do Windows mantém uma sessão própria em cada perfil. Sair de uma conta em uma aba comum pode deixar a sessão do painel aberta. Para encerrar essa sessão, use o comando de sair dentro do app antes de remover o atalho. No Linux, acesse esses sites pelas abas e use a [tela dividida](#tela-dividida).

**A partir da 0.4.3** — Salve seus rascunhos e abra **Configurações da barra → Sessões do painel → Encerrar sessões do painel**. Confira o aviso e clique em **Encerrar todas**. O Orla fecha os apps de todas as janelas desse perfil e apaga cookies, dados dos sites e cache do painel. As abas e os demais perfis continuam com seus próprios dados. Para desistir, use **Cancelar** ou pressione Esc.

## Orla Music

1. Clique na nota musical da barra lateral e selecione o serviço. No Windows, entre pelo site no painel ou use **Conectar aba aberta** para aproveitar uma aba da mesma janela.
2. Dê play e clique em **Voltar ao Player**. Use **Navegar** para acessar a biblioteca. No painel, as setas avançam e voltam no serviço. Se a música vem de uma aba, **Voltar à página** retoma o site anterior.
3. Use **Rodapé** para liberar a lateral ou **Ocultar** para ouvir em segundo plano. Clique no ícone de áudio da barra para acessar os controles rápidos. **No Player** traz a capa de volta.
4. Para parar, escolha **Pausar e desconectar**. Os controles disponíveis e a necessidade de login ou assinatura dependem do serviço.

[Ver os serviços compatíveis e os limites dos controles](../docs/ORLA-0.9.1.md#orla-music)

## Assistir enquanto navega

Na prévia 0.9.1, abra um vídeo em uma aba da mesma janela da página que quer ler. Clique com o botão direito na imagem e escolha **Enviar para o Orla Player**. A engrenagem oferece as opções **Minimalista**, **Abas** e **Capítulos**. Para mudar de canto, escolha **Flutuar** e arraste o vídeo. **Encaixar** devolve o vídeo à barra. No YouTube, o título do vídeo aparece no alto do Player e a aba de origem fica na mesma janela, recolhida em **▶** quando possível. Abas fixadas, agrupadas ou divididas mantêm a organização. Use **Devolver aba ao navegador** para voltar à página original. Veja o [guia do player](../docs/PLAYER.md).

[![Orla Player flutuante no canto da página com conteúdo de demonstração](media/041-flutuante.png)](media/041-flutuante.png)

## Tela dividida

Abra os sites em abas da mesma janela, com o mesmo grupo e condição de fixação. Na primeira página, clique em **Dividir páginas** e selecione a segunda na lista. Cada dupla exibe duas páginas. A lista mantém as demais disponíveis para alternar rapidamente. Pode haver mais de uma dupla por janela.

Em **Meu espaço**, escolha qual página manter fixa e clique em outra aba para trocar a página livre. **Inverter páginas** troca as posições e **Desfazer divisão** libera as duas abas. A largura da divisão pode voltar ao padrão quando o Chromium recompõe a dupla.

[![Estante aberta e caderno de anotações na segunda metade da divisão](media/041-troca.png)](media/041-troca.png)

## Instagram em uma aba comum

No modo **Padrão**, abra o Instagram e clique em **Entrar com o Facebook**. Depois do retorno, o Orla encerra sozinho a permissão temporária entre os dois sites. Outras abas do perfil e janelas anônimas que herdarem a regra podem compartilhar essa permissão durante o acesso. O painel lateral mantém uma sessão separada. [Entenda o prazo e os modos de proteção](../docs/SEGURANCA.md#instagram-pelo-facebook).

Na 0.4.3, a primeira permissão mostra um aviso quando a barra está disponível. Se você tentar entrar em duas abas, elas compartilham o prazo da primeira. Fechar uma preserva a tentativa da outra. O modo Rigoroso ou Agressivo encerra a permissão. No teste com a extensão autorizada na navegação anônima, a janela privada também herdou a regra durante a tentativa.

## Muse

**Acesso direto no Windows** · Clique na estrela ou use **Alt + Shift + M**. O site muse.ai abre no painel, sem criar outra aba ou janela. Clique na estrela novamente para recolher. O site pode pedir login e controla qual conversa aparece.

[![Acesso direto ao site do Muse em um perfil de demonstração do Windows sem login](media/muse-direto.png)](media/muse-direto.png)

**Ferramentas locais** · Abra um artigo de exemplo, selecione um parágrafo e escolha **Configurações da barra → Ferramentas do Muse → Resumir esta página**. Revise a prévia. Para experimentar sem enviar nada, pare aqui.

**No Linux**, a estrela abre as ferramentas locais.

[![O Player encaixado acima do Muse e a página de leitura na mesma janela](media/041-muse.png)](media/041-muse.png)

- **Copiar e abrir o Muse** copia o texto e abre o site. Você decide se quer colar e enviar.
- **API → Conectar Muse Spark** usa o auxiliar opcional e uma chave própria da API. A operação pode ter custo. A resposta autenticada ainda não foi validada nesta edição.

Consulte o [guia de configuração do Muse](../docs/MUSE.md) antes de conectar a API. Mantenha chaves fora das conversas, capturas e relatórios.

## Temas e perfis

Em **Personalizar**, escolha uma das cinco paisagens. O perfil pessoal começa com Sakura. Para uma janela noturna, experimente Luar com o tema AMOLED.

[![Tema Luar com céu estrelado, interface AMOLED e barra de aplicativos à direita](media/041-luar.png)](media/041-luar.png)

**Pessoal** e **estudo** começam com abas horizontais. **Trabalho** começa com abas verticais. Cada perfil tem cookies, favoritos e histórico próprios. No Windows, use os atalhos `Orla - trabalho.cmd` e `Orla - estudo.cmd`. No Linux portátil, execute `./Orla/Orla trabalho` ou `./Orla/Orla estudo`.

## Atalhos

| Teclas | Ação |
| --- | --- |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>N</kbd> | Abrir uma janela anônima |
| <kbd>Ctrl</kbd> + <kbd>K</kbd> | Abrir a paleta de comandos na nova aba do Orla |
| <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>O</kbd> | Abrir Meu espaço para consultar abas, favoritos, histórico e downloads |
| <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>M</kbd> | Abrir o Muse |
| <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>L</kbd> | Abrir o leitor em uma página compatível |
| <kbd>K</kbd> ou <kbd>M</kbd> | Pausar ou retomar o vídeo, ou alternar o som, com um controle do player em foco |
| <kbd>←</kbd> ou <kbd>→</kbd> | Voltar ou avançar dez segundos com um controle do player em foco |

Use **Personalizar → Atalhos, gestos e CSS** para ajustar os comandos locais. Se um atalho global já estiver em uso pelo sistema, confira os atalhos de extensões em `chrome://extensions/shortcuts`.

## Se algo não abrir

| Sintoma | O que conferir |
| --- | --- |
| A barra não responde após uma atualização | Use **Reconectar barra** na nova aba. Se necessário, salve seu trabalho, feche as janelas do Orla e reabra pelo iniciador. |
| A barra só aparece na nova aba | Confira **+ → Mostrar barra nos sites**. Páginas internas e sites que restringem extensões podem ficar sem a barra. |
| O app da barra não abre no Windows | Verifique os dois runtimes e o [registro do painel](../docs/PAINEL.md) na pasta extraída. |
| Uma aba não aparece na divisão | Confira se as duas páginas estão na mesma janela, com o mesmo grupo e estado de fixação. |
| O site pede login ou recusa a conexão | Abra o endereço em uma aba comum para confirmar a resposta do serviço. A avaliação usou páginas públicas, sem login pessoal. |
| A prévia do Muse não responde à pergunta | A prévia prepara o texto. Use uma das duas opções de envio acima para conversar. |
| O Linux informa que a sandbox falhou | Mantenha a sandbox ativa e confira as [dependências do sistema](../docs/BUILD.md). |
| O guia offline não encontra as imagens | Extraia o pacote inteiro antes de abrir `COMECE-AQUI.html`. |

[Manual completo](../README.md) · [Recursos por edição](../docs/RECURSOS.md) · [Roteiros de teste](../docs/TESTES.md) · [Histórico de 0.1.0](../docs/RESULTADOS.md) · [Como relatar um problema](CONTRIBUTING.md)
