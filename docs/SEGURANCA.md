# Privacidade e modelo de ameaças

## Escopo

O objetivo é reduzir rastreamento entre sites, exposição de dados e acesso indevido ao perfil. Ativos prioritários incluem senhas, histórico, URLs com tokens, cookies, arquivos, IP, câmera, microfone e a integridade do motor. O usuário pode controlar o perfil e a pasta de cópias. Sites e entradas de rede não são confiáveis. Assumimos que a conta local, a instalação e as ferramentas de compilação são íntegras.

| Ameaça | Defesa implementada | Risco residual e verificação |
| --- | --- | --- |
| Correlação de navegação | Filtros DNR locais, cookies de terceiros desativados por padrão, remoção de parâmetros conhecidos, redução de Client Hints, DNT e Sec-GPC. | Contas autenticadas, IP, redirecionamentos e impressões comportamentais ainda permitem correlação. Veja a [exceção de login](#instagram-pelo-facebook) e `tests/features.mjs`. |
| Impressão digital | Generalização de CPU, RAM, WebGL, precisão de áudio e integrações de canvas conforme o motor. Modos superiores alteram consultas de fontes e fuso. | Scripts podem detectar as alterações. Workers e contextos recém-criados podem revelar diferenças. Ver `tests/fingerprint.mjs`. |
| Página maliciosa | Sandbox de renderização, isolamento de sites, controles nativos de JIT, HTTPS, conteúdo misto e lista local de ameaças. | Vulnerabilidades do motor, sites novos e falsos positivos. Filtros e HTTPS não autenticam a reputação de um site. |
| Falso painel de login | Os serviços abrem em abas reais, com origem visível no navegador. O Orla não pede a senha dos serviços. A barra tem recursos locais. | Um nome de app personalizado pode enganar. Confira o domínio no botão e no endereço do site. A sessão permanece após remover o ícone. |
| Exposição de texto ao assistente | Seleção e títulos limitados, exclusão de formulários, prévia editável e cópia explícita. Nenhum rascunho em parâmetros de URL. | Páginas e títulos podem conter dados sensíveis ou instruções enganosas. A área de transferência pode manter histórico ou sincronizar entre dispositivos. Revise antes de copiar e de colar no site externo. |
| Rastreador atrás de CNAME | O motor próprio inspeciona alvos conhecidos na resolução DNS interna. Em rede privada, impediu o acesso a dois destinos sintéticos em DNS comum e em DoH estrito, sem carregar a extensão. | A lista é limitada. A resolução do sistema pode ocultar a cadeia. O teste não representa todos os resolvedores. |
| Vazamento por DNS | Modo automático do Chromium no perfil inicial. Provedor e modo seguro escolhidos nas configurações do motor. | O modo automático admite fallback. DoT requer serviço do sistema. O Orla não intercepta consultas de outros programas. |
| Serviço de IA | [Muse Spark](MUSE.md) é opcional. Chave apenas no auxiliar, guia de prévia local, confirmação de cada pergunta, destino HTTPS fixo e respostas exibidas como texto. | Perguntas confirmadas deixam o dispositivo. O curl usa a rede do sistema e não as proteções de rede do perfil. A permissão para aplicativos nativos é ampla. Uma instalação ou conta comprometida pode substituir o auxiliar. |
| Extensão maliciosa | Inventário de permissões e encaminhamento ao gerenciador nativo. Nenhuma extensão restaurada automaticamente. | Extensões autorizadas podem ler páginas. O próprio módulo descompactado é uma parte sensível da base confiável. |
| Permissão permanente | Regras temporárias por origem, porta e tipo. Remoção por alarme e reavaliação ao iniciar. | Hibernação ou indisponibilidade do worker pode atrasar expiração. As regras temporárias não concedem acesso e não encerram automaticamente chamadas existentes. |
| Domínio perigoso | HaGeZi TIF Mini local com prioridade acima das exceções de anúncios. | Dados de uma data fixa. Não há consulta em tempo real, equivalência ao protocolo Google Safe Browsing ou garantia de bloqueio de malware. |
| Roubo do arquivo do cofre | Argon2id, sal aleatório, chave não exportável do Web Crypto, AES-256-GCM, finalidade autenticada e bloqueio por inatividade. | Uma frase fraca expõe o arquivo a tentativas offline. Quem controla a máquina pode ler a memória desbloqueada. Sem recuperação. |
| Substituição ou repetição de cópia | Verificação AES-GCM e formato limitado, sem instalação automática. | Uma cópia antiga válida pode ser repetida. Mesclar não propaga remoções. Nome, data e tamanho são visíveis no armazenamento. |
| Atualização adulterada | Verificação Ed25519 antes de aceitar o manifesto, SHA-256, versão crescente e alvo da distribuição. | Ativação local e retorno por falha de integridade testados. Sem chaves de produção, serviço publicado ou rotação. A instalação original e o cache de regras do Chromium dependem da integridade da conta local. |
| Coleta de dados pessoais | Sem coletor Orla. Métricas desativadas pelo iniciador e pelo patch de compilação. Registros de testes têm escopo local. | Chamadas do motor dependem da versão. Uma captura curta de rede não demonstra silêncio permanente. |
| Edição perdida ao suspender | Restrições de aba, formulário, mídia, incerteza e exceções configuráveis. | Aplicativos que não emitem eventos detectáveis podem perder estado. Fixe sites sensíveis ou adicione exceções. |

### Instagram pelo Facebook

No modo **Padrão**, o Orla reconhece o botão de login em português, inglês, espanhol ou francês na página inicial ou de entrada do Instagram. Somente um clique real na página principal de uma aba comum seguido, em até 15 segundos, pelo acesso a `https://www.facebook.com/oidc/` na mesma aba inicia a exceção. Abrir um dos sites por conta própria não a ativa.

O bloqueio geral continua ligado. A exceção permite cookies de terceiros apenas entre `www.instagram.com` e `www.facebook.com`, nos dois sentidos, por HTTPS na porta 443. Enquanto ela estiver ativa, os sites podem reconhecer a sessão entre si em outras abas do perfil. Janelas anônimas podem herdar a regra. A barra lateral mantém a própria sessão.

O prazo máximo de cinco minutos começa com a primeira tentativa. Cada aba precisa do próprio clique e redirecionamento. Uma segunda tentativa aproveita apenas o prazo restante. Ao retornar ao Instagram, a própria aba mantém no máximo seis segundos para concluir as primeiras solicitações. Fechar uma aba ou navegar para outro site encerra a participação dela. A permissão termina quando nenhuma tentativa permanece ativa ou quando você muda para **Rigoroso** ou **Agressivo**. A suspensão do computador pode atrasar a remoção. O Orla confere o prazo ao retomar o processamento e remove regras pendentes ao reiniciar. Se a remoção falhar, programa outra tentativa para cerca de 30 segundos depois.

O Orla não lê credenciais nem valores dos cookies nesse fluxo. Mantém os números das abas e seus prazos na memória da sessão. Registra localmente se há limpeza pendente e se a barra já conseguiu exibir o aviso de primeira utilização. Remover a regra preserva os dados dos sites. A [documentação do Chromium sobre armazenamento de extensões](https://developer.chrome.com/docs/extensions/reference/api/storage#storage_areas) descreve o ciclo de vida dos dados temporários.

### Janela anônima no Windows

Na primeira abertura desta revisão por perfil, o iniciador confere a integridade dos arquivos e verifica as permissões dos dois componentes integrados. A interface do Orla e o uBlock Origin do pacote podem ler e alterar páginas anônimas compatíveis. A configuração respeita extensões desativadas e permissões negadas explicitamente. Outras extensões conservam as permissões escolhidas pelo usuário.

A preparação usa um processo temporário do Chromium, sem páginas de início e com a rede externa bloqueada para essa etapa. O iniciador solicita a instalação dos componentes ao próprio motor por dois canais locais anônimos, sem abrir uma porta de depuração. O Chromium grava as permissões. A janela de uso normal inicia sem os canais de preparação. Consulte [o Escudo](ESCUDO.md#guias-anônimas) para conferir ou revogar o acesso.

### Controles de execução

- A confirmação de isolamento deve ser feita por processo. O Orla solicita `NetworkServiceSandbox`. Verifique o processo utilitário de rede com `--verify-network` nos testes de abertura e com `node tests/network-sandbox.mjs` na sessão de controle. No Windows, os testes verificam a classificação do serviço e o token [AppContainer](https://learn.microsoft.com/en-us/windows/win32/secauthz/appcontainer-isolation). No Linux, conferem o tipo do serviço e os indicadores [Seccomp](https://docs.kernel.org/userspace-api/seccomp_filter.html) e [NoNewPrivs](https://docs.kernel.org/userspace-api/no_new_privs.html) em `/proc`. O teste `node tests/sandbox.mjs` trata os demais diagnósticos separadamente.
- No Windows, [o código de preparo](../native/src/network.rs) adiciona à capacidade `lpacChromeInstallFiles` uma entrada sem herança em `runtime` e, onde necessário, em 11 arquivos públicos. Três binários recebem leitura e execução. Oito recursos recebem somente leitura. A entrada adicionada não permite gravação. O preparo não altera os dados de perfil, o cofre, as permissões da extensão nem as permissões dos usuários existentes. Essa capacidade do Chromium pode ser compartilhada por outros processos habilitados.
- O preparo compara o SHA-256 dos arquivos que precisam de nova permissão com [a lista fixada no executável](../core/windows-network.json) mantendo os arquivos abertos. Recusa pontos de nova análise nos componentes verificados e arquivos com múltiplos links físicos. Arquivos com a permissão já presente não são recalculados em cada abertura. Esse preparo não é uma auditoria de integridade completa da instalação.
- Em instalação gerenciada, mídia somente leitura ou motor diferente do fixado, o preparo pode falhar. O iniciador ainda solicita o isolamento e permite que o motor decida conforme o ambiente. Verifique o processo após uma atualização ou mudança de pasta. A opção `Orla.exe --preparar-rede` executa apenas o preparo e devolve erro em caso de falha.
- Os scripts da página principal não recebem dados do cofre nem APIs privilegiadas. O conteúdo isolado usa indicadores booleanos para a suspensão. O módulo restringe `storage.local` a contextos confiáveis.
- A CSP de extensão limita scripts, workers e requisições a recursos próprios. WebAssembly é necessário para a função de derivação e para traduzir. A interface não aceita HTML arbitrário, scripts ou folhas de estilo fornecidas por sites.
- A captura exige [invocação explícita pela pessoa](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) e recusa páginas internas, modo privado e divisões. As [restrições nativas de captura](https://developer.chrome.com/docs/extensions/reference/api/tabs) continuam valendo. Não compartilhe PNGs sem conferir conteúdo pessoal.
- O tradutor offline lê a seleção ou blocos elegíveis. Um site pode exibir dados pessoais em texto. O modo online envia o endereço de uma página HTTPS, potencialmente com parâmetros. A caixa de confirmação mostra o destino e o endereço.
- As escolhas criptográficas são implementadas com bibliotecas existentes. As recomendações da [OWASP sobre armazenamento de senhas](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) informam os custos de Argon2id. Isso não representa certificação do aplicativo.
- Avisos de senhas comuns são locais. Não há consulta remota de vazamentos nem envio de prefixos à internet.

## Conexões de fundo e evidências

O NetLog descreve eventos do motor. Ele não mede, por exemplo, o tráfego de um auxiliar nativo disparado pelo usuário. Na nova aba em repouso, o teste de distribuição confere as origens web, os contadores de rede, os destinos TCP e UDP e os nomes presentes no resolvedor. O único nome aceito nesse ensaio é `wpad:80` no Windows, registrado à parte por participar da [descoberta automática de proxy](https://learn.microsoft.com/en-us/windows/win32/winhttp/winhttp-autoproxy-support). Na sessão com a barra e o Muse, o teste também admite a resolução do servidor de demonstração local. O registro de um nome no resolvedor não demonstra que houve uma transmissão pela rede.

A prova adicional por [contadores do Linux](TESTES.md#contadores-do-linux-com-o-iniciador-real) mede também o iniciador em uma rede descartável isolada. Nenhum pacote de usuário é gravado. Os contadores abrangem todos os processos nesse ambiente de teste e exigem uma calibração antes e depois da abertura. Uma sessão sem pacotes nesse ambiente não demonstra ausência universal de telemetria.

No motor compilado, reduzir as verificações em segundo plano exige acompanhar manualmente as atualizações do Chromium e dos componentes. Os patches 0009 a 0014 reduzem as consultas automáticas de componentes, relógio, assistente de busca, modelos, reconhecimento de fala, logotipos, barra do Google e dicionários. A instalação explícita do componente de legendas e a tentativa manual de obter um dicionário podem consultar a rede. O patch 0015 dispensa a sondagem de rota IPv6 para IPs literais de loopback. Outros destinos, inclusive nomes, podem exigir uma verificação de conectividade. Esta avaliação não oferece um serviço que assegure a entrega dessas correções. Veja o [fluxo de consultas](ARQUITETURA.md#consultas-de-fundo-do-motor-próprio).

## Checklist de privacidade para uma versão

- [x] Perfil novo com métricas, sugestões remotas, pré-carregamento e sincronização do fabricante desativados pelo iniciador.
- [x] Origem e versão do Chromium identificadas. Arquivos de motor e ferramentas da rota por arquivo com resumos fixados.
- [x] Motor com sandbox solicitado e isolamento de sites. Os scripts de execução não usam `--no-sandbox`.
- [x] Padrão de bloqueio, mudança de níveis, preservação de GET assinado, exceção de rede e recusa manual testados.
- [x] Em duas edições Linux, o modo estrito de DNS sobre HTTPS recusou um nome quando o servidor de teste falhou, sem reenviar a consulta pelo DNS comum. O perfil padrão usa o modo automático.
- [x] Em servidor local de teste, HTTPS, conteúdo misto, aviso de retorno ao HTTP e erro de certificado com nome incorreto verificados nas duas edições Linux.
- [x] Tradução local sob demanda. Atalhos, ilustração e fontes sem dependência de CDN ao abrir.
- [x] Cofre cifrado confirmado por testes de alteração, chave incorreta, separação de contextos e verificação do armazenamento.
- [x] Cache e armazenamento particionados e mitigação de redirecionamento em servidores locais com origens distintas.
- [x] Medição por processo opcional. A permissão `processes` permite acesso mais amplo que as leituras usadas pelo painel. A desativação solicita revogação e remove as metas ligadas a ela.
- [x] Nova abertura de perfil sintético com limpeza selecionada, preservando favorito e preferências.
- [x] Ausência de carteira, anúncios do produto, programa de recompensas e VPN integrada.
- [ ] Auditoria externa dos patches, do armazenamento e da extensão com privilégios.
- [ ] Auditoria de rede longa em sessão gráfica normal, atualização, ociosidade, encerramento, recuperação, abas privadas e redes com proxy.
- [ ] Cobertura de particionamento de cache, DNS, storage, service workers, redirecionamentos e workers em ambientes reais de múltiplas origens.
- [x] Pacotes de teste assinados com chave descartável, instalação em diretório separado e seleção da versão anterior diante de alteração local.
- [ ] Assinatura e distribuição dos binários por plataforma, canal operacional de segurança, atualização periódica das listas e recuperação após falhas funcionais ou migrações.
- [ ] Exclusão confiável após queda, suspensão do sistema e encerramento forçado. O evento da última janela é de melhor esforço.
- [ ] Testes amplos de acessibilidade, compatibilidade, estabilidade e regressão do motor antes de usar dados de produção.

## Resposta a incidentes

Se a instalação ou o perfil tiver sido alterado sem autorização, feche a avaliação e conserve apenas as evidências necessárias. Não abra um cofre real em uma instalação suspeita. Verifique a origem dos arquivos em outro dispositivo confiável. Se uma credencial real tiver sido exposta, substitua-a diretamente no serviço correspondente e revogue as sessões afetadas. Um arquivo exportado continua existindo até sua remoção deliberada, inclusive nas cópias do provedor da pasta.
