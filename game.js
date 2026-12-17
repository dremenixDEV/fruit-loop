// ============================================================
// FRUIT LOOP 1.4
// Menu, settings, ranking, beatmap editor, local map library
// and rhythm game. Runs with index.html + style.css in this folder.
// ============================================================

const $ = (id) => document.getElementById(id);

// ------------------------------------------------------------
// SCREEN NAVIGATION
// ------------------------------------------------------------
const screens = {
    home: $('homeScreen'),
    settings: $('settingsScreen'),
    editor: $('editorScreen'),
    ranking: $('rankingScreen'),
    select: $('selectScreen'),
    game: $('gameScreen')
};

let currentScreen = 'home';

function showScreen(name) {
    if (!screens[name]) return;
    currentScreen = name;
    for (const [key, element] of Object.entries(screens)) {
        element.hidden = key !== name;
    }
}

$('homePlayBtn').addEventListener('click', async () => {
    showScreen('select');
    await loadSavedBeatmaps();
});

$('homeSettingsBtn').addEventListener('click', () => showScreen('settings'));
$('homeEditorBtn').addEventListener('click', () => showScreen('editor'));
$('homeRankingBtn').addEventListener('click', () => {
    showScreen('ranking');
    renderRanking();
});
$('settingsBackBtn').addEventListener('click', () => showScreen('home'));
$('editorBackBtn').addEventListener('click', () => showScreen('home'));
$('rankingBackBtn').addEventListener('click', () => showScreen('home'));
$('selectBackBtn').addEventListener('click', () => showScreen('home'));

// ------------------------------------------------------------
// SETTINGS
// ------------------------------------------------------------
const dashPowerSelect = $('dashPowerSelect');
const blockSpeedSelect = $('blockSpeedSelect');
const countdownSelect = $('countdownSelect');
const trailToggle = $('trailToggle');

let dashMultiplier = 3.8;
let blockSpeed = 165;
let countdownDuration = 3;
let showDashTrail = true;

function applySettings() {
    dashMultiplier = Number(dashPowerSelect.value);
    blockSpeed = Number(blockSpeedSelect.value);
    countdownDuration = Number(countdownSelect.value);
    showDashTrail = trailToggle.checked;

    if (!showDashTrail && typeof dashTrail !== 'undefined') {
        dashTrail = [];
    }
}

[dashPowerSelect, blockSpeedSelect, countdownSelect, trailToggle].forEach(control => {
    control.addEventListener('change', applySettings);
});

$('settingsResetBtn').addEventListener('click', () => {
    dashPowerSelect.value = '3.8';
    blockSpeedSelect.value = '165';
    countdownSelect.value = '3';
    trailToggle.checked = true;
    applySettings();
});

// ------------------------------------------------------------
// INDEXEDDB: SAVE / LOAD / DELETE LOCAL BEATMAPS
// ------------------------------------------------------------
const DB_NAME = 'fruitLoopBeatmaps';
const DB_VERSION = 1;
const STORE_NAME = 'beatmaps';
let dbPromise = null;

function openBeatmapDB() {
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve, reject) => {
        if (!('indexedDB' in window)) {
            reject(new Error('IndexedDB is not available in this browser.'));
            return;
        }

        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = () => {
            const db = request.result;

            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            }
        };

        request.onsuccess = () => resolve(request.result);

        request.onerror = () => {
            reject(request.error || new Error('Could not open local storage.'));
        };

        request.onblocked = () => {
            reject(new Error('Database is blocked by another tab. Close other game tabs and try again.'));
        };
    });

    dbPromise.catch(() => {
        dbPromise = null;
    });

    return dbPromise;
}

async function saveBeatmapRecord(record) {
    const db = await openBeatmapDB();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, 'readwrite');

        transaction.objectStore(STORE_NAME).put(record);

        transaction.oncomplete = () => resolve();

        transaction.onerror = () => {
            reject(transaction.error || new Error('Could not save map.'));
        };

        transaction.onabort = () => {
            reject(transaction.error || new Error('Saving was cancelled.'));
        };
    });
}

async function getAllBeatmaps() {
    const db = await openBeatmapDB();

    return new Promise((resolve, reject) => {
        const request = db
            .transaction(STORE_NAME, 'readonly')
            .objectStore(STORE_NAME)
            .getAll();

        request.onsuccess = () => resolve(request.result || []);

        request.onerror = () => {
            reject(request.error || new Error('Could not load maps.'));
        };
    });
}

async function deleteBeatmapRecord(id) {
    const db = await openBeatmapDB();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, 'readwrite');

        transaction.objectStore(STORE_NAME).delete(id);

        transaction.oncomplete = () => resolve();

        transaction.onerror = () => {
            reject(transaction.error || new Error('Could not delete map.'));
        };

        transaction.onabort = () => {
            reject(transaction.error || new Error('Deletion was cancelled.'));
        };
    });
}

// ------------------------------------------------------------
// HELPERS
// ------------------------------------------------------------
function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) {
        seconds = 0;
    }

    const minutes = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const hundredths = Math.floor((seconds % 1) * 100);

    return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

function getAngleName(angle) {
    const names = [
        'RIGHT',
        'LOWER RIGHT',
        'BOTTOM',
        'LOWER LEFT',
        'LEFT',
        'UPPER LEFT',
        'TOP',
        'UPPER RIGHT'
    ];

    const normalized = (angle + Math.PI * 2) % (Math.PI * 2);
    const index = Math.round((normalized / (Math.PI * 2)) * 8) % 8;

    return names[index];
}

// ------------------------------------------------------------
// ADVANCED BEATMAP EDITOR
// ------------------------------------------------------------
const musicFileInput = $('musicFileInput');
const editorAudio = $('editorAudio');
const editorCanvas = $('editorCanvas');
const editorCtx = editorCanvas.getContext('2d');
const timelineCanvas = $('timelineCanvas');
const timelineCtx = timelineCanvas.getContext('2d');
const fileNameLabel = $('fileNameLabel');
const audioDurationLabel = $('audioDurationLabel');
const editorStatus = $('editorStatus');
const noteColorSelect = $('noteColorSelect');
const addNoteBtn = $('addNoteBtn');
const saveBeatmapBtn = $('saveBeatmapBtn');
const selectedAngleLabel = $('selectedAngleLabel');
const timelineTimeLabel = $('timelineTimeLabel');
const timelineZoom = $('timelineZoom');
const timelineZoomLabel = $('timelineZoomLabel');
const timelineScroll = $('timelineScroll');
const timelineWindowLabel = $('timelineWindowLabel');
const editorNotesList = $('editorNotesList');
const mapNameInput = $('mapNameInput');
const bpmInput = $('bpmInput');
const offsetInput = $('offsetInput');
const snapSelect = $('snapSelect');
const beatIntervalLabel = $('beatIntervalLabel');
const editorPlayBtn = $('editorPlayBtn');
const editorStopBtn = $('editorStopBtn');
const undoNoteBtn = $('undoNoteBtn');
const redoNoteBtn = $('redoNoteBtn');

const EDITOR_CENTER_X = editorCanvas.width / 2;
const EDITOR_CENTER_Y = editorCanvas.height / 2;
const EDITOR_RING_RADIUS = 125;

let editorAudioBlob = null;
let editorObjectUrl = null;
let editorNotes = [];
let selectedNoteAngle = -Math.PI / 2;
let selectedNote = null;
let editorAudioDuration = 0;
let editorEditingId = null;
let waveformPeaks = [];
let timelineStart = 0;
let timelineVisibleSeconds = 30;
let draggingNote = null;
let dragStartX = 0;
let undoStack = [];
let redoStack = [];
let bpmTapTimes = [];
let waveformAudioContext = null;

function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

function getBpm() {
    const value = Number(bpmInput.value);
    return Number.isFinite(value) ? clamp(value, 30, 300) : 120;
}

function getOffsetSeconds() {
    const value = Number(offsetInput.value);

    return (Number.isFinite(value) ? clamp(value, -5000, 5000) : 0) / 1000;
}

function getBeatLength() {
    return 60 / getBpm();
}

function getSnapInterval() {
    const beat = getBeatLength();

    switch (snapSelect.value) {
        case '1/4': return beat;
        case '1/8': return beat / 2;
        case '1/16': return beat / 4;
        case '1/3': return beat / 3;
        default: return 0;
    }
}

function snapTime(time) {
    const interval = getSnapInterval();

    const snapped = interval > 0
        ? getOffsetSeconds() + Math.round((time - getOffsetSeconds()) / interval) * interval
        : time;

    return Number(clamp(snapped, 0, Math.max(0, editorAudioDuration)).toFixed(4));
}

