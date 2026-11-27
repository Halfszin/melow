# Kohako

Fork pessoal do [Coucou](https://github.com/Louis-CFM/coucou), só com as versões **Windows/Linux** e **Android**, com a interface em **português (Brasil)** por padrão.

Maru, um personagem animado que fica numa ilha no topo da tela, mostra as sessões dos seus agentes de IA (Claude Code, Gemini CLI, Codex, Antigravity e outros) e deixa você aprovar, responder, conversar e soltar arquivos sem sair do que está fazendo. No celular Android, você aprova e responde de onde estiver.

**[Baixar o instalador para Windows](https://github.com/Halfszin/melow/releases/latest)**

## Onde está cada coisa
- [`windows/`](windows/) — app de Windows e Linux (Tauri: Rust em `src-tauri/`, TypeScript em `src/`, o relay `kohako-hook` em `hook/`). Detalhes em [`windows/README.md`](windows/README.md).
- [`android/`](android/) — app Android e o relay de internet (`android/relay/`). Guia em [`android/README.md`](android/README.md).
- [`sounds/`](sounds/) — os sons WAV usados pelos dois apps.
- [`linux/`](linux/) — empacotamento Arch e Nix.
- [`docs/`](docs/) — especificações (`ANDROID_LINK.md`, `RELAY_LINK.md`, `AGENTS.md`…). Alguns documentos ainda falam do app de Mac original.
- [`design/`](design/) — protótipo e capturas de referência.

## Compilar
Windows / Linux:
```bash
cd windows && npm install && npm run tauri dev
```
Android (Android 11+):
```bash
cd android && ./gradlew assembleDebug
```

## Conectar o Android ao computador
1. No computador: **Ajustes → Celular Android**, ative **Link com o celular**. Se o Windows perguntar sobre o firewall, permita em redes privadas.
2. **Mostrar código de pareamento** e escaneie com o app. Celular e computador na mesma rede Wi‑Fi (ou use o relay, veja `docs/RELAY_DEPLOY.md`).

## Testes
```bash
cd windows && npm test
```
```bash
cd android && ./gradlew test
```
```bash
python3 scripts/test-whats-new.py
```

## Idioma
O app abre em português (Brasil). Outro idioma pode ser escolhido em Ajustes. Os textos ficam em `windows/src/i18n/strings.json` e `extra.json` (Windows/Linux) e `android/i18n/` (Android).

## Créditos e licença
Coucou foi criado por [Louis Raillé](https://louisraille.fr); o app Android e a conexão com o celular por [Rhytam Biswas (@Rhytam23)](https://github.com/Rhytam23).

- **Código:** [MIT](LICENSE) (Android: [android/LICENSE](android/LICENSE)).
- **Nome, personagem Mochi, ícone, sons e mídia:** © Louis Raillé, todos os direitos reservados — veja [LICENSE-ASSETS.md](LICENSE-ASSETS.md).
