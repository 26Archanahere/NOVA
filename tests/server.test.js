const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createServer } = require('../server');

async function startServer(server) {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    return `http://127.0.0.1:${server.address().port}`;
}

test('conversation history persists streamed messages and supplies follow-up context', async t => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nova-test-'));
    const modelRequests = [];
    const ollama = require('node:http').createServer(async (request, response) => {
        if (request.url === '/api/tags') {
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify({ models: [{ name: 'qwen2.5:3b' }] }));
            return;
        }
        let body = '';
        for await (const chunk of request) body += chunk;
        modelRequests.push(JSON.parse(body));
        response.setHeader('Content-Type', 'application/x-ndjson');
        response.end('{"message":{"content":"Hello "},"done":false}\n{"message":{"content":"there."},"done":true}\n');
    });
    const ollamaUrl = await startServer(ollama);
    const server = createServer({ dataDir, ollamaUrl, model: 'qwen2.5:3b' });
    const appUrl = await startServer(server);
    t.after(async () => {
        await Promise.all([
            new Promise(resolve => server.close(resolve)),
            new Promise(resolve => ollama.close(resolve))
        ]);
        await fs.rm(dataDir, { recursive: true, force: true });
    });

    const health = await fetch(`${appUrl}/api/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).ok, true);

    const created = await fetch(`${appUrl}/api/conversations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}'
    });
    const conversation = await created.json();

    for (const message of ['Hello NOVA', 'What did I just say?']) {
        const chat = await fetch(`${appUrl}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ conversationId: conversation.id, message })
        });
        assert.equal(chat.status, 200);
        const stream = await chat.text();
        assert.match(stream, /"token":"Hello "/);
        assert.match(stream, /event: done/);
    }

    assert.equal(modelRequests.length, 2);
    assert.deepEqual(modelRequests[1].messages.slice(-3).map(item => item.role), ['user', 'assistant', 'user']);

    const restored = await fetch(`${appUrl}/api/conversations/${conversation.id}`);
    const persistedConversation = await restored.json();
    assert.equal(persistedConversation.messages.length, 4);
    assert.equal(persistedConversation.messages[3].content, 'Hello there.');
});

test('reports an actionable error when Ollama is unavailable', async t => {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nova-test-'));
    const server = createServer({
        dataDir,
        ollamaUrl: 'http://127.0.0.1:1',
        model: 'qwen2.5:3b'
    });
    const appUrl = await startServer(server);
    t.after(async () => {
        await new Promise(resolve => server.close(resolve));
        await fs.rm(dataDir, { recursive: true, force: true });
    });

    const response = await fetch(`${appUrl}/api/health`);
    assert.equal(response.status, 503);
    const status = await response.json();
    assert.equal(status.ok, false);
    assert.match(status.message, /ollama pull qwen2\.5:3b/);
});
