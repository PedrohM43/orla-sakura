# Orla Sakura 0.9.1

O Orla Music estreia na barra lateral. Esta versão também reúne os ajustes para conversar, assistir e navegar na mesma janela.

## Orla Music

1. Clique na nota musical da lateral e escolha Spotify, Deezer, YouTube Music, Apple Music, SoundCloud ou Amazon Music.
2. No Windows, abra o serviço no painel, entre na sua conta diretamente nele e inicie uma faixa. Clique em **Voltar ao Player**. Use **Navegar** para retomar a biblioteca. No painel, use as setas para voltar e avançar, a casa para abrir o início e o botão de recarregar para atualizar o serviço. Se já houver uma aba do serviço na janela, escolha **Conectar aba aberta**. Mantenha essa aba aberta enquanto estiver usando a conexão. **Navegar** a seleciona e **Voltar à página** recupera a aba anterior.
3. Escolha **Rodapé** para liberar o painel ou **Ocultar** para ouvir em segundo plano. Clique no ícone de áudio da lateral para abrir os controles rápidos. Para voltar à capa grande, escolha **No Player**.
4. Clique no nome do serviço para trocar de fonte. Use **Pausar e desconectar** para encerrar o controle pelo Orla. A conexão com o Player é independente da sua sessão no serviço.

A capa, a fila de até seis faixas, o volume, o avanço e os demais botões dependem dos comandos que o serviço disponibiliza. Um comando indisponível fica desativado. O tempo acompanha a posição que o serviço informa. O desenho das ondas é ilustrativo. Alguns serviços exigem assinatura, recursos de reprodução ou login disponíveis apenas no site. Se isso ocorrer, escolha **Usar em uma aba** e faça o login diretamente no serviço. O Orla não fornece assinatura nem baixa as músicas.

A integração atua apenas no serviço escolhido na mesma janela. A sessão do painel pode ser diferente da sessão de uma aba comum. Os controles consultam os dados da faixa durante a reprodução. As imagens de capa podem gerar pedidos aos servidores de imagens do serviço. O Orla Music não cria um histórico de faixas.

## Vídeo e página

- Ao enviar um vídeo do YouTube ao [Orla Player](PLAYER.md) fora de uma divisão, procure o título sobre o vídeo. **Devolver aba ao navegador** traz a página de volta e **Flutuar** muda o posicionamento. A aba permanece na mesma janela, recolhida no marcador **▶**. Abas fixadas ou agrupadas pelo usuário mantêm a posição e a organização originais.
- Ao abrir o Orla Music no lugar do vídeo, o Player pausa o vídeo. Use **Voltar ao vídeo** e reproduza para retomar.
- Com o Player sozinho, a página aproveita o espaço disponível. Em janelas estreitas, o vídeo pode passar para cima do conteúdo. Com um aplicativo fixado, a página reserva o espaço do painel. Páginas com larguras mínimas próprias ainda podem exigir rolagem.
- A faixa lilás identifica a aba ativa no tema Sakura. O iniciador aplica o destaque ao tema original sem substituir um tema personalizado.

## Conversas e teclado

- Clique no campo da página para escrever com o aplicativo aberto. Para continuar no chat, clique no campo do aplicativo.
- A grade de **Conversa** e a lateral usam o mesmo WhatsApp Web na mesma janela. Ao recolher o aplicativo, ele volta à grade. Uma janela independente ou outra aba do WhatsApp ainda pode pedir que você escolha onde usar a conta.
- No Discord, use **Voltar ao Discord**, **Esc** ou o botão de fechar a visualização para sair de um anexo aberto no painel. A conversa continua aberta.
- Ao usar o acesso do Google no X, o painel preserva a página que iniciou o login. Se a página de acesso ficar vazia, use **Voltar ao X**. A disponibilidade desse método de login depende do provedor.
- Os aplicativos no Windows recebem a preferência de cor do Orla. Para acompanhar o navegador em um serviço que oferece tema próprio, selecione a opção automática nesse serviço.
- Após importar dados de outro navegador, o componente do painel volta a identificar a janela correta do Orla. O login em cada aplicativo é independente dos dados importados.

## Navegação anônima

No Windows, abra pelo **Orla.exe** e use **Ctrl+Shift+N** ou a máscara da nova aba. Na primeira inicialização do perfil, o Orla prepara o acesso anônimo da interface e do uBlock Origin incluídos no pacote. Esses dois componentes podem ler e modificar páginas anônimas compatíveis. As demais extensões mantêm as permissões existentes.

O Orla respeita o acesso desativado pelo usuário. Se o acesso já estiver desativado ou o motor não aceitar a preparação automática, veja [Guias anônimas no Escudo](ESCUDO.md#guias-anônimas). O painel, a música, o Player e os aplicativos usam sessões privadas separadas das janelas comuns. Downloads e favoritos que você salvar permanecem no computador. As telas internas protegidas pelo Chromium podem manter a aparência original.
