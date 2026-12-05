# NOVA Development Decisions

Please review and choose your preferred options for the following areas. Respond with your selections so we can proceed.

---

## 1️⃣ Front‑end framework
- React + Vite (recommended for rapid UI development)
- SvelteKit (smaller bundle, built‑in reactivity)
- Plain HTML/CSS/JS (simplest, but less scalable)

## 2️⃣ Backend language & API strategy
- Node Express (JavaScript/TypeScript, aligns with React)
- Python FastAPI (excellent for AI/ML integration)
- Go Gin (high performance, compiled)

## 3️⃣ Model hosting
- Local OSS inference server (run GPT‑OSS 120B locally)
- External API (e.g., OpenAI, Anthropic) – easier scaling, incurs usage costs

## 4️⃣ 3‑D robot engine
- Three.js (widely used, integrates with React)
- Babylon.js (richer features, slightly larger bundle)
- Pre‑rendered GLB + CSS animation (simpler, less interactive)

## 5️⃣ Voice services
- Microsoft Azure Speech (good TTS & STT, quick setup)
- Google Cloud Speech (high‑quality, multilingual)
- Open‑source Coqui TTS / Vosk (self‑hosted, no external cost)

## 6️⃣ MVP scope
- **Full‑feature launch** – all UI panels, robot animations, voice, multimodal (longer dev time)
- **Phased rollout** – start with core chat UI & backend, add robot + voice in later sprints (recommended for faster delivery)

---

### How to respond
Reply with your choices, e.g.:
```
React + Vite, Python FastAPI, local model hosting, Three.js, Azure Speech, phased rollout
```
Your selections will be used to generate a concrete task list.
