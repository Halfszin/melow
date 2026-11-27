# Kohako — guia para agentes de IA

Fork do Coucou só com Windows/Linux e Android; o app de Mac e o de iPhone foram removidos. Maru, um personagem animado numa ilha no topo da tela, mostra as sessões de agentes de IA (Claude Code, Gemini CLI, Antigravity e outros) e deixa aprovar, responder, conversar e soltar arquivos. O app Android conversa com o computador pela conexão com o celular.

## Onde está cada coisa
- `windows/` — app Tauri para Windows e Linux: Rust em `src-tauri/`, TypeScript em `src/`, o relay `kohako-hook` em `hook/`. O catálogo de pills fica em `windows/src/core/pills.ts`.
- `android/` — app Android (Kotlin) e o relay de internet em `android/relay/`.
- `sounds/` — os sons WAV (usados pelo Windows/Linux, pelo pacote Nix e pelos testes do Android).
- `docs/ANDROID_LINK.md`, `docs/RELAY_LINK.md` — protocolo da conexão com o celular. `docs/SPEC.md`, `docs/INTEGRATIONS.md` ainda descrevem o app de Mac original (referência).
- `design/` — protótipo e capturas de referência.

## Compilar
Windows e Linux: `cd windows && npm install && npm run tauri dev`
Android: `cd android && ./gradlew assembleDebug`

## Regras
- A interface abre em português (Brasil) por padrão; outro idioma escolhido em Ajustes vale. Textos: `windows/src/i18n/strings.json` e `extra.json` (editados à mão, cada texto em todos os idiomas), Android em `android/i18n/` (`node android/scripts/gen-strings.mjs` gera os `strings.xml`).
- Sem telemetria. Chamadas de rede só para serviços que o usuário configurou.
- Nunca travar o Claude Code: se o app não responder, o hook sai na hora.
- Nunca sobrescrever `~/.claude/settings.json`: backup datado, merge, mostrar o diff, gravar só depois que o usuário confirmar.
- Nunca enviar e-mail nem aprovar uma permissão do Claude Code ou Codex sem um clique explícito.
- IDs de pill são valores de contrato estáveis: nunca renomear um ID existente.
- Cada versão traz seu "Novidades" em `windows/src/whats-new/whats-new.json` (todos os idiomas); `python3 scripts/test-whats-new.py` confere.
