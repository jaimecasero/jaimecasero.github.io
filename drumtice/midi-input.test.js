const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const script = fs.readFileSync(path.join(__dirname, 'drumtice.js'), 'utf8');

function createApp(requestMIDIAccess, isSecureContext = true) {
    const elements = {
        connectMidiButton: {}, midiStatus: {},
        connectBluetoothMidiButton: {}, bluetoothMidiStatus: {}
    };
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

function bluetoothFixture() {
    const listeners = new Map();
    const characteristic = {
        addEventListener(type, handler) { listeners.set(type, handler); },
        removeEventListener(type, handler) {
            if (listeners.get(type) === handler) listeners.delete(type);
        },
        async startNotifications() { return this; },
        send(bytes) {
            const array = Uint8Array.from(bytes);
            listeners.get('characteristicvaluechanged')({
                target: { value: new DataView(array.buffer, array.byteOffset, array.byteLength) }
            });
        }
    };
    const device = {
        name: 'BLE drums',
        addEventListener(type, handler) { listeners.set(type, handler); },
        removeEventListener(type, handler) {
            if (listeners.get(type) === handler) listeners.delete(type);
        },
        gatt: {
            connected: false,
            async connect() { this.connected = true; return this; },
            disconnect() {
                this.connected = false;
                const handler = listeners.get('gattserverdisconnected');
                if (handler) handler();
            },
            async getPrimaryService(uuid) {
                assert.equal(uuid, '03b80e5a-ede8-4b33-a751-6ce34ec4c700');
                return {
                    async getCharacteristic(uuid) {
                        assert.equal(uuid, '7772e5db-3868-4112-a1a9-f2669d106bf3');
                        return characteristic;
                    }
                };
            }
        }
    };
    return { device, characteristic, listeners };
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

test('connects BLE MIDI and decodes packets with timestamps and running status', async () => {
    const app = createApp();
    const { device, characteristic, listeners } = bluetoothFixture();
    let options;
    app.context.navigator.bluetooth = {
        async requestDevice(request) { options = request; return device; }
    };
    await app.context.connectBluetoothMIDI();
    assert.equal(options.filters[0].services[0], '03b80e5a-ede8-4b33-a751-6ce34ec4c700');
    assert.match(app.elements.bluetoothMidiStatus.textContent, /BLE drums/);
    assert.equal(app.elements.connectBluetoothMidiButton.value, 'Disconnect BT');

    characteristic.send([0x80, 0x80, 0x99, 38, 64, 42, 100, 0x81, 46, 127,
        0x82, 0xb9, 7, 100, 0x83, 0x99, 35, 90, 0x84, 0x89, 35, 0]);
    assert.deepEqual(app.played, [
        { note: 88, velocity: 64 }, { note: 92, velocity: 100 },
        { note: 96, velocity: 127 }, { note: 85, velocity: 127 }
    ]);

    characteristic.send([0x80, 0x80, 0x99, 38, 64, 0x81, 0xf8, 0x82, 42, 90]);
    assert.deepEqual(app.played.slice(-2), [{ note: 88, velocity: 64 }, { note: 92, velocity: 90 }]);
    characteristic.send([0x80, 0x80, 0xf0, 1, 2]);
    characteristic.send([0x80, 3, 0x81, 0xf8, 4, 0x82, 0xf7, 0x83, 0x99, 38, 80]);
    assert.deepEqual(app.played.at(-1), { note: 88, velocity: 80 });
    const count = app.played.length;
    characteristic.send([0x80, 0x80, 38, 100]); // Running status cannot cross packets.
    characteristic.send([0x80, 0x80, 0x99, 38]); // Incomplete message.
    assert.equal(app.played.length, count);

    device.gatt.disconnect();
    assert.equal(listeners.has('characteristicvaluechanged'), false);
    assert.match(app.elements.bluetoothMidiStatus.textContent, /disconnected/);
    await app.context.connectBluetoothMIDI();
    assert.equal(device.gatt.connected, true);
    await app.context.connectBluetoothMIDI();
    assert.equal(device.gatt.connected, false);
    assert.equal(app.elements.connectBluetoothMidiButton.value, 'Bluetooth MIDI');
});

test('reports Bluetooth availability, cancellation, and setup failures', async () => {
    const insecure = createApp(undefined, false);
    await insecure.context.connectBluetoothMIDI();
    assert.match(insecure.elements.bluetoothMidiStatus.textContent, /HTTPS/);
    const app = createApp();
    await app.context.connectBluetoothMIDI();
    assert.match(app.elements.bluetoothMidiStatus.textContent, /unavailable/);
    app.context.navigator.bluetooth = {
        async requestDevice() { throw Object.assign(new Error('cancelled'), { name: 'NotFoundError' }); }
    };
    await app.context.connectBluetoothMIDI();
    assert.match(app.elements.bluetoothMidiStatus.textContent, /No Bluetooth MIDI device selected/);
    assert.equal(app.elements.connectBluetoothMidiButton.disabled, false);

    const { device, characteristic, listeners } = bluetoothFixture();
    characteristic.startNotifications = async () => { throw new Error('notifications failed'); };
    app.context.navigator.bluetooth.requestDevice = async () => device;
    await app.context.connectBluetoothMIDI();
    assert.equal(device.gatt.connected, false);
    assert.equal(listeners.size, 0);
    assert.match(app.elements.bluetoothMidiStatus.textContent, /connection failed/);
});
