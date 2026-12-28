<div align="center">
  <img src="../assets/mark.svg" width="62" height="62" alt="">
  <h1>Orla Sakura</h1>
  <p><strong>Um navegador em português para ler, conversar e organizar abas na mesma janela.</strong></p>
  <p>Windows e Linux x64 &nbsp;·&nbsp; Chromium 159 &nbsp;·&nbsp; Versão de avaliação 0.1.0</p>
  <p>
    <a href="https://github.com/PedrohM43/orla-sakura/releases/tag/v0.1.0"><strong>Baixar o Orla</strong></a>
    &nbsp; · &nbsp; <a href="GUIA.md">Guia visual</a>
    &nbsp; · &nbsp; <a href="../docs/RECURSOS.md">Recursos</a>
    &nbsp; · &nbsp; <a href="../docs/RESULTADOS.md">Resultados</a>
    &nbsp; · &nbsp; <a href="../docs/BUILD.md">Compilar</a>
  </p>
</div>

[![Nova aba do Orla com o tema Sakura, busca, atalhos e os ícones da barra de aplicativos](media/sakura.png)](media/sakura.png)

<p align="center"><em>Sakura ao entardecer</em> &nbsp; · &nbsp; <a href="media/luar.png">Ver a paisagem Luar</a> &nbsp; · &nbsp; <a href="media/barra-linux.png">Ver a barra nativa no Linux</a></p>

## Uma janela, duas páginas

Abra um artigo, escolha um aplicativo na barra lateral e deixe os dois à vista. Para voltar à leitura, clique outra vez no ícone. O aplicativo continua aberto em uma aba.

| [Aplicativos lado a lado](GUIA.md#barra-de-aplicativos) | [Prévia do Muse](GUIA.md#muse) |
| :--- | :--- |
| [![Página de demonstração ao lado de um artigo com o painel de abas aberto](media/divisao.png)](media/divisao.png) | [![Muse mostrando apenas o trecho selecionado no artigo](media/muse.png)](media/muse.png) |
| Use os atalhos de WhatsApp, Instagram, Discord, X e Telegram ou adicione um site HTTPS pelo **+** da coluna esquerda. | Selecione um trecho e use **Alt + Shift + M**. Revise o texto no painel antes de decidir se deseja enviá-lo. |

O Orla tem cinco paisagens, temas Claro, Escuro e AMOLED, perfis pessoal, trabalho e estudo e um leitor com modo de foco. O perfil de trabalho começa com abas verticais.

## Primeira abertura

> [!IMPORTANT]
> Use dados de teste. A versão 0.1.0 ainda precisa de assinatura de distribuição, canal público de atualizações e auditoria independente. Evite cadastrar senhas reais.

Escolha o pacote na [página do pré-lançamento](https://github.com/PedrohM43/orla-sakura/releases/tag/v0.1.0), [confira o SHA-256](GUIA.md#conferir-o-download) e extraia a pasta completa. Abra `COMECE-AQUI.html` para consultar o guia offline.

| Edição | Arquivo | Executável |
| --- | --- | --- |
| Windows x64 | [ZIP · 234 MiB](https://github.com/PedrohM43/orla-sakura/releases/download/v0.1.0/Orla-Windows-x64.zip) | `Orla\Orla.exe` |
| Linux x64 portátil | [TAR.GZ · 299 MiB](https://github.com/PedrohM43/orla-sakura/releases/download/v0.1.0/Orla-Linux-x64.tar.gz) | `./Orla/Orla` |
| Linux x64 com motor próprio | [TAR.GZ · 350 MiB](https://github.com/PedrohM43/orla-sakura/releases/download/v0.1.0/Orla-Linux-fork-x64.tar.gz) | `./Orla-fork/Orla` |

As duas primeiras edições usam ungoogled-chromium. A terceira traz o Chromium compilado com os [17 patches do Orla](../patches/), incluindo a barra nativa para páginas compatíveis. Confira as [diferenças entre edições](../docs/RECURSOS.md).

| Para fazer isso | Use |
| --- | --- |
| Fixar a barra na navegação | **+** na coluna esquerda → **Manter barra ao navegar** |
| Abrir o painel de abas | <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>O</kbd> |
| Preparar uma pergunta no Muse | <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>M</kbd> |
| Ler um artigo sem distrações | <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>L</kbd> |
| Abrir a paleta nas páginas do Orla | <kbd>Ctrl</kbd> + <kbd>K</kbd> |

## O que os testes mostraram

| Verificação | Resultado na versão 0.1.0 |
| --- | --- |
| Pacotes extraídos | Os três perfis abriram nas três edições com o serviço de rede isolado. |
| Integração | 17 suítes aprovadas em cada edição. |
| Motor próprio | 827 testes de rede e 52 testes selecionados do Blink passaram no Linux. |
| Uso de memória | No Windows, o Orla usou 10,7% menos memória exclusiva que o Brave com dez abas do mesmo site e 21,0% mais em sites distintos. O Brave abriu um perfil novo mais rápido nos dois cenários. |
| Compatibilidade | Dos 50 sites públicos comparados, 39 renderizaram nos dois perfis e 11 falharam em ambos. |

Leia os [resultados e limites](../docs/RESULTADOS.md) ou baixe as [evidências](https://github.com/PedrohM43/orla-sakura/releases/download/v0.1.0/Orla-evidencias.zip). Depois de extrair o ZIP, abra `artifacts/resultado.html` para ver os testes e as capturas sem conexão.

## Para quem desenvolve

O iniciador em Rust seleciona o perfil e abre o motor. React e TypeScript cuidam da nova aba e do painel. O compilador de filtros converte listas em regras aplicadas pelo Chromium.

| Quero entender | Onde começar |
| --- | --- |
| Como os módulos se comunicam | [Arquitetura](../docs/ARQUITETURA.md) · [Árvore das fontes](../docs/ARVORE.md) |
| Como rodar e compilar | [Manual do projeto](../README.md) · [Build por sistema](../docs/BUILD.md) |
| Como o Muse trata uma seleção | [Guia do Muse](../docs/MUSE.md) · [Interface](../ui/muse.tsx) · [Seleção](../core/muse.ts) |
| Como repetir as medições | [Protocolo de testes](../docs/TESTES.md) · [Fontes da avaliação](https://github.com/PedrohM43/orla-sakura/releases/download/v0.1.0/Orla-fontes.zip) |
| Como revisar uma mudança | [Contribuir](CONTRIBUTING.md) · [Segurança](SECURITY.md) · [Avisos de terceiros](../NOTICE.md) |
