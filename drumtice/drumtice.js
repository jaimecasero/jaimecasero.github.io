////////////////////////MODEL //////////////////////////////////////
const KEYBOARD_GAIN = 0.657;//the gain applied when note is pressed

////////////////////////MODEL //////////////////////////////////////
const soundFiles = [
    "./audio/metro-1.wav", "./audio/metro-n.wav",];

const USER_NOTE_ON_HIT_EVENT = "user_note_on_hit";
const USER_FAILED_EVENT = "user_failed";

const WHOLE_CHAR = "&#119133;";
const HALF_CHAR = "&#119134;";
const QUARTER_CHAR = "&#119135;";
const EIGHTH_CHAR = "&#119136;";
const SIXTEENTH_CHAR = "&#119137;";
const THIRTY_SECOND_CHAR = "&#119138;";
const NOTEHEAD_CHAR = "&#119128;"; // stemless head used under beams
// Where the head/stem sit inside a rendered note span (fractions of its box)
const HEAD_CENTER_Y = 0.5;
const STEM_X_UP = 0.9;
const STEM_X_DOWN = 0.3;

// Stem-down SVG note images for kick drum
const QUARTER_DOWN_SVG = "<img src='img/quarter-down.svg' class='stem-down-note'>";
const EIGHTH_DOWN_SVG = "<img src='img/eighth-down.svg' class='stem-down-note'>";
const SIXTEENTH_DOWN_SVG = "<img src='img/sixteenth-down.svg' class='stem-down-note'>";

const ACOUSTIC_BASS_DRUM_MIDI=35;
const BASS_DRUM_MIDI=36;
const SIDE_STICK_MIDI=37;
const ACOUSTIC_SNARE_MIDI=38;
const HAND_CLAP_MIDI=39;
const ELECTRIC_SNARE_MIDI=40;
const LOW_FLOOR_TOM_MIDI=41;
const CLOSED_HIHAT_MIDI=42;
const HIGH_FLOOR_TOM_MIDI=43;
const PEDAL_HIHAT_MIDI=44;
const LOW_TOM_MIDI=45;
const OPEN_HI_HAT_MIDI=46;
const LOW_MID_TOM=47;
const HI_MID_TOM=48;
const CRASH_CYMBAL_1=49;
const HIGH_TOM=50;
const RIDE_CYMBAL_1=51;
const CHINESE_CYMBAL=52;
const RIDE_BELL=53;
const SPLASH_CYMBAL=55;
const COWBELL=56;
const CRASH_CYMBAL_2=57;
const INITIAL_MISTAKES = 0;

// Velocity thresholds (MIDI 0-127)
const GHOST_VELOCITY_MAX = 40;
const ACCENT_VELOCITY_MIN = 101;

//https://musescore.org/sites/musescore.org/files/General%20MIDI%20Standard%20Percussion%20Set%20Key%20Map.pdf
// Staff positions (top to bottom):
// 0: Crash/China/Splash (above staff)    1: Hi-hat closed/open
// 2: Ride/Ride bell (top line)           3: High Tom (Tom 1)
// 4: Hi-Mid Tom (Tom 2)                 5: Snare/Side stick/Rimshot
// 6: Low-Mid Tom (Tom 3, middle line)   7: Floor Tom (Tom 4 — Low Floor/High Floor/Low Tom)
// 8: (empty)                            9: Kick/Bass drum
// 10: (empty)                           11: Pedal Hi-hat
const DRUM_MIDI_CODE = [
    [CRASH_CYMBAL_1,CHINESE_CYMBAL,SPLASH_CYMBAL,COWBELL,CRASH_CYMBAL_2],
    [CLOSED_HIHAT_MIDI,OPEN_HI_HAT_MIDI],
    [RIDE_CYMBAL_1,RIDE_BELL],
    [HIGH_TOM],
    [LOW_MID_TOM,HI_MID_TOM],
    [SIDE_STICK_MIDI,ACOUSTIC_SNARE_MIDI,HAND_CLAP_MIDI,ELECTRIC_SNARE_MIDI],
    [],
    [LOW_FLOOR_TOM_MIDI,HIGH_FLOOR_TOM_MIDI,LOW_TOM_MIDI],
    [],
    [ACOUSTIC_BASS_DRUM_MIDI,BASS_DRUM_MIDI],
    [],
    [PEDAL_HIHAT_MIDI],
    [],[]
];


const CLEF_COLUMNS = 16;
const STICKING_ROW = DRUM_MIDI_CODE.length; // bottom staff row for K/R/L hints

var currentNote = "";//midi code for current note
var currentNoteIndex = -1; //index to NOTE_CODE arrray
var drumTrack=0; //track in midi with channel 10
var midiData;//contains midi object after parsing midi file
let audioBuffers = [];
var selectedLevel = 4; // default: show all notes

// Level 1: kick, snare, hi-hat only
const LEVEL1_INSTRUMENTS = [
    ACOUSTIC_BASS_DRUM_MIDI, BASS_DRUM_MIDI,
    ACOUSTIC_SNARE_MIDI, ELECTRIC_SNARE_MIDI, SIDE_STICK_MIDI, HAND_CLAP_MIDI,
    CLOSED_HIHAT_MIDI, OPEN_HI_HAT_MIDI, PEDAL_HIHAT_MIDI
];
// Level 2: + cymbals
const LEVEL2_INSTRUMENTS = LEVEL1_INSTRUMENTS.concat([
    CRASH_CYMBAL_1, CRASH_CYMBAL_2, CHINESE_CYMBAL, SPLASH_CYMBAL, COWBELL,
    RIDE_CYMBAL_1, RIDE_BELL
]);
// Level 3: + toms
const LEVEL3_INSTRUMENTS = LEVEL2_INSTRUMENTS.concat([
    HIGH_TOM, HI_MID_TOM, LOW_MID_TOM, LOW_TOM_MIDI,
    LOW_FLOOR_TOM_MIDI, HIGH_FLOOR_TOM_MIDI
]);
let timerID; // global or scoped outside functions
let isPlaying = false;
let playbackGeneration = 0;
let loadGeneration = 0;
let importedSong = null;
let usingImportedSong = false;
let importedSteps = CLEF_COLUMNS;
let displayedStep = 0;
let loadedBeatValue = null;

////////DOM CACHING//////////////////
var clefTable;
var previewTables = [];
var inputSelect;
var scoreText;
var mistakesText;
var bpmSelect;
var detectedText;
var beatSelect;
var playButton;
let footRow;




(function (window, document, undefined) {
    window.onload = init;

    function init() {
        // the code to be called when the dom has loaded
        // #document has its nodes
        console.log("init");
        initOscillators();
        initUsbMidiInput();
        //initOscillators();
        //cache DOM elements for better performance
        clefTable = document.getElementById('clefTable');
        previewTables = ['nextClefTable', 'nextClefTable2', 'nextClefTable3'].map(id => document.getElementById(id));
        inputSelect = document.getElementById('inputSelect');
        scoreText = document.getElementById('scoreText');
        mistakesText = document.getElementById('mistakesText');
        beatSelect = document.getElementById('beatSelect');
        bpmSelect = document.getElementById('bpmSelect');
        detectedText = document.getElementById('detectedText');
        playButton = document.getElementById('playButton');
        let tFoot = clefTable.getElementsByTagName("tfoot")[0];
        footRow = tFoot.getElementsByTagName("tr")[0];

        //register key handlers
        document.addEventListener("keydown", keyDownHandler, false);
        document.addEventListener("keyup", keyUpHandler, false);
        document.addEventListener(USER_NOTE_ON_HIT_EVENT, midiNoteDown, false);
        document.addEventListener(USER_FAILED_EVENT, renderUserFailed, false);
        document.addEventListener(USER_FAILED_EVENT, vibrateAction, false);


        [clefTable, ...previewTables].forEach(table => {
            const rows = table.getElementsByTagName("tr");
            for (let i = 0; i < rows.length; i++) {
                for (let j = 0; j < CLEF_COLUMNS; j++) {
                    rows[i].appendChild(document.createElement("td"));
                }
            }
        });

        if (!loadSharedGroove()) loadSong();

    }
})(window, document, undefined);


