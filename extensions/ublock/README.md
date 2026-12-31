# uBlock Origin · Orla

O Orla carrega uma adaptação do **uBlock Origin 1.78.2** de Raymond Hill e colaboradores como um componente separado. O projeto original está em [gorhill/uBlock](https://github.com/gorhill/uBlock). A versão para Chromium desta pasta usa Manifest V2. O Orla tem identidade e suporte próprios. Esta adaptação não é publicada nem mantida pelos autores do uBlock Origin.

## Origem e licença

- [Distribuição oficial para Chromium](https://github.com/gorhill/uBlock/releases/tag/1.78.2), arquivo `uBlock0_1.78.2.chromium.zip`. SHA-256 `2473a5c2dea1258df5e509a0ae952d605c970ceaa22170e9e6e3e01fd97a8863`.
- [Código-fonte da revisão 6e0acf8](https://github.com/gorhill/uBlock/tree/6e0acf8de00de87d8982f14ae58a4fdcab258b19), arquivo `uBlock-1.78.2-source.zip`. SHA-256 da cópia local `cf33adf4c5a39eeca1706388498a70bfd4e81718409e1edad53a260d8b073585`.
- [GPL versão 3 ou posterior](LICENSE.txt) para o uBlock Origin e a adaptação. Os arquivos de terceiros, dados e listas conservam seus avisos e licenças. Os dois arquivos originais foram preservados sem alterações.

## Alterações do Orla de 29 a 31 de dezembro de 2026

1. Em `manifest.json`, o componente recebe nome e chave pública próprios e aceita mensagens externas apenas do identificador do Orla. Permissões, opções avançadas, painel, seletor, registro, código de filtragem e listas vêm do pacote para Chromium.
2. Em `background.html`, um módulo adicional carrega `bridge.js` como `js/orla-bridge.js`. Ele sincroniza o botão de energia e as exceções do Orla em memória. O componente informa a versão, o estado e os contadores. Só aceita comandos predefinidos para abrir telas internas.
3. Em `js/vapi-background.js`, o adaptador `private-storage.js` sobrepõe as preferências herdadas com edições temporárias para a sessão anônima. `js/cachestorage.js` usa o mesmo armazenamento isolado para o cache local nessa sessão.
4. Em `js/start.js`, a primeira instalação segue direto para a carga dos filtros. No Chromium do Orla, a recarga automática da extensão nessa etapa mudava o tipo de instalação e desativava o componente. A leitura normal das configurações administradas continua ativa. Se essas configurações chegarem depois da primeira inicialização, reabra o Orla pelo atalho para aplicá-las.
5. A identidade registrada em `identity.json` é da integração do Orla. O ID que a loja do Chrome usa para o produto original é diferente.
6. A página interna `prepare-private.html` e seu módulo `prepare-private.js` participam da configuração inicial do Orla no Windows. A página solicita uma recarga do próprio componente após a concessão de acesso anônimo pelo Chromium. Os sites não têm acesso a esses arquivos. A configuração pode ser revista nas permissões da extensão.

## Reconstrução

Na raiz dos fontes do Orla, ou em `licenses/ublock` no pacote, use Python 3.9 ou posterior. As entradas estão incluídas e esta etapa funciona sem rede.

```shell
python scripts/prepare-ublock.py dist/ublock
python scripts/prepare-ublock.py dist/ublock --check
```

O script confere os dois arquivos de origem e a identidade dos componentes, extrai os arquivos da distribuição e aplica as alterações descritas acima. O iniciador carrega a interface do Orla e o uBlock em diretórios distintos. Cada um tem seu próprio acesso opcional ao modo anônimo. O uBlock mantém seu atualizador de listas. A revisão do código do componente é fixada no pacote do Orla.
