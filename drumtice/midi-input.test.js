const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const script = fs.readFileSync(path.join(__dirname, 'drumtice.js'), 'utf8');

function createApp(isSecureContext = true) {
    const elements = {
        connectBluetoothMidiButton: {
            attributes: {},
            setAttribute(name, value) { this.attributes[name] = value; }
        },
        bluetoothMidiStatus: {}
    };
    const played = [];
    const context = vm.createContext({
        window: {
            isSecureContext,
            AudioContext: class { resume() { return Promise.resolve(); } }
        },
        navigator: {},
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

test('shows an accessible Bluetooth icon instead of a MIDI button', () => {
    const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
    assert.doesNotMatch(html, /id="connectMidiButton"/);
    assert.match(html, /id="connectBluetoothMidiButton"[^>]*aria-label="Connect Bluetooth MIDI"[^>]*aria-pressed="false"/);
    assert.match(html, /<svg viewBox="0 0 24 24" aria-hidden="true">/);
    assert.match(html, /id="importSongButton"[\s\S]*?<\/button>\s*<button[^>]*id="connectBluetoothMidiButton"/);
    assert.match(html, /id="bluetoothMidiStatus"[^>]*><\/div>/);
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
    assert.equal(app.elements.connectBluetoothMidiButton.attributes['aria-pressed'], 'true');
    assert.equal(app.elements.connectBluetoothMidiButton.attributes['aria-label'], 'Disconnect Bluetooth MIDI');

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
    assert.equal(app.elements.connectBluetoothMidiButton.attributes['aria-pressed'], 'false');
    assert.equal(app.elements.connectBluetoothMidiButton.attributes['aria-label'], 'Connect Bluetooth MIDI');
    await app.context.connectBluetoothMIDI();
    assert.equal(device.gatt.connected, true);
    await app.context.connectBluetoothMIDI();
    assert.equal(device.gatt.connected, false);
    assert.equal(app.elements.connectBluetoothMidiButton.attributes['aria-pressed'], 'false');
});

test('reports Bluetooth availability, cancellation, and setup failures', async () => {
    const insecure = createApp(false);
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
    assert.equal(app.elements.connectBluetoothMidiButton.attributes['aria-pressed'], 'false');
});
