# Ditado ao vivo: SpeechRecognition, com gravação como reserva

`jarvis-web/src/lib/ditado.js` usa o reconhecimento de voz do navegador (grátis,
texto aparece na hora; no Chrome o áudio vai para o Google). Sem a API, no iPhone
ou se ela falhar, `Chat.jsx` cai na gravação + Whisper (`lib/audio.js`).

- **Android:** `continuous = true` repete frases; por isso é uma frase por sessão,
  reabrindo no `onend`. Ditado e `MediaRecorder` não devem usar o microfone juntos.
- **`touchcancel` não é soltar o botão:** o Android o dispara ao abrir menu ou pedido
  de permissão. Tratar como "parar" mata a gravação.
- **Teste automatizado:** `--use-fake-device-for-media-stream` e
  `--use-file-for-fake-audio-capture` **não** valem para SpeechRecognition: ele abre
  o microfone REAL da máquina e manda o áudio ao Google. Sempre simular a classe
  `SpeechRecognition` nos testes.