function updateSyncReadout() {
    const beat = getBeatLength();
    const grid = getSnapInterval();

    beatIntervalLabel.textContent =
        `Beat: ${beat.toFixed(3)}s · Grid: ${grid ? grid.toFixed(3) + 's' : 'OFF'} · Offset: ${offsetInput.value || 0}ms`;

    drawTimeline();
}

function pushUndoState() {
    undoStack.push(JSON.stringify(editorNotes));

    if (undoStack.length > 80) {
        undoStack.shift();
    }

    redoStack = [];
    updateHistoryButtons();
}

function updateHistoryButtons() {
    undoNoteBtn.disabled = undoStack.length === 0;
    redoNoteBtn.disabled = redoStack.length === 0;
}

function undoEditorChange() {
    if (!undoStack.length) return;

    redoStack.push(JSON.stringify(editorNotes));
    editorNotes = JSON.parse(undoStack.pop());

    selectedNote = null;

    updateHistoryButtons();
    renderEditorNotes();
}

function redoEditorChange() {
    if (!redoStack.length) return;

    undoStack.push(JSON.stringify(editorNotes));
    editorNotes = JSON.parse(redoStack.pop());

    selectedNote = null;

    updateHistoryButtons();
    renderEditorNotes();
}

undoNoteBtn.addEventListener('click', undoEditorChange);
redoNoteBtn.addEventListener('click', redoEditorChange);

// ------------------------------------------------------------
// EDITOR PREVIEW
// ------------------------------------------------------------
function drawEditorPreview() {
    editorCtx.clearRect(0, 0, editorCanvas.width, editorCanvas.height);

    editorCtx.fillStyle = '#0c1422';
    editorCtx.fillRect(0, 0, editorCanvas.width, editorCanvas.height);

    editorCtx.beginPath();
    editorCtx.arc(
        EDITOR_CENTER_X,
        EDITOR_CENTER_Y,
        EDITOR_RING_RADIUS,
        0,
        Math.PI * 2
    );

    editorCtx.strokeStyle = '#29445f';
    editorCtx.lineWidth = 3;
    editorCtx.stroke();

    editorCtx.beginPath();
    editorCtx.arc(EDITOR_CENTER_X, EDITOR_CENTER_Y, 5, 0, Math.PI * 2);
    editorCtx.fillStyle = '#56eaff';
    editorCtx.fill();

    for (const note of editorNotes) {
        const x = EDITOR_CENTER_X + Math.cos(note.angle) * EDITOR_RING_RADIUS;
        const y = EDITOR_CENTER_Y + Math.sin(note.angle) * EDITOR_RING_RADIUS;

        editorCtx.save();
        editorCtx.translate(x, y);
        editorCtx.rotate(note.angle);

        editorCtx.fillStyle = note.color;
        editorCtx.globalAlpha = note === selectedNote ? 1 : 0.55;
        editorCtx.shadowColor = note.color;
        editorCtx.shadowBlur = note === selectedNote ? 18 : 7;

        editorCtx.fillRect(-8, -8, 16, 16);
        editorCtx.restore();
    }

    const sx = EDITOR_CENTER_X + Math.cos(selectedNoteAngle) * EDITOR_RING_RADIUS;
    const sy = EDITOR_CENTER_Y + Math.sin(selectedNoteAngle) * EDITOR_RING_RADIUS;

    editorCtx.beginPath();
    editorCtx.arc(sx, sy, 15, 0, Math.PI * 2);
    editorCtx.strokeStyle = '#ffffff';
    editorCtx.lineWidth = 2;
    editorCtx.stroke();

    editorCtx.fillStyle = '#d8e8f6';
    editorCtx.font = '12px Arial';
    editorCtx.textAlign = 'center';
    editorCtx.fillText(
        'CLICK THE RING TO CHOOSE DIRECTION',
        EDITOR_CENTER_X,
        25
    );
}

// ------------------------------------------------------------
// TIMELINE
// ------------------------------------------------------------
function getTimelineWindow() {
    const zoom = Number(timelineZoom.value) || 1;

    return Math.min(
        Math.max(3, editorAudioDuration || 30),
        30 / zoom
    );
}

function updateTimelineViewport(keepCenter = false) {
    const oldCenter = timelineStart + timelineVisibleSeconds / 2;

    timelineVisibleSeconds = getTimelineWindow();

    const maxStart = Math.max(
        0,
        editorAudioDuration - timelineVisibleSeconds
    );

    const desiredStart = keepCenter
        ? oldCenter - timelineVisibleSeconds / 2
        : timelineStart;

    timelineStart = clamp(desiredStart, 0, maxStart);

    timelineScroll.max = String(maxStart);
    timelineScroll.value = String(timelineStart);
    timelineScroll.disabled = maxStart <= 0;

    timelineZoomLabel.textContent =
        `${Number(timelineZoom.value).toFixed(1)}×`;

    timelineWindowLabel.textContent =
        `${timelineVisibleSeconds.toFixed(1)}s view`;

    drawTimeline();
}

function timelineXForTime(time) {
    return ((time - timelineStart) / timelineVisibleSeconds) * timelineCanvas.width;
}

function timeForTimelineX(x) {
    return clamp(
        timelineStart + (x / timelineCanvas.width) * timelineVisibleSeconds,
        0,
        editorAudioDuration
    );
}

function drawTimeline() {
    if (!timelineCtx) return;

    const width = timelineCanvas.width;
    const height = timelineCanvas.height;
    const mid = 72;

    timelineCtx.clearRect(0, 0, width, height);
    timelineCtx.fillStyle = '#091321';
    timelineCtx.fillRect(0, 0, width, height);

    // Waveform peaks
    if (waveformPeaks.length && editorAudioDuration > 0) {
        timelineCtx.fillStyle = '#286b8a';

        for (let x = 0; x < width; x += 1) {
            const time =
                timelineStart + (x / width) * timelineVisibleSeconds;

            if (time < 0 || time > editorAudioDuration) continue;

            const index = Math.min(
                waveformPeaks.length - 1,
                Math.floor((time / editorAudioDuration) * waveformPeaks.length)
            );

            const amp = waveformPeaks[index] || 0;
            const bar = Math.max(1, amp * 54);

            timelineCtx.globalAlpha = 0.35 + amp * 0.55;
            timelineCtx.fillRect(x, mid - bar, 1, bar * 2);
        }

        timelineCtx.globalAlpha = 1;
    }

    // Time ruler
    const firstSecond = Math.ceil(timelineStart);
    const lastSecond = Math.floor(timelineStart + timelineVisibleSeconds);

    timelineCtx.font = '10px Arial';
    timelineCtx.textAlign = 'left';

    for (let second = firstSecond; second <= lastSecond; second++) {
        const x = timelineXForTime(second);

        timelineCtx.strokeStyle = '#283b52';
        timelineCtx.lineWidth = 1;

        timelineCtx.beginPath();
        timelineCtx.moveTo(x, 18);
        timelineCtx.lineTo(x, height - 12);
        timelineCtx.stroke();

        timelineCtx.fillStyle = '#8da0b7';
        timelineCtx.fillText(formatTime(second).slice(0, 5), x + 4, 14);
    }

    // Beat grid
    if (editorAudioDuration > 0) {
        const beat = getBeatLength();
        const offset = getOffsetSeconds();

        const startBeat = Math.ceil((timelineStart - offset) / beat);
        const endBeat = Math.floor(
            (timelineStart + timelineVisibleSeconds - offset) / beat
        );

        timelineCtx.font = '9px Arial';

        for (let beatIndex = startBeat; beatIndex <= endBeat; beatIndex++) {
            const time = offset + beatIndex * beat;

            if (time < 0 || time > editorAudioDuration) continue;

            const x = timelineXForTime(time);
            const isMeasure = ((beatIndex % 4) + 4) % 4 === 0;

            timelineCtx.strokeStyle = isMeasure ? '#47718d' : '#253b50';
            timelineCtx.lineWidth = isMeasure ? 1.6 : 1;

            timelineCtx.beginPath();
            timelineCtx.moveTo(x, 21);
            timelineCtx.lineTo(x, height - 12);
            timelineCtx.stroke();

            if (isMeasure) {
                timelineCtx.fillStyle = '#64cce2';
                timelineCtx.fillText(
                    String(Math.floor(beatIndex / 4) + 1),
                    x + 3,
                    30
                );
            }
        }

        // Subdivision grid
        const snap = getSnapInterval();

        if (snap > 0 && snap < beat / 1.5) {
            const first = Math.ceil((timelineStart - offset) / snap);
            const last = Math.floor(
                (timelineStart + timelineVisibleSeconds - offset) / snap
            );

            if (last - first < 1200) {
                timelineCtx.strokeStyle = '#1c2d40';
                timelineCtx.lineWidth = 1;

                for (let i = first; i <= last; i++) {
                    if (i % Math.round(beat / snap) === 0) continue;

                    const t = offset + i * snap;

                    if (t < 0 || t > editorAudioDuration) continue;

                    const x = timelineXForTime(t);

                    timelineCtx.beginPath();
                    timelineCtx.moveTo(x, 44);
                    timelineCtx.lineTo(x, height - 12);
                    timelineCtx.stroke();
                }
            }
        }
    }

    // Cube lane
    timelineCtx.fillStyle = '#0e1c2d';
    timelineCtx.fillRect(0, 124, width, 88);

    timelineCtx.strokeStyle = '#29435d';
    timelineCtx.beginPath();
    timelineCtx.moveTo(0, 124);
    timelineCtx.lineTo(width, 124);
    timelineCtx.stroke();

    timelineCtx.fillStyle = '#627992';
    timelineCtx.font = '9px Arial';
    timelineCtx.fillText(
        'CUBES · CLICK EMPTY SPACE TO ADD · DRAG TO MOVE',
        10,
        139
    );

    // Cubes
    for (const note of editorNotes) {
        const x = timelineXForTime(note.time);

        if (x < -10 || x > width + 10) continue;

        const isSelected = note === selectedNote;

        timelineCtx.save();
        timelineCtx.shadowColor = note.color;
        timelineCtx.shadowBlur = isSelected ? 16 : 7;
        timelineCtx.fillStyle = note.color;

        timelineCtx.fillRect(
            x - (isSelected ? 7 : 5),
            160 - (isSelected ? 7 : 5),
            isSelected ? 14 : 10,
            isSelected ? 14 : 10
        );

        timelineCtx.restore();

        if (isSelected) {
            timelineCtx.strokeStyle = '#ffffff';
            timelineCtx.lineWidth = 1.5;
            timelineCtx.strokeRect(x - 10, 150, 20, 20);
        }
    }

    // Playback head
    const playX = timelineXForTime(editorAudio.currentTime || 0);

    if (playX >= 0 && playX <= width) {
        timelineCtx.strokeStyle = '#ffffff';
        timelineCtx.lineWidth = 2;

        timelineCtx.beginPath();
        timelineCtx.moveTo(playX, 18);
        timelineCtx.lineTo(playX, height);
        timelineCtx.stroke();

        timelineCtx.fillStyle = '#ffffff';

        timelineCtx.beginPath();
        timelineCtx.moveTo(playX - 5, 20);
        timelineCtx.lineTo(playX + 5, 20);
        timelineCtx.lineTo(playX, 28);
        timelineCtx.closePath();
        timelineCtx.fill();
    }

    timelineCtx.fillStyle = '#06101b';
    timelineCtx.fillRect(0, 0, 1, height);
}