function vibrateAction() {
    if ("vibrate" in navigator) {
        navigator.vibrate(200); // Vibrate for 200ms
    }
}


function renderUserFailed(event) {
    mistakesText.value = parseInt(mistakesText.value) + 1;
    changeTextColor(mistakesText, "red");
    setTimeout(function () {
        changeTextColor(mistakesText, "black")
    }, 500);
}

function noteDurationToSymbol(duration, ppq) {
    let beats = duration / ppq;
    let symbol = "";
    if (beats >= 4) {
        return WHOLE_CHAR;
    }
    if (beats >= 2) {
        return HALF_CHAR;
    }
    if (beats >= 1) {
        return QUARTER_CHAR;
    }
    if (beats >= 0.5) {
        return EIGHTH_CHAR;
    }
    if (beats >= 0.25) {
        return SIXTEENTH_CHAR;
    }
    if (beats < 0.25) {
        return THIRTY_SECOND_CHAR;
    }
    //console.log("noteDurationToSymbol:" + duration + " ppq:" + ppq + " symbol:" + symbol);

    return symbol;
}

function shapedPercussionSymbol(duration, ppq, midiNote, beamed) {
    const beats = duration / ppq;
    const flags = beamed || beats >= 1 ? 0 : beats >= 0.5 ? 1 : beats >= 0.25 ? 2 : 3;
    let paths = '';
    for (let i = 0; i < flags; i++) {
        const y = 5 + i * 6;
        paths += `<path d="M14 ${y} C20 ${y + 4} 19 ${y + 9} 16 ${y + 12} C17 ${y + 7} 16 ${y + 6} 14 ${y + 5} Z"/>`;
    }
    let head;
    if (midiNote === COWBELL) {
        head = '<path d="M4 32 H14 L9 40 Z"/>';
    } else if (midiNote === RIDE_BELL) {
        head = '<path d="M9 32 L14 36 L9 40 L4 36 Z"/>';
    } else {
        head = '<path d="M4 32 L14 40 M14 32 L4 40" fill="none" stroke="currentColor" stroke-width="1.5"/>';
        if (midiNote === CHINESE_CYMBAL) {
            head += '<circle cx="9" cy="36" r="5.5" fill="none" stroke="currentColor" stroke-width="1.2"/>';
        } else if (midiNote === CRASH_CYMBAL_1 || midiNote === CRASH_CYMBAL_2) {
            head += '<path d="M9 30.5 V41.5 M3.5 36 H14.5" fill="none" stroke="currentColor" stroke-width="1.2"/>';
        }
    }
    const stemEnd = midiNote === COWBELL ? 32 : 36;
    return `<svg class="shaped-percussion-note" viewBox="0 0 20 42" aria-hidden="true">${head}${beamed ? '' : `<path d="M13 5 H14.5 V${stemEnd} H13 Z"/>`}${paths}</svg>`;
}


async function loadSong() {
    const request = ++loadGeneration;
    const selected = beatSelect.value;
    try {
        if (selected === '__imported__' && importedSong) {
            applySong(importedSong.data, importedSong.track, true, importedSong.steps);
            setSongTempo(importedSong.data);
        } else {
            const response = await fetch("midi/" + selected + ".mid");
            if (!response.ok) throw new Error("Could not fetch the selected track.");
            const arrayBuffer = await response.arrayBuffer();
            if (request !== loadGeneration) return;
            const data = new Midi(arrayBuffer);
            const track = data.tracks.findIndex(t => t.instrument.percussion);
            if (track < 0) throw new Error("No drum track found.");
            applySong(data, track, false, CLEF_COLUMNS);
        }
        loadedBeatValue = selected;
        document.getElementById('songStatus').textContent = '';
    } catch (error) {
        if (request !== loadGeneration) return;
        console.error("Could not load track:", error);
        document.getElementById('songStatus').textContent = "Could not load track: " + error.message;
        if (loadedBeatValue !== null) beatSelect.value = loadedBeatValue;
    }
}

function applySong(data, track, imported, steps) {
    stop();
    isPlaying = false;
    playButton.className = "";
    midiData = data;
    drumTrack = track;
    usingImportedSong = imported;
    importedSteps = steps;
    displayedStep = 0;
    start();
}

function setSongTempo(data) {
    const tempo = data.header.tempos && data.header.tempos[0];
    if (!tempo || !Number.isFinite(tempo.bpm) || tempo.bpm <= 0) return;
    const bpm = Math.round(tempo.bpm);
    let option = Array.from(bpmSelect.options).find(item => Number(item.value) === bpm);
    if (!option) {
        option = document.createElement('option');
        option.value = String(bpm);
        option.textContent = bpm + ' BPM';
        bpmSelect.appendChild(option);
    }
    bpmSelect.value = option.value;
    changeBpm();
}

function validateImportedSong(data) {
    const header = data.header;
    if (!header || !Number.isFinite(header.ppq) || header.ppq <= 0 || header.ppq % 4 !== 0) {
        throw new Error("Unsupported MIDI timing.");
    }
    if ((header.timeSignatures || []).length > 1 || (header.tempos || []).length > 1) {
        throw new Error("Tracks with tempo or time signature changes are not supported.");
    }
    const signature = header.timeSignatures && header.timeSignatures[0];
    const ts = signature ? signature.timeSignature : [4, 4];
    const barSteps = ts[0] * 16 / ts[1];
    if (!Number.isInteger(barSteps) || barSteps < 1) {
        throw new Error("Unsupported time signature.");
    }
    const drumTracks = data.tracks.map((t, i) => t.instrument.percussion && t.notes.length > 0 ? i : -1)
        .filter(i => i >= 0);
    if (drumTracks.length === 0) throw new Error("No drum notes found in the MIDI file.");
    if (drumTracks.length > 1) throw new Error("Multiple drum tracks are not supported.");
    const track = drumTracks[0];
    const notes = data.tracks[track].notes;
    const step = header.ppq / 4;
    if (notes.some(note => !Number.isFinite(note.ticks) || note.ticks < 0 || note.ticks % step !== 0)) {
        throw new Error("Drum notes must be aligned to a sixteenth-note grid.");
    }
    if (notes.some(note => midiToClefIndex(note.midi) === undefined)) {
        throw new Error("The MIDI file contains unsupported drum instruments.");
    }
    const lastTick = notes.reduce((max, note) => Math.max(max, note.ticks), 0);
    const steps = Math.ceil((lastTick / step + 1) / barSteps) * barSteps;
    return { track, steps };
}

function registerImportedSong(data, track, steps, label) {
    let option = Array.from(beatSelect.options).find(item => item.value === '__imported__');
    if (!option) {
        option = document.createElement('option');
        option.value = '__imported__';
        beatSelect.appendChild(option);
    }
    option.textContent = label;
    importedSong = { data, track, steps };
    beatSelect.value = option.value;
    loadedBeatValue = option.value;
    applySong(data, track, true, steps);
    setSongTempo(data);
}

async function importSong(input) {
    const file = input.files[0];
    if (!file) return;
    const request = ++loadGeneration;
    try {
        const arrayBuffer = await file.arrayBuffer();
        if (request !== loadGeneration) return;
        const data = new Midi(arrayBuffer);
        const { track, steps } = validateImportedSong(data);
        registerImportedSong(data, track, steps, file.name.replace(/\.(mid|midi)$/i, '') || 'Imported track');
        document.getElementById('songStatus').textContent = 'Loaded: ' + file.name;
    } catch (error) {
        if (request !== loadGeneration) return;
        console.error("Could not import MIDI:", error);
        document.getElementById('songStatus').textContent = "Could not load MIDI: " + error.message;
    } finally {
        input.value = '';
    }
}

