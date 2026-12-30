# Meu Muse, barra, temas e extensões do Orla

Esta página descreve a interface em desenvolvimento para Windows. A verificação local usou o motor Chromium do pacote 0.4.2 e um perfil separado. A distribuição da 0.4.3 [continua suspensa](PREVIA-0.4.3.md#estado-da-verificação).

## Meu Muse

**O mascote começa desligado.** Ao atualizar uma prévia anterior, a nova aba volta a exibir só a paisagem. As imagens, o nome, a IA e os demais ajustes do personagem ficam guardados. A estrela da barra continua abrindo o Muse.ai.

Se você ativar o mascote pela primeira vez, vai encontrar **Nox**, a coruja maga. Ela pisca, folheia o livro, observa o ponteiro e dá pequenos saltos. Clique no personagem ou na saudação para conversar com a IA escolhida.

1. Abra **Editar tema → Meu Muse** e ative **Mostrar mascote**. Quando ele estiver visível, você também pode usar o lápis no balão.
2. Escolha **Nox** (coruja), **Lume** (gato), **Kitsu** (raposa), **Sora** (dragão), **Mochi** (axolote) ou **Byte** (robô). Para um avatar próprio, clique em **Usar minha imagem** e escolha um PNG, JPG ou WebP de até 8 MB. Experimente **Recorte circular** para fotos. Você pode voltar a **Minha imagem** depois de usar um dos personagens.
3. Dê um nome ao mascote. Preencha **Como te chamar** se quiser que ele inclua seu apelido na saudação. Deixe esse campo vazio para receber só a saudação do horário.
4. Escolha a **IA do mascote**, ajuste posição e tamanho e clique em **Salvar**. Fechar o editor sem salvar descarta a edição. A mudança aparece também nas novas guias já abertas nesse perfil.

| Escolha | Como conversar |
| --- | --- |
| **Muse.ai**, **ChatGPT**, **Gemini**, **Claude** ou **Copilot** | O site escolhido abre na lateral, na mesma janela. Use o login do próprio site se solicitado. A conversa e a resposta ficam no painel. Nenhuma chave de API é necessária. |
| **Ollama · neste PC** | Abra o Ollama com um modelo de conversa já instalado. Selecione o modelo na lista ou clique em **Buscar modelos locais**. Salve, clique no mascote e escreva no balão. **Enter** envia, **Shift+Enter** quebra a linha e **Parar resposta** recupera o texto para edição. |

### Movimento e visibilidade

- Para **desativar**, desligue **Mostrar mascote** e clique em **Salvar**. Para reativar, volte a **Editar tema → Meu Muse**. O Orla preserva o personagem, as imagens e a IA.
- Para manter o mascote no lugar enquanto ele pisca e reage, desligue **Passear pela nova aba**. Lume e Kitsu caminham, Nox e Mochi saltitam, Sora e Byte voam. O passeio usa o espaço livre abaixo dos atalhos, para quando você aponta para o personagem e retoma após uma pausa. O mascote fica restrito à nova aba.
- Para pausar temporariamente, use **Pausar animações** no balão. Para guardar a preferência, desligue **Animações do mascote** no editor e salve. A preferência de movimento reduzido do sistema também é respeitada.
- **Companheiro** mostra a saudação do horário. **Mini** mantém o avatar fixo. **Imersivo** acrescenta efeitos de luz ou chuva. Se o espaço diminuir, o Orla reduz o personagem ou o coloca no rodapé. Em **Expressões opcionais**, você pode adicionar imagens para a interação, o descanso e a chuva.

### Dados e privacidade

O Orla salva as preferências e uma cópia estática das imagens no perfil local, com até 1.024 pixels no lado maior. O arquivo original permanece intacto. A lixeira ao lado de **Minha imagem** remove essa cópia. **Restaurar padrão** desliga o mascote, seleciona Nox e Muse.ai, remove as imagens do mascote e limpa o apelido. Confirme com **Salvar**.

O mascote não envia fotos, apelidos, histórico nem conteúdo das abas aos sites de IA. Abrir o painel conecta o navegador ao serviço selecionado. Os sites usam suas próprias sessões, que podem pedir login mesmo que uma aba comum já esteja autenticada. A troca de IA no editor não encerra uma sessão já aberta.

O modo local usa o componente do Orla para Windows e o Ollama em `127.0.0.1:11434`. A lista de modelos é consultada quando você escolhe o Ollama ou atualiza a lista. Para responder, o modelo recebe uma instrução curta, a pergunta e até três trocas recentes do balão. O Orla não grava o histórico do balão em disco. Fechar a conversa ou recarregar a guia descarta esse histórico. O botão **Limpar conversa** também cancela uma resposta em andamento.

## Temas e papel de parede

Na nova aba, use **Editar tema** no canto inferior direito. As mudanças aparecem na hora. O botão **Trocar papel de parede** também fica disponível no canto inferior esquerdo.

| Modo | O que muda |
| --- | --- |
| **Manual** | Mantém a cena ou foto escolhida. Ao voltar a esse modo, o Orla recupera a última escolha manual. |
| **Horário** | Segue o relógio do computador. Luar antes das 6h e a partir das 19h, Sakura das 6h às 7h e das 17h às 19h, Sol no restante do dia. Funciona sem cidade e sem conexão. |
| **Clima** | Usa as condições e os horários do nascer e do pôr do sol da cidade selecionada. |

No modo **Clima**, a chuva de dia traz **Garoa**. À noite, a chuva acende as luzes de **Neon**. A noite sem chuva usa **Luar**. Durante o dia, o céu encoberto, a neblina e a neve usam **Bruma**. Com céu aberto ou poucas nuvens, o fundo passa de **Sol** para **Sakura** nos 50 minutos antes do pôr do sol.

**Trocar papel de parede** oferece nove fundos e o botão **Escolher imagem do computador**. Aceita JPG, PNG e WebP de até 12 MB e 40 megapixels. A foto fica no banco de dados local da extensão. A opção **Remover minha imagem** apaga a cópia guardada no Orla e preserva o arquivo original. Escolher um fundo ativa o modo Manual.

A moldura Sakura dá às abas, à barra de ferramentas e ao menu lateral a mesma base escura. **Combinar com o fundo** acompanha a cena nos realces, botões e superfícies internas. As seis paletas permitem fixar a cor dos menus do Orla e da barra de aplicativos. A moldura superior mantém a base Sakura durante essas trocas. Os diálogos de permissões e as páginas internas do Chromium conservam controles próprios. Uma extensão de tema que o usuário já escolheu é respeitada.

## Previsão

1. Na nova aba, clique em **Previsão** ou escolha **Editar tema → Clima**.
2. Digite uma cidade, clique na lupa e confira a região antes de selecionar o resultado.
3. Veja a temperatura, a condição do céu, os horários do sol e as máximas, mínimas e probabilidades de chuva de hoje e dos próximos quatro dias.
4. Para manter a previsão com um fundo fixo, desative **Usar o clima no tema**. Para encerrar as consultas e remover a cidade e a previsão salvas, use **Desativar previsão e apagar cidade**.

O Orla não pede localização precisa. O nome digitado só é enviado ao confirmar a [busca de cidades](https://open-meteo.com/en/docs/geocoding-api). Consultas ao [Open-Meteo](https://open-meteo.com/en/docs) usam as coordenadas municipais arredondadas a duas casas decimais, sem enviar cookies ou endereço da aba visitada. O provedor recebe o IP da conexão. A cidade e a previsão ficam no perfil local.

As janelas compartilham a mesma resposta por 30 minutos. A consulta automática ocorre com a nova aba visível ou com o modo Clima ativo em uma janela comum não minimizada. Sem conexão, o Orla pode usar a observação anterior por até três horas. Depois, volta a seguir o relógio do computador até a próxima atualização. O botão de recarregar permite tentar antes.

A previsão é fornecida pelo [Open-Meteo](https://open-meteo.com/). Esta prévia usa o serviço gratuito para avaliação não comercial. Antes de distribuir comercialmente, confira os [termos de uso e atribuição](https://open-meteo.com/en/terms).

## Barra da janela

O Orla reserva uma faixa para os ícones, inclusive quando o site posiciona o conteúdo diretamente nas bordas da janela. No YouTube, a página ajusta a largura do vídeo, do título e da descrição. Se faltar espaço, as recomendações podem passar para baixo. O menu de contexto do vídeo inclui **[Baixar vídeo](PLAYER.md#baixar-vídeo)**.

A barra começa à esquerda. Os aplicativos abrem à direita dos ícones e ocupam espaço ao lado da página. O controle de lado da barra e o controle do cabeçalho do aplicativo são independentes. O alfinete alterna entre **Lado a lado** e **Sobreposição**. As setas duplas recolhem a barra e deixam uma alça para recuperá-la.

No Windows, o componente local mantém a mesma barra nos sites compatíveis, inclusive ao navegar, recarregar ou alternar abas. A visualização WebView2 só é criada ao abrir um app. As sessões dos apps são separadas das abas comuns. O botão **Dividir páginas** trabalha com as abas da janela e mantém a barra na borda. O Orla oculta os controles em tela cheia e nas páginas internas protegidas. Sem o componente local, a interface usa a barra da própria página onde for possível.

## Escudo e guias anônimas

Abra **Bloqueador de anúncios** no escudo da barra. O cartão **uBlock Origin** mostra o estado do componente e reúne as listas, o editor de filtros e o registro de requisições. O botão de energia controla o site em uma aba comum ou anônima. Na nova aba, controla o bloqueio geral.

Em uma janela comum, escolha **Configurar guias anônimas**. Ative **Permitir em modo anônimo** nas telas de **uBlock Origin · Orla** e **Orla**. Feche as janelas da prévia e reabra pelo atalho. A indicação **Permitido em guias anônimas** confirma que os dois componentes têm acesso. Consulte o [guia do Escudo](ESCUDO.md) para saber o que fica salvo no perfil.

## Instalar extensões

1. Clique na peça de quebra-cabeça **Extensões e Chrome Web Store** e em **Abrir Chrome Web Store**.
2. Na página de detalhes de uma extensão, clique com o botão direito em uma área livre e escolha **Adicionar esta extensão ao Orla…**. Outra opção é voltar ao menu de extensões do Orla com a página aberta e clicar em **Adicionar ao Orla**.
3. Confira a extensão e as permissões no diálogo do navegador. A instalação requer a confirmação **Adicionar extensão**.
4. No menu de extensões, confira a versão, a ativação e as permissões declaradas. **Gerenciar extensões** abre o gerenciador do Chromium para desativar ou remover itens.

O Orla identifica o item pelo endereço de detalhes da loja, solicita o pacote ao serviço do Google e deixa a verificação e a instalação com o Chromium. O botão original da loja pode indicar que só funciona no Chrome. Compatibilidade, login em serviços do Google e atualizações automáticas dependem do motor e da extensão. O Orla não importa as extensões de outro navegador.

## Como foi conferido

- `node tests/site-insets.mjs` simula uma página de vídeo com cabeçalho fixo, conteúdo absoluto e colunas largas. Confere os dois lados, painel, redimensionamento, tela cheia, remontagem e retorno à página.
- `node tests/video-download.mjs` gera mídia local, compara os arquivos e verifica o clique no vídeo selecionado, no player e em um quadro incorporado. [Detalhes dos testes](TESTES.md).

- `npm run check` e `npm test` verificam a tipagem, as opções do mascote, os limites de contexto, os cenários do clima, os links da loja e a geometria da barra.
- `node tests/companion.mjs` usa um perfil vazio para importar e excluir imagens, trocar a expressão, salvar e cancelar alterações, sincronizar guias e conferir dez tamanhos de janela. O teste não exige uma conta nem envia perguntas a terceiros.
- `node tests/companion-motion.mjs` confere os seis percursos, as reações ao ponteiro, a pausa, o movimento reduzido e o acesso por teclado. O painel nativo é simulado em uma cópia temporária com a rede bloqueada.
- `tests/appearance.mjs` simula as condições do céu, indisponibilidade do provedor, troca de imagem, retorno ao modo Manual e seis tamanhos de janela.
- `tests/store-inventory.mjs` acompanha ativação, desativação e reabertura de uma extensão de teste sem permissões. Uma verificação separada instalou a calculadora [Hissab](https://chromewebstore.google.com/detail/hissab-natural-language-c/nahkoofkgaammjfeapmdfmcioamfehkg) 4.0.0 pela loja em um perfil descartável e confirmou que permaneceu ativa após reiniciar.
- `tests/windows-integrated.mjs` e `tests/windows-panel.py` verificam a janela do Windows, o player, o painel de aplicativos e a troca de páginas na divisão. Em seis etapas, conferem se o mesmo controle da barra continua à frente da página no centro do botão **Meu espaço**.
- `tests/upgrade.mjs` usa favoritos e dados de demonstração para verificar atualização, segunda abertura e limpeza pendente em perfis descartáveis.

A compilação de desenvolvimento da interface usa um quarto número de versão local quando o arquivo de serviço da extensão muda. Isso evita que o Chromium tente iniciar uma revisão já substituída. Os pacotes de distribuição mantêm a versão do manifesto do projeto.

### Conferência visual da barra no Windows

O atalho da prévia e a configuração de inicialização usam `--disable-direct-composition`. No computador de teste, a composição padrão do Chromium cobria os ícones, mesmo quando o Windows identificava os botões na posição correta. O motor manteve a composição por GPU e a decodificação de vídeo acelerada. Para capturar a janela em uma área de trabalho isolada, o teste `windows-panel.py` acrescenta `--disable-gpu-compositing` apenas ao processo de teste e indica esse modo no relatório. Ao trocar de motor ou de configuração de vídeo, confira a barra na tela do Windows, pois uma captura feita separadamente do controle pode mostrar ícones encobertos na janela.

Abra um site, siga um link, recarregue e alterne entre duas abas. Mova a barra para a direita, reduza e amplie a janela, depois retorne a barra para a esquerda. Confira se os ícones continuam visíveis e se **Meu espaço** abre junto à barra. Em uma página interna protegida, o menu deve sair e reaparecer ao voltar ao site.
