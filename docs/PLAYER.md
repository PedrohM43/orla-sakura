# Orla Player

**Prévia 0.4.3** · O vídeo acompanha a navegação dentro da mesma janela.

## Como assistir

1. Deixe aberta uma página que quer continuar lendo. Em outra aba da mesma janela, inicie um vídeo.
2. Clique com o botão direito na imagem do vídeo. Escolha **Enviar para o Orla Player**. Para abrir o menu original do site, segure **Shift** ao clicar com o botão direito.
3. O Orla volta à última página compatível dessa janela quando ela está disponível. Se você já estiver em uma divisão ou só tiver a aba do vídeo, o player aparece ali mesmo.
4. Continue navegando. Mantenha a aba do vídeo aberta. Ela é a origem da imagem e do som. O player não cria outra aba nem outra janela.

## Controles

| Quero | Como fazer |
| --- | --- |
| Ver os controles | Mova o ponteiro sobre o vídeo ou use Tab. |
| Reproduzir ou pausar | Clique na imagem ou no botão de reprodução. |
| Ajustar a posição | Arraste a linha do tempo quando o vídeo permitir. |
| Usar o teclado | Com um botão do vídeo em foco, K alterna reprodução, M alterna som e ← ou → muda dez segundos. |
| Deixar a página mais larga | Escolha **Flutuar**. Arraste o vídeo para um canto livre. **Ampliar** aumenta o tamanho. |
| Voltar à barra | Escolha **Encaixar** ou pressione Esc com o player flutuante em foco. |
| Ver o vídeo na página original | Use a seta **Voltar à aba do vídeo**. A reprodução continua. |
| Encerrar e pausar | Use o **X** ou clique de novo no ícone ativo do player na barra. |

A engrenagem ajusta volume e velocidade. **Minimalista** começa ligado e oculta os controles durante a reprodução. **Abas** e **Capítulos** começam desligados. Ative cada um separadamente na engrenagem do vídeo ou nas preferências da barra. A lista de abas mostra páginas compatíveis desta janela. Os capítulos dependem dos marcadores publicados pelo site. As listas aparecem no modo encaixado.

O vídeo acompanha a posição da barra. Se abrir um app junto, o vídeo fica na parte de cima do painel. O modo flutuante se limita ao espaço da página. Se faltar espaço ao lado do app, o vídeo volta temporariamente à coluna até a janela aumentar. Em sites comuns o encaixe reserva uma faixa da largura da página. A aparência depende de como cada site adapta seu conteúdo.

## Se o vídeo não aparecer

- Comece a reprodução e clique sobre a imagem, fora dos controles do site. O menu precisa encontrar um vídeo HTML acessível. Alguns serviços desenham o vídeo em outra superfície ou usam controles próprios.
- Se o serviço limitar a reprodução em segundo plano, volte à aba de origem. Recarregar, mover para outra janela ou fechar essa aba encerra o envio. A seleção vale para a janela atual.
- Para mídia protegida ou uma imagem que o navegador não permite ler, use **Dividir páginas** e escolha outra aba já aberta. O vídeo continua no site original. Cada serviço decide se a reprodução é permitida. A compatibilidade de YouTube e Netflix não foi confirmada nesta prévia.
- Use uma janela comum, com a barra ativa. A integração não aparece em navegação privativa, páginas internas restritas ou dentro dos apps WebView2.

## O que fica no computador

O clique em **Enviar** escolhe um único elemento de vídeo. O Orla solicita imagens reduzidas enquanto o painel está visível. O som continua na aba original. O player não grava arquivos de vídeo, não captura a tela inteira, não pede acesso ao microfone e não envia imagens ao Muse. O serviço original continua usando sua conexão normal.

As três preferências ficam no perfil. A identificação temporária da aba e do documento, o tamanho e o canto pertencem à sessão. O canal local entre a origem e o painel usa [mensagens da extensão](https://developer.chrome.com/docs/extensions/develop/concepts/messaging). O Orla respeita a [restrição de leitura da imagem](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/toDataURL#exceptions) e recusa elementos com [chaves de mídia](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/mediaKeys).