function resetClefCell(clefIndex, column, table) {
    if (clefIndex >= 0) {
        let cell = getClefCell(clefIndex, column, table);
        if (cell !== undefined) {
            cell.innerHTML = "";
        }
    }
}

function midiToClefIndex(midiNote) {
    for (let i = 0; i < DRUM_MIDI_CODE.length; i++) {
        if (DRUM_MIDI_CODE[i].indexOf(midiNote) > -1) {
            return i;
        }
    }
}

function getClefCell(clefRowIndex, column, table = clefTable) {
    let clefRow = table.getElementsByTagName("tbody")[0].getElementsByTagName("tr");
    let cell = undefined;
    if (clefRow.length > 0 && clefRow.length > clefRowIndex) {
        clefRow = clefRow[clefRowIndex];
        let clefCell = clefRow.getElementsByTagName("td");
        if (clefCell.length > 0 && clefCell.length > column) {
            cell = clefCell[column];
        }
    }
    return cell;
}

function setClefText(text, textClass, clefIndex, column, table) {
    let clefCell = getClefCell(clefIndex, column, table);
    if (clefCell !== undefined) {
        clefCell.innerHTML = "<span class='" + textClass + "'>" + text + "</span>";
    }
}

// Returns the number of quarter-note beats per bar from MIDI time signature
function getBarBeats() {
    if (midiData && midiData.header.timeSignatures && midiData.header.timeSignatures.length > 0) {
        const ts = midiData.header.timeSignatures[0].timeSignature;
        // ts = [numerator, denominator] e.g. [6, 8] for 6/8
        return ts[0] * (4 / ts[1]);
    }
    return 4; // default 4/4
}

// Grid step: bar fits in 16 cols at 16th-note resolution if barBeats<=4,
// otherwise use 8th-note resolution so longer bars still fit
function getGridStep() {
    if (usingImportedSong) return midiData.header.ppq / 4;
    if (getBarBeats() <= 4) {
        return midiData.header.ppq / 4; // 16th-note columns
    }
    return midiData.header.ppq / 2; // 8th-note columns
}

function start() {
    currentNoteIndex = 0;
    mistakesText.value = INITIAL_MISTAKES;
    scoreText.value = 0;
    totalScore = 0;
    resetBarRecording();
    changeBpm();
    renderBeat();
}

function changeBpm() {
    const gridStep = midiData ? getGridStep() : 240;
    const ppq = midiData ? midiData.header.ppq : 960;
    // Each column = gridStep/ppq quarter notes → delay in ms
    sound_delay = (60000 / bpmSelect.value) * (gridStep / ppq);
    console.log("delay" + sound_delay);
}


let scheduleAheadTime = 0.1; // seconds
let lookahead = 25; // ms
let nextNoteTime;
let sound_delay = 138;
let currentTime = 0;
let metronomeVolume = 0.8;
let drumsVolume = 0.8;

function changeMetronomeVolume(val) { metronomeVolume = val / 100; }
function changeDrumsVolume(val) { drumsVolume = val / 100; }
// 0 = silent: user hits are still scored but make no sound
let userVolume = 1;
function changeUserVolume(val) { userVolume = val / 100; }

async function startPlayback() {
    const generation = playbackGeneration;
    displayedStep = 0;
    renderBeat();
    try {
        await audioCtx.resume();
        await loadSounds();
        if (generation !== playbackGeneration) return;
        currentTime = 0;
        nextNoteTime = audioCtx.currentTime;
        scheduler();
    } catch (error) {
        if (generation !== playbackGeneration) return;
        console.error("Could not start playback:", error);
        document.getElementById('songStatus').textContent = "Could not start playback: " + error.message;
        stop();
        isPlaying = false;
        playButton.className = "";
    }
}

async function loadSounds() {
    for (let i = 0; i < soundFiles.length; i++) {
        const response = await fetch(soundFiles[i]);
        const arrayBuffer = await response.arrayBuffer();
        const buffer = await audioCtx.decodeAudioData(arrayBuffer);
        audioBuffers[i] = buffer;
    }
    console.log("sounds loaded");
}

function scheduler() {
    while (nextNoteTime < audioCtx.currentTime + scheduleAheadTime) {
        scheduleNote(currentTime, nextNoteTime);
        nextNote();
    }
    timerID = setTimeout(scheduler, lookahead);
}

function scheduleNote(index, when) {
    const generation = playbackGeneration;
    // Play metronome click on quarter-note beats
    const metronomeInterval = usingImportedSong ? 4 : (midiData && getBarBeats() > 4 ? 2 : 4);
    if (index % metronomeInterval === 0 && metronomeVolume > 0) {
        const source = audioCtx.createBufferSource();
        const barSteps = usingImportedSong ? getBarBeats() * 4 : CLEF_COLUMNS;
        source.buffer = audioBuffers[index % barSteps === 0 ? 0 : 1];
        const gainNode = audioCtx.createGain();
        gainNode.gain.value = metronomeVolume;
        source.connect(gainNode).connect(audioCtx.destination);
        source.start(when);
    }

    // Play drum notes from MIDI at this grid position
    if (midiData && midiData.tracks[drumTrack]) {
        const gridStep = getGridStep();
        const matchTick = index * gridStep;
        // Apply same level-based timing filter as renderBeat
        let passesTimingFilter = true;
        if (selectedLevel === 1 && (matchTick % (midiData.header.ppq)) !== 0) passesTimingFilter = false;
        if (selectedLevel === 2 && (matchTick % (midiData.header.ppq / 2)) !== 0) passesTimingFilter = false;
        if (selectedLevel === 3 && (matchTick % (midiData.header.ppq / 4)) !== 0) passesTimingFilter = false;

        if (passesTimingFilter) {
            for (let j = 0; j < midiData.tracks[drumTrack].notes.length; j++) {
                const note = midiData.tracks[drumTrack].notes[j];
                if (note.ticks === matchTick) {
                    // Apply same level-based instrument filter
                    if (selectedLevel === 1 && !LEVEL1_INSTRUMENTS.includes(note.midi)) continue;
                    if (selectedLevel === 2 && !LEVEL2_INSTRUMENTS.includes(note.midi)) continue;
                    if (selectedLevel === 3 && !LEVEL3_INSTRUMENTS.includes(note.midi)) continue;
                    const delaySeconds = when - audioCtx.currentTime;
                    const midiNote = note.midi;
                    const force = note.velocity * drumsVolume;
                    setTimeout(() => {
                        if (generation === playbackGeneration) playOscillatorNote(midiNote, force);
                    }, delaySeconds * 1000);
                }
            }
        }
    }

    // Delay UI update slightly to match audio
    setTimeout(() => {
        if (generation !== playbackGeneration) return;
        onColumnTick(index);
        renderNextColumn(index % CLEF_COLUMNS);
    }, (when - audioCtx.currentTime) * 1000);
}

function stop() {
    playbackGeneration++;
    if (timerID) {
        clearTimeout(timerID);
        timerID = null;
    }
}

function playPause() {

    if (isPlaying) {
        stop();
        resetBarRecording();
        playButton.className = "";
    } else {
        resetBarRecording();
        startPlayback();
        playButton.className = "playing";
    }
    isPlaying = !isPlaying;
}

