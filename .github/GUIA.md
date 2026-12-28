# Primeiros passos no Orla Sakura

[Voltar à apresentação](README.md) · [Baixar a versão de avaliação](https://github.com/PedrohM43/orla-sakura/releases/tag/v0.4.1) · [Solução de problemas](#se-algo-não-abrir)

O caminho mais curto para conhecer o Orla é abrir a nova aba, fixar um site e ler uma página ao lado dele. Use páginas públicas e dados de demonstração nesta versão.

## Conferir o download

Baixe um pacote para seu sistema e o arquivo [SHA256SUMS.txt](https://github.com/PedrohM43/orla-sakura/releases/download/v0.4.1/SHA256SUMS.txt) na mesma pasta. Execute os comandos nessa pasta antes de abrir o pacote.

**Windows x64** · O PowerShell mostra `True` quando o ZIP corresponde ao resumo publicado.

```powershell
$linha = Select-String -LiteralPath .\SHA256SUMS.txt -Pattern '  Orla-Windows-x64\.zip$'
$esperado = ($linha.Line -split '\s+')[0]
$calculado = (Get-FileHash -LiteralPath .\Orla-Windows-x64.zip -Algorithm SHA256).Hash
$calculado -eq $esperado
```

**Linux x64** · Confirme que o nome do pacote escolhido aparece entre os aprovados.

```sh
sha256sum --ignore-missing -c SHA256SUMS.txt
```

Se o resultado divergir, interrompa a instalação e confira a versão e a origem do download. Um resumo igual indica que o conteúdo corresponde ao arquivo listado. A distribuição ainda não é assinada.

## Abrir o navegador

- **Windows** · Extraia todo o ZIP para uma pasta sem vírgulas. Abra `Orla\Orla.exe`. Mantenha as subpastas ao lado do executável. Para usar sites no painel integrado, siga o [registro por usuário](../docs/PAINEL.md#ativar-e-remover-no-windows) com o navegador fechado. São necessários o .NET Desktop Runtime 8 x64 e o WebView2 Runtime.
- **Linux portátil** · Execute `tar -xzf Orla-Linux-x64.tar.gz` e depois `./Orla/Orla`.
- **Linux com motor próprio** · Execute `tar -xzf Orla-Linux-fork-x64.tar.gz` e depois `./Orla-fork/Orla`.

No Linux, os sites abrem em abas comuns e podem ser colocados em uma divisão. O painel de sites com WebView2 está disponível no Windows. Use o Linux em uma sessão gráfica com uma conta comum. As edições compartilham os diretórios de perfil do sistema. Feche a primeira edição antes de testar outra e use perfis diferentes para cada uma. A instalação portátil também grava dados de perfil no computador.

Se o Chromium perguntar **“Você quis modificar esta página?”**, confira a origem do pacote e o nome da extensão. Escolha **Manter assim** para usar a página inicial do Orla.

## Barra de aplicativos

1. No Windows, a prévia 0.4.1 usa o [componente integrado do painel](../docs/PAINEL.md). Clique no **+** lateral e informe nome e endereço HTTPS ou escolha **Usar site aberto**. Confira o domínio e clique em **Adicionar à barra**.
2. A barra começa à esquerda. A seta no topo do app alterna entre **Ícones → App → Página** e **App → Ícones → Página**. A seta na base muda a borda do conjunto. A engrenagem salva a ordem para as próximas janelas.
3. Em **Lado a lado**, o app abre em uma área reservada. Use **Sobreposição** para posicioná-lo sobre a página. Alterne pelo alfinete. Arraste a borda ou clique no nome do app para ajustar o zoom. Outro clique no ícone recolhe o painel.
4. Use as setas duplas na base da barra para ocultá-la. Para reabrir, clique na alça na borda da janela. Use **Alt+Shift+O** para o painel de abas do navegador.

## Assistir enquanto navega

Na prévia 0.4.1, abra um vídeo em uma aba da mesma janela da página que quer ler. Clique com o botão direito na imagem e escolha **Enviar para o Orla Player**. A engrenagem oferece as opções **Minimalista**, **Abas** e **Capítulos**. Para mudar de canto, escolha **Flutuar** e arraste o vídeo. **Encaixar** devolve o vídeo à barra. Mantenha a aba de origem aberta. Veja o [guia do player](../docs/PLAYER.md).

[![Orla Player flutuante no canto da página com conteúdo de demonstração](media/041-flutuante.png)](media/041-flutuante.png)

## Tela dividida

Abra os sites em abas da mesma janela, com o mesmo grupo e condição de fixação. Na primeira página, clique em **Dividir páginas** e selecione a segunda na lista. Cada dupla exibe duas páginas. A lista mantém as demais disponíveis para alternar rapidamente. Pode haver mais de uma dupla por janela.

Em **Meu espaço**, escolha qual página manter fixa e clique em outra aba para trocar a página livre. **Inverter páginas** troca as posições e **Desfazer divisão** libera as duas abas. A largura da divisão pode voltar ao padrão quando o Chromium recompõe a dupla.

[![Estante aberta e caderno de anotações na segunda metade da divisão](media/041-troca.png)](media/041-troca.png)

## Muse

Abra um artigo público, selecione um parágrafo e pressione **Alt + Shift + M**. Escolha **Resumir esta página** e revise a prévia. Para experimentar o painel sem enviar nada, pare aqui.

[![O Player encaixado acima do Muse e a página de leitura na mesma janela](media/041-muse.png)](media/041-muse.png)

- **Copiar e abrir o Muse** copia o texto e abre o site. Você decide se quer colar e enviar.
- **API → Conectar Muse Spark** usa o auxiliar opcional e uma chave própria da API. A operação pode ter custo. A resposta autenticada ainda não foi validada nesta edição.

Consulte o [guia de configuração do Muse](../docs/MUSE.md) antes de conectar a API. Mantenha chaves fora das conversas, capturas e relatórios.

## Temas e perfis

Em **Personalizar**, escolha uma das cinco paisagens. O perfil pessoal começa com Sakura. Para uma janela noturna, experimente Luar com o tema AMOLED.

[![Tema Luar com mar, céu estrelado e a barra de aplicativos à esquerda](media/luar.png)](media/luar.png)

**Pessoal** e **estudo** começam com abas horizontais. **Trabalho** começa com abas verticais. Cada perfil tem cookies, favoritos e histórico próprios. No Windows, use os atalhos `Orla - trabalho.cmd` e `Orla - estudo.cmd`. No Linux portátil, execute `./Orla/Orla trabalho` ou `./Orla/Orla estudo`.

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

[Manual completo](../README.md) · [Recursos por edição](../docs/RECURSOS.md) · [Testes de 0.4.1](../docs/TESTES.md) · [Histórico de 0.1.0](../docs/RESULTADOS.md) · [Como relatar um problema](CONTRIBUTING.md)
