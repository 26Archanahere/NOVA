# AURA | Modern AI Voice Assistant

AURA is a premium, serverless, and highly interactive web-based AI Voice Assistant. Combining the intelligence of Google Gemini developer APIs with HTML5 Web Speech APIs, AURA transcribes your voice in real time, generates contextual answers, and reads responses back to you with fluid, modern, glassmorphic UI feedback.

---

## 🌟 Features

*   **Speech-to-Text (STT)**: Real-time, in-browser speech recognition with a dedicated listening transcript overlay.
*   **Gemini API Integration**: Direct client-side calls to standard Google Gemini v1beta APIs (supporting `gemini-2.5-flash` or `gemini-2.5-pro`).
*   **Text-to-Speech (TTS)**: Dynamic Speech Synthesis with options to select system voices, speed rate, and pitch.
*   **Futuristic Visualizer Orb**: Captivating, multi-layered mesh gradient orb that changes styling states based on active assistant behavior:
    *   *Idle*: Deep gentle blue/violet glow.
    *   *Listening*: Bright cyan aura with expanding concentric orbit rings.
    *   *Thinking*: Smooth, heartbeat pink rotation indicating active API fetch cycles.
    *   *Speaking*: Pulsing purple center sync'd with live equalizer bars.
    *   *Error*: Crimson aura denoting permission blocks or empty API keys.
*   **Fully Customized Settings**:
    *   Secure local saving of Gemini API Keys.
    *   Adjustable assistant personality and system instructions.
    *   Adjustable temperature (creativity) levels and safety content toggle filters.
*   **Built-in Keyboard Shortcuts**: Tap `Spacebar` to quickly toggle microphone triggers, and `Escape` to close options.
*   **Completely Self-Contained**: Uses vanilla HTML, CSS, JavaScript, and Web Audio API synthesized sound cues without needing node server packages or heavy installations.

---

## 🛠️ Getting Started

### 1. Get a Gemini API Key
To communicate with the AI, you need a Gemini API Key from Google AI Studio.
1. Visit [Google AI Studio](https://aistudio.google.com/).
2. Log in with your Google account.
3. Click on **Create API Key**.
4. Copy your key (it is completely free to create and use!).

### 2. Launching AURA
Since AURA is serverless:
1. Open the project folder `AI Voice Assistent`.
2. Double-click the `index.html` file to open it in your browser. (Alternatively, you can run any local server, such as Live Server in VS Code, or python `python -m http.server`).
3. Click the **Settings** button in the top right.
4. Paste your **Gemini API Key** into the text field.
5. (Optional) Select a premium system voice, speed, or custom system instructions.
6. Click **Save Settings**.
7. Click the central glowing visualizer sphere (or press the `Spacebar`) and start talking!

---

## 💻 Browser Compatibility

AURA relies on modern HTML5 Web Speech APIs, which are fully supported in:
*   **Google Chrome** (Desktop & Mobile) - *Recommended for best results*
*   **Microsoft Edge** (Desktop & Mobile) - *Excellent voice support*
*   **Safari** (macOS & iOS) - *Good support, voice options are native to Apple devices*

> **Firefox Note**: Firefox has limited native support for the Speech Recognition API. For the ultimate audio experience, please use a Chromium-based browser (Chrome or Edge).

---

## ⌨️ Keyboard Shortcuts

*   `Spacebar`: Start/Stop speech recording (only works when not typing in textboxes).
*   `Escape`: Instantly close the Settings configuration modal.
*   `Mic Button / Orb Tap (while speaking)`: Immediately interrupts the voice assistant if its response is too long.
