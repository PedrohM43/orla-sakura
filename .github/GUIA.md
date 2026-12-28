# Primeiros passos no Orla Sakura

[Voltar à apresentação](README.md) · [Baixar a versão de avaliação](https://github.com/PedrohM43/orla-sakura/releases/tag/v0.1.0) · [Solução de problemas](#se-algo-não-abrir)

O caminho mais curto para conhecer o Orla é abrir a nova aba, fixar um site e ler uma página ao lado dele. Use páginas públicas e dados de demonstração nesta versão.

## Conferir o download

Baixe um pacote para seu sistema e o arquivo [SHA256SUMS.txt](https://github.com/PedrohM43/orla-sakura/releases/download/v0.1.0/SHA256SUMS.txt) na mesma pasta. Execute os comandos nessa pasta antes de abrir o pacote.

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

- **Windows** · Extraia todo o ZIP para uma pasta sem vírgulas. Abra `Orla\Orla.exe`. Mantenha as pastas `runtime` e `extension` ao lado do executável.
- **Linux portátil** · Execute `tar -xzf Orla-Linux-x64.tar.gz` e depois `./Orla/Orla`.
- **Linux com motor próprio** · Execute `tar -xzf Orla-Linux-fork-x64.tar.gz` e depois `./Orla-fork/Orla`.

Use o Linux em uma sessão gráfica com uma conta comum. As edições compartilham os diretórios de perfil do sistema. Feche a primeira edição antes de testar outra e use perfis diferentes para cada uma. A instalação portátil também grava dados de perfil no computador.

Se o Chromium perguntar **“Você quis modificar esta página?”**, confira a origem do pacote e o nome da extensão. Escolha **Manter assim** para usar a página inicial do Orla.

## Barra de aplicativos

1. Na nova aba, clique em **+** na coluna esquerda. O **+** abaixo da pesquisa cria um atalho apenas na página inicial.
2. Use **Usar site aberto** ou digite o nome e o endereço HTTPS. Confira o endereço sugerido. Para evitar guardar o caminho de uma conversa, o Orla sugere apenas a origem do site.
3. Selecione **Adicionar à barra**. Use as setas para mudar a ordem.
4. Escolha **Manter barra ao navegar**. O atalho **Alt + Shift + O** abre o painel de abas.

| Adicionar um site | Manter o painel aberto |
| --- | --- |
| [![Editor da barra mostrando os campos de nome e endereço](media/aplicativos.png)](media/aplicativos.png) | [![Painel fixado junto a uma página de demonstração](media/painel.png)](media/painel.png) |

Os atalhos iniciais incluem WhatsApp, Instagram, Discord, X e Telegram. Cada serviço controla a própria tela de entrada. Remover o ícone não encerra a sessão do site.

## Tela dividida

Com **Abrir ao lado da página** ativo, selecione um aplicativo enquanto lê um artigo. O Orla tenta abrir o site à esquerda. Clique no ícone novamente para encerrar a divisão sem fechar a aba do aplicativo. Use **Ctrl + clique** para abrir em uma aba comum.

[![Duas páginas de demonstração lado a lado no Orla](media/divisao.png)](media/divisao.png)

A divisão depende da janela e das abas. Em situações incompatíveis, o site abre em uma aba normal. O pacote Linux com motor próprio também tem uma [faixa nativa de 64 pixels](media/barra-linux.png) em páginas compatíveis.

## Muse

Abra um artigo público, selecione um parágrafo e pressione **Alt + Shift + M**. Escolha **Resumir esta página** e revise a prévia. Para experimentar o painel sem enviar nada, pare aqui.

[![O assistente mostra uma prévia local do parágrafo selecionado](media/muse.png)](media/muse.png)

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
| A barra só aparece na nova aba | Use **+ → Manter barra ao navegar** ou **Alt + Shift + O**. |
| Um aplicativo não entra na divisão | Verifique **Abrir ao lado da página** e tente uma aba comum sem grupo ou fixação. |
| O site pede login ou recusa a conexão | Abra o endereço em uma aba comum para confirmar a resposta do serviço. A avaliação usou páginas públicas, sem login pessoal. |
| A prévia do Muse não responde à pergunta | A prévia prepara o texto. Use uma das duas opções de envio acima para conversar. |
| O Linux informa que a sandbox falhou | Mantenha a sandbox ativa e confira as [dependências do sistema](../docs/BUILD.md). |
| O guia offline não encontra as imagens | Extraia o pacote inteiro antes de abrir `COMECE-AQUI.html`. |

[Manual completo](../README.md) · [Recursos por edição](../docs/RECURSOS.md) · [Resultados](../docs/RESULTADOS.md) · [Como relatar um problema](CONTRIBUTING.md)
