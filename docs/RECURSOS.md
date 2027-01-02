# O que dá para testar no Orla

O [trailer e seus 18 capítulos](../.github/VIDEO.md) apresentam a prévia [0.9.1 para Windows x64](ORLA-0.9.1.md). Os pacotes Linux e a edição Dev continuam na [0.4.2](https://github.com/PedrohM43/orla-sakura/releases/tag/v0.4.2). Consulte o [guia de instalação](../.github/GUIA.md) e o [histórico de verificação da 0.4.3](PREVIA-0.4.3.md#estado-da-verificação).

A edição de avaliação é destinada a dados de teste. Para experimentar a interface, abra o guia `COMECE-AQUI.html` que fica ao lado do executável. Para acompanhar a implementação, abra este documento na cópia extraída de `Orla-fontes.zip`. Os links para o código e os testes apontam para a árvore de fontes.

## Escolha de edição

| Recurso | Windows x64 | Linux x64 portátil | Linux x64 com motor próprio |
| --- | --- | --- | --- |
| Iniciador, cofre e interface em português | Sim | Sim | Sim |
| Motor incluído | ungoogled-chromium | ungoogled-chromium | Chromium com os [patches do Orla](BUILD.md) |
| Barra de aplicativos na nova aba | Sim | Sim | Sim |
| Faixa compacta de 46 px em sites compatíveis | Extensão | Extensão | Nativa à esquerda, com a extensão nas outras posições |
| Sites dentro do painel de apps | WebView2 com [registro local](PAINEL.md) | Indisponível | Indisponível |
| Painel e prévia local do Muse | Sim | Sim | Sim |
| Tratamento de aliases no resolvedor C++ | Não | Não | Lista limitada |
| Normalização de núcleos e memória também nos workers pelo Blink | Não aplicada pelo Orla | Não aplicada pelo Orla | Sim |
| Canal de atualizações de produção | Pendente | Pendente | Pendente |

Para o macOS há [instruções de compilação](BUILD.md) e um [script](../scripts/build-macos.sh). Esta avaliação não validou o aplicativo em um Mac. A alternativa Debian pode usar o Chromium do próprio sistema. Os resultados das outras edições não se transferem automaticamente para ela.

## Aplicativos, navegação e aparência

Na prévia 0.9.1 para Windows, use [Espaços](ESPACOS.md) para combinar até quatro páginas. O [Orla Music](ORLA-0.9.1.md#orla-music) oferece controles na lateral, no rodapé e em segundo plano. O [Orla Player](PLAYER.md) permite assistir ao vídeo de uma aba enquanto você navega em outra. Flutuação, lista de abas e capítulos são opcionais. Mídias protegidas continuam sujeitas às restrições do serviço.

O Chromium pode perguntar **“Você quis modificar esta página?”** quando o Orla assume a nova guia. Se a extensão indicada for o Orla e você quiser usar a página dele, escolha **Manter assim**. Fechar o aviso sem escolher permite que ele apareça de novo. **Mudar para configuração anterior** desativa a extensão que apresenta a interface do Orla. Para reativá-la, abra `chrome://extensions`, ative **Orla** e pressione **Ctrl + T**.

O Chromium guarda a decisão por perfil e por extensão. As atualizações do mesmo canal mantêm essa identidade. Um perfil novo, uma troca de canal ou a remoção da extensão podem exigir nova confirmação. [Como o Chromium trata a escolha](https://chromium.googlesource.com/chromium/src/+/main/chrome/browser/ui/extensions/extension_settings_overridden_dialog.cc#257).

| Para experimentar | Como funciona e onde estão os limites | Implementação e teste |
| --- | --- | --- |
| WhatsApp, Instagram, Discord, X e Telegram | Na prévia do Windows, o app abre no painel integrado. Clique novamente para recolher. O alfinete alterna entre fixação e sobreposição. | [Painel do Windows](PAINEL.md) · [Código nativo](../native/panel/) |
| Adicionar um app | Use **+ → Adicionar aplicativo** e informe um endereço HTTPS. Ao escolher um site aberto, confira o endereço sugerido. O Orla sugere a origem para evitar salvar dados privados do caminho. Gerencie a posição na mesma tela. | [Barra e edição](../ui/dock.tsx) · [Atalhos personalizados](../tests/dock.mjs) |
| Mostrar ou ocultar a barra | Use o botão da base ou a alça na borda. O app abre junto à barra, à direita dos ícones. A seta do app inverte a ordem. A seta da barra move o conjunto. A engrenagem salva as preferências. | [Barra nos sites](../core/site-rail.ts) · [Preferências](../ui/options.tsx) |
| Dividir páginas | Escolha uma segunda aba da mesma janela, mantenha uma das páginas fixa, alterne a outra pela lista ou desfaça a divisão. | [Duplas de abas](../core/split.ts) · [Meu espaço](../ui/panel.tsx) |
| Muse | A estrela e **Alt+Shift+M** abrem muse.ai no painel do Windows. No Linux, abrem as ferramentas locais. Em **Configurações da barra → Ferramentas do Muse**, revise uma seleção ou os títulos antes de enviar. [Configuração e limites](MUSE.md). | [Abertura](../core/panes.ts) · [Interface](../ui/muse.tsx) · [Coleta do texto](../core/muse.ts) · [Auxiliar](../native/muse/main.rs) · [Verificações da barra](../tests/dock.mjs) |
| Abas verticais, grupos e espaços | O perfil trabalho novo usa abas verticais do Chromium. **Espaço de trabalho** filtra grupos na janela. Para separar dados entre contas, use perfis diferentes. Duas janelas do mesmo perfil compartilham armazenamento. Não há contêiner por aba. | [Perfis](../native/src/main.rs) · [Painel de abas](../ui/panel.tsx) · [Divisão](../core/split.ts) |
| Favoritos, histórico, downloads e fixados | Use o painel para filtrar a coleção escolhida ou abrir um link fixado ao lado da página. | [Painel](../ui/panel.tsx) · [Integração](../tests/features.mjs) |
| Paisagens, temas e teclas | Em **Personalizar**, alterne Claro, Escuro e AMOLED. Escolha Sakura ou Luar, configure gestos e ajuste variáveis CSS aceitas. A paleta usa **Ctrl+K** nas páginas do Orla. Dez ações locais são remapeáveis. Comandos globais dependem do Chromium e do sistema. | [Nova aba](../ui/app.tsx) · [Gestos](../core/gestures.ts) · [Teclas e CSS](../core/customize.ts) · [Teste](../tests/customize.mjs) |
| Leitura, foco, tradução e captura | Use **Alt+Shift+L** para o leitor ou selecione **Foco**. Tradução local de inglês para português, com alternativa online que exige confirmação. A captura de página inteira une vários trechos. Recorte e captura exigem uma aba compatível fora da divisão. | [Leitor](../core/reader.ts) · [Tradução](../core/translate.ts) · [Captura](../core/capture.ts) · [Teste local](../tests/translation.mjs) |

## Privacidade, segurança e desempenho

| Controle | O que a versão oferece | Implementação e teste |
| --- | --- | --- |
| Anúncios e rastreadores | O Escudo para Windows integra o uBlock Origin completo. Traz pausa por site, listas, filtros pessoais, registro de requisições, bloqueio visual e filtro complementar do player do YouTube. Na 0.9.1, o iniciador prepara o acesso anônimo dos dois componentes e respeita permissões recusadas. | [Guia](ESCUDO.md) · [Adaptação](../extensions/ublock/README.md) · [Integração](../tests/ublock.mjs) · [Modo anônimo](../tests/private.mjs) |
| Parâmetros, redirecionamentos e CNAME | Filtra parâmetros de campanha em requisições e links elegíveis. A mitigação de redirecionamentos depende do Chromium. O motor próprio também examina aliases DNS disponíveis. Listas e heurísticas têm limites. | [Parâmetros](../shields/params.ts) · [Aliases](../shields/orla_alias.h) · [Redirecionamento](../tests/bounce.mjs) · [DNS](../tests/dns-local.py) |
| Identificação digital | O script reduz alguns sinais de WebGL, Client Hints, hardware e áudio. A cobertura de fontes, fuso e workers varia. No motor próprio, a alteração da leitura de pixels no Canvas 2D é um experimento desativado inicialmente. Não há prova de redução da unicidade em população real. | [Script](../shields/fingerprint.ts) · [Canvas](../patches/0008-canvas.patch) · [Teste local](../tests/fingerprint.mjs) |
| Estado dos sites e limpeza | Cookies de terceiros bloqueados por padrão. O Chromium particiona recursos de armazenamento e cache. Em **Limpar dados**, escolha as categorias removidas ao fechar a última janela. Encerramentos forçados podem interromper a operação. | [Política do perfil](../core/worker.ts) · [Isolamento](../tests/isolation.mjs) · [Reabertura](../tests/restart.mjs) |
| Sessões dos apps no Windows | A engrenagem da barra permite limpar cookies, dados dos sites e cache dos apps em todas as janelas do perfil. A ação pede confirmação e preserva as abas comuns. | [Sessões e limites](PAINEL.md#sessões-e-limites) |
| Instagram pelo Facebook | No modo Padrão, use **Entrar com o Facebook** no próprio Instagram. Se a mesma aba seguir para o login do Facebook, o Orla permite temporariamente cookies entre os dois sites. A regra vale para o perfil e termina automaticamente. Os modos Rigoroso e Agressivo mantêm o bloqueio. | [Escopo e duração](SEGURANCA.md#instagram-pelo-facebook) · [Implementação](../core/instagram-login.ts) · [Teste sem conta](../tests/instagram-login.mjs) |
| DNS seguro, HTTPS e JavaScript | Use os controles do Chromium acessíveis por **Proteção ativa**. O modo automático de DNS pode aceitar retorno ao DNS comum. O modo estrito de DoH foi testado localmente no Linux. Não há implementação própria de DoT. O controle de otimização JavaScript por site também depende do motor. | [Opções](../ui/options.tsx) · [HTTPS](../tests/https-local.py) · [Padrões](../core/preferences.json) |
| Suspensão e pré-carregamento | A suspensão normal usa 30 minutos. **Nunca suspender** protege sites escolhidos. As metas de RAM, processos e heap podem antecipar a suspensão de abas elegíveis. Não há cota rígida. A previsão de rede é opcional e começa desligada. | [Preferências](../core/settings.ts) · [Verificação de atividade](../core/content.ts) · [Repouso real](../tests/sidebar-idle.mjs) |
| CPU, rede e RAM | A medição por processo pede permissão e depende do canal do Chromium. Um processo pode servir a mais de uma aba. Sem essa API, o painel exibe somente as medidas locais disponíveis. | [Medição](../core/processes.ts) · [Teste](../tests/processes.mjs) · [Comparação com o Brave](../tests/bench-session.py) |
| Cofre e transferência cifrada | A frase protege o cofre com Argon2id e AES-256-GCM. O arquivo de transferência usa outra frase. A união de favoritos, histórico, senhas e lista de extensões é manual. A restauração não instala extensões. Não há serviço de sincronização hospedado. | [Criptografia](../sync/crypto.ts) · [Cofre](../sync/vault.ts) · [Arquivo](../sync/archive.ts) · [Pasta](../sync/folder.ts) · [Transferência](../tests/transfer.mjs) |
| Reputação e permissões | Lista local de domínios perigosos e verificação local de senhas comuns. Não há consulta de vazamentos ou serviço completo de Safe Browsing. As regras temporárias por origem permitem bloquear ou perguntar. A pessoa continua responsável por conceder acesso. | [Verificação local](../sync/check.ts) · [Permissões](../core/permissions.ts) · [Expiração](../tests/permissions.mjs) |
| Extensões | A tela lista extensões, versões, estado e permissões declaradas. A instalação pelo catálogo depende do motor. A listagem não audita o comportamento do código de terceiros. | [Interface](../ui/options.tsx) · [Permissões usadas pelo Orla](../extensions/manifest.json) |
| Isolamento e métricas | O iniciador solicita isolamento de sites e sandbox. No motor próprio, `orla_enable_metrics = false` desativa o envio coberto pelo patch. Os ensaios limitam-se às janelas observadas. | [Opções de execução](../core/flags.json) · [Métricas](../patches/0003-metrics.patch) · [Serviço de rede](../tests/network-sandbox.mjs) |
| Atualizações | Há verificação de pacotes assinados e recuperação da versão anterior se a integridade falhar. O canal de produção não está configurado. Os testes usam uma chave temporária. | [Verificador](../updater/release.rs) · [Teste de instalação](../tests/updater.rs) |

Consulte os [resultados medidos](RESULTADOS.md), o [protocolo de reprodução](TESTES.md), o [modelo de ameaças e as verificações pendentes](SEGURANCA.md) e a [árvore completa](ARVORE.md).
