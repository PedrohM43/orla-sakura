# Usar o Muse no Orla

## Abrir o site

No Windows com o [painel integrado](PAINEL.md), clique na estrela violeta ou use **Alt+Shift+M**. O Orla abre [muse.ai](https://muse.ai/) diretamente ao lado da página. Clique na estrela outra vez para recolher o site. A abertura usa a sessão do painel e pode pedir login. O site decide qual conversa exibir.

Uma nova janela começa com os ícones visíveis e o painel fechado. Abrir o site não copia o texto da página, não envia um resumo e não exige uma chave de API. No Linux, a estrela continua abrindo as ferramentas locais.

## Preparar um resumo ou organizar abas

Abra a engrenagem **Configurações da barra → Ferramentas do Muse**. Digite uma pergunta ou escolha **Resumir esta página** ou **Organizar minhas abas**. Na prévia anterior (0.4.1), a estrela já abre essas ferramentas e o nome **Muse** no cabeçalho dá acesso ao site no Windows.

O Orla prepara uma prévia local. Ao resumir, ele dá preferência ao trecho selecionado. Quando necessário, pede que você escolha uma aba. Ao organizar, usa no máximo 50 títulos de páginas web da janela atual e omite as abas anônimas. Confira o texto antes de continuar. Mesmo um título ou seleção pode incluir nomes, informações privadas ou instruções enganosas.

## Escolher como conversar

| Ação | O que acontece |
| --- | --- |
| **Copiar e abrir o Muse** | O Orla copia o texto para a área de transferência e abre [muse.ai](https://muse.ai/). Cole e envie no site quando quiser. O site pode pedir sua conta pessoal. |
| **API → Conectar Muse Spark** | Permite usar a [API de modelos da Meta](https://dev.meta.ai/docs/overview) em uma sessão do painel. A chave é independente da conta pessoal do site. O serviço pode cobrar pelo uso. |
| **Enviar à Meta** | Envia uma pergunta revisada e mostra a resposta no painel. Cada consulta é independente. |
| **Interromper espera** | Encerra a sessão local. Uma consulta já recebida pelo provedor pode gerar cobrança. |
| **Voltar** | Retorna à edição. Não envia o rascunho. |

O assistente de texto não recebe cookies, arquivos locais, senhas salvas, contexto de outras perguntas ou ferramentas para agir no perfil. Um trecho que você incluir na própria pergunta será enviado como parte dela. As sugestões para organizar as abas são apenas texto.

## Ativar a API opcional

Este pacote é experimental e está sem assinatura de distribuição. Verifique o código e a origem do pacote antes de confiar credenciais ao auxiliar. A ativação e os testes locais dispensam chave real e não criam conta. Para uso autenticado, consulte o [guia de chaves da Meta](https://dev.meta.ai/docs/authentication). Prefira uma chave própria do projeto, com controles de gasto disponíveis na sua conta. Não cole a chave em uma conversa, na caixa de pesquisa ou em um comando.

1. **Windows** — Na pasta extraída, abra `orla-muse.exe` e escolha **1**. O comando equivalente é `.\orla-muse.exe --ativar`. A ativação cria um manifesto em `%LOCALAPPDATA%\Orla\NativeMessagingHosts` e registra seu caminho em `HKCU\Software\Chromium\NativeMessagingHosts\org.orla.muse` para este usuário. Não requer administrador.
2. **Linux** — Na pasta do pacote, execute `./orla-muse --ativar` para o perfil pessoal. Acrescente `trabalho` ou `estudo` à linha para o perfil desejado. O manifesto fica em `~/.config/orla/<perfil>/NativeMessagingHosts`. O auxiliar usa GTK 3 e o curl do sistema. No macOS o código prevê uma janela AppleScript e a pasta `~/Library/Application Support/Orla/<perfil>`. Essa plataforma não foi validada.
3. No painel, clique em **API** e depois em **Conectar Muse Spark**. Aceite a comunicação com aplicativos nativos somente se reconhecer esta instalação. O navegador mantém a decisão da permissão no perfil.
4. Quando você solicitar a conexão, surgirá uma janela do sistema chamada **Orla · Muse Spark**. No Windows, o campo de senha corresponde à chave da API, que começa por `LLM_`. Não informe a senha da sua conta pessoal. O formato é conferido localmente. O provedor só verifica o acesso na primeira consulta.
5. Revise o texto e clique em **Enviar à Meta**. A resposta aparece como texto simples. **Editar texto** permite ajustar a pergunta para uma nova consulta. **Nova pergunta** começa sem histórico de contexto.

## Encerrar ou remover

**Spark → Desconectar** fecha esta sessão. Fechar o painel ou ficar 15 minutos sem mensagens também encerra o auxiliar. O Orla não salva a chave no perfil ou no registro. Ele mantém a chave na memória do processo local durante a sessão. Limpar a área de transferência pode ser necessário se você copiou a chave pelo sistema.

Na edição do Windows 0.4.3, **Desconectar** encerra a sessão da API. O painel integrado usa a permissão de comunicação nativa da extensão. Nas edições com permissão opcional, **Revogar permissão neste perfil** retira essa autorização. Para remover o registro do auxiliar, execute `.\orla-muse.exe --desativar` ou `./orla-muse --desativar`, com o mesmo perfil em sistemas Unix. Desative o registro antes de mover ou excluir o pacote. Refaça a ativação no novo destino. Se houver suspeita de exposição da chave, revogue-a no painel da Meta.

## Dados e limites técnicos

- A edição do Windows 0.4.3 usa a comunicação nativa também para o WebView2. O canal da API do Muse exige um clique explícito em Conectar. O manifesto nativo limita o acesso ao ID estável do Orla. Veja [mensagens nativas do Chromium](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging).
- O canal usa entrada e saída padrão entre a extensão e o auxiliar local. Não há servidor HTTP de escuta. A autenticação ocorre na interface do sistema. O nome da chave, seu valor e o texto não entram nos argumentos do curl.
- O auxiliar usa o modelo `muse-spark-1.3` e o endpoint fixo [Chat Completions](https://dev.meta.ai/docs/protocols/chat-completions). Envia o texto exibido junto de uma instrução fixa sobre idioma, dados de páginas e limites de atuação. Não usa histórico ou ferramentas. Uma pergunta manual aceita 6.000 caracteres e uma prévia de página ou de abas aceita 16.000. O limite de geração é de 2.048 tokens.
- O transporte é HTTPS direto pelo curl do sistema, com verificação de certificado, sem redirecionamento e sem reutilizar o proxy, os cookies ou o DNS seguro do perfil. Se a rede exigir um proxy obrigatório, permaneça no fluxo pelo site. A consulta segue as políticas de tratamento de dados da Meta.
- Uma permissão nativa é ampla e um processo malicioso que já controla sua conta no computador pode substituir arquivos ou observar a memória. O auxiliar faz parte do pacote inicial. Atualize-o junto com a instalação completa. A atualização do motor e da extensão não substitui esse binário.