// ------------------------------------------------------------
// TIMELINE PLAYBACK AND WAVEFORM
// ------------------------------------------------------------
function updateEditorTimeline() {
    if (!editorAudioBlob) return;

    const current = editorAudio.currentTime || 0;

    timelineTimeLabel.textContent =
        `${formatTime(current)} / ${formatTime(editorAudioDuration)}`;

    if (
        !editorAudio.paused &&
        (current < timelineStart || current > timelineStart + timelineVisibleSeconds)
    ) {
        timelineStart = clamp(
            current - timelineVisibleSeconds * 0.2,
            0,
            Math.max(0, editorAudioDuration - timelineVisibleSeconds)
        );

        timelineScroll.value = String(timelineStart);
    }

    drawTimeline();
}

async function buildWaveform(blob) {
    waveformPeaks = [];

    try {
        const AudioContextClass =
            window.AudioContext || window.webkitAudioContext;

        if (!AudioContextClass) {
            throw new Error('Web Audio API indisponível neste navegador.');
        }

        if (!waveformAudioContext) {
            waveformAudioContext = new AudioContextClass();
        }

        if (waveformAudioContext.state === 'suspended') {
            await waveformAudioContext.resume();
        }

        const data = await blob.arrayBuffer();

        const audioBuffer = await waveformAudioContext.decodeAudioData(
            data.slice(0)
        );

        const channelCount = audioBuffer.numberOfChannels;
        const source = [];

        for (let c = 0; c < channelCount; c++) {
            source.push(audioBuffer.getChannelData(c));
        }

        const count = 1800;

        const samplesPerBucket = Math.max(
            1,
            Math.floor(audioBuffer.length / count)
        );

        waveformPeaks = new Array(count).fill(0);

        for (let i = 0; i < count; i++) {
            const start = i * samplesPerBucket;
            const end = Math.min(
                audioBuffer.length,
                start + samplesPerBucket
            );

            let peak = 0;

            for (const channel of source) {
                for (let j = start; j < end; j += 4) {
                    peak = Math.max(peak, Math.abs(channel[j] || 0));
                }
            }

            waveformPeaks[i] = peak;
        }

        drawTimeline();
    } catch (error) {
        console.warn('Waveform preview unavailable:', error);
        waveformPeaks = [];
        drawTimeline();
    }
}

// ------------------------------------------------------------
// NOTE LIST
// ------------------------------------------------------------
function renderEditorNotes() {
    editorNotesList.innerHTML = '';

    if (!editorNotes.length) {
        editorNotesList.innerHTML =
            '<p class="empty-notes">Nenhum cubo adicionado. Clique na faixa inferior da timeline.</p>';
    } else {
        editorNotes.forEach((note, index) => {
            const row = document.createElement('div');

            row.className =
                `note-item${note === selectedNote ? ' selected' : ''}`;

            const time = document.createElement('strong');
            time.textContent = formatTime(note.time);

            const direction = document.createElement('span');
            direction.className = 'note-direction';
            direction.textContent = getAngleName(note.angle);

            const colorDot = document.createElement('span');
            colorDot.className = 'note-color-dot';
            colorDot.style.background = note.color;

            const go = document.createElement('button');
            go.type = 'button';
            go.className = 'note-go';
            go.textContent = 'GO';

            go.addEventListener('click', () => {
                selectedNote = note;
                seekEditorTo(note.time);
                renderEditorNotes();
            });

            const remove = document.createElement('button');
            remove.type = 'button';
            remove.textContent = 'REMOVE';

            remove.addEventListener('click', () => {
                removeEditorNote(note);
            });

            row.addEventListener('click', event => {
                if (event.target === go || event.target === remove) return;

                selectedNote = note;
                seekEditorTo(note.time);
                renderEditorNotes();
            });

            row.append(time, direction, colorDot, go, remove);
            editorNotesList.appendChild(row);
        });
    }

    addNoteBtn.disabled = !editorAudioBlob || !editorAudioDuration;

    saveBeatmapBtn.disabled =
        !editorAudioBlob || !editorAudioDuration || !editorNotes.length;

    updateHistoryButtons();
    drawEditorPreview();
    drawTimeline();
}

function removeEditorNote(note) {
    const index = editorNotes.indexOf(note);

    if (index < 0) return;

    pushUndoState();
    editorNotes.splice(index, 1);

    if (selectedNote === note) {
        selectedNote = null;
    }

    renderEditorNotes();
}

function addNoteAtTime(rawTime) {
    if (!editorAudioBlob || !editorAudioDuration) return;

    const time = snapTime(rawTime);

    pushUndoState();

    const note = {
        time,
        angle: Number(selectedNoteAngle.toFixed(4)),
        color: noteColorSelect.value
    };

    editorNotes.push(note);
    editorNotes.sort((a, b) => a.time - b.time);

    selectedNote = note;

    renderEditorNotes();

    editorStatus.textContent =
        `Cubo criado em ${formatTime(time)} · ${getAngleName(note.angle)}.`;
}

function seekEditorTo(time) {
    if (!editorAudioBlob) return;

    editorAudio.currentTime = clamp(
        time,
        0,
        editorAudioDuration || time
    );

    timelineTimeLabel.textContent =
        `${formatTime(editorAudio.currentTime)} / ${formatTime(editorAudioDuration)}`;

    if (
        editorAudio.currentTime < timelineStart ||
        editorAudio.currentTime > timelineStart + timelineVisibleSeconds
    ) {
        timelineStart = clamp(
            editorAudio.currentTime - timelineVisibleSeconds / 2,
            0,
            Math.max(0, editorAudioDuration - timelineVisibleSeconds)
        );

        timelineScroll.value = String(timelineStart);
    }

    drawTimeline();
}

