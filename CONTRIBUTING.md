# Contribuindo

## Começando
Windows / Linux:
```bash
cd windows && npm install && npm run tauri dev
```
Android:
```bash
cd android && ./gradlew assembleDebug
```

## Antes de enviar
```bash
cd windows && npx tsc --noEmit && npm test && cd src-tauri && cargo test --workspace
```
```bash
cd android && node scripts/gen-strings.mjs --check && ./gradlew test
```
