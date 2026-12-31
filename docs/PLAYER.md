# Orla Player

**Prévia 0.9.1** · O vídeo acompanha a navegação. Para ouvir música, veja [Orla Music](ORLA-0.9.1.md#orla-music).

Clique com o botão direito no ícone de camadas para acessar os [layouts do Player](CENAS.md). Escolha **Trabalho** para escrever no Caderno ao lado do vídeo. Em vídeos que permitem avançar e voltar, **Marcar momento** cria um atalho de tempo válido enquanto aquele Player estiver aberto.

Com o Player encaixado, selecione **Player** na faixa de [Foco Inteligente](FOCO.md) para ampliar o vídeo. **Juntos** ou **Esc** restaura a divisão. O alto-falante da faixa controla as duas abas. O botão de volume do próprio Player continua controlando o vídeo na origem.

## Como assistir

1. Deixe aberta uma página que quer continuar lendo. Em outra aba da mesma janela, inicie um vídeo.
2. Clique com o botão direito na imagem do vídeo. Escolha **Enviar para o Orla Player**. Para abrir o menu original do site, segure **Shift** ao clicar com o botão direito.
3. O Orla volta à última página compatível da janela. Se você enviou o vídeo diretamente do YouTube e essa era a única aba disponível, o Orla abre a página inicial para você continuar navegando.
4. Fora de uma divisão, a aba do YouTube passa para cima do vídeo no Player. A página fica na mesma janela e o grupo temporário **▶** ocupa o lugar da aba. O Orla mantém as abas já fixadas ou agrupadas na organização escolhida pelo usuário. Use **Devolver aba ao navegador** para recuperar a aba sem recarregar o vídeo. Nas demais origens, nas divisões e nos layouts que usam o vídeo da página, mantenha a aba original aberta.

Com o vídeo encaixado e sem outro painel, a página usa a largura restante. Em uma janela estreita com altura suficiente, a página passa para baixo do vídeo. **Flutuar** permite posicioná-lo sobre a página de propósito. **Encaixar** volta a reservar espaço.

### Transmissões ao vivo da Twitch

Espere a imagem do canal começar a se mover. Clique com o botão direito no centro do vídeo e escolha **Enviar para o Orla Player**. O painel indica **Ao vivo**. Para voltar ao canal sem interromper a transmissão, use **Voltar à aba do vídeo**. **Fechar e pausar** também pausa a transmissão na Twitch.

O player aceita transmissões compatíveis com Media Source Extensions, inclusive quando a página usa um [MediaSourceHandle](https://developer.mozilla.org/en-US/docs/Web/API/MediaSourceHandle). Câmeras, compartilhamentos de tela e chamadas por MediaStream ficam fora do painel. O envio da live ao player não grava nem baixa a transmissão.

## Baixar vídeo

### YouTube na prévia local

1. Abra o vídeo em uma aba comum do YouTube e espere o player carregar. Pode deixá-lo pausado em 0:00.
2. Clique com o botão direito na capa ou no vídeo. **Baixar vídeo** usa a qualidade atual quando disponível. Para definir a resolução, clique em **Escolher qualidade** e selecione uma opção. O tamanho exibido é uma estimativa com áudio.
3. Quando aparecer **Pode fechar a aba**, feche a aba do vídeo se quiser. **Mantenha o Orla aberto** em outra aba ou janela. O download continua sem reproduzir o vídeo.
4. Use **Meu espaço → Downloads** na barra lateral para ver o progresso ou cancelar pelo **×**. Quando o arquivo estiver pronto, abra **Ctrl+J**. Se o navegador perguntar onde salvar, escolha a pasta.

O Orla recebe as faixas de vídeo e áudio e reúne as duas no computador em um MP4 ou WebM. Você pode continuar navegando, inclusive em outros vídeos. O download dispensa instalação de um programa ou de uma extensão adicional. O mesmo comando aparece no menu da engrenagem do Orla Player. Fechar a aba de origem encerra a exibição no player.

A fila aceita até oito pedidos e recusa duplicatas do mesmo vídeo na mesma qualidade. Dois downloads podem ocorrer juntos quando a soma estimada fica em até 512 MiB. O limite de entrada por vídeo é 2 GiB. Ao fechar o navegador, os pedidos em andamento são perdidos. Nomes repetidos recebem um sufixo para preservar os arquivos anteriores.

**Se aparecer “Mantenha a aba do vídeo aberta”**, a página só ofereceu o modo anterior. Ele usa as partes recebidas durante a reprodução. Nesse caso, deixe o vídeo rodando, sem avançar, mudar a qualidade ou fechar a página. **Recarregar e baixar** faz uma nova tentativa na mesma aba se faltar o começo. Esse modo reserva até 16 MiB iniciais e aceita 384 MiB no total, até 16 MiB por parte e 8.192 partes.

### Outras origens

| Origem | Como salvar |
| --- | --- |
| Arquivo HTTP ou HTTPS | O gerenciador do navegador recebe o arquivo. Acompanhe em **Ctrl+J**. O Orla confere o tipo de resposta antes de sugerir o nome. |
| Arquivo local já disponível na página ou vídeo embutido em dados | O Orla solicita o download na própria aba. |
| Lista HLS concluída | Mantenha a aba aberta durante a preparação. O Orla aceita faixas juntas em MPEG-TS ou MP4 fragmentado e também áudio separado em MP4 fragmentado compatível. |
| Lista DASH estática com um período | Mantenha a aba aberta. O Orla aceita faixas de vídeo e áudio MP4 com arquivos diretos ou segmentos compatíveis. |

Para HLS e DASH, o vídeo pode ficar pausado. A lista precisa estar declarada no elemento de vídeo e acessível pela página, com partes da mesma origem da lista. Quando há resoluções disponíveis, o menu permite selecionar uma delas. A prévia aceita até 8.192 partes e 64 MiB por parte, com limite de 2 GiB para HLS com faixas juntas e 384 MiB para montagem de faixas separadas.

### Privacidade e limites

Use o recurso com vídeos que você tem autorização para salvar. O Orla não baixa vídeos protegidos por DRM nem transmissões ao vivo. Um anúncio, uma resposta de acesso negado, um endereço vencido, faixas incompletas ou mudanças no site podem impedir o download. Para seus próprios vídeos, também há o [YouTube Studio](https://support.google.com/youtube/answer/56100?co=GENIE.Platform%3DDesktop&hl=pt-BR).

O modo em segundo plano usa um [documento auxiliar do Chromium](https://developer.chrome.com/docs/extensions/reference/api/offscreen) sem player, uma cópia local da biblioteca [GoogleVideo](https://github.com/LuanRT/googlevideo) e o [gerenciador de downloads](https://developer.chrome.com/docs/extensions/reference/api/downloads). O Orla só inicia a transferência após seu pedido. A fila usa o endereço de mídia do vídeo escolhido e não cria um histórico próprio de endereços. As requisições do documento auxiliar omitem cookies e a página de origem. A montagem é local. O navegador mantém o registro normal do arquivo em Downloads.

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
- Mantenha a barra ativa. Em [guias anônimas](ESCUDO.md#guias-anônimas), o Orla precisa de permissão para funcionar nesse modo. O player não aparece em páginas internas restritas nem dentro dos apps WebView2.

## O que fica no computador

O clique em **Enviar** escolhe um único elemento de vídeo. O Orla solicita imagens reduzidas enquanto o painel está visível. O som continua na aba original. O player não grava arquivos de vídeo, não captura a tela inteira, não pede acesso ao microfone e não envia imagens ao Muse. O serviço original continua usando sua conexão normal.

As três preferências ficam no perfil. A identificação temporária da aba e do documento, o tamanho e o canto pertencem à sessão. O canal local entre a origem e o painel usa [mensagens da extensão](https://developer.chrome.com/docs/extensions/develop/concepts/messaging). O Orla respeita a [restrição de leitura da imagem](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/toDataURL#exceptions) e recusa elementos com [chaves de mídia](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/mediaKeys).