function updateEditorPlaybackButtons() {
    editorPlayBtn.textContent =
        editorAudio.paused ? '▶ PLAY' : 'Ⅱ PAUSE';
}

// ------------------------------------------------------------
// EDITOR EVENTS
// ------------------------------------------------------------
editorCanvas.addEventListener('click', event => {
    const rect = editorCanvas.getBoundingClientRect();

    const x =
        (event.clientX - rect.left) *
        (editorCanvas.width / rect.width) -
        EDITOR_CENTER_X;

    const y =
        (event.clientY - rect.top) *
        (editorCanvas.height / rect.height) -
        EDITOR_CENTER_Y;

    if (Math.hypot(x, y) < 65) {
        editorStatus.textContent =
            'Clique mais perto do anel para escolher uma direção.';
        return;
    }

    selectedNoteAngle = Math.atan2(y, x);

    selectedAngleLabel.textContent =
        getAngleName(selectedNoteAngle);

    drawEditorPreview();
});

musicFileInput.addEventListener('change', async () => {
    const file = musicFileInput.files && musicFileInput.files[0];

    if (!file) return;

    if (!file.type.startsWith('audio/')) {
        editorStatus.textContent = 'Selecione um arquivo de áudio válido.';
        musicFileInput.value = '';
        return;
    }

    if (editorObjectUrl) {
        URL.revokeObjectURL(editorObjectUrl);
    }

    editorAudio.pause();

    editorAudioBlob = file;
    editorEditingId = null;

    editorObjectUrl = URL.createObjectURL(file);
    editorAudio.src = editorObjectUrl;
    editorAudio.load();

    fileNameLabel.textContent = file.name;

    if (
        !mapNameInput.value.trim() ||
        mapNameInput.value === fileNameLabel.dataset.previousName
    ) {
        mapNameInput.value = file.name.replace(/\.[^/.]+$/, '');
    }

    fileNameLabel.dataset.previousName = file.name;

    editorNotes = [];
    selectedNote = null;

    undoStack = [];
    redoStack = [];
    waveformPeaks = [];

    bpmInput.value = '120';
    offsetInput.value = '0';
    snapSelect.value = '1/8';

    editorAudioDuration = 0;
    timelineStart = 0;

    renderEditorNotes();
    updateTimelineViewport();
    updateSyncReadout();

    editorStatus.textContent =
        'Lendo áudio e analisando waveform...';

    await buildWaveform(file);
});

editorAudio.addEventListener('loadedmetadata', () => {
    editorAudioDuration = Number.isFinite(editorAudio.duration)
        ? editorAudio.duration
        : 0;

    audioDurationLabel.textContent =
        `DURATION: ${formatTime(editorAudioDuration)}`;

    timelineStart = 0;

    updateTimelineViewport();
    updateEditorTimeline();

    addNoteBtn.disabled = editorAudioDuration <= 0;

    saveBeatmapBtn.disabled =
        editorAudioDuration <= 0 || editorNotes.length === 0;

    editorPlayBtn.disabled = editorAudioDuration <= 0;
    editorStopBtn.disabled = editorAudioDuration <= 0;

    editorStatus.textContent =
        'Áudio pronto. Ajuste BPM/offset e use a timeline para mapear.';

    drawTimeline();
});

editorAudio.addEventListener('error', () => {
    editorStatus.textContent =
        'Não foi possível ler o áudio. Tente outro MP3 ou WAV.';
});

editorAudio.addEventListener('timeupdate', updateEditorTimeline);
editorAudio.addEventListener('play', updateEditorPlaybackButtons);
editorAudio.addEventListener('pause', updateEditorPlaybackButtons);
editorAudio.addEventListener('ended', updateEditorPlaybackButtons);

editorPlayBtn.addEventListener('click', async () => {
    if (!editorAudioBlob) return;

    try {
        if (editorAudio.paused) {
            await editorAudio.play();
        } else {
            editorAudio.pause();
        }

        updateEditorPlaybackButtons();
    } catch (error) {
        editorStatus.textContent =
            `Não foi possível reproduzir o áudio: ${error.message}`;
    }
});

editorStopBtn.addEventListener('click', () => {
    editorAudio.pause();
    editorAudio.currentTime = 0;

    seekEditorTo(0);
    updateEditorPlaybackButtons();
});

addNoteBtn.addEventListener('click', () => {
    addNoteAtTime(editorAudio.currentTime || 0);
});

[bpmInput, offsetInput, snapSelect].forEach(control => {
    control.addEventListener('input', updateSyncReadout);
    control.addEventListener('change', updateSyncReadout);
});

timelineZoom.addEventListener('input', () => {
    updateTimelineViewport(true);
});

timelineScroll.addEventListener('input', () => {
    timelineStart = Number(timelineScroll.value) || 0;
    drawTimeline();
});

// ------------------------------------------------------------
// TAP BPM
// ------------------------------------------------------------
$('tapBpmBtn').addEventListener('click', () => {
    const now = performance.now();

    bpmTapTimes.push(now);

    if (bpmTapTimes.length > 7) {
        bpmTapTimes.shift();
    }

    if (bpmTapTimes.length >= 3) {
        const intervals = [];

        for (let i = 1; i < bpmTapTimes.length; i++) {
            intervals.push(
                bpmTapTimes[i] - bpmTapTimes[i - 1]
            );
        }

        intervals.sort((a, b) => a - b);

        const median = intervals[
            Math.floor(intervals.length / 2)
        ];

        const bpm = 60000 / median;

        if (bpm >= 30 && bpm <= 300) {
            bpmInput.value = bpm.toFixed(1);

            updateSyncReadout();

            editorStatus.textContent =
                `BPM estimado pelo TAP: ${bpm.toFixed(1)}.`;
        }
    } else {
        editorStatus.textContent =
            'Continue clicando no ritmo da música para estimar o BPM.';
    }
});

// ------------------------------------------------------------
// TIMELINE POINTER EVENTS
// ------------------------------------------------------------
function timelinePoint(event) {
    const rect = timelineCanvas.getBoundingClientRect();

    return {
        x: clamp(
            (event.clientX - rect.left) *
            timelineCanvas.width / rect.width,
            0,
            timelineCanvas.width
        ),

        y: clamp(
            (event.clientY - rect.top) *
            timelineCanvas.height / rect.height,
            0,
            timelineCanvas.height
        )
    };
}

function findTimelineNote(x) {
    let closest = null;
    let distance = 15;

    for (const note of editorNotes) {
        const dx = Math.abs(
            timelineXForTime(note.time) - x
        );

        if (dx < distance) {
            distance = dx;
            closest = note;
        }
    }

    return closest;
}

timelineCanvas.addEventListener('pointerdown', event => {
    if (!editorAudioBlob || !editorAudioDuration || event.button !== 0) {
        return;
    }

    const point = timelinePoint(event);

    if (point.y >= 140) {
        const note = findTimelineNote(point.x);

        if (note) {
            selectedNote = note;
            draggingNote = note;
            dragStartX = point.x;

            pushUndoState();

            timelineCanvas.classList.add('dragging-note');
            timelineCanvas.setPointerCapture(event.pointerId);

            renderEditorNotes();
            event.preventDefault();
        } else {
            addNoteAtTime(timeForTimelineX(point.x));
        }
    } else {
        seekEditorTo(timeForTimelineX(point.x));
    }
});

timelineCanvas.addEventListener('pointermove', event => {
    if (!draggingNote) return;

    const point = timelinePoint(event);

    draggingNote.time = snapTime(
        timeForTimelineX(point.x)
    );

    editorNotes.sort((a, b) => a.time - b.time);

    drawTimeline();
    drawEditorPreview();
});

function finishNoteDrag() {
    if (!draggingNote) return;

    draggingNote = null;

    timelineCanvas.classList.remove('dragging-note');

    renderEditorNotes();

    editorStatus.textContent =
        'Posição do cubo atualizada.';
}

timelineCanvas.addEventListener('pointerup', finishNoteDrag);
timelineCanvas.addEventListener('pointercancel', finishNoteDrag);

timelineCanvas.addEventListener('contextmenu', event => {
    event.preventDefault();

    if (!editorAudioBlob) return;

    const point = timelinePoint(event);
    const note = findTimelineNote(point.x);

    if (note && point.y >= 140) {
        removeEditorNote(note);
    }
});

function removeSelectedEditorNote() {
    if (selectedNote) {
        removeEditorNote(selectedNote);
    }
}

