# Il Regno di Lumera

Vertical slice web 2.5D di un’avventura sottomarina inclusiva per bambini da 6 a 10 anni. Il protagonista è Octo, un giovane polpo esploratore.

## Contenuti del prototipo

- comunità marina e foresta delle alghe collegate da un sentiero;
- esplorazione isometrica 3D con joystick touch, tastiera e interazione contestuale;
- tre NPC: Nerina, Brio e Luma;
- una missione principale completa e due attività secondarie;
- raccolta di ingredienti, inventario e preparazione della Miscela di bolle;
- tre enigmi linguistici integrati nella storia;
- enigma ambientale per liberare il passaggio;
- fasce 6–7 e 8–10 separate dai tre livelli di difficoltà;
- salvataggio locale dei progressi;
- dialoghi audio con sottotitoli e riascolto.

## Accessibilità

L’interfaccia usa OpenDyslexic in locale, testo ampio, interlinea generosa, allineamento a sinistra e frasi brevi. Tutte le informazioni importanti sono visive e testuali oltre che sonore. Gli enigmi non hanno timer e gli errori non comportano penalità.

Le impostazioni permettono di regolare separatamente voce, musica ed effetti. La velocità della voce va da 0,75× a 2×. La musica sintetizzata usa A=432 Hz e un tempo adattivo di 64 BPM durante lettura e dialoghi, 74 BPM durante l’esplorazione.

## Tecnologia

- Three.js 0.187.0, incluso localmente e servito dalla stessa origine;
- Worker ESM server-side;
- ElevenLabs tramite `/api/speak` con `ELEVENLABS_API_KEY` configurata esclusivamente come secret;
- fallback automatico alla sintesi vocale del browser.

## Verifica e build

```bash
node --check game.js
node scripts/build-worker.mjs
node scripts/validate-worker.mjs
```

Il progetto è un videogioco d’avventura accessibile, non uno strumento diagnostico o terapeutico. I contenuti educativi richiedono validazione con bambini, famiglie e professionisti.
