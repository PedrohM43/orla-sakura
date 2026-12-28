<div align="center">
  <img src="../assets/mark.svg" width="62" height="62" alt="">
  <h1>Orla Sakura</h1>
  <p><strong>Assista a um vídeo, converse e trabalhe com duas páginas na mesma janela.</strong></p>
  <p>Prévia 0.4.1 &nbsp;·&nbsp; Windows e Linux x64 &nbsp;·&nbsp; Chromium 159 &nbsp;·&nbsp; Português</p>
  <p>
    <a href="https://github.com/PedrohM43/orla-sakura/releases/tag/v0.4.1"><strong>Baixar a 0.4.1</strong></a>
    &nbsp; · &nbsp; <a href="GUIA.md">Guia visual</a>
    &nbsp; · &nbsp; <a href="../docs/PLAYER.md">Player</a>
    &nbsp; · &nbsp; <a href="../docs/PAINEL.md">Painel</a>
    &nbsp; · &nbsp; <a href="../docs/TESTES.md">Testes</a>
    &nbsp; · &nbsp; <a href="../docs/BUILD.md">Compilar</a>
  </p>
</div>

[![Nova aba Sakura com a paisagem de Tóquio e a barra lateral do Orla](media/041-sakura.png)](media/041-sakura.png)

<p align="center"><em>Sakura ao entardecer</em> &nbsp; · &nbsp; <a href="media/luar.png">Paisagem Luar</a> &nbsp; · &nbsp; <a href="../docs/RECURSOS.md">Comparar as edições</a></p>

## Assistir enquanto navega

Clique com o botão direito em um vídeo em reprodução e escolha **Enviar para o Orla Player**. Mantenha a aba de origem aberta. O vídeo acompanha a leitura e o áudio continua na aba original. Os controles aparecem ao passar o ponteiro sobre o vídeo. As listas de **Abas** e **Capítulos** começam desligadas.

[![Vídeo encaixado acima do Muse, ao lado de uma página de leitura com uma anotação](media/041-muse.png)](media/041-muse.png)

Escolha **Flutuar** para arrastar o vídeo dentro da página. **Encaixar** devolve o vídeo à barra. Se a imagem estiver indisponível, use a divisão para manter o vídeo no site original.

[Ver modo flutuante](media/041-flutuante.png) · [Controles e limites do player](../docs/PLAYER.md)

## Manter uma página fixa e trocar a outra

Abra os sites em abas comuns, clique em **Dividir páginas** e escolha a segunda aba. Em **Meu espaço**, mantenha a estante fixa e troque o artigo por um caderno de anotações. Use **Inverter páginas** para trocar os lados ou **Desfazer divisão** para voltar à navegação comum.

| Estante e leitura | Estante e anotações |
| :---: | :---: |
| [![Duas páginas lado a lado](media/041-divisao.png)](media/041-divisao.png) | [![Página fixa preservada ao trocar a página livre](media/041-troca.png)](media/041-troca.png) |

## Personalizar a barra

No Windows, um app aberto na barra ocupa a mesma janela e fica fora da fileira de abas. A ordem inicial é **Ícones → App → Página**. A seta no topo do app troca sua posição em relação aos ícones. A seta na base da barra move o conjunto para a outra borda.

**Lado a lado** reserva espaço para o app. O alfinete alterna para **Sobreposição**. Para ajustar a largura, arraste a borda do painel. Para ajustar o zoom, clique no nome do serviço.

