# Contribuir com o Orla

[Trailer e capítulos](VIDEO.md) · [Guia rápido](GUIA.md) · [Arquitetura](../docs/ARQUITETURA.md) · [Testes](../docs/TESTES.md) · [Segurança](SECURITY.md)

## Relatar um problema ou sugerir uma melhoria

Abra uma [issue](https://github.com/PedrohM43/orla-sakura/issues/new/choose) e escolha o formulário adequado. Inclua o sistema, a edição, o perfil e o menor conjunto de passos que reproduz o comportamento. Use um perfil descartável e páginas de demonstração. Oculte nomes, mensagens, endereços pessoais e identificadores das capturas.

Se o caso envolver exposição de informações ou uma falha de segurança, siga a [orientação de comunicação privada](SECURITY.md).

## Preparar o ambiente

Use Node.js 24.12 ou mais recente, npm, Rust compatível com a edição 2024, Python 3.11 ou mais recente e as ferramentas nativas da plataforma. As [instruções de compilação](../docs/BUILD.md) detalham os requisitos para cada motor.

```sh
git clone https://github.com/PedrohM43/orla-sakura.git
cd orla-sakura
git switch -c melhoria/atalhos
npm ci --no-fund --no-audit
npm run check
npm test
cargo test --locked --release
```

O nome da branch acima é um exemplo. Para enviar uma mudança sem acesso de escrita, crie um fork e adicione-o como destino do envio. Substitua `SEU-USUARIO` pelo seu nome no GitHub.

```sh
git remote add meu-fork https://github.com/SEU-USUARIO/orla-sakura.git
git push -u meu-fork HEAD
```

Abra um pull request da sua branch para a `main` de `PedrohM43/orla-sakura`.

## Encontrar o módulo e o teste

| Mudança | Implementação | Verificação sugerida |
| --- | --- | --- |
| Nova aba e personalização | [Interface](../ui/app.tsx) | `node tests/customize.mjs` |
| Adicionar aplicativos | [Barra](../ui/dock.tsx) · [Abertura](../core/apps.ts) | `node tests/dock.mjs` |
| Texto selecionado no Muse | [Coleta de texto](../core/muse.ts) · [Painel](../ui/muse.tsx) | `node tests/muse.mjs` |
| Regras e exceções | [Compilador](../shields/compiler.rs) · [Políticas](../shields/policy.ts) | `node tests/exceptions.mjs` |
| Dados entre perfis | [Iniciador](../native/src/main.rs) · [Cofre](../sync/vault.ts) | `node tests/isolation.mjs` |
| Motor do navegador | [Patches](../patches/) · [Revisão do Chromium](../core/revision.json) | [Bateria nativa](../docs/TESTES.md#testes-do-próprio-chromium) |

Os exemplos de navegador precisam de uma edição compatível. Compile-a pelo roteiro do sistema antes de executar `npm run smoke` ou `npm run integration`. Uma mudança no motor precisa de validação com a edição compilada a partir das fontes.

## Propor uma alteração

- Explique que problema a pessoa encontra, como reproduzi-lo e o que muda.
- Registre os comandos que executou e os sistemas que conseguiu verificar. Para a interface, inclua capturas com dados fictícios e confira a navegação pelo teclado.
- Se a mudança altera permissões, rede, persistência ou dados enviados ao Muse, descreva o novo comportamento e atualize a documentação.
- Confira `git status --short` e `git diff --cached`. Mantenha chaves, perfis, logs brutos, caches e pacotes fora do Git.

## Documentação e pacotes

A página de apresentação e este guia ficam em `.github/`. O [manual na raiz](../README.md) acompanha a distribuição. O índice de código em [ARVORE.md](../docs/ARVORE.md) representa o pacote de fontes. Gere-o com `python scripts/distribute.py --tree` após alterar a estrutura das fontes.

Os pacotes e as evidências da versão ficam em [Releases](https://github.com/PedrohM43/orla-sakura/releases). A verificação da versão 0.4.2 usa `Orla-fontes.zip` e `SHA256SUMS.txt`, ambos enviados com o pré-lançamento.
