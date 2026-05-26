/**
 * NOVA Voice Assistant - Core Logic
 * Incorporates: STT (SpeechRecognition), TTS (SpeechSynthesis), Gemini API, Conversation History & Visualizer State Engine
 */

document.addEventListener('DOMContentLoaded', () => {
    const CURRENT_YEAR_CONTEXT = 'Current date context: the present year is 2026.';

    // --- Application State ---
    const appState = {
        status: 'idle', // 'idle' | 'listening' | 'thinking' | 'speaking' | 'error'
        history: [],    // Stores chat log for Gemini context: [{role: 'user'|'model', parts: [{text: String}]}]
        speechRecognition: null,
        speechUtterance: null,
        voices: [],
        recognitionActive: false,
        lastRecognizedText: '',
        interrupted: false
    };

    // --- Configuration Defaults & Storage ---
    const DEFAULT_SETTINGS = {
        apiKey: '',
        model: 'gemini-2.5-flash',
        voiceURI: 'default',
        rate: 1.0,
        pitch: 1.0,
        systemInstruction: "You are NOVA, a highly intelligent, premium, and concise AI voice assistant. Current date context: the present year is 2026. Keep answers brief (typically 1 to 3 short sentences, max 60 words) because they will be read aloud to the user. Speak naturally and conversationally. Avoid listing bullet points or markdown unless explicitly asked.",
        temperature: 0.7,
        safetyFilter: true,
        isMuted: false
    };

    let settings = { ...DEFAULT_SETTINGS };

    // --- DOM Elements ---
    const assistantOrb = document.getElementById('assistant-orb');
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
    
    const apiKeyInput = document.getElementById('api-key-input');
    const toggleKeyVisibility = document.getElementById('toggle-key-visibility');
    const modelSelect = document.getElementById('model-select');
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

    // --- Status and UI Manager ---
    function updateState(newState) {
        appState.status = newState;
        
        // Remove all states
        assistantOrb.classList.remove('state-idle', 'state-listening', 'state-thinking', 'state-speaking', 'state-error');
        assistantOrb.classList.add(`state-${newState}`);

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
                liveTranscriptBar.classList.remove('hidden');
                break;
            case 'thinking':
                thinkIconSvg.classList.remove('hidden');
                audioWaveContainer.classList.add('hidden');
                assistantStatus.innerText = 'Thinking...';
                assistantStatus.style.background = 'linear-gradient(135deg, var(--color-pink), #ffffff)';
                assistantStatus.style.webkitBackgroundClip = 'text';
                assistantInstruction.innerText = 'Consulting Gemini API';
                liveTranscriptBar.classList.add('hidden');
                break;
            case 'speaking':
                speakIconSvg.classList.remove('hidden');
                audioWaveContainer.classList.remove('hidden');
                assistantStatus.innerText = 'NOVA Speaking';
                assistantStatus.style.background = 'linear-gradient(135deg, var(--color-purple), #ffffff)';
                assistantStatus.style.webkitBackgroundClip = 'text';
                assistantInstruction.innerText = 'Press the mic button to interrupt';
                liveTranscriptBar.classList.add('hidden');
                break;
            case 'error':
                micIconSvg.classList.remove('hidden');
                audioWaveContainer.classList.add('hidden');
                assistantStatus.innerText = 'Error Occurred';
                assistantStatus.style.background = 'linear-gradient(135deg, var(--color-red), #ffffff)';
                assistantStatus.style.webkitBackgroundClip = 'text';
                assistantInstruction.innerText = 'Tap to try again';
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
        recognition.lang = 'en-US';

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
            
            // If we successfully recorded speech, trigger Gemini API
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

    function toggleListening() {
        if (!appState.speechRecognition) {
            showToast('Speech recognition not supported in this browser.', true);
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

    // --- Gemini API Connection Handler ---
    async function processUserQuery(text) {
        const trimmedText = text.trim();
        if (!trimmedText || appState.status === 'thinking') return;

        // 1. Post text to the chat transcript UI immediately
        appendMessage('user', trimmedText);
        updateComposerState(true);
        
        // 2. Validate API key
        if (!settings.apiKey) {
            playBeep('error');
            updateState('error');
            appendMessage('system', '<strong>Missing API Key:</strong> A Gemini API Key is required to chat. Please click the <strong>Settings</strong> button at the top right to configure it.');
            openSettingsModal();
            updateComposerState(false);
            return;
        }

        // 3. Set UI state to thinking
        updateState('thinking');

        // Add user query to context history
        appState.history.push({
            role: 'user',
            parts: [{ text: trimmedText }]
        });

        // 4. Construct Request Headers & Body
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${settings.model}:generateContent?key=${settings.apiKey}`;
        
        // Cap context history to last 12 messages to manage API limit tokens
        const activeHistory = appState.history.slice(-12);
        
        const requestPayload = {
            contents: activeHistory,
            systemInstruction: {
                parts: [{ text: `${settings.systemInstruction}\n\n${CURRENT_YEAR_CONTEXT}` }]
            },
            generationConfig: {
                temperature: parseFloat(settings.temperature),
                maxOutputTokens: 350
            }
        };

        // Add safety settings if safeSearch is checked
        if (settings.safetyFilter) {
            requestPayload.safetySettings = [
                { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
                { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
                { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
                { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' }
            ];
        }

        try {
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
            
            // Extract AI content safely
            const aiText = data.candidates?.[0]?.content?.parts?.[0]?.text;
            
            if (!aiText) {
                throw new Error('Gemini API returned an empty response. Verify safety filters or settings.');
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
            console.error('Gemini API Error:', error);
            playBeep('error');
            updateState('error');
            
            // Clean up last user query if API failed so we don't pollute subsequent requests
            appState.history.pop();
            
            let displayError = error.message || 'Failed to reach Gemini API. Please check your internet connection.';
            if (displayError.includes('API key')) {
                displayError = 'Invalid API key provided. Please verify your Gemini API key in settings.';
            }
            
            appendMessage('system', `<strong>Gemini API Error:</strong> ${displayError}`);
            showToast('API Connection Error', true);
            updateComposerState(false);
        }
    }

    // --- Web Speech Synthesis (Text-to-Speech) ---
    function populateVoiceList() {
        if (!window.speechSynthesis) return;
        
        // Fetch voices
        appState.voices = speechSynthesis.getVoices();
        
        // Clear previous options
        voiceSelect.innerHTML = '<option value="default">Default System Voice</option>';
        
        // Add voices to select menu
        appState.voices.forEach(voice => {
            const option = document.createElement('option');
            option.value = voice.voiceURI;
            option.textContent = `${voice.name} (${voice.lang})${voice.default ? ' [Default]' : ''}`;
            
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
        
        // Apply configurations
        utterance.rate = parseFloat(settings.rate);
        utterance.pitch = parseFloat(settings.pitch);

        // Bind voice
        if (settings.voiceURI !== 'default') {
            const selectVoice = appState.voices.find(v => v.voiceURI === settings.voiceURI);
            if (selectVoice) utterance.voice = selectVoice;
        }

        // Bind event hooks
        utterance.onstart = () => {
            updateState('speaking');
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

    function stopSpeaking() {
        if (window.speechSynthesis) {
            speechSynthesis.cancel();
            updateState('idle');
            updateComposerState(false);
        }
    }

    function toggleMute() {
        settings.isMuted = !settings.isMuted;
        localStorage.setItem('aura_muted', settings.isMuted);
        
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

    // --- Chat Transcript UI Helpers ---
    function appendMessage(role, text) {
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

        messageDiv.innerHTML = `
            <div class="msg-avatar">${avatarSVG}</div>
            <div class="msg-bubble">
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

        const escapedText = text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');

        return escapedText.replace(/\n/g, '<br>');
    }

    function updateComposerState(isBusy) {
        chatInput.disabled = isBusy;
        chatSendBtn.disabled = isBusy;
        chatInputForm.classList.toggle('is-busy', isBusy);
    }

    function submitTypedMessage(event) {
        event.preventDefault();
        const message = chatInput.value.trim();
        if (!message) return;

        if (appState.recognitionActive && appState.speechRecognition) {
            appState.speechRecognition.stop();
        }

        if (window.speechSynthesis && speechSynthesis.speaking) {
            speechSynthesis.cancel();
        }

        chatInput.value = '';
        processUserQuery(message);
    }

    // --- Settings Modal Logic ---
    function openSettingsModal() {
        // Load current inputs to modal forms
        apiKeyInput.value = settings.apiKey;
        modelSelect.value = settings.model;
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
        settings.apiKey = apiKeyInput.value.trim();
        settings.model = modelSelect.value;
        settings.voiceURI = voiceSelect.value;
        settings.rate = parseFloat(rateSlider.value);
        settings.pitch = parseFloat(pitchSlider.value);
        settings.temperature = parseFloat(tempSlider.value);
        settings.systemInstruction = systemInstructionInput.value.trim();
        settings.safetyFilter = safeSearchCheckbox.checked;

        // Persist configurations
        localStorage.setItem('aura_apiKey', settings.apiKey);
        localStorage.setItem('aura_model', settings.model);
        localStorage.setItem('aura_voiceURI', settings.voiceURI);
        localStorage.setItem('aura_rate', settings.rate);
        localStorage.setItem('aura_pitch', settings.pitch);
        localStorage.setItem('aura_temperature', settings.temperature);
        localStorage.setItem('aura_systemInstruction', settings.systemInstruction);
        localStorage.setItem('aura_safetyFilter', settings.safetyFilter);

        closeSettingsModal();
        updateConnectionUI();
        showToast('Settings saved successfully!');
        playBeep('success');
    }

    function resetSettings() {
        if (confirm('Are you sure you want to restore default NOVA configurations?')) {
            settings = { ...DEFAULT_SETTINGS };
            
            // Retain API key even on general reset for convenience
            const storedKey = localStorage.getItem('aura_apiKey') || '';
            settings.apiKey = storedKey;
            
            // Sync values to DOM controls
            apiKeyInput.value = settings.apiKey;
            modelSelect.value = settings.model;
            voiceSelect.value = settings.voiceURI;
            rateSlider.value = settings.rate;
            rateValue.innerText = settings.rate;
            pitchSlider.value = settings.pitch;
            pitchValue.innerText = settings.pitch;
            tempSlider.value = settings.temperature;
            tempValue.innerText = settings.temperature;
            systemInstructionInput.value = settings.systemInstruction;
            safeSearchCheckbox.checked = settings.safetyFilter;

            localStorage.setItem('aura_systemInstruction', settings.systemInstruction);

            showToast('Settings reset to defaults');
        }
    }

    function loadSettings() {
        // Fetch keys from local storage
        settings.apiKey = localStorage.getItem('aura_apiKey') || '';
        settings.model = localStorage.getItem('aura_model') || 'gemini-2.5-flash';
        settings.voiceURI = localStorage.getItem('aura_voiceURI') || 'default';
        settings.rate = parseFloat(localStorage.getItem('aura_rate')) || 1.0;
        settings.pitch = parseFloat(localStorage.getItem('aura_pitch')) || 1.0;
        settings.temperature = parseFloat(localStorage.getItem('aura_temperature')) || 0.7;
        settings.systemInstruction = localStorage.getItem('aura_systemInstruction') || DEFAULT_SETTINGS.systemInstruction;
        if (settings.systemInstruction.includes('Archana Chat') || settings.systemInstruction.includes('Archana')) {
            settings.systemInstruction = settings.systemInstruction
                .replaceAll('Archana Chat', 'NOVA')
                .replaceAll('Archana', 'NOVA');
            localStorage.setItem('aura_systemInstruction', settings.systemInstruction);
        }
        
        const storedSafety = localStorage.getItem('aura_safetyFilter');
        settings.safetyFilter = storedSafety !== null ? storedSafety === 'true' : true;

        const storedMute = localStorage.getItem('aura_muted');
        settings.isMuted = storedMute !== null ? storedMute === 'true' : false;

        // Apply visual mute buttons state
        if (settings.isMuted) {
            volumeUpIcon.classList.add('hidden');
            volumeMuteIcon.classList.remove('hidden');
            ttsMuteBtn.classList.add('active');
        }
    }

    function updateConnectionUI() {
        if (!settings.apiKey) {
            connectionStatusDot.className = 'pulse-indicator status-dot red';
            connectionStatusText.innerText = 'Key Missing';
        } else {
            connectionStatusDot.className = 'pulse-indicator status-dot green';
            connectionStatusText.innerText = 'Operational';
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
const wakeRecognition = new webkitSpeechRecognition();

wakeRecognition.continuous = true;

wakeRecognition.lang = "en-US";

wakeRecognition.onresult = function(event) {

    const transcript =
    event.results[event.results.length - 1][0]
    .transcript
    .toLowerCase();

    console.log("Heard:", transcript);

    if(transcript.includes("hey nova")) {

        alert("NOVA Activated!");

        startListening();

    }
};

wakeRecognition.start();
function startListening() {

    recognition.start();

}
