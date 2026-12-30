# Avisos de terceiros

## uBlock Origin

O Escudo incorpora uma adaptação separada do [uBlock Origin 1.78.2](https://github.com/gorhill/uBlock/releases/tag/1.78.2), de Raymond Hill e colaboradores, sob a GNU GPL versão 3 ou posterior. O componente tem identidade própria e inclui modificações do Orla de 29 e 30 de dezembro de 2026. O código correspondente, a distribuição de origem, os avisos, o adaptador e a licença estão em `extensions/ublock` na árvore de desenvolvimento. Nos pacotes produzidos com esta integração, consulte `licenses/ublock/extensions/ublock` e o script de preparação em `licenses/ublock/scripts`. Os mantenedores do uBlock Origin não são responsáveis por esta distribuição.

## Orla

O identificador **Orla** designa esta integração experimental. Não existe vínculo de patrocínio com Chromium, Google, Mozilla, Brave, Microsoft ou os sites apresentados como atalhos. Os nomes dos serviços indicam destinos que o usuário pode substituir ou remover. Não há carteira, recompensas, VPN ou venda de espaços de anúncios no projeto.

Na árvore de desenvolvimento, os avisos ficam em `docs/licenses`. Na edição empacotada, ficam em `licenses`. Conserve esses arquivos e os avisos do motor ao redistribuir. O código e os dados de terceiros mantêm suas próprias licenças.

## Motores

- [Chromium](https://chromium.googlesource.com/chromium/src/+/320e043c27115e490236803d38a3bac84239eff5/) inclui software dos Chromium Authors e numerosos projetos independentes. Veja `Chromium.txt` e os créditos do motor que está sendo usado em `chrome://credits/`.
- A edição de avaliação para Windows usa [ungoogled-chromium para Windows 159.0.8154.112-1.1](https://github.com/ungoogled-software/ungoogled-chromium-windows/releases/tag/159.0.8154.112-1.1). A versão, o arquivo de origem e seu resumo criptográfico estão em `core/windows.json`. As modificações do Orla nesse pacote ficam fora do executável do Chromium.
- A edição portátil Linux inclui o [binário x86-64 listado pelo projeto ungoogled-chromium](https://ungoogled-software.github.io/ungoogled-chromium-binaries/releases/linux_portable/64bit/159.0.8154.112-1). Sua origem e SHA-256 estão em `core/linux.json`.
- A edição `Orla-Debian` utiliza a instalação da distribuição. Consulte também `/usr/share/doc/chromium/copyright`. O navegador do sistema é mantido pelo gerenciador de pacotes local.

## Regras e bases

- O [inventário dos filtros](shields/lists/README.md) contém fontes, revisões, licenças e alterações. Na distribuição consulte `licenses/EasyList.md`. A prévia inclui [EasyList Português](https://github.com/easylist/easylistportuguese) sob CC BY-SA 3.0, dados independentes de [uAssets](https://github.com/uBlockOrigin/uAssets) e do [AdGuard](https://github.com/AdguardTeam/AdguardFilters) sob GPL-3.0 e a lista de servidores de [Peter Lowe](https://pgl.yoyo.org/adservers/). Conserve os créditos, os originais em GZIP, os conversores e os textos `uAssets-GPL-3.0.txt` e `AdGuard-GPL-3.0.txt`. Os nomes identificam as fontes, sem afiliação ao Orla.

- O módulo de vídeo utiliza [Mediabunny 1.66.8](https://www.npmjs.com/package/mediabunny/v/1.66.8), de Vanilagy, sob a Mozilla Public License 2.0. A biblioteca vem no próprio Orla. O [pacote com o código-fonte](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.8.tgz) inclui os arquivos originais em `src`. Veja `MPL-2.0.txt`.
- A fila de vídeo inclui [GoogleVideo 5.2.0](https://github.com/LuanRT/googlevideo), de LuanRT, sob a licença MIT, e [Protobuf-ES 2.17.0](https://github.com/bufbuild/protobuf-es/tree/01a8c3b7c95d17758c641b2b9e8ee2f14a3ee9d7), sob Apache 2.0 e BSD de três cláusulas. Os avisos ficam em `web.txt` e `Apache-2.0.txt`.

- **The EasyList authors**. [EasyList](https://easylist.to/easylist/easylist.txt) e [EasyPrivacy](https://easylist.to/easylist/easyprivacy.txt). Distribuição e adaptações locais sob [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) de acordo com os [termos das listas](https://easylist.to/pages/licence.html). O Orla converte filtros, descarta sintaxe não suportada, remove duplicatas, agrupa domínios e gera CSS restrito. Veja `EasyList.md` e os arquivos originais em `shields/lists`.
- **HaGeZi**. A [Threat Intelligence Feeds Mini](https://github.com/hagezi/dns-blocklists/blob/main/adblock/tif.mini.txt) e os dados derivados de `threat.json` são distribuídos como dados independentes sob GPL-3.0. A edição de 26 de dezembro de 2026 é transformada em blocos de domínios e aplicada a tipos específicos de recurso. A cópia original comprimida acompanha a distribuição em `licenses/threat.txt.gz`. O conversor está em `shields/compiler.rs` ou `licenses/compiler.rs`. Conserve o aviso `TIF-GPL-3.0.txt`. [Projeto e política de correção](https://github.com/hagezi/dns-blocklists).
- A análise local de senhas comuns utiliza o conjunto `passwords-common` da versão 4.2.0 de [zxcvbn-ts](https://github.com/zxcvbn-ts/zxcvbn). O empacotador grava somente os prefixos ordenados dos resumos das entradas. Os créditos e a procedência declarada dos dados acompanham `zxcvbn-NOTICE.md` e `zxcvbn-THIRD_PARTY_LICENSES.md`. Nenhuma credencial do perfil compõe o índice.

## Tradução

O worker e o módulo WebAssembly sem alterações são da distribuição [@browsermt/bergamot-translator 0.4.9](https://www.npmjs.com/package/@browsermt/bergamot-translator/v/0.4.9). O [código do Bergamot Translator](https://github.com/browsermt/bergamot-translator) tem licença MPL 2.0. O modelo de tradução EN → PT vem do [projeto Mozilla Translations](https://github.com/mozilla/translations) e do seu [registro público de modelos](https://storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data/db/models.json). Os três componentes originais estão empacotados, com os endereços e somas do material de origem em `en-pt.json`. Aplica-se a [Mozilla Public License 2.0](https://www.mozilla.org/en-US/MPL/2.0/) em `MPL-2.0.txt`.

## Interface e bibliotecas nativas

Inter e Manrope são redistribuídas com as licenças SIL Open Font License respectivas. A distribuição inclui React, React DOM, Scheduler, Lucide, Mozilla Readability e hash-wasm. Consulte `web.txt`. As licenças das dependências Rust, incluindo as bibliotecas de verificação de assinaturas e compressão, estão em `rust.txt`. Os arquivos de travamento identificam as versões efetivamente utilizadas. A imagem da enseada e o ícone local são gerados a partir dos arquivos de arte deste projeto. As ilustrações originais de Sakura e Luar foram criadas com geração de imagens para o Orla. Os nomes e símbolos dos serviços identificam os destinos dos atalhos e pertencem aos respectivos titulares. Não há vínculo de patrocínio ou integração oficial com esses serviços.