async function renderNextColumn(currentTime) {

    let td = footRow.getElementsByTagName("td")[currentTime];
    td.style.background = "#D6EEEE";
    let prevTd;
    if (currentTime === 0) {
        prevTd = footRow.getElementsByTagName("td")[CLEF_COLUMNS - 1];
    } else {
        prevTd = footRow.getElementsByTagName("td")[currentTime - 1];
    }
    prevTd.style.background = "white";
}

///////////////USER INPUT RECORDING/////////////////////////////////////

let totalScore = 0;
let tickColumn = -1;      // column last reached by the playhead
let tickTime = 0;         // performance.now() when that column was reached
let barOkCount = 0;
let barHits = new Set();  // "clefIndex:column" already recorded in this bar
let nextBarHits = [];     // hits that rounded into the next bar's first column

function resetBarRecording() {
    tickColumn = -1;
    barOkCount = 0;
    barHits.clear();
    nextBarHits = [];
    clearUserHitMarks();
}

function clearUserHitMarks() {
    document.querySelectorAll("#clefTable .user-hit").forEach(el => el.remove());
}

// True when the groove (respecting the selected level) has a note on that staff row and column
function grooveHasNote(clefIndex, column) {
    const ppq = midiData.header.ppq;
    const matchTick = (displayedStep + column) * getGridStep();
    return midiData.tracks[drumTrack].notes.some(n => {
        if (n.ticks !== matchTick || midiToClefIndex(n.midi) !== clefIndex) return false;
        if (selectedLevel === 1) return LEVEL1_INSTRUMENTS.includes(n.midi) && matchTick % ppq === 0;
        if (selectedLevel === 2) return LEVEL2_INSTRUMENTS.includes(n.midi) && matchTick % (ppq / 2) === 0;
        if (selectedLevel === 3) return LEVEL3_INSTRUMENTS.includes(n.midi) && matchTick % (ppq / 4) === 0;
        return true;
    });
}

function scoreMultiplier() {
    return parseInt(bpmSelect.value) / 60;
}

function onColumnTick(index) {
    const pageStart = Math.floor(index / CLEF_COLUMNS) * CLEF_COLUMNS;
    const column = index - pageStart;
    if (tickColumn >= 0 && (pageStart !== displayedStep || index === 0)) {
        // previous bar finished: award points for correct hits
        totalScore += barOkCount * scoreMultiplier();
        scoreText.value = Math.round(totalScore);
        barOkCount = 0;
        barHits.clear();
        displayedStep = pageStart;
        renderBeat();
        clearUserHitMarks();
        const pending = nextBarHits;
        nextBarHits = [];
        tickColumn = 0;
        tickTime = performance.now();
        pending.forEach(h => registerUserHit(h.clefIndex, 0));
    }
    tickColumn = column;
    tickTime = performance.now();
}

function recordUserHit(midiNote) {
    if (!isPlaying || tickColumn < 0 || !midiData || !midiData.tracks[drumTrack]) return;
    const clefIndex = midiToClefIndex(midiNote);
    if (clefIndex === undefined) return;
    // snap to the nearest time slot around the playhead
    const slots = Math.round((performance.now() - tickTime) / sound_delay);
    const column = tickColumn + slots;
    const pageLength = usingImportedSong ? Math.min(CLEF_COLUMNS, importedSteps - displayedStep) : CLEF_COLUMNS;
    if (column >= pageLength) {
        nextBarHits.push({clefIndex: clefIndex});
        return;
    }
    registerUserHit(clefIndex, Math.max(column, 0));
}

function registerUserHit(clefIndex, column) {
    const key = clefIndex + ":" + column;
    if (barHits.has(key)) return;
    barHits.add(key);
    const ok = grooveHasNote(clefIndex, column);
    if (ok) {
        barOkCount++;
    } else {
        document.dispatchEvent(new CustomEvent(USER_FAILED_EVENT));
    }
    const cell = getClefCell(clefIndex, column);
    if (cell) {
        cell.insertAdjacentHTML("beforeend",
            "<span class='user-hit " + (ok ? "user-hit-ok" : "user-hit-bad") + "'>&#9679;</span>");
    }
}

function nextNote() {
    nextNoteTime += sound_delay / 1000;
    currentTime++;
    if (currentTime >= (usingImportedSong ? importedSteps : CLEF_COLUMNS)) currentTime = 0;
}



// Start step of the bar shown `ahead` bars after the current one (wraps at the end of the song)
function getNextBarStep(ahead) {
    if (!usingImportedSong) return 0;
    return (displayedStep + ahead * CLEF_COLUMNS) % importedSteps;
}

function renderBeat() {
    renderBar(clefTable, displayedStep);
    previewTables.forEach((table, i) => renderBar(table, getNextBarStep(i + 1)));
}

// Sticking hints (K/R/L) come from MIDI text events, e.g. exported by GrooveLab
function getStickingHint(tick) {
    const events = (midiData.header && midiData.header.meta) || [];
    const event = events.find(e => e.type === "text" && e.ticks === tick && /^[KRL]$/.test(String(e.text).trim()));
    return event ? String(event.text).trim() : "";
}

function renderBar(table, barStep) {
    for (let i = 0; i < table.getElementsByTagName("tr").length; i++) {
        for (let j = 0; j < CLEF_COLUMNS; j++) {
            resetClefCell(i, j, table);
        }
    }

    const gridStep = getGridStep();
    const items = [];
    for (let i = 0; i < CLEF_COLUMNS ; i++) {
        let matchTick = (barStep + i) * gridStep;
        if (usingImportedSong && barStep + i >= importedSteps) continue;
        // Level-based timing filter: L1=quarters, L2=+8ths, L3=+16ths, L4=all
        if (selectedLevel === 1 && (matchTick % (midiData.header.ppq)) !== 0) continue;
        if (selectedLevel === 2 && (matchTick % (midiData.header.ppq / 2)) !== 0) continue;
        if (selectedLevel === 3 && (matchTick % (midiData.header.ppq / 4)) !== 0) continue;
        const hint = getStickingHint(matchTick);
        if (hint) setClefText(hint, "sticking-hint", STICKING_ROW, i, table);
        for (let j = 0; j < midiData.tracks[drumTrack].notes.length; j++) {
            const note = midiData.tracks[drumTrack].notes[j];
            if (note.ticks !== matchTick) continue;
            const midiNote = note.midi;
            // Level-based instrument filter
            if (selectedLevel === 1 && !LEVEL1_INSTRUMENTS.includes(midiNote)) continue;
            if (selectedLevel === 2 && !LEVEL2_INSTRUMENTS.includes(midiNote)) continue;
            if (selectedLevel === 3 && !LEVEL3_INSTRUMENTS.includes(midiNote)) continue;
            const clefIndex = midiToClefIndex(midiNote);
            if (clefIndex > -1) items.push({column: i, note, midiNote, clefIndex, down: isKick(midiNote)});
        }
    }

    const beams = computeBeams(items, gridStep);
    items.forEach(item => {
        const {column: i, note, midiNote, clefIndex} = item;
        const beamed = beams.beamedColumns[item.down ? "down" : "up"].has(i);
        let noteClass = clefIndex % 2 === 0 ? "note-on-space" : "note-on-line";
        let noteSymbol;
        const noteDuration = note.durationTicks + (usingImportedSong ? 1 : 0);
        if (item.down) {
            if (beamed) {
                noteSymbol = NOTEHEAD_CHAR;
            } else {
                // Kick drum: stem-down SVG notes
                noteClass += " stem-down";
                const beats = noteDuration / midiData.header.ppq;
                if (beats >= 0.5) noteSymbol = QUARTER_DOWN_SVG;
                else if (beats >= 0.25) noteSymbol = EIGHTH_DOWN_SVG;
                else noteSymbol = SIXTEENTH_DOWN_SVG;
            }
        } else {
            noteSymbol = beamed ? NOTEHEAD_CHAR : noteDurationToSymbol(noteDuration, midiData.header.ppq);
            // X noteheads for cymbals and hi-hats (standard drum notation)
            switch (midiNote) {
                case CLOSED_HIHAT_MIDI:
                case PEDAL_HIHAT_MIDI:
                    noteSymbol = "&#119107;"; // closed X notehead
                    break;
                case OPEN_HI_HAT_MIDI:
                case RIDE_CYMBAL_1:
                    noteSymbol = "&#119109;"; // open X notehead
                    break;
                case COWBELL:
                case RIDE_BELL:
                case CRASH_CYMBAL_1:
                case CRASH_CYMBAL_2:
                case CHINESE_CYMBAL:
                case SPLASH_CYMBAL:
                    noteClass += " shaped-percussion";
                    noteSymbol = shapedPercussionSymbol(noteDuration, midiData.header.ppq, midiNote, beamed);
                    break;
                case SIDE_STICK_MIDI:
                    noteSymbol = "&#119107;"; // X notehead for side stick/cross stick
                    break;
            }
        }
        // Ghost & accent based on velocity
        const velocity = Math.round(note.velocity * 127);
        if (velocity <= GHOST_VELOCITY_MAX) {
            // Ghost note: wrap in parentheses
            noteSymbol = "(" + noteSymbol + ")";
            noteClass += " ghost-note";
        } else if (velocity > ACCENT_VELOCITY_MIN) {
            // Accent note: add > mark above
            noteClass += " accent-note";
        }

        setClefText(noteSymbol, noteClass, clefIndex, i, table);
    });
    drawBeams(table, beams, items);
}

