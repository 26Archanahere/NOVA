# NOVA AI 2.0

NOVA is a lightweight personal assistant that runs in your browser and connects to a local Ollama model. Chat messages are streamed to the page and conversations are saved on this computer. The app uses plain HTML, CSS, JavaScript, and Node.js; it does not need a paid AI API key or frontend framework.

## What you need

- Windows, macOS, or Linux
- Node.js 18 or newer
- [Ollama](https://ollama.com/download)
- A lightweight model such as `qwen3:0.6b`, suitable for computers with limited memory.
- Chrome or Edge recommended for microphone input. Text chat works in modern browsers.

## First-time setup

1. Install Ollama from [ollama.com/download](https://ollama.com/download), then open the Ollama app. Ollama runs the model locally on your computer.
2. Open PowerShell and download NOVA's default lightweight model:

   ```powershell
   ollama pull qwen3:0.6b
   ```

   The model download is several gigabytes and only needs to be done once.
3. In VS Code, open the NOVA project folder. Open its integrated terminal and run:

   ```powershell
   npm start
   ```

4. Open [http://127.0.0.1:5501](http://127.0.0.1:5501) in your browser.
5. Check the connection indicator in the top-right. When it says **Ollama Connected**, start chatting. Use the microphone button to speak, or open Settings to change the speech voice.

To use a different local model, download it with `ollama pull <model-name>` and start NOVA with the `NOVA_MODEL` environment variable set to that model's Ollama tag. The default can be changed in `server.js`.

Run commands from the repository root. The separate `NOVA/` subfolder is an older standalone copy and is not served by `npm start`; use the root app described here.

## Everyday use

- **New conversation** starts a clean chat; **Ctrl+K** is a shortcut.
- Select a chat in the sidebar to return to it.
- Use the trash icon on a conversation to delete it.
- Use the microphone to dictate a message. The browser asks for microphone permission the first time.
- NOVA reads replies aloud by default. Use **Stop speaking** to interrupt, or turn off speech in Settings.
- Voice choices depend on the voices installed in your operating system and supported by your browser.

## Chat storage and privacy

Conversation history is stored in `data/conversations.json` in the project folder. Voice preferences are stored in this browser's local storage. Messages are sent only to the local NOVA server, which forwards them to Ollama on this computer; NOVA does not call Gemini, Groq, or another hosted AI API.

If the project folder is inside OneDrive or another synced folder, its `data` folder may also be synchronized. The data folder is excluded from Git.

The older standalone copy under `NOVA/` still contains its previous Gemini/Groq key-based implementation. It is not used by the root app or by `npm start`.

## Troubleshooting

- **“Ollama not connected”**: make sure the Ollama app is running, then refresh NOVA.
- **Model missing**: run `ollama pull qwen3:0.6b` in PowerShell, wait for the download to finish, and refresh. NOVA checks Ollama's installed model list and does not download models automatically.
- **“Cannot reach the NOVA server”**: check that `npm start` is still running in the terminal and visit `http://127.0.0.1:5501`.
- **Microphone blocked or unavailable**: allow microphone access for the local site in your browser. Speech recognition support varies; Chrome or Edge is recommended.
- **Voice output unavailable**: enable a system speech voice or turn off **Speak responses** in Settings.

## Run tests

From the project folder:

```powershell
npm test
```

The backend tests use a small mock Ollama server, so they do not require a downloaded model.
