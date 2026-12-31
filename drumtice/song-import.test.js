const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const drumticeScript = fs.readFileSync(path.join(__dirname, 'drumtice.js'), 'utf8');
const grooveScript = fs.readFileSync(path.join(__dirname, '../groovelab/groovelab.js'), 'utf8');

function exportGroove(timeSigIndex, notes, bpm = 110) {
    let blob;
    const context = vm.createContext({
        window: { AudioContext: class {} },
        document: { createElement: () => ({ click() {} }) },
        Blob,
        URL: {
            createObjectURL(value) { blob = value; return 'blob:test'; },
            revokeObjectURL() {}
        },
        console
    });
    vm.runInContext(grooveScript, context);
    context.testNotes = notes;
    context.testBpm = bpm;
    context.testTimeSig = timeSigIndex;
    vm.runInContext(`
        currentTimeSigIdx = testTimeSig;
        nSteps = TIME_SIGNATURES[currentTimeSigIdx].steps;
        measures = Array.from({length: MAX_MEASURES}, () =>
            Array.from({length: N_INST}, () => Array(nSteps).fill(0)));
        for (const note of testNotes) measures[note.bar][note.row][note.step] = note.velocity;
        beatSelect = { options: [{text: 'Test groove'}], selectedIndex: 0 };
        bpmSelect = { value: String(testBpm) };
        exportMidi();
    `, context);
    return blob;
}

// Reads the type-0 MIDI events emitted by GrooveLab into Tone MIDI's shape.
function parseGrooveMidi(buffer) {
    const view = new DataView(buffer);
    const ppq = view.getUint16(12);
    let pos = 22;
    let tick = 0;
    const notes = [];
    const active = new Map();
    const header = { ppq, tempos: [], timeSignatures: [] };
    function vlq() {
        let value = 0;
        let byte;
        do {
            byte = view.getUint8(pos++);
            value = (value << 7) | (byte & 0x7f);
        } while (byte & 0x80);
        return value;
    }
    while (pos < view.byteLength) {
        tick += vlq();
        const status = view.getUint8(pos++);
        if (status === 0xff) {
            const type = view.getUint8(pos++);
            const length = vlq();
            if (type === 0x51) {
                const micros = view.getUint8(pos) * 65536 + view.getUint8(pos + 1) * 256 + view.getUint8(pos + 2);
                header.tempos.push({ ticks: tick, bpm: 60000000 / micros });
            } else if (type === 0x58) {
                header.timeSignatures.push({ ticks: tick, timeSignature: [view.getUint8(pos), 2 ** view.getUint8(pos + 1)] });
            }
            pos += length;
            if (type === 0x2f) break;
        } else {
            const midi = view.getUint8(pos++);
            const velocity = view.getUint8(pos++);
            if (status === 0x99 && velocity) {
                const note = { midi, ticks: tick, velocity: velocity / 127 };
                notes.push(note);
                active.set(midi, note);
            } else if (status === 0x89) {
                active.get(midi).durationTicks = tick - active.get(midi).ticks;
                active.delete(midi);
            } else {
                throw new Error('Unexpected MIDI event');
            }
        }
    }
    return { header, tracks: [{ instrument: { percussion: true }, notes }] };
}

function createApp() {
    const rows = Array.from({ length: 14 }, () => {
        const cells = Array.from({ length: 16 }, () => ({ innerHTML: '', style: {}, insertAdjacentHTML() {} }));
        return { cells, getElementsByTagName: () => cells };
    });
    const clef = {
        getElementsByTagName(tag) {
            if (tag === 'tr') return rows;
            if (tag === 'tbody') return [{ getElementsByTagName: () => rows }];
            return [];
        }
    };
    const nextRows = Array.from({ length: 14 }, () => {
        const cells = Array.from({ length: 16 }, () => ({ innerHTML: '', style: {} }));
        return { cells, getElementsByTagName: () => cells };
    });
    const nextClef = {
        getElementsByTagName(tag) {
            if (tag === 'tr') return nextRows;
            if (tag === 'tbody') return [{ getElementsByTagName: () => nextRows }];
            return [];
        }
    };
    const beatSelect = { value: 'preset', options: [{ value: 'preset' }], appendChild(option) { this.options.push(option); } };
    const bpmSelect = { value: '108', options: [{ value: '108' }], appendChild(option) { this.options.push(option); } };
    const elements = { beatSelect, bpmSelect, songStatus: {}, scoreText: {}, mistakesText: {}, playButton: {} };
    const scheduled = [];
    const context = vm.createContext({
        window: { AudioContext: class { constructor() { this.currentTime = 0; } } },
        document: {
            getElementById: id => elements[id],
            createElement: () => ({}),
            querySelectorAll: () => []
        },
        navigator: {},
        atob, btoa,
        Midi: class { constructor(buffer) { return parseGrooveMidi(buffer); } },
        performance: { now: () => 0 },
        setTimeout: callback => { scheduled.push(callback); return scheduled.length; },
        clearTimeout() {},
        console: { log() {}, error() {} }
    });
    context.clef = clef;
    context.nextClef = nextClef;
    vm.runInContext(drumticeScript, context);
    vm.runInContext(`
        clefTable = clef;
        previewTables = [nextClef];
        beatSelect = document.getElementById('beatSelect');
        bpmSelect = document.getElementById('bpmSelect');
        scoreText = document.getElementById('scoreText');
        mistakesText = document.getElementById('mistakesText');
        playButton = document.getElementById('playButton');
    `, context);
    return { context, elements, rows, scheduled };
}

