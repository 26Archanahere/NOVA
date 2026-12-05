(() => {
    'use strict';

    const DEFAULT_SETTINGS = {
        speechEnabled: true,
        language: 'en-US',
        voiceURI: '',
        rate: 1,
        pitch: 1
    };

    const state = {
        conversationId: null,
        conversations: [],
        busy: false,
        speechRecognition: null,
        finalTranscript: '',
        speaking: false,
        voices: [],
        settings: { ...DEFAULT_SETTINGS }
    };

    const elements = {
        app: document.getElementById('nova-app'),
        sidebar: document.getElementById('sidebar'),
        sidebarOpen: document.getElementById('sidebar-open'),
        sidebarClose: document.getElementById('sidebar-close'),
        sidebarBackdrop: document.getElementById('sidebar-backdrop'),
        newChat: document.getElementById('new-chat-button'),
        conversationList: document.getElementById('conversation-list'),
        historyEmpty: document.getElementById('history-empty'),
        conversationTitle: document.getElementById('conversation-title'),
        connectionStatus: document.getElementById('connection-status'),
        connectionLabel: document.getElementById('connection-label'),
        headerOrb: document.getElementById('header-orb'),
        conversationView: document.getElementById('conversation-view'),
        welcomeScreen: document.getElementById('welcome-screen'),
        welcomeOrb: document.getElementById('welcome-orb'),
        messageList: document.getElementById('message-list'),
        thinking: document.getElementById('thinking-indicator'),
        composer: document.getElementById('composer-form'),
        input: document.getElementById('message-input'),
        send: document.getElementById('send-button'),
        mic: document.getElementById('mic-button'),
        stopSpeaking: document.getElementById('stop-speaking'),
        voiceFeedback: document.getElementById('voice-feedback'),
        voiceFeedbackText: document.getElementById('voice-feedback-text'),
        cancelListening: document.getElementById('cancel-listening'),
        settings: document.getElementById('settings-dialog'),
        speechEnabled: document.getElementById('speech-enabled'),
        speechLanguage: document.getElementById('speech-language'),
        speechVoice: document.getElementById('speech-voice'),
        speechRate: document.getElementById('speech-rate'),
        speechRateValue: document.getElementById('speech-rate-value'),
        speechPitch: document.getElementById('speech-pitch'),
        speechPitchValue: document.getElementById('speech-pitch-value'),
        toast: document.getElementById('toast')
    };

    function showToast(message, isError = false) {
        elements.toast.textContent = message;
        elements.toast.classList.toggle('toast-error', isError);
        elements.toast.classList.add('toast-visible');
        clearTimeout(showToast.timeout);
        showToast.timeout = setTimeout(() => elements.toast.classList.remove('toast-visible'), 3800);
    }

    function setAssistantState(nextState) {
        elements.app.dataset.state = nextState;
        elements.welcomeOrb.dataset.state = nextState;
        elements.headerOrb.dataset.state = nextState;
    }

    function setConnection(ok, message) {
        elements.connectionStatus.dataset.status = ok ? 'connected' : 'disconnected';
        elements.connectionLabel.textContent = message;
    }

    async function refreshConnection() {
        elements.connectionStatus.dataset.status = 'checking';
        elements.connectionLabel.textContent = 'Checking Ollama…';
        try {
            const response = await fetch('/api/health');
            const status = await response.json();
            const connected = response.ok && status.ok && status.ollama === 'connected' && status.modelAvailable;
            setConnection(connected, connected ? 'Ollama Connected' : 'Ollama Disconnected');
            if (!response.ok) showToast(status.message || 'Could not connect to Ollama.', true);
        } catch {
            setConnection(false, 'Assistant offline');
            showToast('Cannot reach the NOVA server. Start it with npm start.', true);
        }
    }

    function setBusy(busy) {
        const wasBusy = state.busy;
        state.busy = busy;
        elements.send.disabled = busy;
        elements.mic.disabled = busy;
        elements.input.disabled = busy;
        elements.newChat.disabled = busy;
        elements.conversationList.querySelectorAll('button').forEach(button => {
            button.disabled = busy;
        });
        elements.composer.classList.toggle('composer-busy', busy);
        if (!busy) {
            if (wasBusy) elements.input.focus();
            if (!state.speaking && !elements.mic.classList.contains('is-listening')) {
                setAssistantState('idle');
            }
        }
    }

    function scrollToLatest() {
        elements.conversationView.scrollTop = elements.conversationView.scrollHeight;
    }

    function makeMessage(role, content = '') {
        const row = document.createElement('article');
        row.className = `message-row ${role}-row`;
        const avatar = document.createElement('div');
        avatar.className = role === 'assistant' ? 'message-avatar assistant-avatar' : 'message-avatar user-avatar';
        avatar.textContent = role === 'assistant' ? 'N' : 'Y';
        const body = document.createElement('div');
        body.className = 'message-body';
        const label = document.createElement('div');
        label.className = 'message-label';
        label.textContent = role === 'assistant' ? 'NOVA' : 'You';
        const text = document.createElement('div');
        text.className = 'message-text';
        text.textContent = content;
        body.append(label, text);
        if (role === 'assistant') {
            const actions = document.createElement('div');
            actions.className = 'message-actions';
            const copy = document.createElement('button');
            copy.className = 'message-action';
            copy.type = 'button';
            copy.title = 'Copy response';
            copy.setAttribute('aria-label', 'Copy response');
            copy.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>';
            copy.addEventListener('click', async () => {
                try {
                    await navigator.clipboard.writeText(text.textContent);
                    showToast('Response copied.');
                } catch {
                    showToast('Clipboard access is unavailable in this browser.', true);
                }
            });
            actions.append(copy);
            body.append(actions);
        }
        row.append(avatar, body);
        return { row, text };
    }

    function appendMessage(role, content) {
        const message = makeMessage(role, content);
        elements.messageList.append(message.row);
        elements.welcomeScreen.classList.add('hidden');
        scrollToLatest();
        return message;
    }

    function clearMessages() {
        elements.messageList.replaceChildren();
        elements.welcomeScreen.classList.remove('hidden');
        elements.thinking.classList.add('hidden');
    }

    async function getJson(url, options) {
        const response = await fetch(url, options);
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
        return result;
    }

    async function refreshConversations() {
        try {
            state.conversations = await getJson('/api/conversations');
            renderConversations();
        } catch (error) {
            showToast(`Could not load chat history: ${error.message}`, true);
        }
    }

    function renderConversations() {
        elements.conversationList.replaceChildren();
        elements.historyEmpty.classList.toggle('hidden', state.conversations.length > 0);

        for (const conversation of state.conversations) {
            const item = document.createElement('div');
            item.className = `conversation-item${conversation.id === state.conversationId ? ' active' : ''}`;
            const select = document.createElement('button');
            select.type = 'button';
            select.className = 'conversation-select';
            select.textContent = conversation.title || 'New conversation';
            select.title = conversation.title || 'New conversation';
            select.addEventListener('click', () => openConversation(conversation.id));

            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'conversation-delete';
            remove.title = 'Delete conversation';
            remove.setAttribute('aria-label', `Delete ${conversation.title || 'conversation'}`);
            remove.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 7h16m-10 4v6m4-6v6M5 7l1 13h12l1-13M9 7V4h6v3"/></svg>';
            remove.addEventListener('click', event => {
                event.stopPropagation();
                deleteConversation(conversation.id);
            });
            item.append(select, remove);
            elements.conversationList.append(item);
        }
        setBusy(state.busy);
    }

    function setConversationTitle(title) {
        elements.conversationTitle.textContent = title || 'New conversation';
        document.title = title ? `${title} | NOVA` : 'NOVA | Personal AI Assistant';
    }

    async function openConversation(id) {
        if (state.busy || id === state.conversationId) {
            closeSidebar();
            return;
        }
        try {
            const conversation = await getJson(`/api/conversations/${encodeURIComponent(id)}`);
            state.conversationId = conversation.id;
            clearMessages();
            setConversationTitle(conversation.title);
            for (const message of conversation.messages || []) {
                if (message.role === 'user' || message.role === 'assistant') {
                    appendMessage(message.role, message.content);
                }
            }
            renderConversations();
            closeSidebar();
        } catch (error) {
            showToast(`Could not open conversation: ${error.message}`, true);
        }
    }

    function startNewConversation() {
        if (state.busy) return;
        state.conversationId = null;
        clearMessages();
        setConversationTitle('New conversation');
        renderConversations();
        closeSidebar();
        elements.input.focus();
    }

    async function deleteConversation(id) {
        const conversation = state.conversations.find(item => item.id === id);
        if (!conversation || !window.confirm(`Delete "${conversation.title}"? This cannot be undone.`)) return;
        try {
            await getJson(`/api/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' });
            state.conversations = state.conversations.filter(item => item.id !== id);
            if (state.conversationId === id) {
                state.conversationId = null;
                clearMessages();
                setConversationTitle('New conversation');
            }
            renderConversations();
            showToast('Conversation deleted.');
        } catch (error) {
            showToast(`Could not delete conversation: ${error.message}`, true);
        }
    }

    async function ensureConversation(firstMessage) {
        if (state.conversationId) return;
        const conversation = await getJson('/api/conversations', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: firstMessage })
        });
        state.conversationId = conversation.id;
        setConversationTitle(firstMessage.length > 48 ? `${firstMessage.slice(0, 45).trim()}...` : firstMessage);
        renderConversations();
    }

    function processSseFrame(frame, assistantMessage) {
        let eventType = 'message';
        const data = [];
        for (const line of frame.split(/\r?\n/)) {
            if (line.startsWith('event:')) eventType = line.slice(6).trim();
            if (line.startsWith('data:')) data.push(line.slice(5).trim());
        }
        if (!data.length) return;
        const payload = JSON.parse(data.join('\n'));
        if (eventType === 'error') throw new Error(payload.error || 'The AI response stream failed.');
        if (payload.token) assistantMessage.text.textContent += payload.token;
    }

    async function streamReply(response, assistantMessage) {
        if (!response.body) throw new Error('This browser cannot read streamed responses.');
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (true) {
            const { value, done } = await reader.read();
            buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
            let separator;
            while ((separator = buffer.indexOf('\n\n')) !== -1) {
                const frame = buffer.slice(0, separator);
                buffer = buffer.slice(separator + 2);
                processSseFrame(frame, assistantMessage);
            }
            if (done) break;
        }
        if (buffer.trim()) processSseFrame(buffer, assistantMessage);
        const answer = assistantMessage.text.textContent.trim();
        if (!answer) throw new Error('NOVA returned an empty answer. Please try again.');
        return answer;
    }

    async function sendMessage(value) {
        const message = (value || '').trim();
        if (!message || state.busy) return;
        elements.input.value = '';
        resizeComposer();
        stopSpeaking();
        setBusy(true);
        elements.welcomeScreen.classList.add('hidden');
        appendMessage('user', message);
        elements.thinking.classList.remove('hidden');
        setAssistantState('thinking');

        let assistantMessage;
        try {
            await ensureConversation(message);
            const response = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ conversationId: state.conversationId, message })
            });
            if (!response.ok) {
                const result = await response.json().catch(() => ({}));
                throw new Error(result.error || `The AI request failed (${response.status}).`);
            }
            assistantMessage = makeMessage('assistant');
            assistantMessage.text.classList.add('streaming-text');
            elements.thinking.classList.add('hidden');
            elements.messageList.append(assistantMessage.row);
            scrollToLatest();
            const answer = await streamReply(response, assistantMessage);
            assistantMessage.text.classList.remove('streaming-text');
            elements.thinking.classList.add('hidden');
            if (state.settings.speechEnabled) speak(answer);
        } catch (error) {
            elements.thinking.classList.add('hidden');
            if (assistantMessage && assistantMessage.row.isConnected) assistantMessage.row.remove();
            appendMessage('assistant', `I couldn't complete that request. ${error.message}`);
            showToast(error.message, true);
            setAssistantState('error');
            await refreshConnection();
        } finally {
            setBusy(false);
            await refreshConversations();
        }
    }

    function resizeComposer() {
        elements.input.style.height = 'auto';
        elements.input.style.height = `${Math.min(elements.input.scrollHeight, 160)}px`;
    }

    function speak(text) {
        if (!('speechSynthesis' in window) || !state.settings.speechEnabled) return;
        stopSpeaking();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = state.settings.language;
        utterance.rate = Number(state.settings.rate) || 1;
        utterance.pitch = Number(state.settings.pitch) || 1;
        const selectedVoice = state.voices.find(voice => voice.voiceURI === state.settings.voiceURI);
        if (selectedVoice) utterance.voice = selectedVoice;
        utterance.onstart = () => {
            state.speaking = true;
            elements.stopSpeaking.classList.remove('hidden');
            setAssistantState('speaking');
        };
        utterance.onend = () => {
            state.speaking = false;
            elements.stopSpeaking.classList.add('hidden');
            setAssistantState('idle');
        };
        utterance.onerror = event => {
            state.speaking = false;
            elements.stopSpeaking.classList.add('hidden');
            setAssistantState('idle');
            if (event.error !== 'canceled' && event.error !== 'interrupted') {
                showToast('Speech output is unavailable. Check your browser voice settings.', true);
            }
        };
        window.speechSynthesis.speak(utterance);
    }

    function stopSpeaking() {
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        state.speaking = false;
        elements.stopSpeaking.classList.add('hidden');
        if (!state.busy) setAssistantState('idle');
    }

    function populateVoices() {
        if (!('speechSynthesis' in window)) return;
        state.voices = window.speechSynthesis.getVoices();
        const previousValue = state.settings.voiceURI;
        elements.speechVoice.replaceChildren(new Option('Default system voice', ''));
        for (const voice of state.voices) {
            const option = new Option(`${voice.name} (${voice.lang})`, voice.voiceURI);
            elements.speechVoice.add(option);
        }
        elements.speechVoice.value = state.voices.some(voice => voice.voiceURI === previousValue) ? previousValue : '';
    }

    function readSettings() {
        try {
            const stored = JSON.parse(localStorage.getItem('nova-settings') || '{}');
            state.settings = { ...DEFAULT_SETTINGS, ...stored };
        } catch {
            state.settings = { ...DEFAULT_SETTINGS };
            showToast('Saved preferences could not be read; using defaults.', true);
        }
        elements.speechEnabled.checked = Boolean(state.settings.speechEnabled);
        elements.speechLanguage.value = state.settings.language;
        elements.speechRate.value = state.settings.rate;
        elements.speechRateValue.value = `${Number(state.settings.rate).toFixed(1)}×`;
        elements.speechPitch.value = state.settings.pitch;
        elements.speechPitchValue.value = Number(state.settings.pitch).toFixed(1);
        populateVoices();
    }

    function saveSettings() {
        state.settings = {
            speechEnabled: elements.speechEnabled.checked,
            language: elements.speechLanguage.value,
            voiceURI: elements.speechVoice.value,
            rate: Number(elements.speechRate.value),
            pitch: Number(elements.speechPitch.value)
        };
        try {
            localStorage.setItem('nova-settings', JSON.stringify(state.settings));
        } catch {
            showToast('Could not save preferences in this browser.', true);
            return;
        }
        if (state.speechRecognition) state.speechRecognition.lang = state.settings.language;
        elements.settings.close();
        showToast('Preferences saved.');
    }

    function openSettings() {
        elements.speechEnabled.checked = state.settings.speechEnabled;
        elements.speechLanguage.value = state.settings.language;
        elements.speechRate.value = state.settings.rate;
        elements.speechRateValue.value = `${Number(state.settings.rate).toFixed(1)}×`;
        elements.speechPitch.value = state.settings.pitch;
        elements.speechPitchValue.value = Number(state.settings.pitch).toFixed(1);
        populateVoices();
        elements.speechVoice.value = state.settings.voiceURI;
        elements.settings.showModal();
    }

    function toggleSidebar(open) {
        elements.app.classList.toggle('sidebar-open', open);
    }

    function closeSidebar() {
        toggleSidebar(false);
    }

    function initializeSpeechRecognition() {
        const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!Recognition) {
            elements.mic.title = 'Voice input is not supported in this browser';
            elements.mic.setAttribute('aria-label', 'Voice input is not supported in this browser');
            return;
        }

        const recognition = new Recognition();
        recognition.lang = state.settings.language;
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.onstart = () => {
            state.finalTranscript = '';
            elements.voiceFeedback.classList.remove('hidden');
            elements.voiceFeedbackText.textContent = 'Listening...';
            elements.mic.classList.add('is-listening');
            setAssistantState('listening');
        };
        recognition.onresult = event => {
            let interim = '';
            for (let index = event.resultIndex; index < event.results.length; index += 1) {
                const transcript = event.results[index][0].transcript;
                if (event.results[index].isFinal) state.finalTranscript += transcript;
                else interim += transcript;
            }
            elements.voiceFeedbackText.textContent = state.finalTranscript || interim || 'Listening...';
        };
        recognition.onerror = event => {
            if (event.error === 'aborted') return;
            const messages = {
                'not-allowed': 'Microphone permission is blocked. Allow microphone access in your browser settings.',
                'service-not-allowed': 'The browser speech service is unavailable.',
                'audio-capture': 'No microphone was found. Check your audio device.',
                'no-speech': 'No speech detected. Please try again.'
            };
            showToast(messages[event.error] || `Voice input failed: ${event.error}`, true);
        };
        recognition.onend = () => {
            const transcript = state.finalTranscript.trim();
            elements.voiceFeedback.classList.add('hidden');
            elements.mic.classList.remove('is-listening');
            if (!state.busy) setAssistantState('idle');
            if (transcript) sendMessage(transcript);
        };
        state.speechRecognition = recognition;
    }

    function startListening() {
        if (!state.speechRecognition) {
            showToast('Voice input works in supported browsers such as Chrome or Edge.', true);
            return;
        }
        if (state.busy) return;
        stopSpeaking();
        try {
            state.speechRecognition.lang = state.settings.language;
            state.speechRecognition.start();
        } catch {
            showToast('Microphone is already active. Finish or cancel the current recording first.', true);
        }
    }

    function cancelListening() {
        if (state.speechRecognition) state.speechRecognition.abort();
        state.finalTranscript = '';
        elements.voiceFeedback.classList.add('hidden');
        elements.mic.classList.remove('is-listening');
        setAssistantState('idle');
    }

    function bindEvents() {
        elements.composer.addEventListener('submit', event => {
            event.preventDefault();
            sendMessage(elements.input.value);
        });
        elements.input.addEventListener('input', resizeComposer);
        elements.input.addEventListener('keydown', event => {
            if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                elements.composer.requestSubmit();
            }
        });
        elements.newChat.addEventListener('click', startNewConversation);
        document.querySelectorAll('[data-prompt]').forEach(button => {
            button.addEventListener('click', () => sendMessage(button.dataset.prompt));
        });
        elements.mic.addEventListener('click', startListening);
        elements.cancelListening.addEventListener('click', cancelListening);
        elements.stopSpeaking.addEventListener('click', stopSpeaking);
        document.getElementById('settings-button').addEventListener('click', openSettings);
        document.getElementById('topbar-settings-button').addEventListener('click', openSettings);
        document.getElementById('close-settings').addEventListener('click', () => elements.settings.close());
        document.getElementById('close-settings-footer').addEventListener('click', () => elements.settings.close());
        document.getElementById('save-settings').addEventListener('click', saveSettings);
        elements.speechRate.addEventListener('input', () => {
            elements.speechRateValue.value = `${Number(elements.speechRate.value).toFixed(1)}×`;
        });
        elements.speechPitch.addEventListener('input', () => {
            elements.speechPitchValue.value = Number(elements.speechPitch.value).toFixed(1);
        });
        elements.speechLanguage.addEventListener('change', () => {
            state.settings.language = elements.speechLanguage.value;
            populateVoices();
        });
        elements.sidebarOpen.addEventListener('click', () => toggleSidebar(true));
        elements.sidebarClose.addEventListener('click', closeSidebar);
        elements.sidebarBackdrop.addEventListener('click', closeSidebar);
        window.addEventListener('keydown', event => {
            if (event.ctrlKey && event.key.toLowerCase() === 'k') {
                event.preventDefault();
                startNewConversation();
            }
            if (event.code === 'Space' && !elements.settings.open) {
                const target = event.target;
                if (target === document.body || target === elements.conversationView) {
                    event.preventDefault();
                    startListening();
                }
            }
        });
        if ('speechSynthesis' in window) window.speechSynthesis.onvoiceschanged = populateVoices;
    }

    async function initialize() {
        readSettings();
        initializeSpeechRecognition();
        bindEvents();
        await Promise.all([refreshConnection(), refreshConversations()]);
        if (state.conversations.length) await openConversation(state.conversations[0].id);
    }

    initialize();
})();
