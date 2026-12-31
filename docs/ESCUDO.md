# Bloqueador de anúncios do Orla

Na **prévia 0.4.3.11**, o Escudo integra o [uBlock Origin completo 1.78.2](../extensions/ublock/README.md). Abra o ícone de escudo na barra lateral para consultar os bloqueios e controlar o site. O Orla mantém um filtro adicional para o player do YouTube. O pacote inclui os dois componentes.

## Guias anônimas

No Windows, a partir desta revisão do Orla 0.9.1, o **Orla.exe** prepara automaticamente a interface e o uBlock Origin do pacote para as janelas anônimas. Ambos podem ler e alterar as páginas em que atuam. Abra com **Ctrl+Shift+N**. A preparação respeita recusas anteriores e mantém as escolhas para outras extensões.

Caso queira rever uma permissão desativada ou use outro motor, siga estas etapas.

1. Em uma janela comum, abra **Bloqueador de anúncios → Configurar guias anônimas**.
2. Nas telas de **uBlock Origin · Orla** e **Orla**, ative **Permitir em modo anônimo** para cada componente que você deseja usar. Os dois precisam dessa permissão para a integração completa. Durante o uso, as extensões podem ler e modificar páginas compatíveis.
3. Feche as janelas do Orla e reabra pelo atalho. Confira **Permitido em guias anônimas** no Escudo e use **Ctrl+Shift+N**.

O contador privado mostra **Sessão anônima**. Os filtros editados no painel avançado do uBlock durante a sessão privada e os totais privados são descartados quando a última janela anônima se fecha. O navegador mantém os favoritos, os arquivos baixados e as alterações que você salva nas preferências do Orla, inclusive exceções e filtros locais.

## Painel do uBlock

- **Painel completo** abre as opções avançadas do uBlock, como regras dinâmicas, sites confiáveis e atalhos.
- **Listas** permite selecionar e atualizar as fontes. O uBlock traz listas no pacote e atualiza as assinaturas pela rede conforme a configuração do próprio componente.
- **Meus filtros** abre o editor completo. As regras em **Filtros locais do Orla** continuam disponíveis separadamente.
- **Registro** abre o inspetor de requisições do uBlock. Ele pode mostrar endereços de páginas visitadas. Revise o conteúdo antes de compartilhar uma captura.

As telas avançadas só abrem por escolha do usuário. A proteção funciona com o painel fechado. Enquanto o componente inicia, se for desativado ou se o motor não aceitar Manifest V2, o Orla dispõe das listas locais de reserva.

## Controles

- **Pausar em um site.** Abra o escudo, confira o domínio e pressione o botão de energia. A exceção vale para esse domínio e seus subdomínios. Clique na seta circular para recarregar quando puder interromper a página. Para retomar, use o mesmo botão.
- **Bloquear elemento.** Escolha a ferramenta no escudo ou no menu do botão direito. Clique no bloco, confira o contorno e confirme **Bloquear**. A seta move a caixa de confirmação para o alto ou para baixo. **Trocar** permite selecionar outro alvo. **Esc** cancela a operação.
- **Desfazer.** Abra **Ocultos neste site**, remova o filtro pelo × e recarregue. Uma regra herdada de um domínio superior também pode ser removida em **Filtros locais do Orla**. Se uma página mudar de estrutura, talvez seja preciso refazer a seleção.
- Com as listas de reserva, **Ocultar espaços de anúncios** controla a limpeza visual. No modo completo, ajuste a filtragem cosmética no painel do uBlock.
- **Filtrar anúncios no player do YouTube** controla apenas a camada adicional do Orla. As regras do próprio uBlock continuam ativas. Recarregue a aba quando mudar a opção.
- Na reserva, **Listas de filtros** mostra versões locais, datas e tamanhos. As fontes adicionais podem ser desligadas uma a uma. Novas revisões chegam com a atualização do Orla.
- **Bloqueador geral** sincroniza o bloqueio de publicidade com o uBlock, as regras pessoais e o filtro do player. Os domínios bloqueados manualmente, a lista de ameaças e o nível de proteção têm controles próprios. Confira também **Privacidade → Sites sem filtro de rede**.

O botão de recarregar é explícito para preservar formulários e vídeos enquanto você decide. A rede já usa a nova preferência nos pedidos seguintes assim que o Chromium aplica a mudança. Recarregar refaz a página e os estilos.

## Player do YouTube

O Orla filtra as instruções separadas de publicidade antes de o player usá-las. Isso vale para os formatos reconhecidos na abertura direta e na troca de vídeo pela busca. O filtro não clica em anúncios, não acelera o vídeo e não mexe no volume. A contagem de pedidos de rede pode ficar em zero mesmo quando o filtro do player funcionou.

