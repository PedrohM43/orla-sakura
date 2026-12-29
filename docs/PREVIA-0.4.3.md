# Orla Sakura 0.4.3

Esta prévia para avaliação concentra as mudanças no uso diário dos perfis, no painel do Windows e na instalação. Use dados de demonstração. A distribuição ainda depende de atualizações manuais e não tem assinatura de confiança pública.

## O que muda para quem navega

**Você escolhe quando sair dos apps.** No Windows, abra a engrenagem da barra e escolha **Sessões do painel → Encerrar sessões do painel**. Salve os rascunhos antes de confirmar. A limpeza fecha os apps de todas as janelas desse perfil e apaga os dados locais do painel. Os ícones ficam no lugar. As abas comuns e os outros perfis mantêm seus dados. Se quiser sair de um app só, use o menu do próprio serviço. [Entenda o que é apagado](PAINEL.md#sessões-e-limites).

**O login do Instagram considera tentativas simultâneas.** O modo Padrão reconhece mais variações do botão de entrada pelo Facebook. Cada aba precisa iniciar o próprio fluxo. Ambas usam o tempo que resta dos cinco minutos da primeira tentativa. A barra mostra um aviso na primeira utilização quando disponível. A regra pode se aplicar a outras abas e ser herdada por janelas anônimas. [Veja o funcionamento e os limites](SEGURANCA.md#instagram-pelo-facebook).

**Abertura após uma atualização.** Quando o iniciador abre a tela inicial e há uma limpeza pendente de um encerramento interrompido, o Orla confere as opções que continuam habilitadas antes de limpar. Se apenas a extensão for recarregada sem confirmação de uma nova sessão, a limpeza fica para uma abertura confirmada.

**Conferência da instalação.** O iniciador compara a interface com a lista de arquivos de cada pacote. Se a instalação estiver incompleta, misturada ou alterada, feche o navegador e repare a instalação ou extraia todo o pacote em outra pasta. Preserve seus perfis.

## Antes de trocar de versão

- Feche o Orla. No portátil, use uma pasta nova. No Windows, confira o registro do painel se mudou de pasta. Consulte o [guia do painel](PAINEL.md).
- O instalado e o portátil compartilham os dados dos perfis do mesmo sistema. No Windows ficam em `%LOCALAPPDATA%\Orla`. No Linux ficam em `~/.config/orla`. Use perfis distintos para comparar versões.
- Confira o nome e o SHA-256 do arquivo com o índice `SHA256SUMS.txt` da mesma versão. No Linux, execute `sha256sum --check --ignore-missing SHA256SUMS.txt` na pasta dos downloads. Confira se o arquivo desejado consta da saída.
- O [guia de compilação](BUILD.md) explica como conferir a revisão das fontes. O [plano de testes](TESTES.md) inclui testes sem conta, atualização, consumo e o componente real do painel.

Os testes com páginas públicas verificam o carregamento inicial. Login, chamadas, notificações, envio de arquivos e reprodução protegida exigem avaliações próprias.