test('imports GrooveLab MIDI with tempo, dynamics and notes across measures', async () => {
    const blob = exportGroove(1, [
        { bar: 0, row: 13, step: 0, velocity: 2 },
        { bar: 1, row: 2, step: 6, velocity: 1 },
        { bar: 1, row: 10, step: 11, velocity: 3 }
    ]);
    const app = createApp();
    const file = { name: 'practice.mid', arrayBuffer: () => blob.arrayBuffer() };
    await app.context.importSong({ files: [file], value: 'practice.mid' });
    assert.equal(app.elements.beatSelect.value, '__imported__');
    assert.equal(app.elements.bpmSelect.value, '110');
    assert.equal(vm.runInContext('importedSteps', app.context), 24);
    assert.match(app.rows[9].cells[0].innerHTML, /stem-down/);

    app.context.onColumnTick(0);
    app.context.onColumnTick(16);
    assert.match(app.rows[0].cells[2].innerHTML, /ghost-note/);
    assert.match(app.rows[5].cells[7].innerHTML, /accent-note/);
    assert.equal(app.context.grooveHasNote(0, 2), true);
    assert.equal(app.context.grooveHasNote(5, 7), true);
    const played = [];
    app.context.playOscillatorNote = (note, velocity) => played.push({ note, velocity });
    vm.runInContext('metronomeVolume = 0;', app.context);
    app.context.scheduleNote(18, 0);
    app.scheduled[0]();
    assert.equal(played[0].note, 56);
    assert.ok(Math.abs(played[0].velocity - 40 / 127 * 0.8) < 1e-10);
    vm.runInContext('currentTime = 23; nextNoteTime = 0;', app.context);
    app.context.nextNote();
    assert.equal(vm.runInContext('currentTime', app.context), 0);
});

test('preserves long and compound bar lengths from GrooveLab exports', async () => {
    for (const [timeSig, lastStep, expectedSteps] of [[4, 27, 28], [5, 5, 12], [6, 11, 24]]) {
        const blob = exportGroove(timeSig, [{ bar: 0, row: 13, step: lastStep, velocity: 2 }]);
        const app = createApp();
        await app.context.importSong({ files: [{ name: 'beat.mid', arrayBuffer: () => blob.arrayBuffer() }] });
        assert.equal(vm.runInContext('importedSteps', app.context), expectedSteps);
    }
});

