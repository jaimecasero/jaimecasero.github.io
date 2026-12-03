const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const script = fs.readFileSync(path.join(__dirname, 'drumtice.js'), 'utf8');

function createApp(requestMIDIAccess, isSecureContext = true) {
    const elements = { connectMidiButton: {}, midiStatus: {} };
    const played = [];
    const context = vm.createContext({
        window: {
            isSecureContext,
            AudioContext: class { resume() { return Promise.resolve(); } }
        },
        navigator: { requestMIDIAccess },
        document: {
            getElementById(id) { return elements[id]; },
            dispatchEvent(event) { context.midiNoteDown(event); }
        },
        CustomEvent: class {
            constructor(type, options) { this.type = type; this.detail = options.detail; }
        },
        MIDI: { noteOn(channel, note, velocity) { played.push({ note, velocity }); } },
        console: { log() {}, error() {} }
    });
    vm.runInContext(script, context);
    return { context, elements, played };
}

test('enables ordinary MIDI on demand and handles connected and reconnected inputs', async () => {
    const input = { name: 'Bluetooth drums', state: 'connected' };
    const access = { inputs: new Map([['drums', input]]) };
    const requests = [];
    const app = createApp(async (...args) => { requests.push(args); return access; });

    assert.equal(requests.length, 0);
    await app.context.connectMIDI();
    assert.deepEqual(requests, [[]]);
    assert.match(app.elements.midiStatus.textContent, /Bluetooth drums/);
    input.onmidimessage({ data: [0x99, 38, 64] });
    assert.deepEqual(app.played, [{ note: 88, velocity: 64 }]);
    input.onmidimessage({ data: [0x99, 38, 127] });
    assert.deepEqual(app.played[1], { note: 88, velocity: 127 });
    input.onmidimessage({ data: [0x89, 38, 0] });
    input.onmidimessage({ data: [0x99, 38, 0] });
    assert.equal(app.played.length, 2);

    input.state = 'disconnected';
    access.onstatechange({ port: input });
    assert.equal(input.onmidimessage, null);
    assert.match(app.elements.midiStatus.textContent, /No MIDI inputs/);
    const second = { name: 'New drums', state: 'connected' };
    access.inputs.set('new', second);
    access.onstatechange({ port: second });
    assert.equal(typeof second.onmidimessage, 'function');
    assert.match(app.elements.midiStatus.textContent, /New drums/);
    await app.context.connectMIDI();
    assert.equal(requests.length, 1);
});

test('reports unavailable and denied access and allows retry', async () => {
    const insecure = createApp(undefined, false);
    await insecure.context.connectMIDI();
    assert.match(insecure.elements.midiStatus.textContent, /HTTPS/);
    const unsupported = createApp(undefined);
    await unsupported.context.connectMIDI();
    assert.match(unsupported.elements.midiStatus.textContent, /unavailable/);

    let attempts = 0;
    const app = createApp(async () => {
        if (++attempts === 1) throw Object.assign(new Error('denied'), { name: 'NotAllowedError' });
        return { inputs: new Map() };
    });
    await app.context.connectMIDI();
    assert.match(app.elements.midiStatus.textContent, /site settings/);
    assert.equal(app.elements.connectMidiButton.disabled, false);
    await app.context.connectMIDI();
    assert.match(app.elements.midiStatus.textContent, /No MIDI inputs/);
});
