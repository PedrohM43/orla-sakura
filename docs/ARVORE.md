# Árvore de distribuição do código-fonte

Os arquivos abaixo formam a entrega de código do Orla. A árvore do Chromium é obtida da revisão indicada em [core/revision.json](../core/revision.json). As instruções em [BUILD.md](BUILD.md) permitem aplicar a série e gerar a pasta executável.

```text
Orla/
├── .github/
│   ├── media/
│   │   ├── 04311/
│   │   │   ├── clima.webp
│   │   │   ├── divisao.webp
│   │   │   ├── downloads.webp
│   │   │   ├── escudo.webp
│   │   │   ├── extensoes.webp
│   │   │   ├── flutuante.webp
│   │   │   ├── muse.webp
│   │   │   ├── orla.webp
│   │   │   ├── player.webp
│   │   │   └── tempo.webp
│   │   ├── 090/
│   │   │   ├── espacos-editar-cinema.png
│   │   │   ├── espacos-estudos.png
│   │   │   └── espacos-gaming.png
│   │   ├── 041-aplicativos.png
│   │   ├── 041-barra.png
│   │   ├── 041-divisao.png
│   │   ├── 041-flutuante.png
│   │   ├── 041-instalador.png
│   │   ├── 041-luar.png
│   │   ├── 041-muse.png
│   │   ├── 041-opcoes.png
│   │   ├── 041-troca.png
│   │   └── muse-direto.png
│   ├── CONTRIBUTING.md
│   ├── GUIA.md
│   ├── README.md
│   ├── SECURITY.md
│   └── VIDEO.md
├── assets/
│   ├── bruma.png
│   ├── chuva-noturna.png
│   ├── garoa.png
│   ├── luar.png
│   ├── lume.png
│   ├── mark.svg
│   ├── orla.ico
│   ├── sakura-frame.json
│   ├── sakura.png
│   └── solar.png
├── core/
│   ├── apps.ts
│   ├── args.gn
│   ├── atmosphere.ts
│   ├── capture.ts
│   ├── companion-layout.ts
│   ├── companion.ts
│   ├── content.ts
│   ├── context.ts
│   ├── customize.ts
│   ├── flags.json
│   ├── focus-audio.ts
│   ├── focus-bar.ts
│   ├── focus.ts
│   ├── frame.ts
│   ├── gestures.ts
│   ├── instagram-login.ts
│   ├── linux.json
│   ├── local-state.json
│   ├── muse-channel.ts
│   ├── muse.ts
│   ├── native-pane.ts
│   ├── pane-api.ts
│   ├── pane-layout.ts
│   ├── panes.ts
│   ├── permissions.ts
│   ├── player-api.ts
│   ├── player-chapters.ts
│   ├── player-dom.ts
│   ├── player-host.ts
│   ├── player-source.ts
│   ├── player-view.ts
│   ├── preferences.json
│   ├── processes.ts
│   ├── rail-drag.ts
│   ├── rail-plan.ts
│   ├── reader.ts
│   ├── resource-control.ts
│   ├── revision.json
│   ├── scene-bar.ts
│   ├── scene-presets.ts
│   ├── scene-service.ts
│   ├── session.ts
│   ├── settings.ts
│   ├── side-panel.ts
│   ├── site-insets.ts
│   ├── site-rail.ts
│   ├── space-return.ts
│   ├── space-sites.ts
│   ├── space-tabs.ts
│   ├── spaces.ts
│   ├── sparse.txt
│   ├── split.ts
│   ├── toolchain.sha256
│   ├── translate.ts
│   ├── video-background.ts
│   ├── video-dash.ts
│   ├── video-downloads.ts
│   ├── video-feed.ts
│   ├── video-file.ts
│   ├── video-hls.ts
│   ├── video-job-api.ts
│   ├── video-mux.ts
│   ├── video-parts.ts
│   ├── video-provider.ts
│   ├── video-queue.ts
│   ├── video-save.ts
│   ├── video-site.ts
│   ├── video-transport.ts
│   ├── weather.ts
│   ├── web-store.ts
│   ├── window-menu.ts
│   ├── windows-network.json
│   ├── windows-profiles.json
│   ├── windows.json
│   └── worker.ts
├── docs/
│   ├── licenses/
│   │   ├── AdGuard-GPL-3.0.txt
│   │   ├── Apache-2.0.txt
│   │   ├── Chromium.txt
│   │   ├── EasyList.md
│   │   ├── MPL-2.0.txt
│   │   ├── TIF-GPL-3.0.txt
│   │   ├── rust.txt
│   │   ├── uAssets-GPL-3.0.txt
│   │   ├── web.txt
│   │   ├── zxcvbn-NOTICE.md
│   │   └── zxcvbn-THIRD_PARTY_LICENSES.md
│   ├── ARQUITETURA.md
│   ├── ARVORE.md
│   ├── BUILD.md
│   ├── CENAS.md
│   ├── COMECE-AQUI.html
│   ├── ESCUDO.md
│   ├── ESPACOS.md
│   ├── FOCO.md
│   ├── INTERFACE.md
│   ├── MUSE.md
│   ├── PAINEL.md
│   ├── PLAYER.md
│   ├── PREVIA-0.4.3.md
│   ├── RECURSOS.md
│   ├── RESULTADOS.md
│   ├── SEGURANCA.md
│   └── TESTES.md
├── extensions/
│   ├── model/
│   │   ├── en-pt.json
│   │   ├── lexicalShortlist.gz
│   │   ├── model.gz
│   │   └── vocab.gz
│   ├── ublock/
│   │   ├── LICENSE.txt
│   │   ├── README.md
│   │   ├── bridge.js
│   │   ├── identity.json
│   │   ├── private-storage.js
│   │   ├── uBlock-1.78.2-source.zip
│   │   └── uBlock0_1.78.2.chromium.zip
│   ├── identity.json
│   └── manifest.json
├── native/
│   ├── muse/
│   │   ├── main.rs
│   │   ├── model.rs
│   │   ├── prompt.rs
│   │   ├── register.ps1
│   │   └── register.rs
│   ├── panel/
│   │   ├── BrowserChild.cs
│   │   ├── LocalAssistant.cs
│   │   ├── Orla.Painel.csproj
│   │   ├── PanelData.cs
│   │   ├── PanelHost.cs
│   │   ├── PopupClip.cs
│   │   ├── Program.cs
│   │   ├── TileMeter.cs
│   │   ├── WindowMenu.cs
│   │   ├── org.orla.painel.json
│   │   └── packages.lock.json
│   ├── setup/
│   │   ├── ASSINATURA.md
│   │   ├── Orla.iss
│   │   └── README.md
│   └── src/
│       ├── integrity.rs
│       ├── main.rs
│       ├── network.rs
│       ├── profile_extension.rs
│       └── startup.rs
├── patches/
│   ├── 0001-brand-tabs.patch
│   ├── 0002-partition.patch
│   ├── 0003-metrics.patch
│   ├── 0004-blink.patch
│   ├── 0005-cname.patch
│   ├── 0006-orla-url.patch
│   ├── 0007-native-dock.patch
│   ├── 0008-canvas.patch
│   ├── 0009-background-network.patch
│   ├── 0010-model-manifest.patch
│   ├── 0011-speech-download.patch
│   ├── 0012-search-logo.patch
│   ├── 0013-newtab-bar.patch
│   ├── 0014-spellcheck-download.patch
│   ├── 0015-loopback-route.patch
│   ├── 0016-presentation-batches.patch
│   ├── 0017-worker-idle.patch
│   └── 0018-detached-font-settings.patch
├── scripts/
│   ├── build-linux.sh
│   ├── build-macos.sh
│   ├── build.mjs
│   ├── build.ps1
│   ├── build.sh
│   ├── bundle.mjs
│   ├── chromium.py
│   ├── components.py
│   ├── distribute.py
│   ├── licenses.py
│   ├── linux-archive.sh
│   ├── models.py
│   ├── orla_signing.py
│   ├── package.mjs
│   ├── prepare-ublock.py
│   ├── rail-icons.mjs
│   ├── release.py
│   ├── report.css
│   ├── report.py
│   ├── revision.mjs
│   ├── scene.mjs
│   ├── start.mjs
│   ├── windows-dev-cert.ps1
│   ├── windows-icon.py
│   └── windows-setup.py
├── shields/
│   ├── lists/
│   │   ├── README.md
│   │   ├── ads.txt.gz
│   │   ├── community.txt.gz
│   │   ├── portuguese.txt.gz
│   │   ├── privacy.txt.gz
│   │   ├── regional.txt.gz
│   │   ├── servers.txt.gz
│   │   └── threat.txt.gz
│   ├── compiler.rs
│   ├── cosmetic.rs
│   ├── engine.ts
│   ├── fingerprint.ts
│   ├── orla_alias.h
│   ├── params.ts
│   ├── personal.ts
│   ├── picker.ts
│   ├── policy.ts
│   ├── stats.ts
│   ├── strict.ts
│   ├── ublock.ts
│   ├── visual.ts
│   ├── youtube-data.ts
│   ├── youtube-player.ts
│   └── youtube-stream.ts
├── sync/
│   ├── archive.ts
│   ├── check.ts
│   ├── crypto.ts
│   ├── folder.ts
│   └── vault.ts
├── tests/
│   ├── panel/
│   │   ├── Orla.Check.csproj
│   │   └── Program.cs
│   ├── active-audit.py
│   ├── alias.cc
│   ├── app-sites.mjs
│   ├── app-windows.mjs
│   ├── appearance.mjs
│   ├── apps.mjs
│   ├── apps.test.ts
│   ├── article.mjs
│   ├── atmosphere.test.ts
│   ├── audit.mjs
│   ├── bench-idle.mjs
│   ├── bench-idle.py
│   ├── bench-session.py
│   ├── bench.mjs
│   ├── blink-target.py
│   ├── bounce.mjs
│   ├── browser.mjs
│   ├── bundle.py
│   ├── chromium-frames.py
│   ├── chromium-network.py
│   ├── companion-motion.mjs
│   ├── companion.mjs
│   ├── companion.test.ts
│   ├── compat.mjs
│   ├── component-checks.py
│   ├── control.mjs
│   ├── control.test.ts
│   ├── customize.mjs
│   ├── dictionary-local.py
│   ├── dictionary-session.mjs
│   ├── distributions.py
│   ├── dns-local.py
│   ├── dns-session.mjs
│   ├── dock.mjs
│   ├── evidence-privacy.py
│   ├── exceptions.mjs
│   ├── features.mjs
│   ├── filter-inventory.py
│   ├── fingerprint.mjs
│   ├── focus-private.mjs
│   ├── focus.mjs
│   ├── focus.test.ts
│   ├── guide.mjs
│   ├── https-local.py
│   ├── https-session.mjs
│   ├── idle-packets.py
│   ├── instagram-login.mjs
│   ├── integrated-fixture.mjs
│   ├── integration.mjs
│   ├── inventory.mjs
│   ├── isolation.mjs
│   ├── linux-archive.py
│   ├── linux-fork.py
│   ├── linux-launch.py
│   ├── local-session.mjs
│   ├── localnet.py
│   ├── localtls.py
│   ├── loopback-local.py
│   ├── loopback-session.mjs
│   ├── memory.py
│   ├── movie-fixture.mjs
│   ├── muse-linux.mjs
│   ├── muse-prompt.py
│   ├── muse.mjs
│   ├── muse.test.ts
│   ├── native-canvas.mjs
│   ├── native-dock.mjs
│   ├── native-objects.py
│   ├── native-pages.mjs
│   ├── netlog.py
│   ├── network-sandbox.mjs
│   ├── newtab-fallback.mjs
│   ├── newtab-local.py
│   ├── newtab-session.mjs
│   ├── package-inputs.py
│   ├── pane-controls.mjs
│   ├── pane-layout.test.ts
│   ├── panel-workflow.mjs
│   ├── panes.mjs
│   ├── patchset.py
│   ├── permissions.mjs
│   ├── player.mjs
│   ├── player.test.ts
│   ├── policy.test.ts
│   ├── private-browser.mjs
│   ├── private.mjs
│   ├── processes.mjs
│   ├── protection.mjs
│   ├── public-sample.mjs
│   ├── rail-editor.mjs
│   ├── rejected_probes.py
│   ├── repeated-newtab.py
│   ├── report.mjs
│   ├── restart.mjs
│   ├── sandbox.mjs
│   ├── scenes-private.mjs
│   ├── scenes-recovery.mjs
│   ├── scenes-responsive.mjs
│   ├── scenes-restart.mjs
│   ├── scenes.mjs
│   ├── scenes.test.ts
│   ├── service.py
│   ├── shield-boot.mjs
│   ├── shield-compare.mjs
│   ├── shield-compare.py
│   ├── shield.mjs
│   ├── shield.test.ts
│   ├── sidebar-idle.mjs
│   ├── sidebar-session.mjs
│   ├── sidebar-window.mjs
│   ├── site-insets.mjs
│   ├── smart-spaces.mjs
│   ├── smoke.mjs
│   ├── social-rail.mjs
│   ├── source-rebuild.py
│   ├── space-switching.mjs
│   ├── space-tabs.mjs
│   ├── spaces-private.mjs
│   ├── spaces.mjs
│   ├── spaces.test.ts
│   ├── speech-local.py
│   ├── speech-session.mjs
│   ├── store-inventory.mjs
│   ├── sync.test.ts
│   ├── transfer.mjs
│   ├── translation.mjs
│   ├── ublock-filters.mjs
│   ├── ublock-package.py
│   ├── ublock.mjs
│   ├── unified-spaces.mjs
│   ├── unit.test.ts
│   ├── until.mjs
│   ├── updater.rs
│   ├── upgrade.mjs
│   ├── usage.mjs
│   ├── vault-concurrency.mjs
│   ├── video-background.mjs
│   ├── video-download.mjs
│   ├── video-download.test.ts
│   ├── video-parts.mjs
│   ├── video-parts.test.ts
│   ├── video-provider.test.ts
│   ├── wasm.mjs
│   ├── web-pair.mjs
│   ├── web-store.test.ts
│   ├── whatsapp-layout.mjs
│   ├── whatsapp-split.mjs
│   ├── window-gallery.mjs
│   ├── window-menu.test.ts
│   ├── window-panel.mjs
│   ├── window-shot.py
│   ├── window_icon.py
│   ├── window_pair.py
│   ├── windows-archive.py
│   ├── windows-integrated.mjs
│   ├── windows-launch.py
│   ├── windows-newtab.py
│   ├── windows-panel.mjs
│   ├── windows-panel.py
│   ├── windows-profiles.py
│   ├── windows-scenes.mjs
│   ├── windows-setup.py
│   ├── windows-shield-boot.py
│   ├── windows-signatures.py
│   ├── windows-spaces.mjs
│   ├── workspace.mjs
│   ├── youtube-ads.mjs
│   └── youtube-ads.test.ts
├── ui/
│   ├── ambience.ts
│   ├── app.tsx
│   ├── appearance.css
│   ├── appearance.tsx
│   ├── common.tsx
│   ├── companion-editor.tsx
│   ├── companion-local.ts
│   ├── companion-motion.ts
│   ├── companion-store.ts
│   ├── companion.css
│   ├── companion.tsx
│   ├── control.css
│   ├── controls.tsx
│   ├── dock.tsx
│   ├── drawer.css
│   ├── focus.css
│   ├── glyphs.tsx
│   ├── inicio-orla.css
│   ├── inicio-orla.html
│   ├── inicio-orla.js
│   ├── mascot-art.tsx
│   ├── mascot.css
│   ├── muse.css
│   ├── muse.tsx
│   ├── options.tsx
│   ├── origin-tools.tsx
│   ├── orla-control.tsx
│   ├── panel.tsx
│   ├── permissions.tsx
│   ├── picker.css
│   ├── player.css
│   ├── rail-editor.css
│   ├── rail-editor.tsx
│   ├── sakura.css
│   ├── scene-bar.css
│   ├── shield.css
│   ├── shield.tsx
│   ├── shortcut-icon.tsx
│   ├── site-rail.css
│   ├── space-collection.tsx
│   ├── space-grid.ts
│   ├── space-starters.tsx
│   ├── space-tabs.tsx
│   ├── space-tools.tsx
│   ├── spaces.css
│   ├── spaces.tsx
│   ├── style.css
│   ├── translate.tsx
│   ├── use-panel.ts
│   ├── use-space-return.ts
│   ├── vault.tsx
│   ├── video-menu.css
│   ├── wallpaper.ts
│   └── workspace.css
├── updater/
│   ├── main.rs
│   └── release.rs
├── .gitattributes
├── .gitignore
├── Abrir-Orla-Cenas.cmd
├── Abrir-Orla-Espacos.cmd
├── Cargo.lock
├── Cargo.toml
├── NOTICE.md
├── README.md
├── build.rs
├── package-lock.json
├── package.json
└── tsconfig.json
```

