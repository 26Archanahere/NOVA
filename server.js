const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs/promises');
const { randomUUID } = require('node:crypto');

const WEB_ROOT = __dirname;
const DEFAULT_MODEL = 'qwen3:0.6b';
const MAX_BODY_BYTES = 1024 * 1024;
const MAX_CONVERSATIONS = 100;
const MAX_CONTEXT_MESSAGES = 20;

function sendJson(response, status, value) {
    response.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
    });
    response.end(JSON.stringify(value));
}

async function readJson(request) {
    let body = '';
    for await (const chunk of request) {
        body += chunk;
        if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
            const error = new Error('Request body is too large.');
            error.status = 413;
            throw error;
        }
    }

    try {
        return JSON.parse(body || '{}');
    } catch {
        const error = new Error('Request body must be valid JSON.');
        error.status = 400;
        throw error;
    }
}

function makeError(message, status = 500) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function createServer(options = {}) {
    const dataDir = options.dataDir || path.join(__dirname, 'data');
    const conversationsFile = path.join(dataDir, 'conversations.json');
    const ollamaUrl = (options.ollamaUrl || process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
    const model = options.model || process.env.NOVA_MODEL || DEFAULT_MODEL;

    async function readConversations() {
        try {
            const contents = await fs.readFile(conversationsFile, 'utf8');
            const conversations = JSON.parse(contents);
            if (!Array.isArray(conversations)) {
                throw new Error('Conversation storage must contain a JSON array.');
            }
            return conversations;
        } catch (error) {
            if (error.code === 'ENOENT') return [];
            throw error;
        }
    }

    async function writeConversations(conversations) {
        await fs.mkdir(dataDir, { recursive: true });
        const temporaryFile = `${conversationsFile}.${randomUUID()}.tmp`;
        await fs.writeFile(temporaryFile, JSON.stringify(conversations, null, 2), 'utf8');
        await fs.rename(temporaryFile, conversationsFile);
    }

    async function findConversation(id) {
        if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
        const conversations = await readConversations();
        return conversations.find(conversation => conversation.id === id) || null;
    }

    async function serveStatic(request, response, pathname) {
        const requestedPath = pathname === '/' ? '/index.html' : pathname;
        let decodedPath;
        try {
            decodedPath = decodeURIComponent(requestedPath);
        } catch {
            sendJson(response, 400, { error: 'Invalid URL path.' });
            return;
        }

        const allowedFiles = new Set([
            '/index.html',
            '/script.js',
            '/styles-new.css',
            '/nova.css',
            '/assets/nova-robot.svg'
        ]);
        if (!allowedFiles.has(decodedPath)) {
            sendJson(response, 404, { error: 'Not found.' });
            return;
        }

        const filePath = path.join(WEB_ROOT, decodedPath.slice(1));
        try {
            const contents = await fs.readFile(filePath);
            const extension = path.extname(filePath);
            const contentType = {
                '.html': 'text/html; charset=utf-8',
                '.js': 'text/javascript; charset=utf-8',
                '.css': 'text/css; charset=utf-8',
                '.svg': 'image/svg+xml'
            }[extension] || 'application/octet-stream';
            response.writeHead(200, {
                'Content-Type': contentType,
                'X-Content-Type-Options': 'nosniff',
                'Cache-Control': 'no-cache'
            });
            response.end(contents);
        } catch (error) {
            if (error.code === 'ENOENT') {
                sendJson(response, 404, { error: 'Not found.' });
                return;
            }
            throw error;
        }
    }

    async function handleRequest(request, response) {
        const url = new URL(request.url, 'http://127.0.0.1');
        const pathname = url.pathname;

        if (request.method === 'GET' && pathname === '/api/health') {
            try {
                const ollamaResponse = await fetch(`${ollamaUrl}/api/tags`, {
                    signal: AbortSignal.timeout(5000)
                });
                if (!ollamaResponse.ok) {
                    throw new Error(`Ollama returned HTTP ${ollamaResponse.status}.`);
                }
                const tags = await ollamaResponse.json();
                const modelAvailable = (tags.models || []).some(item => item.name === model || item.name.startsWith(`${model}:`));
                sendJson(response, modelAvailable ? 200 : 503, {
                    ok: modelAvailable,
                    ollama: 'connected',
                    model,
                    modelAvailable,
                    message: modelAvailable
                        ? 'NOVA is ready.'
                        : `Ollama is running, but ${model} is not installed. Run: ollama pull ${model}`
                });
            } catch (error) {
                sendJson(response, 503, {
                    ok: false,
                    ollama: 'disconnected',
                    model,
                    modelAvailable: false,
                    message: `Cannot connect to Ollama at ${ollamaUrl}: ${error.message}. Start Ollama, then run: ollama pull ${model}`
                });
            }
            return;
        }

        if (request.method === 'GET' && pathname === '/api/conversations') {
            const conversations = await readConversations();
            conversations.sort((first, second) => second.updatedAt.localeCompare(first.updatedAt));
            sendJson(response, 200, conversations.map(({ id, title, createdAt, updatedAt }) => ({
                id,
                title,
                createdAt,
                updatedAt
            })));
            return;
        }

        if (request.method === 'POST' && pathname === '/api/conversations') {
            const conversations = await readConversations();
            const now = new Date().toISOString();
            const conversation = {
                id: randomUUID(),
                title: 'New conversation',
                createdAt: now,
                updatedAt: now,
                messages: []
            };
            conversations.unshift(conversation);
            await writeConversations(conversations.slice(0, MAX_CONVERSATIONS));
            sendJson(response, 201, conversation);
            return;
        }

        const conversationMatch = pathname.match(/^\/api\/conversations\/([^/]+)$/);
        if (conversationMatch && request.method === 'GET') {
            const conversation = await findConversation(conversationMatch[1]);
            if (!conversation) {
                sendJson(response, 404, { error: 'Conversation not found.' });
                return;
            }
            sendJson(response, 200, conversation);
            return;
        }

        if (conversationMatch && request.method === 'DELETE') {
            const conversations = await readConversations();
            const remaining = conversations.filter(item => item.id !== conversationMatch[1]);
            if (remaining.length === conversations.length) {
                sendJson(response, 404, { error: 'Conversation not found.' });
                return;
            }
            await writeConversations(remaining);
            sendJson(response, 200, { ok: true });
            return;
        }

        if (request.method === 'POST' && pathname === '/api/chat') {
            const body = await readJson(request);
            const message = typeof body.message === 'string' ? body.message.trim() : '';
            if (!message || message.length > 8000) {
                throw makeError('Message must be between 1 and 8,000 characters.', 400);
            }
            if (typeof body.conversationId !== 'string') {
                throw makeError('A conversation ID is required.', 400);
            }

            const conversations = await readConversations();
            const conversation = conversations.find(item => item.id === body.conversationId);
            if (!conversation) throw makeError('Conversation not found.', 404);

            conversation.messages.push({ role: 'user', content: message });
            if (conversation.messages.length === 1) {
                conversation.title = message.length > 48 ? `${message.slice(0, 45).trim()}...` : message;
            }
            conversation.updatedAt = new Date().toISOString();
            await writeConversations(conversations);

            let ollamaResponse;
            try {
                ollamaResponse = await fetch(`${ollamaUrl}/api/chat`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        model,
                        stream: true,
                        messages: [
                            {
                                role: 'system',
                                content: 'You are NOVA, a friendly personal assistant. Answer clearly and accurately at a beginner-friendly level. Keep simple answers concise, explain uncertainty honestly, and do not claim to have live information.'
                            },
                            ...conversation.messages.slice(-MAX_CONTEXT_MESSAGES)
                        ],
                        options: { temperature: 0.4, num_ctx: 4096, num_predict: 400 },
                        keep_alive: '5m'
                    }),
                    signal: AbortSignal.timeout(120000)
                });
            } catch {
                throw makeError(`Cannot connect to Ollama at ${ollamaUrl}. Start Ollama and run: ollama pull ${model}`, 503);
            }

            if (!ollamaResponse.ok) {
                const details = await ollamaResponse.text();
                const hint = ollamaResponse.status === 404 ? ` Run: ollama pull ${model}` : '';
                throw makeError(`Ollama request failed (HTTP ${ollamaResponse.status}).${hint} ${details.slice(0, 300)}`.trim(), 503);
            }
            if (!ollamaResponse.body) {
                throw makeError('Ollama returned an empty response stream.', 502);
            }

            response.writeHead(200, {
                'Content-Type': 'text/event-stream; charset=utf-8',
                'Cache-Control': 'no-cache, no-transform',
                'Connection': 'keep-alive',
                'X-Accel-Buffering': 'no'
            });

            let buffer = '';
            let answer = '';
            const reader = ollamaResponse.body.getReader();
            const decoder = new TextDecoder();
            try {
                while (true) {
                    const { value, done } = await reader.read();
                    if (done) break;
                    buffer += decoder.decode(value, { stream: true });
                    const lines = buffer.split('\n');
                    buffer = lines.pop() || '';
                    for (const line of lines) {
                        if (!line.trim()) continue;
                        const chunk = JSON.parse(line);
                        const token = chunk.message && chunk.message.content;
                        if (token) {
                            answer += token;
                            response.write(`data: ${JSON.stringify({ token })}\n\n`);
                        }
                    }
                }
                if (buffer.trim()) {
                    const chunk = JSON.parse(buffer);
                    const token = chunk.message && chunk.message.content;
                    if (token) {
                        answer += token;
                        response.write(`data: ${JSON.stringify({ token })}\n\n`);
                    }
                }
                if (!answer.trim()) throw new Error('Ollama returned an empty response.');

                conversation.messages.push({ role: 'assistant', content: answer });
                conversation.updatedAt = new Date().toISOString();
                await writeConversations(conversations);
                response.write('event: done\ndata: {}\n\n');
                response.end();
            } catch (error) {
                response.write(`event: error\ndata: ${JSON.stringify({ error: error.message || 'The response stream failed.' })}\n\n`);
                response.end();
            } finally {
                reader.releaseLock();
            }
            return;
        }

        if (pathname.startsWith('/api/')) {
            sendJson(response, 404, { error: 'API route not found.' });
            return;
        }
        await serveStatic(request, response, pathname);
    }

    return http.createServer((request, response) => {
        handleRequest(request, response).catch(error => {
            if (response.headersSent) {
                response.end();
                return;
            }
            sendJson(response, error.status || 500, { error: error.message || 'Unexpected server error.' });
        });
    });
}

if (require.main === module) {
    const port = Number(process.env.PORT) || 5501;
    const host = process.env.HOST || '127.0.0.1';
    const server = createServer();
    server.listen(port, host, () => {
        console.log(`NOVA is available at http://${host}:${port}`);
        console.log(`Ollama model: ${process.env.NOVA_MODEL || DEFAULT_MODEL}`);
    });
}

module.exports = { createServer };