document.addEventListener('keydown', event => {
    if (currentScreen !== 'editor') return;

    const target = event.target;

    const typing = target && (
        target.tagName === 'INPUT' ||
        target.tagName === 'SELECT' ||
        target.tagName === 'TEXTAREA'
    );

    if (event.code === 'Space' && !typing && editorAudioBlob) {
        event.preventDefault();

        if (editorAudio.paused) {
            editorPlayBtn.click();
        } else {
            editorAudio.pause();
        }
    }

    if (
        (event.key === 'Delete' || event.key === 'Backspace') &&
        !typing &&
        selectedNote
    ) {
        event.preventDefault();
        removeSelectedEditorNote();
    }

    if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === 'z'
    ) {
        event.preventDefault();

        if (event.shiftKey) {
            redoEditorChange();
        } else {
            undoEditorChange();
        }
    }
});

// ------------------------------------------------------------
// OPEN SAVED MAP IN EDITOR
// ------------------------------------------------------------
async function openBeatmapInEditor(map) {
    if (!map || !map.audioBlob) return;

    if (editorObjectUrl) {
        URL.revokeObjectURL(editorObjectUrl);
    }

    editorAudio.pause();

    editorEditingId = map.id;
    editorAudioBlob = map.audioBlob;

    editorObjectUrl = URL.createObjectURL(map.audioBlob);

    editorAudio.src = editorObjectUrl;
    editorAudio.load();

    fileNameLabel.textContent = map.fileName || 'Saved audio';

    mapNameInput.value = map.title || 'Untitled beatmap';

    fileNameLabel.dataset.previousName =
        fileNameLabel.textContent;

    bpmInput.value = String(map.bpm || 120);
    offsetInput.value = String(map.offsetMs || 0);
    snapSelect.value = map.snap || '1/8';

    editorNotes = Array.isArray(map.notes)
        ? map.notes.map(note => ({ ...note }))
        : [];

    selectedNote = null;

    undoStack = [];
    redoStack = [];

    selectedNoteAngle = editorNotes.length
        ? editorNotes[0].angle
        : -Math.PI / 2;

    selectedAngleLabel.textContent =
        getAngleName(selectedNoteAngle);

    waveformPeaks = [];
    timelineStart = 0;

    renderEditorNotes();
    updateSyncReadout();
    updateTimelineViewport();

    showScreen('editor');

    editorStatus.textContent =
        'Mapa carregado para edição. As alterações serão salvas no mesmo mapa.';

    await buildWaveform(map.audioBlob);
}

// ------------------------------------------------------------
// SAVE BEATMAP
// ------------------------------------------------------------
saveBeatmapBtn.addEventListener('click', async () => {
    if (!editorAudioBlob || !editorAudioDuration) {
        editorStatus.textContent =
            'Importe uma música antes de salvar.';
        return;
    }

    if (!editorNotes.length) {
        editorStatus.textContent =
            'Adicione pelo menos um cubo antes de salvar.';
        return;
    }

    const title =
        mapNameInput.value.trim() ||
        editorAudioBlob.name?.replace(/\.[^/.]+$/, '') ||
        'Untitled beatmap';

    const generatedId =
        (window.crypto && typeof window.crypto.randomUUID === 'function')
            ? window.crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

    const record = {
        id: editorEditingId || generatedId,
        title,
        fileName: fileNameLabel.textContent,
        duration: editorAudioDuration,
        audioBlob: editorAudioBlob,
        bpm: getBpm(),
        offsetMs: Number(offsetInput.value) || 0,
        snap: snapSelect.value,
        notes: editorNotes
            .map(note => ({ ...note }))
            .sort((a, b) => a.time - b.time),
        savedAt: Date.now()
    };

    try {
        await saveBeatmapRecord(record);

        editorEditingId = record.id;

        editorStatus.textContent =
            `Salvo: ${title}. O mapa foi atualizado na biblioteca PLAY → SONG SELECT.`;

        await loadSavedBeatmaps();
    } catch (error) {
        console.error(error);

        editorStatus.textContent =
            `Não foi possível salvar o mapa: ${error.message}`;
    }
});

// First paint
drawEditorPreview();
drawTimeline();

// ------------------------------------------------------------
// SONG SELECT + MAP LIBRARY
// ------------------------------------------------------------
const savedMapList = $('savedMapList');
const selectedMapTitle = $('selectedMapTitle');
const selectedMapSubtitle = $('selectedMapSubtitle');
const selectedMapNotes = $('selectedMapNotes');
const selectedMapDuration = $('selectedMapDuration');
const playSelectedBtn = $('playSelectedBtn');
const gameSongName = $('gameSongName');
const trainingBtn = $('trainingBtn');

let savedBeatmaps = [];
let selectedBeatmap = null;
let activeBeatmap = null;
let gameAudioUrl = null;

function clearSelectedMap() {
    selectedBeatmap = null;

    selectedMapTitle.textContent = 'SELECT A MAP';
    selectedMapSubtitle.textContent = 'IMPORT A SONG TO GET STARTED';
    selectedMapNotes.textContent = '--';
    selectedMapDuration.textContent = '--:--';

    playSelectedBtn.disabled = true;
}

function selectSavedMap(map, card) {
    document
        .querySelectorAll('.saved-map-card')
        .forEach(item => item.classList.remove('selected'));

    card.classList.add('selected');

    selectedBeatmap = map;

    selectedMapTitle.textContent = map.title;
    selectedMapSubtitle.textContent = map.fileName;
    selectedMapNotes.textContent = String(map.notes.length);
    selectedMapDuration.textContent =
        formatTime(map.duration).slice(0, 5);

    playSelectedBtn.disabled = false;
}

async function deleteSavedBeatmap(map) {
    const confirmed = window.confirm(
        `Delete "${map.title}"?\n\nThis removes the beatmap, its notes and the audio copy stored in this browser. It does not delete the original file on your computer.`
    );

    if (!confirmed) return;

    try {
        await deleteBeatmapRecord(map.id);

        if (selectedBeatmap && selectedBeatmap.id === map.id) {
            clearSelectedMap();
        }

        await loadSavedBeatmaps();

        editorStatus.textContent = `Map deleted: ${map.title}`;
    } catch (error) {
        console.error(error);
        window.alert(`Could not delete map: ${error.message}`);
    }
}

async function loadSavedBeatmaps() {
    try {
        savedBeatmaps = await getAllBeatmaps();
    } catch (error) {
        console.error(error);

        savedMapList.innerHTML =
            `<p class="empty-maps">Could not read local maps. Open the project with VS Code Live Server.<br>${error.message}</p>`;

        clearSelectedMap();
        return;
    }

    savedMapList.innerHTML = '';

    clearSelectedMap();

    if (!savedBeatmaps.length) {
        savedMapList.innerHTML =
            '<p class="empty-maps">No saved maps yet. Use CREATE MAP to import a song and create notes.</p>';

        return;
    }

    savedBeatmaps.sort((a, b) => b.savedAt - a.savedAt);

    for (const map of savedBeatmaps) {
        const card = document.createElement('div');
        card.className = 'saved-map-card';

        const selectButton = document.createElement('button');
        selectButton.type = 'button';
        selectButton.className = 'saved-map-select';

        const title = document.createElement('strong');
        title.textContent = map.title;

        const details = document.createElement('span');
        details.textContent =
            `${map.notes.length} NOTES · ${formatTime(map.duration).slice(0, 5)}`;

        selectButton.append(title, details);

        selectButton.addEventListener('click', () => {
            selectSavedMap(map, card);
        });

        const editButton = document.createElement('button');
        editButton.type = 'button';
        editButton.className = 'edit-map-button';
        editButton.textContent = 'EDIT';
        editButton.title = 'Edit this beatmap';

        editButton.addEventListener('click', () => {
            openBeatmapInEditor(map);
        });

        const deleteButton = document.createElement('button');
        deleteButton.type = 'button';
        deleteButton.className = 'delete-map-button';
        deleteButton.textContent = 'DELETE';
        deleteButton.title = 'Delete this beatmap';

        deleteButton.addEventListener('click', () => {
            deleteSavedBeatmap(map);
        });

        card.append(selectButton, editButton, deleteButton);
        savedMapList.appendChild(card);
    }

    const firstCard = savedMapList.querySelector('.saved-map-card');

    if (firstCard) {
        selectSavedMap(savedBeatmaps[0], firstCard);
    }
}

// ------------------------------------------------------------
// MODS (VISUAL ONLY)
// ------------------------------------------------------------
const modsModal = $('modsModal');
const activeMods = new Set();

$('modsBtn').addEventListener('click', () => {
    modsModal.hidden = false;
});

$('closeModsBtn').addEventListener('click', () => {
    modsModal.hidden = true;
});

$('confirmModsBtn').addEventListener('click', () => {
    modsModal.hidden = true;
});