## Diretórios gerados

| Diretório | Finalidade |
| --- | --- |
| `dist/` | Extensão empacotada com JavaScript, CSS, ícones, modelo e listas. |
| `target/release/` | Iniciador, auxiliar do Muse, compilador de filtros e verificador de atualizações em Rust. |
| `release/` | Pacotes de distribuição e somas SHA-256. |
| `artifacts/` | Resultados locais dos testes. O pacote de evidências contém os relatórios selecionados. |
| `node_modules/` | Dependências reconstruídas com npm ci. |
| `.cache/` | Arquivos de motores, caches e cópias de distribuições anteriores. |
| `out/Orla/` na árvore do Chromium | Projeto GN, objetos, recursos e o motor produzido pelo Ninja. |

## Arquivos por caminho

- [.gitattributes](../.gitattributes)
- [.github/CONTRIBUTING.md](../.github/CONTRIBUTING.md)
- [.github/GUIA.md](../.github/GUIA.md)
- [.github/media/041-aplicativos.png](../.github/media/041-aplicativos.png)
- [.github/media/041-barra.png](../.github/media/041-barra.png)
- [.github/media/041-divisao.png](../.github/media/041-divisao.png)
- [.github/media/041-flutuante.png](../.github/media/041-flutuante.png)
- [.github/media/041-instalador.png](../.github/media/041-instalador.png)
- [.github/media/041-luar.png](../.github/media/041-luar.png)
- [.github/media/041-muse.png](../.github/media/041-muse.png)
- [.github/media/041-opcoes.png](../.github/media/041-opcoes.png)
- [.github/media/041-troca.png](../.github/media/041-troca.png)
- [.github/media/04311/clima.webp](../.github/media/04311/clima.webp)
- [.github/media/04311/divisao.webp](../.github/media/04311/divisao.webp)
- [.github/media/04311/downloads.webp](../.github/media/04311/downloads.webp)
- [.github/media/04311/escudo.webp](../.github/media/04311/escudo.webp)
- [.github/media/04311/extensoes.webp](../.github/media/04311/extensoes.webp)
- [.github/media/04311/flutuante.webp](../.github/media/04311/flutuante.webp)
- [.github/media/04311/muse.webp](../.github/media/04311/muse.webp)
- [.github/media/04311/orla.webp](../.github/media/04311/orla.webp)
- [.github/media/04311/player.webp](../.github/media/04311/player.webp)
- [.github/media/04311/tempo.webp](../.github/media/04311/tempo.webp)
- [.github/media/090/espacos-editar-cinema.png](../.github/media/090/espacos-editar-cinema.png)
- [.github/media/090/espacos-estudos.png](../.github/media/090/espacos-estudos.png)
- [.github/media/090/espacos-gaming.png](../.github/media/090/espacos-gaming.png)
- [.github/media/muse-direto.png](../.github/media/muse-direto.png)
- [.github/README.md](../.github/README.md)
- [.github/SECURITY.md](../.github/SECURITY.md)
- [.github/VIDEO.md](../.github/VIDEO.md)
- [.gitignore](../.gitignore)
- [Abrir-Orla-Cenas.cmd](../Abrir-Orla-Cenas.cmd)
- [Abrir-Orla-Espacos.cmd](../Abrir-Orla-Espacos.cmd)
- [assets/bruma.png](../assets/bruma.png)
- [assets/chuva-noturna.png](../assets/chuva-noturna.png)
- [assets/garoa.png](../assets/garoa.png)
- [assets/luar.png](../assets/luar.png)
- [assets/lume.png](../assets/lume.png)
- [assets/mark.svg](../assets/mark.svg)
- [assets/orla.ico](../assets/orla.ico)
- [assets/sakura-frame.json](../assets/sakura-frame.json)
- [assets/sakura.png](../assets/sakura.png)
- [assets/solar.png](../assets/solar.png)
- [build.rs](../build.rs)
- [Cargo.lock](../Cargo.lock)
- [Cargo.toml](../Cargo.toml)
- [core/apps.ts](../core/apps.ts)
- [core/args.gn](../core/args.gn)
- [core/atmosphere.ts](../core/atmosphere.ts)
- [core/capture.ts](../core/capture.ts)
- [core/companion-layout.ts](../core/companion-layout.ts)
- [core/companion.ts](../core/companion.ts)
- [core/content.ts](../core/content.ts)
- [core/context.ts](../core/context.ts)
- [core/customize.ts](../core/customize.ts)
- [core/flags.json](../core/flags.json)
- [core/focus-audio.ts](../core/focus-audio.ts)
- [core/focus-bar.ts](../core/focus-bar.ts)
- [core/focus.ts](../core/focus.ts)
- [core/frame.ts](../core/frame.ts)
- [core/gestures.ts](../core/gestures.ts)
- [core/instagram-login.ts](../core/instagram-login.ts)
- [core/linux.json](../core/linux.json)
- [core/local-state.json](../core/local-state.json)
- [core/muse-channel.ts](../core/muse-channel.ts)
- [core/muse.ts](../core/muse.ts)
- [core/native-pane.ts](../core/native-pane.ts)
- [core/pane-api.ts](../core/pane-api.ts)
- [core/pane-layout.ts](../core/pane-layout.ts)
- [core/panes.ts](../core/panes.ts)
- [core/permissions.ts](../core/permissions.ts)
- [core/player-api.ts](../core/player-api.ts)
- [core/player-chapters.ts](../core/player-chapters.ts)
- [core/player-dom.ts](../core/player-dom.ts)
- [core/player-host.ts](../core/player-host.ts)
- [core/player-source.ts](../core/player-source.ts)
- [core/player-view.ts](../core/player-view.ts)
- [core/preferences.json](../core/preferences.json)
- [core/processes.ts](../core/processes.ts)
- [core/rail-drag.ts](../core/rail-drag.ts)
- [core/rail-plan.ts](../core/rail-plan.ts)
- [core/reader.ts](../core/reader.ts)
- [core/resource-control.ts](../core/resource-control.ts)
- [core/revision.json](../core/revision.json)
- [core/scene-bar.ts](../core/scene-bar.ts)
- [core/scene-presets.ts](../core/scene-presets.ts)
- [core/scene-service.ts](../core/scene-service.ts)
- [core/session.ts](../core/session.ts)
- [core/settings.ts](../core/settings.ts)
- [core/side-panel.ts](../core/side-panel.ts)
- [core/site-insets.ts](../core/site-insets.ts)
- [core/site-rail.ts](../core/site-rail.ts)
- [core/space-return.ts](../core/space-return.ts)
- [core/space-sites.ts](../core/space-sites.ts)
- [core/space-tabs.ts](../core/space-tabs.ts)
- [core/spaces.ts](../core/spaces.ts)
- [core/sparse.txt](../core/sparse.txt)
- [core/split.ts](../core/split.ts)
- [core/toolchain.sha256](../core/toolchain.sha256)
- [core/translate.ts](../core/translate.ts)
- [core/video-background.ts](../core/video-background.ts)
- [core/video-dash.ts](../core/video-dash.ts)
- [core/video-downloads.ts](../core/video-downloads.ts)
- [core/video-feed.ts](../core/video-feed.ts)
- [core/video-file.ts](../core/video-file.ts)
- [core/video-hls.ts](../core/video-hls.ts)
- [core/video-job-api.ts](../core/video-job-api.ts)
- [core/video-mux.ts](../core/video-mux.ts)
- [core/video-parts.ts](../core/video-parts.ts)
- [core/video-provider.ts](../core/video-provider.ts)
- [core/video-queue.ts](../core/video-queue.ts)
- [core/video-save.ts](../core/video-save.ts)
- [core/video-site.ts](../core/video-site.ts)
- [core/video-transport.ts](../core/video-transport.ts)
- [core/weather.ts](../core/weather.ts)
- [core/web-store.ts](../core/web-store.ts)
- [core/window-menu.ts](../core/window-menu.ts)
- [core/windows-network.json](../core/windows-network.json)
- [core/windows-profiles.json](../core/windows-profiles.json)
- [core/windows.json](../core/windows.json)
- [core/worker.ts](../core/worker.ts)
- [docs/ARQUITETURA.md](../docs/ARQUITETURA.md)
- [docs/ARVORE.md](../docs/ARVORE.md)
- [docs/BUILD.md](../docs/BUILD.md)
- [docs/CENAS.md](../docs/CENAS.md)
- [docs/COMECE-AQUI.html](../docs/COMECE-AQUI.html)
- [docs/ESCUDO.md](../docs/ESCUDO.md)
- [docs/ESPACOS.md](../docs/ESPACOS.md)
- [docs/FOCO.md](../docs/FOCO.md)
- [docs/INTERFACE.md](../docs/INTERFACE.md)
- [docs/licenses/AdGuard-GPL-3.0.txt](../docs/licenses/AdGuard-GPL-3.0.txt)
- [docs/licenses/Apache-2.0.txt](../docs/licenses/Apache-2.0.txt)
- [docs/licenses/Chromium.txt](../docs/licenses/Chromium.txt)
- [docs/licenses/EasyList.md](../docs/licenses/EasyList.md)
- [docs/licenses/MPL-2.0.txt](../docs/licenses/MPL-2.0.txt)
- [docs/licenses/rust.txt](../docs/licenses/rust.txt)
- [docs/licenses/TIF-GPL-3.0.txt](../docs/licenses/TIF-GPL-3.0.txt)
- [docs/licenses/uAssets-GPL-3.0.txt](../docs/licenses/uAssets-GPL-3.0.txt)
- [docs/licenses/web.txt](../docs/licenses/web.txt)
- [docs/licenses/zxcvbn-NOTICE.md](../docs/licenses/zxcvbn-NOTICE.md)
- [docs/licenses/zxcvbn-THIRD_PARTY_LICENSES.md](../docs/licenses/zxcvbn-THIRD_PARTY_LICENSES.md)
- [docs/MUSE.md](../docs/MUSE.md)
- [docs/PAINEL.md](../docs/PAINEL.md)
- [docs/PLAYER.md](../docs/PLAYER.md)
- [docs/PREVIA-0.4.3.md](../docs/PREVIA-0.4.3.md)
- [docs/RECURSOS.md](../docs/RECURSOS.md)
- [docs/RESULTADOS.md](../docs/RESULTADOS.md)
- [docs/SEGURANCA.md](../docs/SEGURANCA.md)
- [docs/TESTES.md](../docs/TESTES.md)
- [extensions/identity.json](../extensions/identity.json)
- [extensions/manifest.json](../extensions/manifest.json)
- [extensions/model/en-pt.json](../extensions/model/en-pt.json)
- [extensions/model/lexicalShortlist.gz](../extensions/model/lexicalShortlist.gz)
- [extensions/model/model.gz](../extensions/model/model.gz)
- [extensions/model/vocab.gz](../extensions/model/vocab.gz)
- [extensions/ublock/bridge.js](../extensions/ublock/bridge.js)
- [extensions/ublock/identity.json](../extensions/ublock/identity.json)
- [extensions/ublock/LICENSE.txt](../extensions/ublock/LICENSE.txt)
- [extensions/ublock/private-storage.js](../extensions/ublock/private-storage.js)
- [extensions/ublock/README.md](../extensions/ublock/README.md)
- [extensions/ublock/uBlock-1.78.2-source.zip](../extensions/ublock/uBlock-1.78.2-source.zip)
- [extensions/ublock/uBlock0_1.78.2.chromium.zip](../extensions/ublock/uBlock0_1.78.2.chromium.zip)
- [native/muse/main.rs](../native/muse/main.rs)
- [native/muse/model.rs](../native/muse/model.rs)
- [native/muse/prompt.rs](../native/muse/prompt.rs)
- [native/muse/register.ps1](../native/muse/register.ps1)
- [native/muse/register.rs](../native/muse/register.rs)
- [native/panel/BrowserChild.cs](../native/panel/BrowserChild.cs)
- [native/panel/LocalAssistant.cs](../native/panel/LocalAssistant.cs)
- [native/panel/org.orla.painel.json](../native/panel/org.orla.painel.json)
- [native/panel/Orla.Painel.csproj](../native/panel/Orla.Painel.csproj)
- [native/panel/packages.lock.json](../native/panel/packages.lock.json)
- [native/panel/PanelData.cs](../native/panel/PanelData.cs)
- [native/panel/PanelHost.cs](../native/panel/PanelHost.cs)
- [native/panel/PopupClip.cs](../native/panel/PopupClip.cs)
- [native/panel/Program.cs](../native/panel/Program.cs)
- [native/panel/TileMeter.cs](../native/panel/TileMeter.cs)
- [native/panel/WindowMenu.cs](../native/panel/WindowMenu.cs)
- [native/setup/ASSINATURA.md](../native/setup/ASSINATURA.md)
- [native/setup/Orla.iss](../native/setup/Orla.iss)
- [native/setup/README.md](../native/setup/README.md)
- [native/src/integrity.rs](../native/src/integrity.rs)
- [native/src/main.rs](../native/src/main.rs)
- [native/src/network.rs](../native/src/network.rs)
- [native/src/profile_extension.rs](../native/src/profile_extension.rs)
- [native/src/startup.rs](../native/src/startup.rs)
- [NOTICE.md](../NOTICE.md)
- [package-lock.json](../package-lock.json)
- [package.json](../package.json)
- [patches/0001-brand-tabs.patch](../patches/0001-brand-tabs.patch)
- [patches/0002-partition.patch](../patches/0002-partition.patch)
- [patches/0003-metrics.patch](../patches/0003-metrics.patch)
- [patches/0004-blink.patch](../patches/0004-blink.patch)
- [patches/0005-cname.patch](../patches/0005-cname.patch)
- [patches/0006-orla-url.patch](../patches/0006-orla-url.patch)
- [patches/0007-native-dock.patch](../patches/0007-native-dock.patch)
- [patches/0008-canvas.patch](../patches/0008-canvas.patch)
- [patches/0009-background-network.patch](../patches/0009-background-network.patch)
- [patches/0010-model-manifest.patch](../patches/0010-model-manifest.patch)
- [patches/0011-speech-download.patch](../patches/0011-speech-download.patch)
- [patches/0012-search-logo.patch](../patches/0012-search-logo.patch)
- [patches/0013-newtab-bar.patch](../patches/0013-newtab-bar.patch)
- [patches/0014-spellcheck-download.patch](../patches/0014-spellcheck-download.patch)
- [patches/0015-loopback-route.patch](../patches/0015-loopback-route.patch)
- [patches/0016-presentation-batches.patch](../patches/0016-presentation-batches.patch)
- [patches/0017-worker-idle.patch](../patches/0017-worker-idle.patch)
- [patches/0018-detached-font-settings.patch](../patches/0018-detached-font-settings.patch)
- [README.md](../README.md)
- [scripts/build-linux.sh](../scripts/build-linux.sh)
- [scripts/build-macos.sh](../scripts/build-macos.sh)
- [scripts/build.mjs](../scripts/build.mjs)
- [scripts/build.ps1](../scripts/build.ps1)
- [scripts/build.sh](../scripts/build.sh)
- [scripts/bundle.mjs](../scripts/bundle.mjs)
- [scripts/chromium.py](../scripts/chromium.py)
- [scripts/components.py](../scripts/components.py)
- [scripts/distribute.py](../scripts/distribute.py)
- [scripts/licenses.py](../scripts/licenses.py)
- [scripts/linux-archive.sh](../scripts/linux-archive.sh)
- [scripts/models.py](../scripts/models.py)
- [scripts/orla_signing.py](../scripts/orla_signing.py)
- [scripts/package.mjs](../scripts/package.mjs)
- [scripts/prepare-ublock.py](../scripts/prepare-ublock.py)
- [scripts/rail-icons.mjs](../scripts/rail-icons.mjs)
- [scripts/release.py](../scripts/release.py)
- [scripts/report.css](../scripts/report.css)
- [scripts/report.py](../scripts/report.py)
- [scripts/revision.mjs](../scripts/revision.mjs)
- [scripts/scene.mjs](../scripts/scene.mjs)
- [scripts/start.mjs](../scripts/start.mjs)
- [scripts/windows-dev-cert.ps1](../scripts/windows-dev-cert.ps1)
- [scripts/windows-icon.py](../scripts/windows-icon.py)
- [scripts/windows-setup.py](../scripts/windows-setup.py)
- [shields/compiler.rs](../shields/compiler.rs)
- [shields/cosmetic.rs](../shields/cosmetic.rs)
- [shields/engine.ts](../shields/engine.ts)
- [shields/fingerprint.ts](../shields/fingerprint.ts)
- [shields/lists/ads.txt.gz](../shields/lists/ads.txt.gz)
- [shields/lists/community.txt.gz](../shields/lists/community.txt.gz)
- [shields/lists/portuguese.txt.gz](../shields/lists/portuguese.txt.gz)
- [shields/lists/privacy.txt.gz](../shields/lists/privacy.txt.gz)
- [shields/lists/README.md](../shields/lists/README.md)
- [shields/lists/regional.txt.gz](../shields/lists/regional.txt.gz)
- [shields/lists/servers.txt.gz](../shields/lists/servers.txt.gz)
- [shields/lists/threat.txt.gz](../shields/lists/threat.txt.gz)
- [shields/orla_alias.h](../shields/orla_alias.h)
- [shields/params.ts](../shields/params.ts)
- [shields/personal.ts](../shields/personal.ts)
- [shields/picker.ts](../shields/picker.ts)
- [shields/policy.ts](../shields/policy.ts)
- [shields/stats.ts](../shields/stats.ts)
- [shields/strict.ts](../shields/strict.ts)
- [shields/ublock.ts](../shields/ublock.ts)
- [shields/visual.ts](../shields/visual.ts)
- [shields/youtube-data.ts](../shields/youtube-data.ts)
- [shields/youtube-player.ts](../shields/youtube-player.ts)
- [shields/youtube-stream.ts](../shields/youtube-stream.ts)
- [sync/archive.ts](../sync/archive.ts)
- [sync/check.ts](../sync/check.ts)
- [sync/crypto.ts](../sync/crypto.ts)
- [sync/folder.ts](../sync/folder.ts)
- [sync/vault.ts](../sync/vault.ts)
- [tests/active-audit.py](../tests/active-audit.py)
- [tests/alias.cc](../tests/alias.cc)
- [tests/app-sites.mjs](../tests/app-sites.mjs)
- [tests/app-windows.mjs](../tests/app-windows.mjs)
- [tests/appearance.mjs](../tests/appearance.mjs)
- [tests/apps.mjs](../tests/apps.mjs)
- [tests/apps.test.ts](../tests/apps.test.ts)
- [tests/article.mjs](../tests/article.mjs)
- [tests/atmosphere.test.ts](../tests/atmosphere.test.ts)
- [tests/audit.mjs](../tests/audit.mjs)
- [tests/bench-idle.mjs](../tests/bench-idle.mjs)
- [tests/bench-idle.py](../tests/bench-idle.py)
- [tests/bench-session.py](../tests/bench-session.py)
- [tests/bench.mjs](../tests/bench.mjs)
- [tests/blink-target.py](../tests/blink-target.py)
- [tests/bounce.mjs](../tests/bounce.mjs)
- [tests/browser.mjs](../tests/browser.mjs)
- [tests/bundle.py](../tests/bundle.py)
- [tests/chromium-frames.py](../tests/chromium-frames.py)
- [tests/chromium-network.py](../tests/chromium-network.py)
- [tests/companion-motion.mjs](../tests/companion-motion.mjs)
- [tests/companion.mjs](../tests/companion.mjs)
- [tests/companion.test.ts](../tests/companion.test.ts)
- [tests/compat.mjs](../tests/compat.mjs)
- [tests/component-checks.py](../tests/component-checks.py)
- [tests/control.mjs](../tests/control.mjs)
- [tests/control.test.ts](../tests/control.test.ts)
- [tests/customize.mjs](../tests/customize.mjs)
- [tests/dictionary-local.py](../tests/dictionary-local.py)
- [tests/dictionary-session.mjs](../tests/dictionary-session.mjs)
- [tests/distributions.py](../tests/distributions.py)
- [tests/dns-local.py](../tests/dns-local.py)
- [tests/dns-session.mjs](../tests/dns-session.mjs)
- [tests/dock.mjs](../tests/dock.mjs)
- [tests/evidence-privacy.py](../tests/evidence-privacy.py)
- [tests/exceptions.mjs](../tests/exceptions.mjs)
- [tests/features.mjs](../tests/features.mjs)
- [tests/filter-inventory.py](../tests/filter-inventory.py)
- [tests/fingerprint.mjs](../tests/fingerprint.mjs)
- [tests/focus-private.mjs](../tests/focus-private.mjs)
- [tests/focus.mjs](../tests/focus.mjs)
- [tests/focus.test.ts](../tests/focus.test.ts)
- [tests/guide.mjs](../tests/guide.mjs)
- [tests/https-local.py](../tests/https-local.py)
- [tests/https-session.mjs](../tests/https-session.mjs)
- [tests/idle-packets.py](../tests/idle-packets.py)
- [tests/instagram-login.mjs](../tests/instagram-login.mjs)
- [tests/integrated-fixture.mjs](../tests/integrated-fixture.mjs)
- [tests/integration.mjs](../tests/integration.mjs)
- [tests/inventory.mjs](../tests/inventory.mjs)
- [tests/isolation.mjs](../tests/isolation.mjs)
- [tests/linux-archive.py](../tests/linux-archive.py)
- [tests/linux-fork.py](../tests/linux-fork.py)
- [tests/linux-launch.py](../tests/linux-launch.py)
- [tests/local-session.mjs](../tests/local-session.mjs)
- [tests/localnet.py](../tests/localnet.py)
- [tests/localtls.py](../tests/localtls.py)
- [tests/loopback-local.py](../tests/loopback-local.py)
- [tests/loopback-session.mjs](../tests/loopback-session.mjs)
- [tests/memory.py](../tests/memory.py)
- [tests/movie-fixture.mjs](../tests/movie-fixture.mjs)
- [tests/muse-linux.mjs](../tests/muse-linux.mjs)
- [tests/muse-prompt.py](../tests/muse-prompt.py)
- [tests/muse.mjs](../tests/muse.mjs)
- [tests/muse.test.ts](../tests/muse.test.ts)
- [tests/native-canvas.mjs](../tests/native-canvas.mjs)
- [tests/native-dock.mjs](../tests/native-dock.mjs)
- [tests/native-objects.py](../tests/native-objects.py)
- [tests/native-pages.mjs](../tests/native-pages.mjs)
- [tests/netlog.py](../tests/netlog.py)
- [tests/network-sandbox.mjs](../tests/network-sandbox.mjs)
- [tests/newtab-fallback.mjs](../tests/newtab-fallback.mjs)
- [tests/newtab-local.py](../tests/newtab-local.py)
- [tests/newtab-session.mjs](../tests/newtab-session.mjs)
- [tests/package-inputs.py](../tests/package-inputs.py)
- [tests/pane-controls.mjs](../tests/pane-controls.mjs)
- [tests/pane-layout.test.ts](../tests/pane-layout.test.ts)
- [tests/panel/Orla.Check.csproj](../tests/panel/Orla.Check.csproj)
- [tests/panel/Program.cs](../tests/panel/Program.cs)
- [tests/panel-workflow.mjs](../tests/panel-workflow.mjs)
- [tests/panes.mjs](../tests/panes.mjs)
- [tests/patchset.py](../tests/patchset.py)
- [tests/permissions.mjs](../tests/permissions.mjs)
- [tests/player.mjs](../tests/player.mjs)
- [tests/player.test.ts](../tests/player.test.ts)
- [tests/policy.test.ts](../tests/policy.test.ts)
- [tests/private-browser.mjs](../tests/private-browser.mjs)
- [tests/private.mjs](../tests/private.mjs)
- [tests/processes.mjs](../tests/processes.mjs)
- [tests/protection.mjs](../tests/protection.mjs)
- [tests/public-sample.mjs](../tests/public-sample.mjs)
- [tests/rail-editor.mjs](../tests/rail-editor.mjs)
- [tests/rejected_probes.py](../tests/rejected_probes.py)
- [tests/repeated-newtab.py](../tests/repeated-newtab.py)
- [tests/report.mjs](../tests/report.mjs)
- [tests/restart.mjs](../tests/restart.mjs)
- [tests/sandbox.mjs](../tests/sandbox.mjs)
- [tests/scenes-private.mjs](../tests/scenes-private.mjs)
- [tests/scenes-recovery.mjs](../tests/scenes-recovery.mjs)
- [tests/scenes-responsive.mjs](../tests/scenes-responsive.mjs)
- [tests/scenes-restart.mjs](../tests/scenes-restart.mjs)
- [tests/scenes.mjs](../tests/scenes.mjs)
- [tests/scenes.test.ts](../tests/scenes.test.ts)
- [tests/service.py](../tests/service.py)
- [tests/shield-boot.mjs](../tests/shield-boot.mjs)
- [tests/shield-compare.mjs](../tests/shield-compare.mjs)
- [tests/shield-compare.py](../tests/shield-compare.py)
- [tests/shield.mjs](../tests/shield.mjs)
- [tests/shield.test.ts](../tests/shield.test.ts)
- [tests/sidebar-idle.mjs](../tests/sidebar-idle.mjs)
- [tests/sidebar-session.mjs](../tests/sidebar-session.mjs)
- [tests/sidebar-window.mjs](../tests/sidebar-window.mjs)
- [tests/site-insets.mjs](../tests/site-insets.mjs)
- [tests/smart-spaces.mjs](../tests/smart-spaces.mjs)
- [tests/smoke.mjs](../tests/smoke.mjs)
- [tests/social-rail.mjs](../tests/social-rail.mjs)
- [tests/source-rebuild.py](../tests/source-rebuild.py)
- [tests/space-switching.mjs](../tests/space-switching.mjs)
- [tests/space-tabs.mjs](../tests/space-tabs.mjs)
- [tests/spaces-private.mjs](../tests/spaces-private.mjs)
- [tests/spaces.mjs](../tests/spaces.mjs)
- [tests/spaces.test.ts](../tests/spaces.test.ts)
- [tests/speech-local.py](../tests/speech-local.py)
- [tests/speech-session.mjs](../tests/speech-session.mjs)
- [tests/store-inventory.mjs](../tests/store-inventory.mjs)
- [tests/sync.test.ts](../tests/sync.test.ts)
- [tests/transfer.mjs](../tests/transfer.mjs)
- [tests/translation.mjs](../tests/translation.mjs)
- [tests/ublock-filters.mjs](../tests/ublock-filters.mjs)
- [tests/ublock-package.py](../tests/ublock-package.py)
- [tests/ublock.mjs](../tests/ublock.mjs)
- [tests/unified-spaces.mjs](../tests/unified-spaces.mjs)
- [tests/unit.test.ts](../tests/unit.test.ts)
- [tests/until.mjs](../tests/until.mjs)
- [tests/updater.rs](../tests/updater.rs)
- [tests/upgrade.mjs](../tests/upgrade.mjs)
- [tests/usage.mjs](../tests/usage.mjs)
- [tests/vault-concurrency.mjs](../tests/vault-concurrency.mjs)
- [tests/video-background.mjs](../tests/video-background.mjs)
- [tests/video-download.mjs](../tests/video-download.mjs)
- [tests/video-download.test.ts](../tests/video-download.test.ts)
- [tests/video-parts.mjs](../tests/video-parts.mjs)
- [tests/video-parts.test.ts](../tests/video-parts.test.ts)
- [tests/video-provider.test.ts](../tests/video-provider.test.ts)
- [tests/wasm.mjs](../tests/wasm.mjs)
- [tests/web-pair.mjs](../tests/web-pair.mjs)
- [tests/web-store.test.ts](../tests/web-store.test.ts)
- [tests/whatsapp-layout.mjs](../tests/whatsapp-layout.mjs)
- [tests/whatsapp-split.mjs](../tests/whatsapp-split.mjs)
- [tests/window-gallery.mjs](../tests/window-gallery.mjs)
- [tests/window-menu.test.ts](../tests/window-menu.test.ts)
- [tests/window-panel.mjs](../tests/window-panel.mjs)
- [tests/window-shot.py](../tests/window-shot.py)
- [tests/window_icon.py](../tests/window_icon.py)
- [tests/window_pair.py](../tests/window_pair.py)
- [tests/windows-archive.py](../tests/windows-archive.py)
- [tests/windows-integrated.mjs](../tests/windows-integrated.mjs)
- [tests/windows-launch.py](../tests/windows-launch.py)
- [tests/windows-newtab.py](../tests/windows-newtab.py)
- [tests/windows-panel.mjs](../tests/windows-panel.mjs)
- [tests/windows-panel.py](../tests/windows-panel.py)
- [tests/windows-profiles.py](../tests/windows-profiles.py)
- [tests/windows-scenes.mjs](../tests/windows-scenes.mjs)
- [tests/windows-setup.py](../tests/windows-setup.py)
- [tests/windows-shield-boot.py](../tests/windows-shield-boot.py)
- [tests/windows-signatures.py](../tests/windows-signatures.py)
- [tests/windows-spaces.mjs](../tests/windows-spaces.mjs)
- [tests/workspace.mjs](../tests/workspace.mjs)
- [tests/youtube-ads.mjs](../tests/youtube-ads.mjs)
- [tests/youtube-ads.test.ts](../tests/youtube-ads.test.ts)
- [tsconfig.json](../tsconfig.json)
- [ui/ambience.ts](../ui/ambience.ts)
- [ui/app.tsx](../ui/app.tsx)
- [ui/appearance.css](../ui/appearance.css)
- [ui/appearance.tsx](../ui/appearance.tsx)
- [ui/common.tsx](../ui/common.tsx)
- [ui/companion-editor.tsx](../ui/companion-editor.tsx)
- [ui/companion-local.ts](../ui/companion-local.ts)
- [ui/companion-motion.ts](../ui/companion-motion.ts)
- [ui/companion-store.ts](../ui/companion-store.ts)
- [ui/companion.css](../ui/companion.css)
- [ui/companion.tsx](../ui/companion.tsx)
- [ui/control.css](../ui/control.css)
- [ui/controls.tsx](../ui/controls.tsx)
- [ui/dock.tsx](../ui/dock.tsx)
- [ui/drawer.css](../ui/drawer.css)
- [ui/focus.css](../ui/focus.css)
- [ui/glyphs.tsx](../ui/glyphs.tsx)
- [ui/inicio-orla.css](../ui/inicio-orla.css)
- [ui/inicio-orla.html](../ui/inicio-orla.html)
- [ui/inicio-orla.js](../ui/inicio-orla.js)
- [ui/mascot-art.tsx](../ui/mascot-art.tsx)
- [ui/mascot.css](../ui/mascot.css)
- [ui/muse.css](../ui/muse.css)
- [ui/muse.tsx](../ui/muse.tsx)
- [ui/options.tsx](../ui/options.tsx)
- [ui/origin-tools.tsx](../ui/origin-tools.tsx)
- [ui/orla-control.tsx](../ui/orla-control.tsx)
- [ui/panel.tsx](../ui/panel.tsx)
- [ui/permissions.tsx](../ui/permissions.tsx)
- [ui/picker.css](../ui/picker.css)
- [ui/player.css](../ui/player.css)
- [ui/rail-editor.css](../ui/rail-editor.css)
- [ui/rail-editor.tsx](../ui/rail-editor.tsx)
- [ui/sakura.css](../ui/sakura.css)
- [ui/scene-bar.css](../ui/scene-bar.css)
- [ui/shield.css](../ui/shield.css)
- [ui/shield.tsx](../ui/shield.tsx)
- [ui/shortcut-icon.tsx](../ui/shortcut-icon.tsx)
- [ui/site-rail.css](../ui/site-rail.css)
- [ui/space-collection.tsx](../ui/space-collection.tsx)
- [ui/space-grid.ts](../ui/space-grid.ts)
- [ui/space-starters.tsx](../ui/space-starters.tsx)
- [ui/space-tabs.tsx](../ui/space-tabs.tsx)
- [ui/space-tools.tsx](../ui/space-tools.tsx)
- [ui/spaces.css](../ui/spaces.css)
- [ui/spaces.tsx](../ui/spaces.tsx)
- [ui/style.css](../ui/style.css)
- [ui/translate.tsx](../ui/translate.tsx)
- [ui/use-panel.ts](../ui/use-panel.ts)
- [ui/use-space-return.ts](../ui/use-space-return.ts)
- [ui/vault.tsx](../ui/vault.tsx)
- [ui/video-menu.css](../ui/video-menu.css)
- [ui/wallpaper.ts](../ui/wallpaper.ts)
- [ui/workspace.css](../ui/workspace.css)
- [updater/main.rs](../updater/main.rs)
- [updater/release.rs](../updater/release.rs)