function isKick(midiNote) {
    return midiNote === ACOUSTIC_BASS_DRUM_MIDI || midiNote === BASS_DRUM_MIDI;
}

// Ticks covered by one beam group: a beat, or a dotted quarter in compound meters (6/8, 9/8, 12/8)
function getBeamGroupTicks() {
    const ppq = midiData.header.ppq;
    const signatures = midiData.header.timeSignatures;
    if (signatures && signatures.length > 0) {
        const [numerator, denominator] = signatures[0].timeSignature;
        if (denominator === 8 && numerator > 3 && numerator % 3 === 0) return ppq * 1.5;
    }
    return ppq;
}

// Groups onsets per beat and voice (stems up / kick stems down) and works out
// the beam segments: {voice, from, to, level} with columns as endpoints
function computeBeams(items, gridStep) {
    const ppq = midiData.header.ppq;
    const groupCols = Math.max(1, Math.round(getBeamGroupTicks() / gridStep));
    const result = {segments: [], stems: [], beamedColumns: {up: new Set(), down: new Set()}};
    ["up", "down"].forEach(voice => {
        const columns = [...new Set(items.filter(it => it.down === (voice === "down")).map(it => it.column))];
        const groups = new Map();
        columns.forEach(c => {
            const g = Math.floor(c / groupCols);
            if (!groups.has(g)) groups.set(g, []);
            groups.get(g).push(c);
        });
        groups.forEach((cols, g) => {
            if (cols.length < 2) return;
            cols.sort((a, b) => a - b);
            const groupEnd = (g + 1) * groupCols;
            const gap = k => ((k + 1 < cols.length ? cols[k + 1] : groupEnd) - cols[k]) * gridStep;
            const shortGap = ppq / 4 + 1; // sixteenth or shorter
            cols.forEach(c => result.beamedColumns[voice].add(c));
            result.stems.push({voice, columns: cols});
            result.segments.push({voice, from: cols[0], to: cols[cols.length - 1], level: 0});
            for (let k = 0; k < cols.length; k++) {
                const connected = k + 1 < cols.length && gap(k) < shortGap;
                if (connected) {
                    result.segments.push({voice, from: cols[k], to: cols[k + 1], level: 1});
                } else if (gap(k) < shortGap) {
                    // isolated short note: stub towards the previous note, or the next one if first
                    const stubTo = k > 0 ? cols[k - 1] : cols[k + 1];
                    result.segments.push({voice, from: cols[k], to: stubTo, level: 1, stub: true});
                }
            }
        });
    });
    return result;
}

const SVG_NS = "http://www.w3.org/2000/svg";

// Draws stems and beams as an SVG overlay anchored in the table's first header cell
function drawBeams(table, beams, items) {
    const host = table.querySelector && table.querySelector("thead td");
    if (!host) return;
    let svg = host.querySelector("svg.beams");
    if (!svg) {
        svg = document.createElementNS(SVG_NS, "svg");
        svg.setAttribute("class", "beams");
        svg.setAttribute("aria-hidden", "true");
        host.appendChild(svg);
    }
    svg.replaceChildren();
    if (!beams.stems.length) return;
    const hostRect = host.getBoundingClientRect();
    const noteSpan = (item) => {
        const cell = getClefCell(item.clefIndex, item.column, table);
        return cell && cell.querySelector("span");
    };
    const fontSize = parseFloat(getComputedStyle(host.closest("table")).fontSize) || 32;
    const stemLength = fontSize * 1.05;
    const thickness = Math.max(2, fontSize / 9);
    const add = (name, attrs) => {
        const el = document.createElementNS(SVG_NS, name);
        Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
        svg.appendChild(el);
    };

    beams.stems.forEach(group => {
        const down = group.voice === "down";
        // head position per column: lowest head for stems up, highest head for stems down
        const heads = group.columns.map(column => {
            const colItems = items.filter(it => it.column === column && it.down === down);
            let best = null;
            colItems.forEach(it => {
                const span = noteSpan(it);
                if (!span) return;
                const r = span.getBoundingClientRect();
                const y = r.top + r.height * HEAD_CENTER_Y - hostRect.top;
                if (!best || (down ? y < best.y : y > best.y)) best = {y, r};
            });
            if (!best) return null;
            const x = best.r.left + best.r.width * (down ? STEM_X_DOWN : STEM_X_UP) - hostRect.left;
            return {column, x, y: best.y};
        });
        if (heads.some(h => h === null)) return;
        const beamY = down ? Math.max(...heads.map(h => h.y)) + stemLength * 1.5 : Math.min(...heads.map(h => h.y)) - stemLength;
        const byColumn = new Map(heads.map(h => [h.column, h]));
        const lineOffset = down ? -thickness * 1.6 : thickness * 1.6;
        heads.forEach(h => {
            add("line", {x1: h.x, x2: h.x, y1: h.y, y2: down ? beamY + thickness / 2 : beamY - thickness / 2,
                stroke: "currentColor", "stroke-width": 1.4});
        });
        beams.segments.filter(seg => seg.voice === group.voice && group.columns.includes(seg.from)).forEach(seg => {
            const a = byColumn.get(seg.from);
            let b = byColumn.get(seg.to);
            if (!a || !b) return;
            let x1 = a.x, x2 = b.x;
            if (seg.stub) x2 = a.x + (b.x > a.x ? 1 : -1) * Math.min(Math.abs(b.x - a.x) / 2, fontSize * 0.35);
            const y = beamY + seg.level * lineOffset;
            add("line", {x1: Math.min(x1, x2) - 0.7, x2: Math.max(x1, x2) + 0.7, y1: y, y2: y,
                stroke: "currentColor", "stroke-width": thickness});
        });
    });
}

///////////////// GrooveLab link compatibility /////////////////
// Same compact ?g= pattern format as GrooveLab so grooves can move between apps.
const GROOVELAB_NOTES = [52, 55, 56, 49, 46, 42, 51, 53, 50, 48, 38, 37, 45, 36, 44];
// Extra General MIDI notes folded onto GrooveLab rows when sharing
const GROOVELAB_ALIASES = {35: 13, 40: 10, 57: 3, 59: 6, 47: 9, 43: 12, 41: 12};
const GROOVELAB_STICK_ROW = 15;
const GROOVELAB_STICKING = ['', 'K', 'R', 'L'];
const GROOVELAB_SIGNATURES = [[2, 4], [3, 4], [4, 4], [5, 4], [7, 4], [6, 8], [12, 8]];
const GROOVELAB_MAX_BARS = 4;
const GROOVELAB_VELOCITY = [0, 40, 80, 110];