modsModal.addEventListener('click', event => {
    if (event.target === modsModal) {
        modsModal.hidden = true;
    }
});

document.querySelectorAll('.mod-option').forEach(button => {
    button.addEventListener('click', () => {
        const mod = button.dataset.mod;

        if (activeMods.has(mod)) {
            activeMods.delete(mod);
            button.classList.remove('active');
        } else {
            activeMods.add(mod);
            button.classList.add('active');
        }

        $('modsSummary').textContent =
            activeMods.size ? [...activeMods].join(' + ') : 'NONE';
    });
});

// ------------------------------------------------------------
// GLOBAL / REGIONAL RANKING
// ------------------------------------------------------------
const countries = [
    ['AF','Afghanistan'],['ZA','South Africa'],['AL','Albania'],['DE','Germany'],['AD','Andorra'],['AO','Angola'],['AG','Antigua and Barbuda'],['SA','Saudi Arabia'],['DZ','Algeria'],['AR','Argentina'],['AM','Armenia'],['AU','Australia'],['AT','Austria'],['AZ','Azerbaijan'],['BS','Bahamas'],['BH','Bahrain'],['BD','Bangladesh'],['BB','Barbados'],['BE','Belgium'],['BZ','Belize'],['BJ','Benin'],['BY','Belarus'],['BO','Bolivia'],['BA','Bosnia and Herzegovina'],['BW','Botswana'],['BT','Bhutan'],['BR','Brazil'],['BN','Brunei'],['BG','Bulgaria'],['BF','Burkina Faso'],['BI','Burundi'],['CV','Cabo Verde'],['CM','Cameroon'],['KH','Cambodia'],['CA','Canada'],['QA','Qatar'],['KZ','Kazakhstan'],['TD','Chad'],['CL','Chile'],['CN','China'],['CY','Cyprus'],['CO','Colombia'],['KM','Comoros'],['CG','Republic of the Congo'],['CD','Democratic Republic of the Congo'],['KP','North Korea'],['KR','South Korea'],['CI','Côte d’Ivoire'],['CR','Costa Rica'],['HR','Croatia'],['CU','Cuba'],['DK','Denmark'],['DJ','Djibouti'],['DM','Dominica'],['EG','Egypt'],['SV','El Salvador'],['AE','United Arab Emirates'],['EC','Ecuador'],['ER','Eritrea'],['SK','Slovakia'],['SI','Slovenia'],['ES','Spain'],['SZ','Eswatini'],['US','United States'],['EE','Estonia'],['ET','Ethiopia'],['FJ','Fiji'],['PH','Philippines'],['FI','Finland'],['FR','France'],['GA','Gabon'],['GM','Gambia'],['GH','Ghana'],['GE','Georgia'],['GD','Grenada'],['GR','Greece'],['GT','Guatemala'],['GY','Guyana'],['GN','Guinea'],['GQ','Equatorial Guinea'],['GW','Guinea-Bissau'],['HT','Haiti'],['HN','Honduras'],['HU','Hungary'],['YE','Yemen'],['MH','Marshall Islands'],['SB','Solomon Islands'],['IN','India'],['ID','Indonesia'],['IR','Iran'],['IQ','Iraq'],['IE','Ireland'],['IS','Iceland'],['IL','Israel'],['IT','Italy'],['JM','Jamaica'],['JP','Japan'],['JO','Jordan'],['KI','Kiribati'],['KW','Kuwait'],['LA','Laos'],['LS','Lesotho'],['LV','Latvia'],['LB','Lebanon'],['LR','Liberia'],['LY','Libya'],['LI','Liechtenstein'],['LT','Lithuania'],['LU','Luxembourg'],['MK','North Macedonia'],['MG','Madagascar'],['MY','Malaysia'],['MW','Malawi'],['MV','Maldives'],['ML','Mali'],['MT','Malta'],['MA','Morocco'],['MU','Mauritius'],['MR','Mauritania'],['MX','Mexico'],['FM','Micronesia'],['MZ','Mozambique'],['MD','Moldova'],['MC','Monaco'],['MN','Mongolia'],['ME','Montenegro'],['MM','Myanmar'],['NA','Namibia'],['NR','Nauru'],['NP','Nepal'],['NI','Nicaragua'],['NE','Niger'],['NG','Nigeria'],['NO','Norway'],['NZ','New Zealand'],['OM','Oman'],['NL','Netherlands'],['PW','Palau'],['PA','Panama'],['PG','Papua New Guinea'],['PK','Pakistan'],['PY','Paraguay'],['PE','Peru'],['PL','Poland'],['PT','Portugal'],['KE','Kenya'],['KG','Kyrgyzstan'],['GB','United Kingdom'],['CF','Central African Republic'],['CZ','Czechia'],['DO','Dominican Republic'],['RO','Romania'],['RW','Rwanda'],['RU','Russia'],['WS','Samoa'],['SM','San Marino'],['LC','Saint Lucia'],['KN','Saint Kitts and Nevis'],['VC','Saint Vincent and the Grenadines'],['ST','São Tomé and Príncipe'],['SN','Senegal'],['SL','Sierra Leone'],['RS','Serbia'],['SC','Seychelles'],['SG','Singapore'],['SY','Syria'],['SO','Somalia'],['LK','Sri Lanka'],['SD','Sudan'],['SS','South Sudan'],['SE','Sweden'],['CH','Switzerland'],['SR','Suriname'],['TH','Thailand'],['TJ','Tajikistan'],['TZ','Tanzania'],['TL','Timor-Leste'],['TG','Togo'],['TO','Tonga'],['TT','Trinidad and Tobago'],['TN','Tunisia'],['TM','Turkmenistan'],['TR','Türkiye'],['TV','Tuvalu'],['UA','Ukraine'],['UG','Uganda'],['UY','Uruguay'],['UZ','Uzbekistan'],['VU','Vanuatu'],['VA','Vatican City'],['VE','Venezuela'],['VN','Vietnam'],['ZM','Zambia'],['ZW','Zimbabwe'],['PS','Palestine']
];

const regionSelect = $('regionSelect');

function getFlagEmoji(code) {
    return code.toUpperCase().replace(/./g, char =>
        String.fromCodePoint(127397 + char.charCodeAt(0))
    );
}

countries.sort((a, b) => a[1].localeCompare(b[1]));

regionSelect.innerHTML = countries.map(([code, name]) =>
    `<option value="${code}">${getFlagEmoji(code)} ${name}</option>`
).join('');

regionSelect.value = 'BR';

// Sem jogadores fictícios: o ranking fica vazio até ser conectado a dados reais.
const globalRanking = [];
const regionalRankings = {};

let rankingMode = 'global';

const globalTabBtn = $('globalTabBtn');
const regionalTabBtn = $('regionalTabBtn');
const regionFilter = $('regionFilter');
const rankingRows = $('rankingRows');
const rankingTypeLabel = $('rankingTypeLabel');
const rankingTableTitle = $('rankingTableTitle');

function renderRanking() {
    let players;

    if (rankingMode === 'global') {
        players = globalRanking;
        rankingTypeLabel.textContent = 'WORLDWIDE';
        rankingTableTitle.textContent = 'GLOBAL LEADERBOARD';
    } else {
        const code = regionSelect.value;
        players = regionalRankings[code] || [];

        const country =
            countries.find(item => item[0] === code)?.[1] || code;

        rankingTypeLabel.textContent = country.toUpperCase();
        rankingTableTitle.textContent =
            `${country.toUpperCase()} LEADERBOARD`;
    }

    if (!players.length) {
        rankingRows.innerHTML =
            '<div class="ranking-empty">NO SCORES REGISTERED YET<br><span>REAL PLAYER SCORES WILL APPEAR HERE</span></div>';

        return;
    }

    rankingRows.innerHTML = players.map((player, index) => {
        const placeClass =
            index === 0 ? 'top-one' :
            index === 1 ? 'top-two' :
            index === 2 ? 'top-three' : '';

        return `
            <div class="global-ranking-row">
                <span class="position ${placeClass}">
                    ${String(index + 1).padStart(2, '0')}
                </span>
                <span class="player-name">${player.name}</span>
                <span class="player-country">${player.country}</span>
                <span class="player-score">${player.score}</span>
                <span class="player-accuracy">${player.accuracy}</span>
            </div>
        `;
    }).join('');
}

function setRankingMode(mode) {
    rankingMode = mode;

    globalTabBtn.classList.toggle('active', mode === 'global');
    regionalTabBtn.classList.toggle('active', mode === 'regional');

    regionFilter.hidden = mode !== 'regional';

    renderRanking();
}

globalTabBtn.addEventListener('click', () => {
    setRankingMode('global');
});