[Configurar os apps](GUIA.md#barra-de-aplicativos) · [Ativar o painel no Windows](../docs/PAINEL.md#ativar-e-remover-no-windows) · [Usar o Muse](../docs/MUSE.md)

## Baixar e abrir

> [!IMPORTANT]
> Esta é uma prévia para avaliação com dados de teste. A distribuição ainda precisa de assinatura pública, auditoria independente e canal público de atualização. Evite cadastrar senhas reais.

No Windows, escolha uma das duas formas de usar a mesma versão do Orla. O instalador oferece atalhos e configura o painel. O ZIP permite abrir o navegador depois de extrair a pasta inteira. [Confira o SHA-256](GUIA.md#conferir-o-download) antes de abrir o arquivo.

| Edição | Download | Abrir |
| --- | --- | --- |
| Windows x64 · instalador | [EXE · 191,9 MB](https://github.com/PedrohM43/orla-sakura/releases/download/v0.4.1/OrlaSetup.exe) | Execute `OrlaSetup.exe` |
| Windows x64 · portátil | [ZIP · 246,2 MB](https://github.com/PedrohM43/orla-sakura/releases/download/v0.4.1/Orla-Windows-x64.zip) | Extraia e abra `Orla\Orla.exe` |
| Linux x64 portátil | [TAR.GZ](https://github.com/PedrohM43/orla-sakura/releases/download/v0.4.1/Orla-Linux-x64.tar.gz) | `./Orla/Orla` |
| Linux x64 com motor próprio | [TAR.GZ](https://github.com/PedrohM43/orla-sakura/releases/download/v0.4.1/Orla-Linux-fork-x64.tar.gz) | `./Orla-fork/Orla` |

**Edição Dev para testes internos** · [Instalador autoassinado](https://github.com/PedrohM43/orla-sakura/releases/download/v0.4.1/OrlaSetup-Dev.exe) · [Portátil com executáveis autoassinados](https://github.com/PedrohM43/orla-sakura/releases/download/v0.4.1/Orla-Windows-x64-Dev.zip) · [Verificar os arquivos](../native/setup/ASSINATURA.md). A chave é local, sem confiança pública. O Windows pode exibir avisos. Os pacotes originais continuam disponíveis acima.

**Windows** · Feche o Orla antes de instalar. Se uma cópia já usa o painel, marque **Transferir o painel da outra cópia do Orla para esta** para usar os apps na nova instalação. O painel requer .NET Desktop Runtime 8 x64 e WebView2. Consulte o [guia do instalador](GUIA.md#instalar-no-windows) ou o [registro manual para o ZIP](../docs/PAINEL.md#ativar-e-remover-no-windows).

**Linux** · Use uma conta comum em sessão gráfica. Os sites usam as abas e a divisão de páginas. O painel de sites com WebView2 é exclusivo do Windows. As versões portáteis usam ungoogled-chromium. A edição com motor próprio traz os [18 patches do Orla](../patches/).

## O que foi verificado

Na prévia do Windows passaram **36 testes unitários**, **20 roteiros de integração**, **11 verificações da janela** e **6 aberturas dos perfis**. Em 12 repetições, a troca de páginas preservou os rascunhos da demonstração.

As capturas mostram conteúdo de teste. A faixa de aviso em algumas imagens corresponde à configuração de rede do laboratório. Foram usados vídeo local silencioso, páginas de demonstração e respostas simuladas do Muse. Áudio real, serviços com login, YouTube, Netflix e reprodução protegida ainda precisam de validação.

[Baixar as evidências](https://github.com/PedrohM43/orla-sakura/releases/download/v0.4.1/Orla-evidencias.zip) e abrir `artifacts/resultado.html` · [Repetir os testes](../docs/TESTES.md) · [Medições históricas de 0.1.0](../docs/RESULTADOS.md)

## Para quem desenvolve

| Quero entender | Onde começar |
| --- | --- |
| Como os módulos se comunicam | [Arquitetura](../docs/ARQUITETURA.md) · [Árvore das fontes](../docs/ARVORE.md) |
| Como rodar e compilar | [Manual do projeto](../README.md) · [Build por sistema](../docs/BUILD.md) · [Fontes da prévia](https://github.com/PedrohM43/orla-sakura/releases/download/v0.4.1/Orla-fontes.zip) |
| Como gerar o EXE do Windows | [Compilação e testes do instalador](../native/setup/README.md) · [Assistente em português](../native/setup/Orla.iss) |
| Como o navegador exibe o vídeo | [Origem](../core/player-source.ts) · [Player](../core/player-view.ts) · [Testes](../tests/player.mjs) |
| Como o Muse trata uma seleção | [Guia do Muse](../docs/MUSE.md) · [Interface](../ui/muse.tsx) · [Seleção](../core/muse.ts) |
| Como revisar uma mudança | [Contribuir](CONTRIBUTING.md) · [Segurança](SECURITY.md) · [Avisos de terceiros](../NOTICE.md) |
