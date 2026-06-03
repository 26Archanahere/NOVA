/**
 * NOVA Voice Assistant - Core Logic
 * Incorporates: STT (SpeechRecognition), TTS (SpeechSynthesis), Gemini/Groq API, Conversation History & Visualizer State Engine
 */

document.addEventListener('DOMContentLoaded', () => {
    const CURRENT_YEAR_CONTEXT = 'Current date context: the present year is 2026.';

    // --- Application State ---
    const appState = {
        status: 'idle', // 'idle' | 'listening' | 'thinking' | 'speaking' | 'error'
        history: [],    // Stores chat log for model context: [{role: 'user'|'model', parts: [{text: String}]}]
        speechRecognition: null,
        speechUtterance: null,
        voices: [],
        recognitionActive: false,
        lastRecognizedText: '',
        interrupted: false,
        wakeRecognition: null,
        pendingImage: null
    };

    // --- Configuration Defaults & Storage ---
    const DEFAULT_SETTINGS = {
        provider: 'gemini',
        apiKey: '',
        groqApiKey: '',
        model: 'gemini-2.5-flash',
        groqModel: 'llama-3.3-70b-versatile',
        language: 'en-US',
        responseLanguage: 'auto',
        voiceURI: 'default',
        rate: 1.0,
        pitch: 1.0,
        systemInstruction: "You are NOVA, a highly intelligent, premium, and concise AI voice assistant. Current date context: the present year is 2026. Keep answers brief (typically 1 to 3 short sentences, max 60 words) because they will be read aloud to the user. Speak naturally and conversationally. Avoid listing bullet points or markdown unless explicitly asked.",
        temperature: 0.7,
        safetyFilter: true,
        wakeWordEnabled: false,
        isMuted: false
    };

    let settings = { ...DEFAULT_SETTINGS };
    const STORAGE_PREFIX = 'nova';
    const LEGACY_STORAGE_PREFIX = 'aura';

    function storageKey(key) {
        return `${STORAGE_PREFIX}_${key}`;
    }

    function getStoredSetting(key) {
        const currentValue = localStorage.getItem(storageKey(key));
        if (currentValue !== null) return currentValue;
        return localStorage.getItem(`${LEGACY_STORAGE_PREFIX}_${key}`);
    }

    function setStoredSetting(key, value) {
        localStorage.setItem(storageKey(key), value);
    }

    function normalizeSystemInstruction(instruction) {
        let normalized = instruction || DEFAULT_SETTINGS.systemInstruction;

        normalized = normalized
            .replaceAll('Archana Chat', 'NOVA')
            .replaceAll('Archana', 'NOVA');

        if (/present year is \d{4}/i.test(normalized)) {
            normalized = normalized.replace(/present year is \d{4}/i, 'present year is 2026');
        } else {
            normalized = `${normalized.trim()} ${CURRENT_YEAR_CONTEXT}`;
        }

        return normalized;
    }

    // --- DOM Elements ---
    const assistantOrb = document.getElementById('assistant-orb');
    const visualizerWrapper = document.querySelector('.visualizer-wrapper');
    const novaRobot = document.querySelector('.nova-robot');
    const robotSpeechPanel = document.querySelector('.robot-speech-bubble');
    const robotSpeechBubble = document.querySelector('.robot-speech-bubble p');
    const assistantStatus = document.getElementById('assistant-status');
    const assistantInstruction = document.getElementById('assistant-instruction');
    const audioWaveContainer = document.getElementById('audio-wave-container');
    
    const micIconSvg = document.getElementById('mic-icon-svg');
    const thinkIconSvg = document.getElementById('think-icon-svg');
    const speakIconSvg = document.getElementById('speak-icon-svg');
    
    const micTriggerBtn = document.getElementById('mic-trigger-btn');
    const ttsInterruptBtn = document.getElementById('tts-interrupt-btn');
    const ttsMuteBtn = document.getElementById('tts-mute-btn');
    const volumeUpIcon = document.getElementById('volume-up-icon');
    const volumeMuteIcon = document.getElementById('volume-mute-icon');
    
    const settingsToggleBtn = document.getElementById('settings-toggle-btn');
    const settingsModal = document.getElementById('settings-modal');
    const settingsCloseBtn = document.getElementById('settings-close-btn');
    const settingsSaveBtn = document.getElementById('settings-save-btn');
    const settingsResetBtn = document.getElementById('settings-reset-btn');
    const clearChatBtn = document.getElementById('clear-chat-btn');
    const chatInputForm = document.getElementById('chat-input-form');
    const chatInput = document.getElementById('chat-input');
    const chatSendBtn = document.getElementById('chat-send-btn');
    const imageUploadInput = document.getElementById('image-upload-input');
    const imageUploadBtn = document.getElementById('image-upload-btn');
    const imagePreview = document.getElementById('image-preview');
    const imagePreviewThumb = document.getElementById('image-preview-thumb');
    const imagePreviewName = document.getElementById('image-preview-name');
    const removeImageBtn = document.getElementById('remove-image-btn');
    
    const providerSelect = document.getElementById('provider-select');
    const apiKeyInput = document.getElementById('api-key-input');
    const groqApiKeyInput = document.getElementById('groq-api-key-input');
    const toggleKeyVisibility = document.getElementById('toggle-key-visibility');
    const toggleGroqKeyVisibility = document.getElementById('toggle-groq-key-visibility');
    const modelSelect = document.getElementById('model-select');
    const groqModelSelect = document.getElementById('groq-model-select');
    const languageSelect = document.getElementById('language-select');
    const responseLanguageSelect = document.getElementById('response-language-select');
    const voiceSelect = document.getElementById('voice-select');
    const rateSlider = document.getElementById('rate-slider');
    const rateValue = document.getElementById('rate-value');
    const pitchSlider = document.getElementById('pitch-slider');
    const pitchValue = document.getElementById('pitch-value');
    const tempSlider = document.getElementById('temp-slider');
    const tempValue = document.getElementById('temp-value');
    const systemInstructionInput = document.getElementById('system-instruction-input');
    const safeSearchCheckbox = document.getElementById('safe-search-checkbox');
    
    const chatMessages = document.getElementById('chat-messages');
    const liveTranscriptBar = document.getElementById('live-transcript-bar');
    const liveTranscriptText = document.getElementById('live-transcript-text');
    const connectionStatusDot = document.querySelector('.header-indicator .pulse-indicator');
    const connectionStatusText = document.getElementById('connection-status');
    
    const toast = document.getElementById('toast');
    const toastMessage = document.getElementById('toast-message');

    // --- Sound Effects (Synthesized using Web Audio API for self-containment) ---
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    
    function playBeep(type) {
        try {
            if (settings.isMuted) return;
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            
            if (type === 'start') {
                // Happy high chime
                osc.type = 'sine';
                osc.frequency.setValueAtTime(600, audioCtx.currentTime);
                osc.frequency.exponentialRampToValueAtTime(900, audioCtx.currentTime + 0.12);
                gain.gain.setValueAtTime(0.06, audioCtx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.15);
                osc.start();
                osc.stop(audioCtx.currentTime + 0.15);
            } else if (type === 'success') {
                // Satisfying bubble pop
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(880, audioCtx.currentTime);
                osc.frequency.setValueAtTime(1200, audioCtx.currentTime + 0.05);
                gain.gain.setValueAtTime(0.05, audioCtx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.15);
                osc.start();
                osc.stop(audioCtx.currentTime + 0.15);
            } else if (type === 'error') {
                // Low alert buzz
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(180, audioCtx.currentTime);
                osc.frequency.linearRampToValueAtTime(120, audioCtx.currentTime + 0.25);
                gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.3);
                osc.start();
                osc.stop(audioCtx.currentTime + 0.3);
            }
        } catch (e) {
            console.warn('Audio synthesis warning:', e);
        }
    }

    // --- Init Application ---
    loadSettings();
    initializeSpeechRecognition();
    populateVoiceList();
    if (window.speechSynthesis) {
        if (speechSynthesis.onvoiceschanged !== undefined) {
            speechSynthesis.onvoiceschanged = populateVoiceList;
        }
    }
    updateConnectionUI();
    updateState('idle');

    // --- Status and UI Manager ---
    function updateState(newState) {
        appState.status = newState;
        
        // Remove all states
        assistantOrb.classList.remove('state-idle', 'state-listening', 'state-thinking', 'state-speaking', 'state-error');
        assistantOrb.classList.add(`state-${newState}`);
        visualizerWrapper.classList.remove('robot-idle', 'robot-listening', 'robot-thinking', 'robot-speaking', 'robot-error');
        visualizerWrapper.classList.add(`robot-${newState}`);

        // Hide all SVGs inside core
        micIconSvg.classList.add('hidden');
        thinkIconSvg.classList.add('hidden');
        speakIconSvg.classList.add('hidden');

        // Manage audio waves and indicators
        switch (newState) {
            case 'listening':
                micIconSvg.classList.remove('hidden');
                audioWaveContainer.classList.remove('hidden');
                assistantStatus.innerText = 'Listening...';
                assistantStatus.style.background = 'linear-gradient(135deg, var(--color-cyan), #ffffff)';
                assistantStatus.style.webkitBackgroundClip = 'text';
                assistantInstruction.innerText = 'Go ahead, I am listening';
                setRobotSpeech('I am listening...');
                liveTranscriptBar.classList.remove('hidden');
                break;
            case 'thinking':
                thinkIconSvg.classList.remove('hidden');
                audioWaveContainer.classList.add('hidden');
                assistantStatus.innerText = 'Thinking...';
                assistantStatus.style.background = 'linear-gradient(135deg, var(--color-pink), #ffffff)';
                assistantStatus.style.webkitBackgroundClip = 'text';
                assistantInstruction.innerText = `Consulting ${getProviderLabel()} API`;
                setRobotSpeech('Thinking...');
                liveTranscriptBar.classList.add('hidden');
                break;
            case 'speaking':
                speakIconSvg.classList.remove('hidden');
                audioWaveContainer.classList.remove('hidden');
                assistantStatus.innerText = 'NOVA Speaking';
                assistantStatus.style.background = 'linear-gradient(135deg, var(--color-purple), #ffffff)';
                assistantStatus.style.webkitBackgroundClip = 'text';
                assistantInstruction.innerText = 'Press the mic button to interrupt';
                setRobotSpeech('Here is what I found.');
                liveTranscriptBar.classList.add('hidden');
                break;
            case 'error':
                micIconSvg.classList.remove('hidden');
                audioWaveContainer.classList.add('hidden');
                assistantStatus.innerText = 'Error Occurred';
                assistantStatus.style.background = 'linear-gradient(135deg, var(--color-red), #ffffff)';
                assistantStatus.style.webkitBackgroundClip = 'text';
                assistantInstruction.innerText = 'Tap to try again';
                setRobotSpeech('I need a quick fix in Settings.');
                liveTranscriptBar.classList.add('hidden');
                break;
            case 'idle':
            default:
                micIconSvg.classList.remove('hidden');
                audioWaveContainer.classList.add('hidden');
                assistantStatus.innerText = 'NOVA Ready';
                assistantStatus.style.background = 'linear-gradient(135deg, #ffffff, #d1d5db)';
                assistantStatus.style.webkitBackgroundClip = 'text';
                assistantInstruction.innerText = 'Click the orb or press Spacebar to start';
                setRobotSpeech("Hello! I'm NOVA, your AI assistant.<br>How can I help you today?");
                liveTranscriptBar.classList.add('hidden');
                break;
        }

        // Toggle TTS Interrupt button
        if (newState === 'speaking') {
            ttsInterruptBtn.classList.remove('hidden');
        } else {
            ttsInterruptBtn.classList.add('hidden');
        }
    }

    function setRobotSpeech(message) {
        if (robotSpeechBubble) {
            robotSpeechBubble.innerHTML = message;
        }
    }

    // --- Web Speech Recognition (Speech-to-Text) ---
    function initializeSpeechRecognition() {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        
        if (!SpeechRecognition) {
            appendMessage('system', '<strong>Compatibility Warning:</strong> Speech Recognition is not supported by your current browser. Please open this app in Google Chrome or Microsoft Edge for the voice features to work.');
            updateConnectionUI(false, 'Unsupported Browser');
            return;
        }

        const recognition = new SpeechRecognition();
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.lang = settings.language;

        recognition.onstart = () => {
            appState.recognitionActive = true;
            appState.lastRecognizedText = '';
            appState.interrupted = false;
            
            // Kill active TTS speaking if any
            if (window.speechSynthesis && speechSynthesis.speaking) {
                speechSynthesis.cancel();
            }
            
            playBeep('start');
            updateState('listening');
            liveTranscriptText.innerText = 'Say something...';
        };

        recognition.onresult = (event) => {
            let interimTranscript = '';
            let finalTranscript = '';

            for (let i = event.resultIndex; i < event.results.length; ++i) {
                if (event.results[i].isFinal) {
                    finalTranscript += event.results[i][0].transcript;
                } else {
                    interimTranscript += event.results[i][0].transcript;
                }
            }

            const currentSpeech = finalTranscript || interimTranscript;
            if (currentSpeech) {
                liveTranscriptText.innerText = currentSpeech;
                setRobotSpeech(escapeHtml(currentSpeech));
                appState.lastRecognizedText = finalTranscript || currentSpeech;
            }
        };

        recognition.onerror = (event) => {
            // Ignore error if user clicked mic again to stop recognition manually
            if (event.error === 'aborted') return;
            
            console.error('Speech Recognition Error:', event.error);
            playBeep('error');
            updateState('error');
            
            let errMsg = 'Speech recognition failed.';
            if (event.error === 'not-allowed') {
                errMsg = 'Microphone permission blocked. Please enable mic access in your browser.';
            } else if (event.error === 'no-speech') {
                errMsg = 'No speech detected. Please try again.';
            }
            
            showToast(errMsg, true);
            appendMessage('system', `<strong>Error:</strong> ${errMsg}`);
        };

        recognition.onend = () => {
            appState.recognitionActive = false;
            
            // If we successfully recorded speech, trigger the selected AI API
            if (appState.lastRecognizedText.trim().length > 0) {
                const query = appState.lastRecognizedText.trim();
                appState.lastRecognizedText = ''; // clear
                processUserQuery(query);
            } else {
                updateState('idle');
            }
        };

        appState.speechRecognition = recognition;
    }

    function initializeWakeWordRecognition() {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition || !appState.speechRecognition) return;

        try {
            const wakeRecognition = new SpeechRecognition();
            wakeRecognition.continuous = true;
            wakeRecognition.interimResults = false;
            wakeRecognition.lang = settings.language;

            wakeRecognition.onresult = (event) => {
                const transcript = event.results[event.results.length - 1][0].transcript.toLowerCase();
                if (transcript.includes('hey nova') && !appState.recognitionActive && appState.status !== 'thinking') {
                    showToast('NOVA activated');
                    toggleListening();
                }
            };

            wakeRecognition.onerror = (event) => {
                if (event.error !== 'aborted' && event.error !== 'not-allowed') {
                    console.warn('Wake word recognition warning:', event.error);
                }
            };

            wakeRecognition.onend = () => {
                if (!settings.wakeWordEnabled) return;
                try {
                    wakeRecognition.start();
                } catch (err) {
                    console.warn('Wake word restart skipped:', err);
                }
            };

            if (settings.wakeWordEnabled) {
                wakeRecognition.start();
            }

            appState.wakeRecognition = wakeRecognition;
        } catch (err) {
            console.warn('Wake word setup skipped:', err);
        }
    }

    function toggleListening() {
        if (!appState.speechRecognition) {
            const message = 'Speech recognition is not supported in this browser. Please use Chrome or Edge for voice input.';
            showToast(message, true);
            speakRobotNotice(message);
            return;
        }

        // Make sure audio context is active (browsers block auto-start)
        if (audioCtx.state === 'suspended') {
            audioCtx.resume();
        }

        if (appState.recognitionActive) {
            appState.speechRecognition.stop();
        } else {
            // Interrupt TTS speaking
            if (window.speechSynthesis && speechSynthesis.speaking) {
                speechSynthesis.cancel();
            }
            
            try {
                appState.speechRecognition.start();
            } catch (err) {
                console.warn('Recognition start skipped:', err);
            }
        }
    }

    // --- AI API Connection Handler ---
    async function processUserQuery(text, imageAttachment = null) {
        const trimmedText = text.trim();
        if ((!trimmedText && !imageAttachment) || appState.status === 'thinking') return;
        const userText = trimmedText || 'Please describe this image.';

        // 1. Post text to the chat transcript UI immediately
        appendMessage('user', userText, imageAttachment);
        updateComposerState(true);
        
        // 2. Validate API key
        if (!getActiveApiKey()) {
            const missingKeyMessage = `A ${getProviderLabel()} API key is required before I can answer. Please add it in Settings.`;
            playBeep('error');
            updateState('error');
            appendMessage('system', `<strong>Missing API Key:</strong> A ${getProviderLabel()} API Key is required to chat. Please click the <strong>Settings</strong> button at the top right to configure it.`);
            openSettingsModal();
            updateComposerState(false);
            speakRobotNotice(missingKeyMessage);
            return;
        }

        // 3. Set UI state to thinking
        updateState('thinking');

        // Add user query to context history
        const userParts = [{ text: userText }];
        if (imageAttachment) {
            userParts.push({
                inlineData: {
                    mimeType: imageAttachment.mimeType,
                    data: imageAttachment.base64
                }
            });
        }

        appState.history.push({
            role: 'user',
            parts: userParts
        });

        try {
            const aiText = settings.provider === 'groq'
                ? await callGroqApi()
                : await callGeminiApi();
            
            if (!aiText) {
                throw new Error(`${getProviderLabel()} API returned an empty response. Verify model or settings.`);
            }

            // Clean responses of heavy markdown formatting (e.g. nested lists) for cleaner speech
            const polishedText = cleanMarkdown(aiText);

            // Record response to history
            appState.history.push({
                role: 'model',
                parts: [{ text: aiText }] // Store original with markdown inside logs
            });

            // Trigger visual response and play voice
            appendMessage('assistant', polishedText);
            playBeep('success');
            speakText(polishedText);

        } catch (error) {
            console.error(`${getProviderLabel()} API Error:`, error);
            playBeep('error');
            updateState('error');
            
            // Clean up last user query if API failed so we don't pollute subsequent requests
            appState.history.pop();
            
            let displayError = error.message || `Failed to reach ${getProviderLabel()} API. Please check your internet connection.`;
            if (displayError.includes('API key')) {
                displayError = `Invalid API key provided. Please verify your ${getProviderLabel()} API key in settings.`;
            }
            
            appendMessage('system', `<strong>${getProviderLabel()} API Error:</strong> ${displayError}`);
            showToast('API Connection Error', true);
            updateComposerState(false);
        }
    }

    async function callGeminiApi() {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${settings.model}:generateContent?key=${settings.apiKey}`;
        const activeHistory = appState.history.slice(-12);
        const multilingualInstruction = getMultilingualInstruction();
        const requestPayload = {
            contents: activeHistory,
            systemInstruction: {
                parts: [{ text: `${settings.systemInstruction}\n\n${multilingualInstruction}\n\n${CURRENT_YEAR_CONTEXT}` }]
            },
            generationConfig: {
                temperature: parseFloat(settings.temperature),
                maxOutputTokens: 350
            }
        };

        if (settings.safetyFilter) {
            requestPayload.safetySettings = [
                { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
                { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
                { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
                { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' }
            ];
        }

        const response = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestPayload)
        });

        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error?.message || `HTTP error! status: ${response.status}`);
        }

        const data = await response.json();
        return data.candidates?.[0]?.content?.parts?.[0]?.text;
    }

    async function callGroqApi() {
        const endpoint = 'https://api.groq.com/openai/v1/chat/completions';
        const multilingualInstruction = getMultilingualInstruction();
        const requestModel = hasImageInHistory()
            ? getGroqVisionModel()
            : settings.groqModel;
        const messages = [
            { role: 'system', content: `${settings.systemInstruction}\n\n${multilingualInstruction}\n\n${CURRENT_YEAR_CONTEXT}` },
            ...appState.history.slice(-12).map(item => {
                const contentParts = convertPartsForGroq(item.parts || []);
                return {
                    role: item.role === 'model' ? 'assistant' : item.role,
                    content: contentParts.length === 1 && contentParts[0].type === 'text'
                        ? contentParts[0].text
                        : contentParts
                };
            })
        ];

        const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${settings.groqApiKey}`
            },
            body: JSON.stringify({
                model: requestModel,
                messages,
                temperature: parseFloat(settings.temperature),
                max_tokens: 350
            })
        });

        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error?.message || `HTTP error! status: ${response.status}`);
        }

        const data = await response.json();
        return data.choices?.[0]?.message?.content;
    }

    function convertPartsForGroq(parts) {
        return parts.map(part => {
            if (part.inlineData) {
                return {
                    type: 'image_url',
                    image_url: {
                        url: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`
                    }
                };
            }

            return {
                type: 'text',
                text: part.text || ''
            };
        }).filter(part => part.type !== 'text' || part.text.trim());
    }

    function hasImageInHistory() {
        return appState.history.slice(-12).some(item => {
            return (item.parts || []).some(part => part.inlineData);
        });
    }

    function getGroqVisionModel() {
        return isGroqVisionModel(settings.groqModel)
            ? settings.groqModel
            : 'meta-llama/llama-4-scout-17b-16e-instruct';
    }

    function isGroqVisionModel(model) {
        return model === 'meta-llama/llama-4-scout-17b-16e-instruct'
            || model === 'meta-llama/llama-4-maverick-17b-128e-instruct';
    }

    function getMultilingualInstruction() {
        const listeningLanguage = getLanguageName(settings.language);
        const replyLanguage = settings.responseLanguage === 'auto'
            ? 'the same language the user used most recently'
            : getLanguageName(settings.responseLanguage);

        return `The user may speak or type in many languages, including Malayalam, Tamil, Hindi, English, Telugu, Kannada, Bengali, Marathi, Gujarati, Urdu, Spanish, French, German, Arabic, Japanese, Korean, Chinese, or mixed Hinglish/Tanglish/Manglish. Detect the user's language. Reply in ${replyLanguage} unless the user asks for a different language. The current speech recognition language is ${listeningLanguage}; still respect the user's typed or spoken language when it is clear.`;
    }

    function getLanguageName(languageCode) {
        const languageNames = {
            'en-US': 'English',
            'en-IN': 'English',
            'en-GB': 'English',
            'hi-IN': 'Hindi',
            'ml-IN': 'Malayalam',
            'ta-IN': 'Tamil',
            'te-IN': 'Telugu',
            'kn-IN': 'Kannada',
            'bn-IN': 'Bengali',
            'mr-IN': 'Marathi',
            'gu-IN': 'Gujarati',
            'ur-IN': 'Urdu',
            'es-ES': 'Spanish',
            'fr-FR': 'French',
            'de-DE': 'German',
            'ar-SA': 'Arabic',
            'ja-JP': 'Japanese',
            'ko-KR': 'Korean',
            'zh-CN': 'Chinese'
        };

        return languageNames[languageCode] || languageCode || 'English';
    }

    function getActiveApiKey() {
        return settings.provider === 'groq' ? settings.groqApiKey : settings.apiKey;
    }

    function getProviderLabel() {
        return settings.provider === 'groq' ? 'Groq' : 'Gemini';
    }

    // --- Web Speech Synthesis (Text-to-Speech) ---
    function populateVoiceList() {
        if (!window.speechSynthesis) return;
        
        // Fetch voices
        appState.voices = speechSynthesis.getVoices();
        
        // Clear previous options
        voiceSelect.innerHTML = '<option value="default">Default System Voice</option>';

        const selectedLanguage = getVoicePickerLanguage();
        const selectedBaseLanguage = selectedLanguage.split('-')[0];
        const matchingVoices = appState.voices.filter(voice => voice.lang === selectedLanguage);
        const relatedVoices = appState.voices.filter(voice => {
            return voice.lang !== selectedLanguage && voice.lang.split('-')[0] === selectedBaseLanguage;
        });
        const fallbackVoices = appState.voices.filter(voice => {
            return voice.lang !== selectedLanguage && voice.lang.split('-')[0] !== selectedBaseLanguage;
        });
        const orderedVoices = [...matchingVoices, ...relatedVoices, ...fallbackVoices];
        
        // Add voices to select menu
        orderedVoices.forEach(voice => {
            const option = document.createElement('option');
            option.value = voice.voiceURI;
            const recommended = voice.lang === selectedLanguage || voice.lang.split('-')[0] === selectedBaseLanguage
                ? ' [Recommended]'
                : '';
            option.textContent = `${voice.name} (${voice.lang})${voice.default ? ' [Default]' : ''}${recommended}`;
            
            // Highlight selected
            if (settings.voiceURI === voice.voiceURI) {
                option.selected = true;
            }
            
            voiceSelect.appendChild(option);
        });
    }

    function speakText(text) {
        if (!window.speechSynthesis) {
            updateState('idle');
            updateComposerState(false);
            return;
        }

        // If muted, jump straight back to idle
        if (settings.isMuted) {
            updateState('idle');
            updateComposerState(false);
            return;
        }

        // Clear existing synthesis speak queue
        speechSynthesis.cancel();

        // Standardize clean text for pronunciation (remove URLs or code blocks)
        const speechFriendlyText = makeSpeechFriendly(text);

        const utterance = new SpeechSynthesisUtterance(speechFriendlyText);
        applySpeechSettingsToUtterance(utterance, text);

        // Bind event hooks
        utterance.onstart = () => {
            updateState('speaking');
            setRobotSpeech(makeRobotBubbleText(text));
        };

        utterance.onend = () => {
            updateState('idle');
            updateComposerState(false);
        };

        utterance.onerror = (e) => {
            // Speech syntheses cancel/aborted is normal behavior when clicking mic button
            if (e.error !== 'interrupted') {
                console.error('SpeechSynthesis error:', e);
                updateState('error');
            } else {
                updateState('idle');
            }
            updateComposerState(false);
        };

        appState.speechUtterance = utterance;
        speechSynthesis.speak(utterance);
    }

    function speakRobotNotice(text) {
        if (!window.speechSynthesis || settings.isMuted) {
            setRobotSpeech(makeRobotBubbleText(text));
            return;
        }

        speechSynthesis.cancel();
        const speechFriendlyText = makeSpeechFriendly(text);
        const utterance = new SpeechSynthesisUtterance(speechFriendlyText);
        applySpeechSettingsToUtterance(utterance, text);

        utterance.onstart = () => {
            updateState('speaking');
            setRobotSpeech(makeRobotBubbleText(text));
        };

        utterance.onend = () => {
            updateState('idle');
        };

        utterance.onerror = () => {
            updateState('idle');
        };

        speechSynthesis.speak(utterance);
    }

    function applySpeechSettingsToUtterance(utterance, text) {
        const speechLanguage = resolveSpeechLanguageForText(text);
        utterance.rate = parseFloat(settings.rate);
        utterance.pitch = parseFloat(settings.pitch);
        utterance.lang = speechLanguage;

        const configuredVoice = settings.voiceURI !== 'default'
            ? appState.voices.find(voice => voice.voiceURI === settings.voiceURI)
            : null;

        utterance.voice = configuredVoice || getBestVoiceForLanguage(speechLanguage);
    }

    function getVoicePickerLanguage() {
        return settings.responseLanguage && settings.responseLanguage !== 'auto'
            ? settings.responseLanguage
            : settings.language || 'en-US';
    }

    function resolveSpeechLanguageForText(text) {
        if (settings.responseLanguage && settings.responseLanguage !== 'auto') {
            return settings.responseLanguage;
        }

        return detectLanguageFromText(text) || settings.language || 'en-US';
    }

    function getBestVoiceForLanguage(languageCode) {
        if (!appState.voices.length) return null;

        const baseLanguage = languageCode.split('-')[0];
        return appState.voices.find(voice => voice.lang === languageCode)
            || appState.voices.find(voice => voice.lang.split('-')[0] === baseLanguage)
            || null;
    }

    function detectLanguageFromText(text) {
        const compactText = (text || '').replace(/\s+/g, '');
        if (!compactText) return '';

        const languagePatterns = [
            { code: 'ml-IN', pattern: /[\u0D00-\u0D7F]/ },
            { code: 'ta-IN', pattern: /[\u0B80-\u0BFF]/ },
            { code: 'te-IN', pattern: /[\u0C00-\u0C7F]/ },
            { code: 'kn-IN', pattern: /[\u0C80-\u0CFF]/ },
            { code: 'bn-IN', pattern: /[\u0980-\u09FF]/ },
            { code: 'gu-IN', pattern: /[\u0A80-\u0AFF]/ },
            { code: 'ur-IN', pattern: /[\u0600-\u06FF]/ },
            { code: 'ja-JP', pattern: /[\u3040-\u30FF]/ },
            { code: 'ko-KR', pattern: /[\uAC00-\uD7AF]/ },
            { code: 'zh-CN', pattern: /[\u4E00-\u9FFF]/ }
        ];

        const detectedPattern = languagePatterns.find(item => item.pattern.test(compactText));
        if (detectedPattern) return detectedPattern.code;

        if (/[\u0900-\u097F]/.test(compactText)) {
            return settings.language && ['hi-IN', 'mr-IN'].includes(settings.language)
                ? settings.language
                : 'hi-IN';
        }

        return '';
    }

    function stopSpeaking() {
        if (window.speechSynthesis) {
            speechSynthesis.cancel();
            updateState('idle');
            updateComposerState(false);
        }
    }

    function toggleMute() {
        settings.isMuted = !settings.isMuted;
        setStoredSetting('muted', settings.isMuted);
        
        if (settings.isMuted) {
            volumeUpIcon.classList.add('hidden');
            volumeMuteIcon.classList.remove('hidden');
            ttsMuteBtn.classList.add('active');
            ttsMuteBtn.title = 'Unmute Speech Output';
            
            // Instantly stop playing speech
            stopSpeaking();
            showToast('NOVA Voice Muted');
        } else {
            volumeUpIcon.classList.remove('hidden');
            volumeMuteIcon.classList.add('hidden');
            ttsMuteBtn.classList.remove('active');
            ttsMuteBtn.title = 'Mute Speech Output';
            showToast('NOVA Voice Unmuted');
        }
    }

    // --- Text Utilities ---
    function cleanMarkdown(rawText) {
        // Fast regex scrubbing for excessive headers, asterisk bolding, blockquotes
        let clean = rawText
            .replace(/\*\*(.*?)\*\*/g, '$1') // Bold asterisks
            .replace(/\*(.*?)\*/g, '$1')     // Italics
            .replace(/`(.*?)`/g, '$1')       // Inline code
            .replace(/^#+\s+/gm, '')          // Markdown headers
            .replace(/^\s*[-*+]\s+/gm, '• ') // Standard bullet lists
            .trim();
        return clean;
    }

    function makeSpeechFriendly(text) {
        // Strip out code tags, block links, custom HTML entirely
        return text
            .replace(/https?:\/\/\S+/gi, 'URL') // Pronounce URLs as 'URL'
            .replace(/<code>.*?<\/code>/gi, 'code block')
            .replace(/<[^>]*>/g, '') // Strip HTML tags
            .replace(/([A-Z]{3,})/g, ' $1 ') // Add spacing to full acronyms
            .replace(/[•*\-]/g, ' ') // Remove bullets
            .trim();
    }

    function makeRobotBubbleText(text) {
        const compactText = makeSpeechFriendly(text).replace(/\s+/g, ' ').trim();
        const shortText = compactText.length > 110 ? `${compactText.slice(0, 107).trim()}...` : compactText;
        return escapeHtml(shortText || 'Ready when you are.');
    }

    function escapeHtml(text) {
        return text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    // --- Chat Transcript UI Helpers ---
    function appendMessage(role, text, imageAttachment = null) {
        const messageDiv = document.createElement('div');
        messageDiv.classList.add('message', `${role}-msg`);

        // Avatar SVG definition
        let avatarSVG = '';
        if (role === 'user') {
            avatarSVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="icon-avatar"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
        } else if (role === 'assistant') {
            avatarSVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="icon-avatar"><path d="M12 2a10 10 0 0 1 10 10c0 5.523-4.477 10-10 10S2 17.523 2 12A10 10 0 0 1 12 2z"/><path d="M12 6v12"/><path d="M8 10h8"/></svg>`;
        } else { // system
            avatarSVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="icon-avatar"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`;
        }

        const formattedText = formatMessageText(role, text);
        const imageMarkup = imageAttachment
            ? `<img class="message-image" src="${imageAttachment.dataUrl}" alt="${escapeHtml(imageAttachment.name || 'Uploaded image')}">`
            : '';

        messageDiv.innerHTML = `
            <div class="msg-avatar">${avatarSVG}</div>
            <div class="msg-bubble">
                ${imageMarkup}
                <p>${formattedText}</p>
                ${role !== 'system' ? `
                    <div class="bubble-actions">
                        <button class="copy-bubble-btn" title="Copy to clipboard">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="icon-sm"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                        </button>
                    </div>
                ` : ''}
            </div>
        `;

        chatMessages.appendChild(messageDiv);
        
        // Scroll to newest message
        chatMessages.scrollTop = chatMessages.scrollHeight;

        // Attach event listener for copy to clipboard
        const copyBtn = messageDiv.querySelector('.copy-bubble-btn');
        if (copyBtn) {
            copyBtn.addEventListener('click', () => {
                navigator.clipboard.writeText(text).then(() => {
                    showToast('Copied to clipboard!');
                }).catch(err => {
                    console.error('Failed to copy text:', err);
                });
            });
        }
    }

    function formatMessageText(role, text) {
        if (role === 'system') {
            return text.replace(/\n/g, '<br>');
        }

        const escapedText = escapeHtml(text);

        return escapedText.replace(/\n/g, '<br>');
    }

    function updateComposerState(isBusy) {
        chatInput.disabled = isBusy;
        chatSendBtn.disabled = isBusy;
        imageUploadBtn.disabled = isBusy;
        chatInputForm.classList.toggle('is-busy', isBusy);
    }

    function submitTypedMessage(event) {
        event.preventDefault();
        const message = chatInput.value.trim();
        const imageAttachment = appState.pendingImage;
        if (!message && !imageAttachment) return;

        if (appState.recognitionActive && appState.speechRecognition) {
            appState.speechRecognition.stop();
        }

        if (window.speechSynthesis && speechSynthesis.speaking) {
            speechSynthesis.cancel();
        }

        chatInput.value = '';
        clearPendingImage();
        processUserQuery(message, imageAttachment);
    }

    function handleImageUpload(event) {
        const file = event.target.files?.[0];
        if (!file) return;

        if (!file.type.startsWith('image/')) {
            showToast('Please choose an image file.', true);
            imageUploadInput.value = '';
            return;
        }

        if (file.size > 4 * 1024 * 1024) {
            showToast('Please choose an image under 4 MB.', true);
            imageUploadInput.value = '';
            return;
        }

        const reader = new FileReader();
        reader.onload = () => {
            const dataUrl = reader.result;
            const base64 = String(dataUrl).split(',')[1] || '';
            appState.pendingImage = {
                name: file.name,
                mimeType: file.type,
                dataUrl,
                base64
            };
            renderImagePreview();
            chatInput.placeholder = 'Ask NOVA about this photo...';
            chatInput.focus();
        };
        reader.onerror = () => {
            showToast('Could not read that image.', true);
        };
        reader.readAsDataURL(file);
    }

    function renderImagePreview() {
        if (!appState.pendingImage) {
            imagePreview.classList.add('hidden');
            imagePreviewThumb.removeAttribute('src');
            imagePreviewName.innerText = 'Selected image';
            return;
        }

        imagePreviewThumb.src = appState.pendingImage.dataUrl;
        imagePreviewName.innerText = appState.pendingImage.name || 'Selected image';
        imagePreview.classList.remove('hidden');
    }

    function clearPendingImage() {
        appState.pendingImage = null;
        imageUploadInput.value = '';
        chatInput.placeholder = 'Message NOVA...';
        renderImagePreview();
    }

    // --- Settings Modal Logic ---
    function openSettingsModal() {
        // Load current inputs to modal forms
        providerSelect.value = settings.provider;
        apiKeyInput.value = settings.apiKey;
        groqApiKeyInput.value = settings.groqApiKey;
        modelSelect.value = settings.model;
        groqModelSelect.value = settings.groqModel;
        languageSelect.value = settings.language;
        responseLanguageSelect.value = settings.responseLanguage;
        voiceSelect.value = settings.voiceURI;
        rateSlider.value = settings.rate;
        rateValue.innerText = settings.rate;
        pitchSlider.value = settings.pitch;
        pitchValue.innerText = settings.pitch;
        tempSlider.value = settings.temperature;
        tempValue.innerText = settings.temperature;
        systemInstructionInput.value = settings.systemInstruction;
        safeSearchCheckbox.checked = settings.safetyFilter;

        settingsModal.classList.remove('hidden');
    }

    function closeSettingsModal() {
        settingsModal.classList.add('hidden');
    }

    function saveSettings() {
        settings.provider = providerSelect.value;
        settings.apiKey = apiKeyInput.value.trim();
        settings.groqApiKey = groqApiKeyInput.value.trim();
        settings.model = modelSelect.value;
        settings.groqModel = groqModelSelect.value;
        settings.language = languageSelect.value;
        settings.responseLanguage = responseLanguageSelect.value;
        settings.voiceURI = voiceSelect.value;
        settings.rate = parseFloat(rateSlider.value);
        settings.pitch = parseFloat(pitchSlider.value);
        settings.temperature = parseFloat(tempSlider.value);
        settings.systemInstruction = normalizeSystemInstruction(systemInstructionInput.value.trim());
        settings.safetyFilter = safeSearchCheckbox.checked;

        // Persist configurations
        setStoredSetting('provider', settings.provider);
        setStoredSetting('apiKey', settings.apiKey);
        setStoredSetting('groqApiKey', settings.groqApiKey);
        setStoredSetting('model', settings.model);
        setStoredSetting('groqModel', settings.groqModel);
        setStoredSetting('language', settings.language);
        setStoredSetting('responseLanguage', settings.responseLanguage);
        setStoredSetting('voiceURI', settings.voiceURI);
        setStoredSetting('rate', settings.rate);
        setStoredSetting('pitch', settings.pitch);
        setStoredSetting('temperature', settings.temperature);
        setStoredSetting('systemInstruction', settings.systemInstruction);
        setStoredSetting('safetyFilter', settings.safetyFilter);

        closeSettingsModal();
        updateConnectionUI();
        showToast('Settings saved successfully!');
        playBeep('success');
    }

    function resetSettings() {
        if (confirm('Are you sure you want to restore default NOVA configurations?')) {
            settings = { ...DEFAULT_SETTINGS };
            
            // Retain API keys even on general reset for convenience
            const storedKey = getStoredSetting('apiKey') || '';
            const storedGroqKey = getStoredSetting('groqApiKey') || '';
            settings.apiKey = storedKey;
            settings.groqApiKey = storedGroqKey;
            
            // Sync values to DOM controls
            providerSelect.value = settings.provider;
            apiKeyInput.value = settings.apiKey;
            groqApiKeyInput.value = settings.groqApiKey;
            modelSelect.value = settings.model;
            groqModelSelect.value = settings.groqModel;
            languageSelect.value = settings.language;
            responseLanguageSelect.value = settings.responseLanguage;
            voiceSelect.value = settings.voiceURI;
            rateSlider.value = settings.rate;
            rateValue.innerText = settings.rate;
            pitchSlider.value = settings.pitch;
            pitchValue.innerText = settings.pitch;
            tempSlider.value = settings.temperature;
            tempValue.innerText = settings.temperature;
            systemInstructionInput.value = settings.systemInstruction;
            safeSearchCheckbox.checked = settings.safetyFilter;

            setStoredSetting('systemInstruction', settings.systemInstruction);

            showToast('Settings reset to defaults');
        }
    }

    function loadSettings() {
        // Fetch keys from local storage
        settings.provider = getStoredSetting('provider') || 'gemini';
        settings.apiKey = getStoredSetting('apiKey') || '';
        settings.groqApiKey = getStoredSetting('groqApiKey') || '';
        settings.model = getStoredSetting('model') || 'gemini-2.5-flash';
        settings.groqModel = getStoredSetting('groqModel') || 'llama-3.3-70b-versatile';
        settings.language = getStoredSetting('language') || 'en-US';
        settings.responseLanguage = getStoredSetting('responseLanguage') || 'auto';
        settings.voiceURI = getStoredSetting('voiceURI') || 'default';
        settings.rate = parseFloat(getStoredSetting('rate')) || 1.0;
        settings.pitch = parseFloat(getStoredSetting('pitch')) || 1.0;
        settings.temperature = parseFloat(getStoredSetting('temperature')) || 0.7;
        settings.systemInstruction = normalizeSystemInstruction(getStoredSetting('systemInstruction'));
        setStoredSetting('systemInstruction', settings.systemInstruction);
        
        const storedSafety = getStoredSetting('safetyFilter');
        settings.safetyFilter = storedSafety !== null ? storedSafety === 'true' : true;

        const storedMute = getStoredSetting('muted');
        settings.isMuted = storedMute !== null ? storedMute === 'true' : false;

        // Apply visual mute buttons state
        if (settings.isMuted) {
            volumeUpIcon.classList.add('hidden');
            volumeMuteIcon.classList.remove('hidden');
            ttsMuteBtn.classList.add('active');
        }
    }

    function updateConnectionUI() {
        if (!getActiveApiKey()) {
            connectionStatusDot.className = 'pulse-indicator status-dot red';
            connectionStatusText.innerText = `${getProviderLabel()} Key Missing`;
        } else {
            connectionStatusDot.className = 'pulse-indicator status-dot green';
            connectionStatusText.innerText = `${getProviderLabel()} Ready`;
        }
    }

    function clearChatHistory() {
        if (confirm('Clear entire conversational history?')) {
            appState.history = [];
            // Remove all nodes except first welcome bubble
            const messageNodes = chatMessages.querySelectorAll('.message');
            messageNodes.forEach((node, index) => {
                if (index > 0) node.remove();
            });
            stopSpeaking();
            showToast('Chat transcript cleared');
        }
    }

    // --- UI Toasts Manager ---
    let toastTimeout = null;
    function showToast(message, isError = false) {
        clearTimeout(toastTimeout);
        toastMessage.innerText = message;
        
        if (isError) {
            toast.classList.add('error-toast');
        } else {
            toast.classList.remove('error-toast');
        }

        toast.classList.remove('hidden');
        
        toastTimeout = setTimeout(() => {
            toast.classList.add('hidden');
        }, 3000);
    }

    // --- Event Listeners Hooks ---

    // Toggle recording voice
    assistantOrb.addEventListener('click', toggleListening);
    visualizerWrapper.addEventListener('click', (event) => {
        if (assistantOrb.contains(event.target)) return;
        if (robotSpeechPanel && robotSpeechPanel.contains(event.target)) return;
        toggleListening();
    });
    if (robotSpeechPanel) {
        robotSpeechPanel.addEventListener('click', () => {
            speakRobotNotice("Hello! I'm NOVA, your AI assistant. Ask me anything.");
        });
    }
    micTriggerBtn.addEventListener('click', toggleListening);
    
    // Stop Synthesis speaking
    ttsInterruptBtn.addEventListener('click', stopSpeaking);
    
    // Mute/Unmute speech volume
    ttsMuteBtn.addEventListener('click', toggleMute);

    // Modal view handlers
    settingsToggleBtn.addEventListener('click', openSettingsModal);
    settingsCloseBtn.addEventListener('click', closeSettingsModal);
    
    // Save/Reset settings handlers
    settingsSaveBtn.addEventListener('click', saveSettings);
    settingsResetBtn.addEventListener('click', resetSettings);
    
    // Reset conversation log
    clearChatBtn.addEventListener('click', clearChatHistory);
    chatInputForm.addEventListener('submit', submitTypedMessage);
    imageUploadBtn.addEventListener('click', () => imageUploadInput.click());
    imageUploadInput.addEventListener('change', handleImageUpload);
    removeImageBtn.addEventListener('click', clearPendingImage);

    // Mask/Unmask API key text
    toggleKeyVisibility.addEventListener('click', () => {
        const isPassword = apiKeyInput.type === 'password';
        apiKeyInput.type = isPassword ? 'text' : 'password';
        
        const svgIcon = toggleKeyVisibility.querySelector('svg');
        if (isPassword) {
            // eye-off icon
            svgIcon.innerHTML = `<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>`;
        } else {
            // eye icon
            svgIcon.innerHTML = `<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>`;
        }
    });

    toggleGroqKeyVisibility.addEventListener('click', () => {
        const isPassword = groqApiKeyInput.type === 'password';
        groqApiKeyInput.type = isPassword ? 'text' : 'password';

        const svgIcon = toggleGroqKeyVisibility.querySelector('svg');
        if (isPassword) {
            svgIcon.innerHTML = `<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>`;
        } else {
            svgIcon.innerHTML = `<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>`;
        }
    });

    providerSelect.addEventListener('change', () => {
        settings.provider = providerSelect.value;
        updateConnectionUI();
    });

    languageSelect.addEventListener('change', () => {
        settings.language = languageSelect.value;
        if (settings.responseLanguage === 'auto') {
            settings.voiceURI = 'default';
        }
        if (appState.speechRecognition) {
            appState.speechRecognition.lang = settings.language;
        }
        if (appState.wakeRecognition) {
            appState.wakeRecognition.lang = settings.language;
        }
        populateVoiceList();
        showToast(`Speech language set to ${getLanguageName(settings.language)}`);
    });

    responseLanguageSelect.addEventListener('change', () => {
        settings.responseLanguage = responseLanguageSelect.value;
        settings.voiceURI = 'default';
        populateVoiceList();

        const message = settings.responseLanguage === 'auto'
            ? 'NOVA will reply in your language'
            : `NOVA will reply in ${getLanguageName(settings.responseLanguage)}`;
        showToast(message);
    });

    // Form value labels updates on slide
    rateSlider.addEventListener('input', () => { rateValue.innerText = rateSlider.value; });
    pitchSlider.addEventListener('input', () => { pitchValue.innerText = pitchSlider.value; });
    tempSlider.addEventListener('input', () => { tempValue.innerText = tempSlider.value; });

    // Keyboard Shortcuts Listener
    window.addEventListener('keydown', (e) => {
        // Exclude keyboard trigger when focusing an input block or text area
        const focused = document.activeElement.tagName.toLowerCase();
        if (focused === 'input' || focused === 'textarea' || focused === 'select') {
            return;
        }

        // Spacebar toggles mic
        if (e.code === 'Space') {
            e.preventDefault(); // Prevent page scroll
            toggleListening();
        }
        
        // Escape closes settings modal
        if (e.code === 'Escape' && !settingsModal.classList.contains('hidden')) {
            closeSettingsModal();
        }
    });
});