test('renders ride bell as a diamond while keeping ride cymbal notation', async () => {
    const blob = exportGroove(2, [
        { bar: 0, row: 7, step: 0, velocity: 1 },
        { bar: 0, row: 6, step: 1, velocity: 2 }
    ]);
    const app = createApp();
    await app.context.importSong({ files: [{ name: 'ride.mid', arrayBuffer: () => blob.arrayBuffer() }] });
    assert.match(app.rows[2].cells[0].innerHTML, /shaped-percussion ghost-note/);
    assert.match(app.rows[2].cells[0].innerHTML, /shaped-percussion-note/);
    assert.match(app.rows[2].cells[0].innerHTML, /M9 32 L14 36 L9 40 L4 36 Z/);
    assert.doesNotMatch(app.rows[2].cells[1].innerHTML, /shaped-percussion/);
    assert.match(app.rows[2].cells[1].innerHTML, /&#119109;/);
    assert.equal((app.context.shapedPercussionSymbol(480, 480, 53).match(/<path/g) || []).length, 2);
    assert.equal((app.context.shapedPercussionSymbol(120, 480, 53).match(/<path/g) || []).length, 4);
});

test('renders cowbell as a triangle above the staff', async () => {
    const blob = exportGroove(2, [{ bar: 0, row: 2, step: 0, velocity: 3 }]);
    const app = createApp();
    await app.context.importSong({ files: [{ name: 'cowbell.mid', arrayBuffer: () => blob.arrayBuffer() }] });
    assert.match(app.rows[0].cells[0].innerHTML, /shaped-percussion accent-note/);
    assert.match(app.rows[0].cells[0].innerHTML, /M4 32 H14 L9 40 Z/);
});

test('distinguishes crash, china and splash cymbals', async () => {
    const blob = exportGroove(2, [
        { bar: 0, row: 3, step: 0, velocity: 2 },
        { bar: 0, row: 0, step: 1, velocity: 2 },
        { bar: 0, row: 1, step: 2, velocity: 2 }
    ]);
    const app = createApp();
    await app.context.importSong({ files: [{ name: 'cymbals.mid', arrayBuffer: () => blob.arrayBuffer() }] });
    const [crash, china, splash] = app.rows[0].cells.map(cell => cell.innerHTML);
    assert.match(crash, /M9 30\.5 V41\.5 M3\.5 36 H14\.5/);
    assert.match(china, /<circle cx="9" cy="36"/);
    assert.match(splash, /M4 32 L14 40 M14 32 L4 40/);
    assert.doesNotMatch(splash, /<circle|M9 30\.5/);
});

test('reports invalid imports without replacing the current groove', async () => {
    const app = createApp();
    const blob = exportGroove(2, [{ bar: 0, row: 13, step: 0, velocity: 2 }]);
    await app.context.importSong({ files: [{ name: 'good.mid', arrayBuffer: () => blob.arrayBuffer() }] });
    await app.context.importSong({ files: [{ name: 'bad.mid', arrayBuffer: async () => new ArrayBuffer(0) }] });
    assert.equal(app.elements.beatSelect.value, '__imported__');
    assert.equal(app.elements.beatSelect.options.at(-1).textContent, 'good');
    assert.match(app.elements.songStatus.textContent, /Could not load MIDI/);
});

test('rejects tracks that cannot be represented on the practice grid', async () => {
    const app = createApp();
    const blob = exportGroove(2, [{ bar: 0, row: 13, step: 0, velocity: 2 }]);
    const data = parseGrooveMidi(await blob.arrayBuffer());
    data.tracks[0].notes[0].ticks = 1;
    assert.throws(() => app.context.validateImportedSong(data), /sixteenth-note grid/);
    data.tracks[0].notes[0].ticks = 0;
    data.tracks[0].notes[0].midi = 99;
    assert.throws(() => app.context.validateImportedSong(data), /unsupported drum instruments/);
    data.tracks[0].notes[0].midi = 36;
    data.header.tempos.push({ ticks: 480, bpm: 90 });
    assert.throws(() => app.context.validateImportedSong(data), /tempo or time signature changes/);
});

test('does not replace a newer track selection when an import finishes late', async () => {
    const app = createApp();
    const blob = exportGroove(2, [{ bar: 0, row: 13, step: 0, velocity: 2 }]);
    const buffer = await blob.arrayBuffer();
    let finishRead;
    const read = new Promise(resolve => { finishRead = resolve; });
    const pending = app.context.importSong({ files: [{ name: 'late.mid', arrayBuffer: () => read }] });
    app.context.fetch = async () => ({ ok: true, arrayBuffer: async () => buffer });
    await app.context.loadSong();
    finishRead(buffer);
    await pending;
    assert.equal(app.elements.beatSelect.value, 'preset');
    assert.equal(app.elements.beatSelect.options.length, 1);
    assert.equal(vm.runInContext('usingImportedSong', app.context), false);
});

test('GrooveLab share links round-trip through Drumtice', () => {
    for (const timeSigIdx of [2, 5]) {
        const context = vm.createContext({
            window: { AudioContext: class {} },
            document: { createElement: () => ({ click() {} }) },
            Blob, URL, atob, btoa, console
        });
        vm.runInContext(grooveScript, context);
        context.sig = timeSigIdx;
        const link = vm.runInContext(`
            currentTimeSigIdx = sig;
            nSteps = TIME_SIGNATURES[sig].steps;
            measures = Array.from({length: MAX_MEASURES}, () =>
                Array.from({length: N_INST}, () => Array(nSteps).fill(0)));
            measures[0][13][0] = 2; measures[0][5][2] = 3; measures[0][10][4] = 1; measures[1][4][3] = 2;
            measures[0][15][1] = 2;
            beatSelect = { value: '0' };
            bpmSelect = { value: '96' };
            encodePattern();
        `, context);

        const app = createApp();
        const { data } = app.context.decodeGrooveLabPattern(link);
        assert.equal(data.header.tempos[0].bpm, 96);
        app.context.decoded = data;
        const again = vm.runInContext(`
            midiData = decoded;
            drumTrack = 0;
            bpmSelect = { value: '96' };
            encodeGrooveLabPattern();
        `, app.context);
        assert.equal(again, link);
    }
});
