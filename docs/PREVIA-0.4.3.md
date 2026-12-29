# Orla Sakura 0.4.3

## Estado da verificação

**Distribuição suspensa em 29 de dezembro de 2026.** O Microsoft Defender sinalizou o arquivo `Orla.exe` do Windows como `Trojan:Win32/Bearfoos.A!ml` durante os testes da revisão `68b432e`. Não instale, execute ou restaure as cópias sinalizadas. Mantenha a proteção ativa. Os pacotes 0.4.3 não foram publicados.

**Hipótese em análise pelo projeto — possível falso positivo.** Na consulta local de 29 de dezembro às 05h18 UTC, o Defender mantinha a classificação original, com três ocorrências tratadas e a ameaça inativa. Ainda não há confirmação de falso positivo nem evidência de que a falta de assinatura pública tenha causado o alerta.

O registro de compilação e a reconstrução anterior ao alerta indicam o SHA-256 `1c797f473996be2633da14a3118a27dc63d5031f734423955cd27039b91ffd3a` para o iniciador dessa revisão. A correspondência mostra que a compilação pôde ser reproduzida naquele ambiente. Ela não resolve a classificação do antivírus. O iniciador publicado na 0.4.2 tem outro hash.

Na comparação com a 0.4.2, oito dos onze arquivos locais listados pelo compilador permaneceram iguais. Revimos os três restantes sem executar o iniciador. No Windows, [o novo módulo](../native/src/integrity.rs) verifica os arquivos da interface, [a inicialização](../native/src/main.rs) chama essa conferência antes de preparar o perfil e [o código dos perfis adicionais](../native/src/profile_extension.rs) passa a exigir o inventário do pacote. Essa revisão das fontes não explica a detecção. A procedência das ferramentas e o ambiente de compilação ainda precisam de avaliação independente.

Antes de retomar a distribuição, é preciso esclarecer a detecção e repetir com proteção ativa a verificação do pacote, os testes de instalação, reparo e remoção e a integração completa no Windows. As duas edições Linux passaram nos 21 cenários de integração de cada edição. A publicação delas também está suspensa.

## O que muda para quem navega

**Você escolhe quando sair dos apps.** No Windows, abra a engrenagem da barra e escolha **Sessões do painel → Encerrar sessões do painel**. Salve os rascunhos antes de confirmar. A limpeza fecha os apps de todas as janelas desse perfil e apaga os dados locais do painel. Os ícones ficam no lugar. As abas comuns e os outros perfis mantêm seus dados. Se quiser sair de um app só, use o menu do próprio serviço. [Entenda o que é apagado](PAINEL.md#sessões-e-limites).

**O login do Instagram considera tentativas simultâneas.** O modo Padrão reconhece mais variações do botão de entrada pelo Facebook. Cada aba precisa iniciar o próprio fluxo. Ambas usam o tempo que resta dos cinco minutos da primeira tentativa. A barra mostra um aviso na primeira utilização quando disponível. A regra pode se aplicar a outras abas e ser herdada por janelas anônimas. [Veja o funcionamento e os limites](SEGURANCA.md#instagram-pelo-facebook).

**Abertura após uma atualização.** Quando o iniciador abre a tela inicial e há uma limpeza pendente de um encerramento interrompido, o Orla confere as opções que continuam habilitadas antes de limpar. Se apenas a extensão for recarregada sem confirmação de uma nova sessão, a limpeza fica para uma abertura confirmada.

**Conferência da instalação.** O iniciador compara a interface com a lista de arquivos de cada pacote. Se a instalação estiver incompleta, misturada ou alterada, feche o navegador e repare a instalação ou extraia todo o pacote em outra pasta. Preserve seus perfis.

## Para uma futura atualização liberada

- Feche o Orla. No portátil, use uma pasta nova. No Windows, confira o registro do painel se mudou de pasta. Consulte o [guia do painel](PAINEL.md).
- O instalado e o portátil compartilham os dados dos perfis do mesmo sistema. No Windows ficam em `%LOCALAPPDATA%\Orla`. No Linux ficam em `~/.config/orla`. Use perfis distintos para comparar versões.
- Confira o nome e o SHA-256 do arquivo com o índice `SHA256SUMS.txt` da mesma versão. No Linux, execute `sha256sum --check --ignore-missing SHA256SUMS.txt` na pasta dos downloads. Confira se o arquivo desejado consta da saída.
- O [guia de compilação](BUILD.md) explica como conferir a revisão das fontes. O [plano de testes](TESTES.md) inclui testes sem conta, atualização, consumo e o componente real do painel.

Os testes com páginas públicas verificam o carregamento inicial. Login, chamadas, notificações, envio de arquivos e reprodução protegida exigem avaliações próprias.
