# Layouts do Player e barra lateral · Orla 0.9.0

Os cinco modos principais estão em [Espaços de trabalho](ESPACOS.md). Para ajustar a disposição de um vídeo e dos painéis, use **Layouts do Player**. A prévia local usa **Abrir-Orla-Espacos.cmd** e mantém os layouts de vídeo no perfil `%LOCALAPPDATA%\Orla-Cenas-080`. Seu primeiro acesso a um app pode pedir login. O painel usa o WebView2 do Windows.

As próximas prévias reutilizam a mesma pasta e a mesma identidade da extensão. Ao abrir uma nova guia, **Manter assim** confirma sua escolha para esse perfil. Veja [como recuperar a página inicial](RECURSOS.md) se a extensão for desativada.

## Comece com um vídeo

1. Abra a página do vídeo e clique com o botão direito em **Espaços de trabalho** na barra lateral. Dentro da grade, use **Gerenciar espaços → Layouts do Player**.
2. Escolha uma cena. Com um único vídeo compatível na página, clique em **Usar vídeo desta página**. Também é possível usar o botão direito no vídeo e escolher **Enviar para o Orla Player**. Mantenha a aba de origem aberta.
3. Alterne entre as cenas. A troca reutiliza o Player sem carregar novamente a página de origem. Para editar um formulário no site, clique em **Ver página**. **Ampliar vídeo** traz o vídeo de volta à área principal.

| Cena | O que aparece | Som inicial |
| --- | --- | --- |
| **Conversar** | O app da conversa ao lado do vídeo ou do site. O Orla prioriza o WhatsApp e pode usar outro mensageiro disponível no Espaço. | Mantém o som anterior. |
| **Trabalho** | O Caderno com as tarefas e anotações do Espaço, junto do vídeo ou site. | Silencia a aba de origem durante a cena. |
| **Cinema** | A área principal fica disponível para o Player encaixado. | Restaura o som anterior. |

Sem vídeo, a cena organiza a página e o painel. A ampliação precisa de um Player encaixado, fora da divisão nativa de abas. Para vídeos protegidos ou incompatíveis, consulte [limites do Player](PLAYER.md). Em janelas estreitas as cenas ficam no seletor **Escolher cena**.

**Marcar momento** fica abaixo do vídeo ampliado na cena Trabalho. Use o lápis para dar um nome ao trecho e pressione **Enter** para salvar ou **Esc** para cancelar. Clique no tempo para voltar ao trecho ou no **×** ao lado para removê-lo. Há até 20 marcas por vídeo, uma por segundo. As marcas e seus nomes ficam na sessão do Player até ele ser fechado ou substituído. O recurso exige um vídeo com duração definida que permita avançar e voltar.

## Salve uma disposição

- Use **Inverter lados**, escolha outro app ou ajuste o tamanho do painel pela borda. Clique no alto-falante da faixa para silenciar a aba de origem ou restaurar o som. Uma aba que já estava silenciada pelo usuário continua assim.
- **Salvar cena** atualiza a cena selecionada. O **+** na faixa superior cria uma cópia com nome próprio. Cada Espaço comporta até oito cenas personalizadas além das três iniciais. Use o seletor para escolher uma delas.
- A seta circular restaura uma cena inicial. A lixeira exclui uma cena criada por você. Ambas as ações pedem confirmação.
- Se um app sair da barra, a cena continua acessível sem abrir outro serviço. Escolha um novo app e clique em **Salvar cena** para substituir o anterior. Você também pode restaurar ou excluir a cena.
- Para recuperar a disposição anterior, clique no **×** da faixa, clique outra vez com o botão direito no ícone de camadas ou pressione **Esc** com a página em foco. A troca de Espaço encerra a faixa do Espaço anterior.

O perfil guarda nome, identificador do app e preferências de disposição e som. As notas continuam no Caderno do Espaço. O Orla não inclui na cena o texto das conversas, senhas, endereços das páginas, vídeos ou rascunhos. A continuidade de um rascunho depende de a página ou o app manter seu conteúdo aberto. Após reiniciar, selecione o vídeo novamente.

## Organize a barra

1. Arraste um app sobre outro para mudar a ordem. O botão lateral **+** abre **Aplicativos**. Clique em **Nova pasta**, dê um nome e pressione **Enter**.
2. Arraste um app para a pasta ou escolha a pasta na lista do próprio app. Clique no ícone da pasta para expandir ou recolher os atalhos. Também é possível usar as setas do editor com o teclado.
3. Para retirar um app, escolha **Sem pasta**. **Desfazer pasta** devolve os atalhos para a barra. Cada Espaço admite até 12 pastas, sem pastas aninhadas.
4. Na engrenagem **Configurações da barra**, ajuste **Largura da barra** de 32 a 72 px. Use as setas para mudar 1 px por vez ou escolha **Fina** (34), **Padrão** (46) ou **Larga** (60).

A largura vale para o perfil. Cada Espaço tem sua própria ordem e suas pastas. Em janelas anônimas, as mudanças de largura, pastas, cenas e notas duram até fechar a última janela anônima.

## Verificação local

Depois de [configurar o ambiente de teste](ESPACOS.md), use `npm.cmd test` para as regras de organização e os cálculos de layout. Os testes abaixo usam perfis descartáveis.

- `node tests/scenes.mjs` confere reprodução, áudio, rascunho, marcas, salvamento e restauração.
- `node tests/scenes-recovery.mjs` remove o app de uma cena, abre a disposição salva e escolhe outro app.
- `node tests/scenes-responsive.mjs` verifica os limites do Caderno, da barra e da nova guia em nove larguras.
- `node tests/rail-editor.mjs` verifica arraste, teclado, pastas, larguras e troca de lado.
- `node tests/scenes-private.mjs` verifica o isolamento do perfil e o descarte dos dados anônimos.
- `node tests/scenes-restart.mjs` alterna entre Pessoal e Gaming e confere os dados após reiniciar o navegador.
- `python tests/windows-panel.py --integrated --scenes` mede a barra e o painel WebView2 no Windows com mídia local e uma conexão de teste no próprio computador.