regionalTabBtn.addEventListener('click', () => {
    setRankingMode('regional');
});

regionSelect.addEventListener('change', renderRanking);

// ------------------------------------------------------------
// GAME
// ------------------------------------------------------------
const canvas = $('gameCanvas');
const ctx = canvas.getContext('2d');
const scoreElement = $('score');
const comboElement = $('combo');
const missElement = $('miss');
const keys = { left: false, right: false, shift: false };
const gameAudio = $('gameAudio');

let audioPrimed = false;
let audioStartResetAtEnd = false;
let audioResumeTime = 0;
let audioWasPlayingBeforePause = false;

const centerX = canvas.width / 2;
const centerY = canvas.height / 2;
const orbitRadius = 190;
const baseSpeed = 2.8;
const dashDuration = 0.16;
const dashCooldownTime = 0.65;
const blockColors = ['#168BFF', '#FF304F'];

let playerAngle = -Math.PI / 2;
let moveDirection = 0;
let lastDirection = 1;
let isPaused = false;
let countdownTimer = 3;
let countdownActive = false;
let awaitingAudioStart = false;
let gameStarted = false;
let dashTimer = 0;
let dashCooldown = 0;
let dashDirection = 1;
let dashTrail = [];
let score = 0;
let combo = 0;
let miss = 0;
let blocks = [];
let spawnTimer = 0;
let noteIndex = 0;
let lastTime = 0;

// ------------------------------------------------------------
// START RUN
// ------------------------------------------------------------
function startRun(beatmap = null) {
    gameAudio.pause();
    gameAudio.muted = false;
    gameAudio.volume = 1;
    gameAudio.removeAttribute('src');
    gameAudio.load();

    if (gameAudioUrl) {
        URL.revokeObjectURL(gameAudioUrl);
        gameAudioUrl = null;
    }

    activeBeatmap = beatmap;
    audioPrimed = false;
    audioStartResetAtEnd = Boolean(beatmap);
    audioResumeTime = 0;
    audioWasPlayingBeforePause = false;

    if (beatmap && beatmap.audioBlob) {
        gameAudioUrl = URL.createObjectURL(beatmap.audioBlob);
        gameAudio.src = gameAudioUrl;
        gameAudio.load();

        // O áudio é iniciado em silêncio durante a contagem.
        // Assim não aparece nenhuma tela extra para apertar START.
        gameAudio.currentTime = 0;
        gameAudio.muted = true;

        const playRequest = gameAudio.play();

        if (playRequest && typeof playRequest.then === 'function') {
            playRequest.then(() => {
                audioPrimed = true;
            }).catch(error => {
                audioPrimed = false;
                console.warn('O navegador bloqueou o início automático do áudio:', error);
            });
        }
    }

    score = 0;
    combo = 0;
    miss = 0;

    scoreElement.textContent = '0';
    comboElement.textContent = '0';
    missElement.textContent = '0';

    playerAngle = -Math.PI / 2;
    moveDirection = 0;
    lastDirection = 1;

    keys.left = false;
    keys.right = false;
    keys.shift = false;

    dashTimer = 0;
    dashCooldown = 0;
    dashDirection = 1;
    dashTrail = [];

    blocks = [];
    spawnTimer = 0;
    noteIndex = 0;

    gameStarted = false;
    countdownTimer = countdownDuration;
    countdownActive = true;
    awaitingAudioStart = false;

    setPaused(false);

    $('gameSongName').textContent =
        beatmap ? beatmap.title : 'TRAINING MODE';

    lastTime = 0;
    showScreen('game');
}

$('playSelectedBtn').addEventListener('click', () => {
    if (selectedBeatmap) {
        startRun(selectedBeatmap);
    }
});

$('trainingBtn').addEventListener('click', () => {
    startRun(null);
});

$('restartBtn').addEventListener('click', () => {
    startRun(activeBeatmap);
});

// ------------------------------------------------------------
// PAUSE / RESUME
// ------------------------------------------------------------
function setPaused(paused) {
    isPaused = paused;
    $('pauseScreen').hidden = !paused;

    if (paused) {
        audioWasPlayingBeforePause =
            Boolean(activeBeatmap && gameStarted && !gameAudio.paused);

        if (activeBeatmap && gameStarted) {
            audioResumeTime = gameAudio.currentTime || 0;
        }

        gameAudio.pause();
        gameAudio.muted = false;

        keys.left = false;
        keys.right = false;
        keys.shift = false;

        moveDirection = 0;
        dashTimer = 0;
        dashTrail = [];
    }
}

function beginCountdown() {
    countdownTimer = countdownDuration;
    countdownActive = true;
    awaitingAudioStart = false;

    keys.left = false;
    keys.right = false;
    keys.shift = false;

    moveDirection = 0;
    dashTimer = 0;
    dashTrail = [];

    // Retoma o áudio em silêncio durante a contagem.
    // O navegador recebe o play() a partir do clique/tecla de retomar.
    if (activeBeatmap && !gameStarted) {
        // Contagem inicial: preparar o áudio para começar do zero.
        audioStartResetAtEnd = true;
        audioWasPlayingBeforePause = false;
        gameAudio.muted = true;

        try {
            gameAudio.currentTime = 0;
        } catch (_) {}

        const playRequest = gameAudio.play();

        if (playRequest && typeof playRequest.then === 'function') {
            playRequest.then(() => {
                audioPrimed = true;
            }).catch(error => {
                audioPrimed = false;
                console.warn('Não foi possível preparar o áudio automaticamente:', error);
            });
        }
    } else if (activeBeatmap && audioWasPlayingBeforePause) {
        gameAudio.muted = true;

        try {
            gameAudio.currentTime = audioResumeTime;
        } catch (_) {}

        const playRequest = gameAudio.play();

        if (playRequest && typeof playRequest.then === 'function') {
            playRequest.then(() => {
                audioPrimed = true;
            }).catch(error => {
                audioPrimed = false;
                console.warn('Não foi possível retomar o áudio automaticamente:', error);
            });
        }

        audioStartResetAtEnd = false;
    } else {
        audioStartResetAtEnd = false;
    }
}

function finishCountdown() {
    countdownActive = false;
    awaitingAudioStart = false;

    if (activeBeatmap) {
        if (audioStartResetAtEnd) {
            try {
                gameAudio.currentTime = 0;
            } catch (_) {}

            noteIndex = 0;
        } else if (audioWasPlayingBeforePause) {
            try {
                gameAudio.currentTime = audioResumeTime;
            } catch (_) {}
        }

        gameAudio.muted = false;
        gameStarted = true;

        audioStartResetAtEnd = false;
        audioWasPlayingBeforePause = false;
    } else if (!gameStarted) {
        startTrainingGame();
    }
}

function togglePause() {
    if (currentScreen !== 'game') return;

    if (isPaused) {
        setPaused(false);
        beginCountdown();
    } else {
        setPaused(true);
    }
}

$('resumeBtn').addEventListener('click', () => {
    setPaused(false);
    beginCountdown();
});

// ------------------------------------------------------------
// RETURN TO SONG SELECT
// ------------------------------------------------------------
async function returnToSongSelect() {
    gameAudio.pause();
    gameAudio.muted = false;

    setPaused(false);

    countdownActive = false;
    awaitingAudioStart = false;
    gameStarted = false;
    activeBeatmap = null;
    audioWasPlayingBeforePause = false;

    gameAudio.removeAttribute('src');
    gameAudio.load();

    if (gameAudioUrl) {
        URL.revokeObjectURL(gameAudioUrl);
        gameAudioUrl = null;
    }

    showScreen('select');
    await loadSavedBeatmaps();
}

// Os dois botões usam a mesma função.
$('pauseSongSelectBtn').addEventListener('click', returnToSongSelect);
$('returnToSelectBtn').addEventListener('click', returnToSongSelect);

// ------------------------------------------------------------
// PLAYER MOVEMENT
// ------------------------------------------------------------
function updateMoveDirection() {
    if (keys.left && !keys.right) {
        moveDirection = -1;
        lastDirection = -1;
    } else if (keys.right && !keys.left) {
        moveDirection = 1;
        lastDirection = 1;
    } else {
        moveDirection = 0;
    }
}

function triggerDash() {
    if (dashCooldown <= 0) {
        dashDirection =
            moveDirection !== 0 ? moveDirection : lastDirection;

        dashTimer = dashDuration;
        dashCooldown = dashCooldownTime;
    }
}