function grooveLabStepTicks(ppq, denominator) {
    return denominator === 8 ? ppq / 2 : ppq / 4;
}

function encodeGrooveLabPattern() {
    const ppq = midiData.header.ppq;
    const signature = midiData.header.timeSignatures && midiData.header.timeSignatures[0];
    const [numerator, denominator] = signature ? signature.timeSignature : [4, 4];
    const sigIdx = GROOVELAB_SIGNATURES.findIndex(s => s[0] === numerator && s[1] === denominator);
    if (sigIdx < 0) throw new Error("Time signature " + numerator + "/" + denominator + " is not supported by GrooveLab.");
    const stepTicks = grooveLabStepTicks(ppq, denominator);
    const barSteps = denominator === 8 ? numerator : numerator * 4;
    const notes = midiData.tracks[drumTrack].notes;
    const lastTick = notes.reduce((max, n) => Math.max(max, n.ticks), 0);
    const bars = Math.min(GROOVELAB_MAX_BARS, Math.max(1, Math.floor(Math.round(lastTick / stepTicks) / barSteps) + 1));
    const grids = Array.from({length: bars}, () => Array.from({length: 16}, () => Array(barSteps).fill(0)));
    const place = (row, tick, value) => {
        const step = Math.round(tick / stepTicks);
        const bar = Math.floor(step / barSteps);
        if (bar < bars) grids[bar][row][step % barSteps] = Math.max(grids[bar][row][step % barSteps], value);
    };
    notes.forEach(n => {
        let row = GROOVELAB_NOTES.indexOf(n.midi);
        if (row < 0) row = GROOVELAB_ALIASES[n.midi] === undefined ? -1 : GROOVELAB_ALIASES[n.midi];
        if (row < 0) return;
        const velocity = Math.round(n.velocity * 127);
        place(row, n.ticks, velocity <= GHOST_VELOCITY_MAX ? 1 : velocity > ACCENT_VELOCITY_MIN ? 3 : 2);
    });
    ((midiData.header && midiData.header.meta) || []).forEach(e => {
        const value = e.type === "text" ? GROOVELAB_STICKING.indexOf(String(e.text).trim()) : -1;
        if (value > 0) place(GROOVELAB_STICK_ROW, e.ticks, value);
    });
    const bytes = [0, (bars << 4) | (sigIdx + 1), parseInt(bpmSelect.value)];
    const bytesPerRow = Math.ceil(barSteps / 4);
    grids.forEach(grid => {
        let bitmask = 0;
        grid.forEach((row, r) => { if (row.some(v => v > 0)) bitmask |= (1 << r); });
        bytes.push((bitmask >> 8) & 0xFF, bitmask & 0xFF);
        grid.forEach((row, r) => {
            if (!(bitmask & (1 << r))) return;
            for (let b = 0; b < bytesPerRow; b++) {
                let value = 0;
                for (let k = 0; k < 4; k++) value |= ((row[b * 4 + k] || 0) & 0x3) << (6 - k * 2);
                bytes.push(value);
            }
        });
    });
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeGrooveLabPattern(encoded) {
    let b64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const bars = bytes[1] >> 4;
    const sigIdx = (bytes[1] & 0x0F) - 1;
    if (bars < 1 || bars > GROOVELAB_MAX_BARS || !GROOVELAB_SIGNATURES[sigIdx]) {
        throw new Error("Unsupported GrooveLab link.");
    }
    const [numerator, denominator] = GROOVELAB_SIGNATURES[sigIdx];
    const grooveSteps = denominator === 8 ? numerator : numerator * 4;
    const bytesPerRow = Math.ceil(grooveSteps / 4);
    const ppq = 480;
    const stepTicks = grooveLabStepTicks(ppq, denominator);
    const notes = [];
    const meta = [];
    let pos = 3;
    for (let bar = 0; bar < bars; bar++) {
        const bitmask = ((bytes[pos] || 0) << 8) | (bytes[pos + 1] || 0);
        pos += 2;
        for (let r = 0; r < 16; r++) {
            if (!(bitmask & (1 << r))) continue;
            for (let b = 0; b < bytesPerRow; b++) {
                const value = bytes[pos++] || 0;
                for (let k = 0; k < 4; k++) {
                    const step = b * 4 + k;
                    const level = (value >>> (6 - k * 2)) & 0x3;
                    if (step >= grooveSteps || level === 0) continue;
                    const ticks = (bar * grooveSteps + step) * stepTicks;
                    if (r === GROOVELAB_STICK_ROW) {
                        meta.push({type: "text", ticks, text: GROOVELAB_STICKING[level]});
                    } else {
                        notes.push({midi: GROOVELAB_NOTES[r], ticks, durationTicks: stepTicks - 1,
                            velocity: GROOVELAB_VELOCITY[level] / 127});
                    }
                }
            }
        }
    }
    notes.sort((a, b) => a.ticks - b.ticks);
    const data = {
        header: {ppq, tempos: [{bpm: bytes[2] || 100}], timeSignatures: [{timeSignature: [numerator, denominator]}], meta},
        tracks: [{instrument: {percussion: true}, notes}]
    };
    const barSixteenths = numerator * 16 / denominator;
    return {data, steps: bars * barSixteenths};
}

// Opens a groove passed as ?g=... (a GrooveLab share link); returns true when handled
function loadSharedGroove() {
    const encoded = new URLSearchParams(window.location.search).get('g');
    if (!encoded) return false;
    try {
        const { data, steps } = decodeGrooveLabPattern(encoded);
        registerImportedSong(data, 0, steps, 'GrooveLab link');
        document.getElementById('songStatus').textContent = 'Loaded GrooveLab groove';
        return true;
    } catch (error) {
        console.error("Could not load shared groove:", error);
        document.getElementById('songStatus').textContent = "Could not load link: " + error.message;
        return false;
    }
}

function openInGrooveLab() {
    try {
        const url = new URL('../groovelab/', window.location.href);
        url.searchParams.set('g', encodeGrooveLabPattern());
        window.location.href = url.toString();
    } catch (error) {
        document.getElementById('songStatus').textContent = error.message;
    }
}

///////////////INPUT HANDLING/////////////////////////////////////////

// Numpad keys mirror the 4x4 on-screen pad grid (top row of pads = 7 8 9 -)
const NUMPAD_PAD_MAP = {
    Numpad7: CRASH_CYMBAL_1, Numpad8: HIGH_TOM, Numpad9: LOW_MID_TOM, NumpadSubtract: CRASH_CYMBAL_2,
    Numpad4: PEDAL_HIHAT_MIDI, Numpad5: OPEN_HI_HAT_MIDI, Numpad6: CLOSED_HIHAT_MIDI, NumpadAdd: RIDE_CYMBAL_1,
    Numpad1: ACOUSTIC_SNARE_MIDI, Numpad2: ELECTRIC_SNARE_MIDI, Numpad3: ELECTRIC_SNARE_MIDI, NumpadEnter: SIDE_STICK_MIDI,
    NumpadDivide: PEDAL_HIHAT_MIDI, NumpadMultiply: ACOUSTIC_BASS_DRUM_MIDI, Numpad0: ACOUSTIC_BASS_DRUM_MIDI, NumpadDecimal: LOW_FLOOR_TOM_MIDI,
};

function keyDownHandler(event) {
    const padNote = NUMPAD_PAD_MAP[event.code];
    if (padNote !== undefined) {
        event.preventDefault();
        if (!event.repeat) {
            document.dispatchEvent(new CustomEvent(USER_NOTE_ON_HIT_EVENT, {
                detail: {midiNote: padNote, pressure: event.pressure}
            }));
        }
        return;
    }
    let keyPressed = String.fromCharCode(event.keyCode);
    let midiNote = 0;
    switch (keyPressed) {
        case '7':
            midiNote = CRASH_CYMBAL_1;
            break;
        case '8':
            midiNote = HIGH_TOM;
            break;
        case '9':
            midiNote = HI_MID_TOM;
            break;
        case '0':
            midiNote = CRASH_CYMBAL_2;
            break;
        case 'U':
            midiNote = PEDAL_HIHAT_MIDI;
            break;
        case 'I':
            midiNote = OPEN_HI_HAT_MIDI;
            break;
        case 'O':
            midiNote = CLOSED_HIHAT_MIDI;
            break;
        case 'P':
            midiNote = RIDE_CYMBAL_1;
            break;
        case 'L': case "K": case 'J':
            midiNote = ACOUSTIC_SNARE_MIDI;
            break;

        case 'M': case ",":
            midiNote = ACOUSTIC_BASS_DRUM_MIDI;
            break;

    }
    if (midiNote > 0) {
        document.dispatchEvent(new CustomEvent(USER_NOTE_ON_HIT_EVENT, {
            detail: {
                midiNote: midiNote,
                pressure: event.pressure,
            }
        }));
    }

}

function keyUpHandler(event) {


}

function evaluateUserInput(midiNote, hitTime) {
    const ppq = midiData.header.ppq;
    const track = midiData.tracks[drumTrack];
    const margin = 0.1; // seconds tolerance
    let matched = false; // Track if a note was matched in the current evaluation
    console.log("length:" + track.notes.length);
    for (let i=0 ; i < track.notes.length; i++) {
        let expectedTime = track.notes[i].ticks / ppq;
        console.log("hitTime:" + hitTime +
            " expectedTime:" + expectedTime +
            " margin:" + margin +
            " note.midi:" + track.notes[i].midi +
            " midiNote:" + midiNote);
        if (!matched && Math.abs(hitTime - expectedTime) < margin) {
            if (track.notes[i].midi === midiNote) {
                console.log("note matched");
                changeTextColor(scoreText, "green");
                setTimeout(function () {
                    changeTextColor(scoreText, "black")
                }, 500);
                matched = true; // mark as matched
                scoreText.value = parseInt(scoreText.value) + 1;
                return true;
            }
        }
    }
    console.log("note missed or out of sequence");
    detectedText.value = "key missed or out of sequence";
    document.dispatchEvent(new CustomEvent(USER_FAILED_EVENT));
    return false;
}


function midiNoteDown(event) {
    let midiNote = event.detail.midiNote;
    const pressure = ((event.detail.pressure == null) ? KEYBOARD_GAIN : event.detail.pressure);
    let matched = false;
    event.pressure = pressure;
    const hitTime = event.detail.time;

    //evaluateUserInput(midiNote, hitTime);
    playMidiNote(event,midiNote);
    return matched;
}

function changeTextColor(input, newColor) {
    input.style.borderColor = newColor;
}

function keyNoteUp(event, keyIndex) {
    playMidiNoteOff(currentNote);
}

function isSameNote(midiNote1, midiNote2) {
    return midiNote1 % NUM_NOTES === midiNote2 % NUM_NOTES;
}




function playMidiNote(event,adjustedMidiNote) {
    audioCtx.resume();
    recordUserHit(adjustedMidiNote);
    //console.log(event);
    //playExtMidiNote(adjustedMidiNote, event.pressure);
    let pressure = event.pressure;
    if (pressure === 1 && event.type !== USER_NOTE_ON_HIT_EVENT) {
        pressure = 0.5;
    }
    if (adjustedMidiNote === ACOUSTIC_BASS_DRUM_MIDI) {
        //make bass louder for mobile speakers
        pressure = 1;
    }
    if (userVolume > 0) {
        playOscillatorNote(adjustedMidiNote, pressure * userVolume);
    }
}

function playMidiNoteOff(adjustedMidiNote) {
    playExtMidiNoteOff(adjustedMidiNote);
}


////////////////////// built-in midi OUTPUT //////////////////////

// create web audio api context
const audioCtx = new (window.AudioContext || window.webkitAudioContext);


function initOscillators() {

    MIDI.loadPlugin({
        soundfontUrl: "./soundfont/",
        instrument: "drum",
        onprogress: (state, progress) => console.log(state, progress),
        onsuccess: () => {
            console.log("MIDI.js loaded");
            //MIDI.programChange(0, 24);
        },
        onerror: (e) => {
            window.alert("browser not supported. Use Chrome:" + e.message);
        }
    });

}

/**
 * Convert mouse event force (0-1) to MIDI velocity (0-127).
 * @param {number} force - The force value from a mouse event (0 to 1).
 * @returns {number} - The corresponding MIDI velocity (0 to 127).
 */
function forceToMidiVelocity(force) {
    // Clamp the force value to the range 0-1
    const clampedForce = Math.min(Math.max(force, 0), 1);
    // Scale the clamped force to the MIDI velocity range (0-127)
    const midiVelocity = Math.round(clampedForce * 127);
    //console.log(force + ":" + midiVelocity)
    return midiVelocity;
}

function playOscillatorNote(adjustedMidiNote, force) {
    const velocity = forceToMidiVelocity(force);
    MIDI.noteOn(0, adjustedMidiNote + 50, velocity, 0);
}

function playOscillatorNoteOff(adjustedMidiNote) {
    MIDI.noteOff(9, adjustedMidiNote, 0);
}

/////////////////////////////Ext MIDI OUTPUT///////////1///////////
const NOTE_ON = 0x90;
const NOTE_OFF = 0x80;
var extMidiOutput;
var midiOut;
var midiVelocity = 127;
var midiChannel = 0;

function initMidi() {
    if (navigator.requestMIDIAccess) {
        navigator.requestMIDIAccess({sysex: true}).then(onMIDISuccess, onMIDIFailure);
    } else {
        console.log("no midi support");
    }
}

function changeMidiChannel(channel) {
    midiChannel = channel;
}

function onMIDISuccess(midiAccess) {
    console.log(midiAccess);
    extMidiOutput = midiAccess.outputs;
    const midiOutputSelect = document.getElementById('midiOutputSelect');
    for (let output of extMidiOutput.values()) {
        const opt = document.createElement('option');
        opt.value = output.id;
        opt.innerHTML = output.name;
        midiOutputSelect.appendChild(opt);
        midiOut = output;
    }
}

function changeMidiOutput() {
    const midiOutputSelect = document.getElementById('midiOutputSelect');
    for (let output of extMidiOutput.values()) {
        if (output.id === midiOutputSelect.value) {
            midiOut = output;
            break;
        }
    }
}

function playExtMidiNote(midiNote, force) {
    midiOut.send([NOTE_ON | midiChannel, midiNote, midiVelocity * force]);
}

function playExtMidiNoteOff(midiNote) {
    midiOut.send([NOTE_OFF | midiChannel, midiNote, midiVelocity]);
}

function onMIDIFailure() {
    console.log('Could not access your MIDI devices.');
}



//////////////////////  midi INPUT //////////////////////

function handleMIDIMessage(event) {
    const [status, key, velocity] = event.data;
    const messageType = status & 0xF0;
    const lastMidiText = document.getElementById('lastMidiText');
    if (lastMidiText) {
        lastMidiText.value = `0x${status.toString(16)} n${key} v${velocity}`;
    }
    if (messageType === 0x90 && velocity > 0) {
        document.dispatchEvent(new CustomEvent(USER_NOTE_ON_HIT_EVENT, {
            detail: {
                midiNote: key === 0 ? ACOUSTIC_BASS_DRUM_MIDI : key,
                pressure: velocity / 127,
            }
        }));
    }
}

// USB/system MIDI inputs: every input port is attached automatically,
// including devices plugged in after the page has loaded.
function attachMidiInputs(midiAccess) {
    for (const input of midiAccess.inputs.values()) {
        input.onmidimessage = handleMIDIMessage;
    }
}

function initUsbMidiInput() {
    if (!navigator.requestMIDIAccess) return;
    navigator.requestMIDIAccess().then((midiAccess) => {
        attachMidiInputs(midiAccess);
        midiAccess.onstatechange = () => attachMidiInputs(midiAccess);
    }, () => console.log('Could not access your MIDI devices.'));
}

const BLE_MIDI_SERVICE = "03b80e5a-ede8-4b33-a751-6ce34ec4c700";
const BLE_MIDI_CHARACTERISTIC = "7772e5db-3868-4112-a1a9-f2669d106bf3";
let bluetoothMidiDevice;
let bluetoothMidiCharacteristic;
let bluetoothMidiInSysEx = false;

function setBluetoothMidiButtonConnected(connected) {
    const button = document.getElementById('connectBluetoothMidiButton');
    const label = connected ? 'Disconnect Bluetooth MIDI' : 'Connect Bluetooth MIDI';
    button.setAttribute('aria-pressed', String(connected));
    button.setAttribute('aria-label', label);
    button.title = label;
}

function setBluetoothMidiStatus(message) {
    document.getElementById('bluetoothMidiStatus').textContent = message;
}

function bluetoothMidiDisconnected() {
    if (bluetoothMidiCharacteristic) {
        bluetoothMidiCharacteristic.removeEventListener('characteristicvaluechanged', handleBluetoothMidiPacket);
        bluetoothMidiCharacteristic = null;
    }
    if (bluetoothMidiDevice) {
        bluetoothMidiDevice.removeEventListener('gattserverdisconnected', bluetoothMidiDisconnected);
        bluetoothMidiDevice = null;
    }
    bluetoothMidiInSysEx = false;
    setBluetoothMidiButtonConnected(false);
    setBluetoothMidiStatus('Bluetooth MIDI disconnected. Tap the Bluetooth icon to reconnect.');
}

async function connectBluetoothMIDI() {
    if (!navigator.bluetooth) {
        setBluetoothMidiStatus(window.isSecureContext
            ? 'Web Bluetooth is unavailable. Try Chrome on Android.'
            : 'Bluetooth MIDI requires HTTPS or localhost.');
        return;
    }

    if (bluetoothMidiDevice && bluetoothMidiDevice.gatt.connected) {
        bluetoothMidiDevice.gatt.disconnect();
        bluetoothMidiDisconnected();
        return;
    }

    const button = document.getElementById('connectBluetoothMidiButton');
    button.disabled = true;
    audioCtx.resume().catch(error => console.error("Could not resume audio:", error));
    try {
        setBluetoothMidiStatus('Choose a Bluetooth MIDI device.');
        const device = await navigator.bluetooth.requestDevice({
            filters: [{ services: [BLE_MIDI_SERVICE] }]
        });
        bluetoothMidiDevice = device;
        device.addEventListener('gattserverdisconnected', bluetoothMidiDisconnected);
        setBluetoothMidiStatus('Connecting to Bluetooth MIDI...');
        const server = await device.gatt.connect();
        const service = await server.getPrimaryService(BLE_MIDI_SERVICE);
        const characteristic = await service.getCharacteristic(BLE_MIDI_CHARACTERISTIC);
        bluetoothMidiCharacteristic = characteristic;
        characteristic.addEventListener('characteristicvaluechanged', handleBluetoothMidiPacket);
        await characteristic.startNotifications();
        if (!device.gatt.connected || bluetoothMidiDevice !== device) {
            throw new Error('Device disconnected during setup');
        }
        setBluetoothMidiButtonConnected(true);
        setBluetoothMidiStatus(`Bluetooth MIDI connected: ${device.name || 'MIDI device'}`);
    } catch (error) {
        console.error('Could not connect Bluetooth MIDI:', error);
        if (bluetoothMidiDevice && bluetoothMidiDevice.gatt.connected) {
            bluetoothMidiDevice.gatt.disconnect();
        }
        bluetoothMidiDisconnected();
        setBluetoothMidiStatus(error.name === 'NotFoundError'
            ? 'No Bluetooth MIDI device selected. Make sure it is on and advertising, then try again.'
            : 'Bluetooth MIDI connection failed. Check Bluetooth permissions and device, then try again.');
    } finally {
        button.disabled = false;
    }
}

function handleBluetoothMidiPacket(event) {
    const value = event.target.value;
    if (value.byteLength < 2 || (value.getUint8(0) & 0xC0) !== 0x80) return;

    let index = 1;
    let runningStatus = 0;
    let needsTimestamp = !bluetoothMidiInSysEx;
    while (index < value.byteLength) {
        let byte = value.getUint8(index);
        if (needsTimestamp || (byte & 0x80)) {
            if (!(byte & 0x80) || ++index >= value.byteLength) return;
            byte = value.getUint8(index);
        }
        needsTimestamp = false;

        if (bluetoothMidiInSysEx) {
            if (byte === 0xF7) bluetoothMidiInSysEx = false;
            else if (byte & 0x80 && byte < 0xF8) return;
            index++;
            continue;
        }

        let status = runningStatus;
        if (byte & 0x80) {
            status = byte;
            index++;
            if (status < 0xF0) runningStatus = status;
            if (status === 0xF0) {
                bluetoothMidiInSysEx = true;
                continue;
            }
        }
        if (!status) return;

        let dataLength;
        if (status < 0xF0) {
            dataLength = (status & 0xE0) === 0xC0 ? 1 : 2;
        } else {
            dataLength = status === 0xF2 ? 2 : (status === 0xF1 || status === 0xF3 ? 1 : 0);
            needsTimestamp = true;
        }
        if (index + dataLength > value.byteLength) return;
        const data = [status];
        for (let i = 0; i < dataLength; i++) {
            const dataByte = value.getUint8(index++);
            if (dataByte & 0x80) return;
            data.push(dataByte);
        }
        if (status < 0xF0) handleMIDIMessage({data});
    }
}

function togglePads() {
    const padTable = document.getElementById('padTable');
    const toggleBtn = document.getElementById('togglePadButton');
    if (padTable.style.display === 'none') {
        padTable.style.display = '';
        toggleBtn.className = '';
        document.body.classList.remove('pads-hidden');
    } else {
        padTable.style.display = 'none';
        toggleBtn.className = 'pads-hidden';
        document.body.classList.add('pads-hidden');
    }
}

function changeLevel() {
    selectedLevel = parseInt(document.getElementById('levelSelect').value);
    renderBeat();
}

/* ============================================
   DRUMTICE — Dark-mode playhead color patch
   Add this AFTER drumtice.js or inline in HTML
   ============================================ */

// Override renderNextColumn for dark-theme playhead colors
const _originalRenderNextColumn = renderNextColumn;
renderNextColumn = async function(currentTime) {
    const cells = footRow.getElementsByTagName("td");
    for (let i = 0; i < cells.length; i++) cells[i].style.background = "transparent";
    cells[currentTime].style.background = "rgba(204, 32, 32, 0.25)";
};

// Override renderUserFailed to use dark-mode colors
const _originalRenderUserFailed = renderUserFailed;
renderUserFailed = function(event) {
    mistakesText.value = parseInt(mistakesText.value) + 1;
    changeTextColor(mistakesText, "#ff3333");
    setTimeout(function () {
        changeTextColor(mistakesText, "#2a2a2a");
    }, 500);
};