O recurso atua em páginas principais de `www.youtube.com`, `m.youtube.com` e `youtube.com` com HTTPS. Vídeos incorporados em outros sites, trechos patrocinados gravados pelo criador, novos formatos e anúncios que já fazem parte da transmissão podem continuar aparecendo. A pausa por domínio e o bloqueador geral também controlam o filtro. Recarregue as abas já abertas para que a mudança se aplique ao player.

## Filtros pessoais

Os exemplos a seguir são do editor de **Filtros locais do Orla**. Digite uma regra por linha.

| Exemplo | Efeito |
| --- | --- |
| `||publicidade.exemplo.test^` | Bloqueia recursos desse domínio e de seus subdomínios. |
| `||cdn.exemplo.test/promos/*$script,3p` | Bloqueia scripts de terceiros nesse caminho. |
| `@@||cdn.exemplo.test/promos/editor.js$script,domain=jornal.test` | Permite o script quando o pedido parte do jornal. |
| `jornal.test##.cartao-patrocinado` | Oculta os cartões com essa classe nesse site. |
| `jornal.test#@#.cartao-patrocinado` | Cancela a ocultação pelo seletor correspondente. |

O editor aceita até 300 filtros distintos em 49.152 caracteres. Linhas iniciadas por `!` são comentários. Uma regra inválida indica sua linha e impede o salvamento do conjunto. O editor aceita um subconjunto de sintaxe estática. Não executa JavaScript, expressões regulares ou declarações de estilo fornecidas pelo usuário.

## Privacidade e limites

**Nesta página** e **Neste perfil** somam os bloqueios informados pelo uBlock e pelo Orla. Um anúncio pode gerar vários pedidos. A categoria do uBlock é apresentada em separado. O Escudo recebe contagens, sem copiar o registro das requisições do uBlock. Os elementos apenas ocultados e os dados filtrados pelo player ficam fora da contagem.

A proteção se aplica às abas HTTP e HTTPS compatíveis. Páginas internas, a loja do Chrome e os apps em WebView2 ficam fora da cobertura das extensões. O uBlock completo executa seus próprios filtros e scriptlets. As listas de reserva do Orla usam regras declarativas e seletores locais. Se um login, pagamento ou player parar de funcionar, tente pausar naquele site e recarregue.

## Fontes e verificação

O [inventário das listas de reserva](../shields/lists/README.md) identifica EasyList, EasyPrivacy, EasyList Português, uAssets, AdGuard para espanhol e português e a lista de Peter Lowe. O [compilador](../shields/compiler.rs) agrupa domínios e descarta opções incompatíveis. As regras de rede de reserva usam [declarativeNetRequest](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest). Os [seletores locais](../shields/visual.ts) consideram as exceções da página e de cada quadro.

Na prévia de 29/12/2026, as seis fontes ativas produzem **19.595 regras de rede**, incluindo **3.662 exceções**, e **39.465 entradas de ocultação** entre regras gerais e específicas por domínio. As contagens incluem grupos e possíveis coincidências entre listas. Não representam um total de anúncios removidos. A lista de ameaças é contabilizada separadamente.

O [teste comparativo](../tests/shield-compare.py) usa apenas os dados estáticos de bloqueio e permissão do [uBlock Origin Lite 2026.1228.1533 para Chromium](https://github.com/uBlockOrigin/uBOL-home/releases/tag/2026.1228.1533). Ele usa os seis conjuntos padrão e o regional para espanhol e português. Os casos são pedidos simulados de script de terceiros para domínios selecionados nas próprias regras de referência. Cada grupo contribui com até 500 casos distribuídos uniformemente por ordem alfabética. A amostra contém 2.089 domínios distintos.

| Grupo de origem | Casos | Orla 0.4.3.8 | Orla 0.4.3.9 | Regras de referência |
| --- | ---: | ---: | ---: | ---: |
| EasyList | 500 | 492 | 500 | 500 |
| EasyPrivacy | 500 | 500 | 500 | 500 |
| Peter Lowe | 500 | 286 | 500 | 500 |
| uBlock filters | 500 | 126 | 500 | 500 |
| Filtro regional | 92 | 33 | 92 | 92 |
| **Pedidos bloqueados** | **2.092** | **1.437** | **2.092** | **2.092** |
| Controles de navegação bloqueados | 50 | 0 | 0 | 0 |
| Recursos comuns bloqueados | 12 | 0 | 0 | 0 |

A comparação mede a cobertura desses domínios em perfis de teste. A seleção favorece listas compartilhadas. O roteiro não instala o produto de referência, não executa o código dele e não mede a experiência em páginas reais, os recursos avançados do uBlock Origin ou publicidade durante a reprodução. Veja [como repetir a verificação](TESTES.md#bloqueador-de-anúncios).