// ------------------------------------------------------------
// KEYBOARD
// ------------------------------------------------------------
document.addEventListener('keydown', event => {
    const key = event.key.toLowerCase();

    if (key === 'escape') {
        event.preventDefault();

        if (!event.repeat) {
            togglePause();
        }

        return;
    }

    if (
        currentScreen !== 'game' ||
        isPaused ||
        countdownActive ||
        awaitingAudioStart ||
        !gameStarted
    ) {
        return;
    }

    if (key === 'a' || key === 'arrowleft') {
        keys.left = true;
        updateMoveDirection();
        event.preventDefault();
    }

    if (key === 'd' || key === 'arrowright') {
        keys.right = true;
        updateMoveDirection();
        event.preventDefault();
    }

    if (key === 'shift') {
        keys.shift = true;
        event.preventDefault();
    }

    if (event.code === 'Space' && !event.repeat) {
        triggerDash();
        event.preventDefault();
    }
});

document.addEventListener('keyup', event => {
    const key = event.key.toLowerCase();

    if (key === 'a' || key === 'arrowleft') {
        keys.left = false;
        updateMoveDirection();
    }

    if (key === 'd' || key === 'arrowright') {
        keys.right = false;
        updateMoveDirection();
    }

    if (key === 'shift') {
        keys.shift = false;
    }
});

// ------------------------------------------------------------
// BLOCKS
// ------------------------------------------------------------
function spawnBlock(
    angle = Math.random() * Math.PI * 2,
    color = null,
    radius = 0
) {
    blocks.push({
        angle,
        radius,
        speed: blockSpeed,
        size: 26,
        color: color || blockColors[
            Math.floor(Math.random() * blockColors.length)
        ]
    });
}

function startTrainingGame() {
    gameStarted = true;

    spawnBlock();
    spawnTimer = 0;
}

function angleDifference(a, b) {
    return Math.atan2(
        Math.sin(a - b),
        Math.cos(a - b)
    );
}

function addDashTrail() {
    if (!showDashTrail) return;

    dashTrail.push({
        x: centerX + Math.cos(playerAngle) * orbitRadius,
        y: centerY + Math.sin(playerAngle) * orbitRadius,
        life: 0.18
    });
}

// ------------------------------------------------------------
// BEATMAP NOTE SCHEDULER
// ------------------------------------------------------------
function spawnDueBeatmapNotes() {
    if (!activeBeatmap || !gameAudio.src) return;

    const audioTime = gameAudio.currentTime;
    const travelTime = orbitRadius / blockSpeed;

    while (noteIndex < activeBeatmap.notes.length) {
        const note = activeBeatmap.notes[noteIndex];
        const spawnTime = note.time - travelTime;

        if (audioTime < spawnTime) break;

        const elapsed = Math.max(0, audioTime - spawnTime);

        const radius = Math.min(
            orbitRadius,
            elapsed * blockSpeed
        );

        spawnBlock(note.angle, note.color, radius);
        noteIndex++;
    }
}

// ------------------------------------------------------------
// UPDATE GAME
// ------------------------------------------------------------
function update(deltaTime) {
    if (countdownActive) {
        countdownTimer -= deltaTime;

        if (countdownTimer <= 0) {
            countdownTimer = 0;
            finishCountdown();
        }

        return;
    }

    if (awaitingAudioStart || !gameStarted) return;

    if (dashCooldown > 0) {
        dashCooldown = Math.max(0, dashCooldown - deltaTime);
    }

    if (keys.shift) {
        const direction =
            moveDirection !== 0 ? moveDirection : lastDirection;

        playerAngle +=
            direction * baseSpeed * dashMultiplier * deltaTime;

        addDashTrail();
    } else if (dashTimer > 0) {
        dashTimer = Math.max(0, dashTimer - deltaTime);

        const progress = dashTimer / dashDuration;

        const currentSpeed =
            baseSpeed * (1 + (dashMultiplier - 1) * progress);

        playerAngle += dashDirection * currentSpeed * deltaTime;

        addDashTrail();
    } else {
        playerAngle += moveDirection * baseSpeed * deltaTime;
    }

    // Update trail
    for (let i = dashTrail.length - 1; i >= 0; i--) {
        dashTrail[i].life -= deltaTime;

        if (dashTrail[i].life <= 0) {
            dashTrail.splice(i, 1);
        }
    }

    // Spawn notes
    if (activeBeatmap) {
        spawnDueBeatmapNotes();
    } else {
        spawnTimer += deltaTime;

        if (spawnTimer >= 1.4) {
            spawnBlock();
            spawnTimer = 0;
        }
    }

    // Move and judge blocks
    for (let i = blocks.length - 1; i >= 0; i--) {
        const block = blocks[i];

        block.radius += block.speed * deltaTime;

        if (block.radius >= orbitRadius) {
            const difference = Math.abs(
                angleDifference(block.angle, playerAngle)
            );

            if (difference < 0.23) {
                score += 100;
                combo++;
            } else {
                combo = 0;
                miss++;
                missElement.textContent = miss;
            }

            blocks.splice(i, 1);

            scoreElement.textContent = score;
            comboElement.textContent = combo;
        }
    }
}

// ------------------------------------------------------------
// DRAW GAME
// ------------------------------------------------------------
function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Outer ring
    ctx.beginPath();
    ctx.arc(centerX, centerY, orbitRadius, 0, Math.PI * 2);
    ctx.strokeStyle = '#263d59';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Inner ring
    ctx.beginPath();
    ctx.arc(centerX, centerY, 75, 0, Math.PI * 2);
    ctx.strokeStyle = '#17465b';
    ctx.lineWidth = 2;
    ctx.stroke();

    const cooldownProgress =
        1 - dashCooldown / dashCooldownTime;

    ctx.beginPath();
    ctx.arc(
        centerX,
        centerY,
        75,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * cooldownProgress
    );

    ctx.strokeStyle =
        dashCooldown <= 0 ? '#56eaff' : '#2f8fa8';

    ctx.lineWidth = 3;
    ctx.stroke();

    // Center title
    ctx.fillStyle = '#56eaff';
    ctx.font = 'bold 24px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('FRUIT LOOP', centerX, centerY + 8);

    // Blocks
    for (const block of blocks) {
        const x =
            centerX + Math.cos(block.angle) * block.radius;

        const y =
            centerY + Math.sin(block.angle) * block.radius;

        const half = block.size / 2;

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(block.angle);

        ctx.fillStyle = block.color;
        ctx.shadowColor = block.color;
        ctx.shadowBlur = 14;

        ctx.fillRect(
            -half,
            -half,
            block.size,
            block.size
        );

        ctx.restore();
    }

    // Dash trail
    for (const point of dashTrail) {
        const alpha = point.life / 0.18;

        ctx.beginPath();
        ctx.arc(
            point.x,
            point.y,
            18 * alpha,
            0,
            Math.PI * 2
        );

        ctx.fillStyle =
            `rgba(86, 234, 255, ${alpha * 0.45})`;

        ctx.fill();
    }

    // Player
    const playerX =
        centerX + Math.cos(playerAngle) * orbitRadius;

    const playerY =
        centerY + Math.sin(playerAngle) * orbitRadius;

    const dashing = keys.shift || dashTimer > 0;

    ctx.beginPath();
    ctx.arc(playerX, playerY, 20, 0, Math.PI * 2);

    ctx.fillStyle = dashing ? '#b8f7ff' : '#56eaff';
    ctx.shadowColor = '#56eaff';
    ctx.shadowBlur = dashing ? 32 : 20;
    ctx.fill();

    ctx.shadowBlur = 0;

    ctx.beginPath();
    ctx.arc(playerX, playerY, 10, 0, Math.PI * 2);

    ctx.fillStyle = '#090a12';
    ctx.fill();

    // Countdown overlay
    if (countdownActive) {
        const number = Math.max(1, Math.ceil(countdownTimer));

        ctx.save();

        ctx.fillStyle = 'rgba(9, 10, 18, 0.55)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        ctx.font = 'bold 120px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        ctx.fillStyle = '#56eaff';
        ctx.shadowColor = '#56eaff';
        ctx.shadowBlur = 35;

        ctx.fillText(
            String(number),
            centerX,
            centerY
        );

        ctx.restore();
    }
}

// ------------------------------------------------------------
// MAIN LOOP + INITIALIZATION
// ------------------------------------------------------------
function gameLoop(time) {
    const deltaTime = lastTime
        ? Math.min((time - lastTime) / 1000, 0.05)
        : 0;

    lastTime = time;

    if (currentScreen === 'game') {
        if (!isPaused) {
            update(deltaTime);
        }

        draw();
    }

    requestAnimationFrame(gameLoop);
}

applySettings();
drawEditorPreview();

loadSavedBeatmaps().catch(error => {
    console.error('Could not load local maps:', error);
});

requestAnimationFrame(gameLoop);