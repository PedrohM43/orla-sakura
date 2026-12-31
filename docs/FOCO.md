# Foco Inteligente · Orla 0.8.0

Na prévia local para Windows, abra **Abrir-Orla-Cenas.cmd** depois de compilar e preparar o pacote. O iniciador registra o painel deste perfil e abre os [Espaços](ESPACOS.md). A 0.8.0 usa `%LOCALAPPDATA%\Orla-Cenas-080`. Os perfis das versões anteriores ficam separados. Para guardar uma disposição com som e aplicativo, veja [Cenas](CENAS.md).

## Use a faixa Foco

1. Abra o site que deseja acompanhar. Para trazer um vídeo de outra aba, clique nele com o botão direito e escolha **Enviar para o Orla Player**. Mantenha a aba do vídeo aberta e o Player encaixado.
2. Clique no ícone de um app, como WhatsApp, Instagram ou Muse. O painel usa a sessão do próprio aplicativo.
3. Escolha um destino no topo do painel. A faixa mostra os destinos disponíveis. Você também pode usar só o app ou só o Player.

| Destino | Resultado |
| --- | --- |
| **Juntos** | Recupera a divisão, a preferência de sobreposição e a escolha de som anteriores. |
| **Página**, **YouTube** ou **Twitch** | Reduz a coluna lateral e deixa mais espaço para o site. |
| **Player** | Amplia o vídeo sem trocar de aba. |
| **Aplicativo** | Amplia o app e mantém uma versão compacta do vídeo. O botão usa o nome do app aberto. |

Pressione **Esc**, clique novamente no destino ativo ou escolha **Juntos** para voltar. Na faixa, use **Tab** para alcançar os controles, **←** e **→** para navegar e **Enter** para escolher. Dentro dos menus do Player, Esc fecha primeiro o menu.

O foco reserva espaço ao lado do site mesmo quando você usa sobreposição em **Juntos**. A largura acompanha o espaço disponível. Arrastar a divisória encerra o foco e salva a nova medida. Com o vídeo flutuante, escolha **Encaixar** para recuperar os controles de foco.

## Escolha o som

Na aba de um site, com o vídeo vindo de outra aba da mesma janela, clique no **alto-falante da faixa**. Escolha o som original das abas, só a página, só o Player ou **Mudo** para silenciar ambos. O volume e o mudo do próprio vídeo permanecem sob seu controle.

**Som acompanha o foco** começa desligado. Quando você ativa a opção, escolher a página ou o Player silencia a outra aba. Ao responder no app, a fonte escolhida continua tocando. Se você selecionou **Mudo**, os dois continuam em silêncio. **Juntos** recupera a escolha anterior.

O ajuste atua nas abas inteiras. O Orla respeita abas já silenciadas. A opção fica indisponível na aba de origem do Player, na nova aba e na divisão nativa de abas. Ao visitar uma terceira aba, o Orla libera o ajuste temporariamente. As escolhas de som e foco pertencem à janela e não são gravadas no perfil.

## Ajuste a largura

Na engrenagem **Configurações da barra**, ajuste a largura de **32 a 72 px** ou ative **Barra lateral fina** para usar **34 px**. A preferência vale dos dois lados e fica salva no perfil. Para ocultar a faixa sem mexer nos ícones, desative **Foco Inteligente** nessa mesma tela.

## Verificação local

- `npm run check` e `npm test` validam os tipos, o cálculo de espaço, os destinos e a troca de som.
- `node tests/focus.mjs` usa páginas locais, um vídeo gerado no teste e um painel simulado. Confere o som das abas no Chromium, o rascunho, a reprodução e as medidas.
- `node tests/focus-private.mjs` confere o isolamento das escolhas de foco e som com uma janela comum e outra anônima.
- `python tests/windows-panel.py --integrated` compara a posição do painel WebView2 com a área reservada pelo Orla em uma área de trabalho de teste.
- Para preparar o pacote, consulte [compilação e testes dos Espaços](ESPACOS.md).
