import * as store from './store.js';
import * as sync from './sync.js';
import * as RE from './refeval.js';
import * as voice from './voice.js';
import * as gemini from './gemini.js';

const APP_VERSION = '2.4.2';
const $ = (id) => document.getElementById(id);

const DEFAULT_CONFIG = {
    refName: 'Ref', ar1Name: 'AR1', ar2Name: 'AR2', fourthName: '4th',
    teamAName: 'Home', teamAColor: '#3b82f6',
    teamBName: 'Away', teamBColor: '#ef4444'
};

// ---------------- state ----------------
let config = { ...DEFAULT_CONFIG };
let match = null;            // the live match (persisted on every change)
let detailMatch = null;      // match open in history detail view
let currentSelection = freshSelection();
let editingLogIdTarget = null;
let activeOpenRowId = null;
let tickHandle = null;
let wakeLock = null;

function freshSelection() {
    return { who: null, what: [], foulTeam: null, rating: null, isCMI: false, coords: null, difficulty: null };
}

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

const escapeHTML = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function toast(msg, ms = 2200) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._h);
    toast._h = setTimeout(() => t.classList.remove('show'), ms);
}

// ---------------- persistence ----------------
async function persistMatch(m = match, { immediate = false } = {}) {
    if (!m) return;
    m.updatedAt = Date.now();
    await store.putMatch(m);
    sync.pushMatch(m, immediate ? 0 : 1500);
}

function persistSettings(partial) {
    const s = store.setSettings(partial);
    sync.pushSettings(s);
    return s;
}

// ---------------- timer (wall-clock based, survives backgrounding & reloads) ----------------
function elapsedSeconds(m = match) {
    if (!m) return 0;
    const run = m.runStartedAt ? Date.now() - m.runStartedAt : 0;
    return Math.floor((m.elapsedMs + run) / 1000);
}

function fmtTime(sec) {
    return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

function updateTimerDisplay() {
    $('timerDisplay').textContent = fmtTime(elapsedSeconds());
}

function updateTimerButton() {
    const btn = $('startTimerBtn');
    if (!match) { btn.textContent = 'Start'; return; }
    if (match.runStartedAt) btn.textContent = 'Pause';
    else btn.textContent = match.elapsedMs > 0 ? 'Resume' : 'Start';
}

function startTicking() {
    stopTicking();
    tickHandle = setInterval(updateTimerDisplay, 250);
}
function stopTicking() { clearInterval(tickHandle); tickHandle = null; }

function toggleTimer() {
    if (!match) return;
    if (match.runStartedAt) {
        match.elapsedMs += Date.now() - match.runStartedAt;
        match.runStartedAt = null;
        stopTicking();
        releaseWakeLock();
    } else {
        match.runStartedAt = Date.now();
        startTicking();
        requestWakeLock();
    }
    updateTimerButton();
    updateTimerDisplay();
    persistMatch();
}

function pauseTimerIfRunning() {
    if (match && match.runStartedAt) toggleTimer();
}

// ---------------- screen wake lock ----------------
async function requestWakeLock() {
    try {
        if ('wakeLock' in navigator && document.visibilityState === 'visible') {
            wakeLock = await navigator.wakeLock.request('screen');
            wakeLock.addEventListener('release', () => { wakeLock = null; });
        }
    } catch { /* not supported or denied */ }
}
function releaseWakeLock() { try { wakeLock && wakeLock.release(); } catch {} wakeLock = null; }

// ---------------- lifetime counter ----------------
function updateMatchCounterUI() {
    $('matchCounterDisplay').textContent = store.getSettings().lifetimeMatches;
}

function promptSetMatchCounter() {
    const currentCount = store.getSettings().lifetimeMatches;
    const val = prompt('Set or Reset the match counter tally to any number:', currentCount);
    if (val === null) return;
    const n = parseInt(val, 10);
    if (!isNaN(n) && n >= 0) { persistSettings({ lifetimeMatches: n }); updateMatchCounterUI(); }
    else alert('Please insert a valid, positive whole number.');
}

// ---------------- presets ----------------
function readSetupForm() {
    return {
        refName: $('setupRef').value.trim(),
        ar1Name: $('setupAR1').value.trim(),
        ar2Name: $('setupAR2').value.trim(),
        fourthName: $('setup4th').value.trim(),
        teamAName: $('setupTeamAName').value.trim(),
        teamAColor: $('setupTeamAColor').value,
        teamBName: $('setupTeamBName').value.trim(),
        teamBColor: $('setupTeamBColor').value
    };
}

function writeSetupForm(c) {
    $('setupRef').value = c.refName;
    $('setupAR1').value = c.ar1Name;
    $('setupAR2').value = c.ar2Name;
    $('setup4th').value = c.fourthName;
    $('setupTeamAName').value = c.teamAName;
    $('setupTeamAColor').value = c.teamAColor;
    $('setupTeamBName').value = c.teamBName;
    $('setupTeamBColor').value = c.teamBColor;
    updateColorNames();
}

function withDefaults(p) {
    const c = { ...DEFAULT_CONFIG };
    for (const k of Object.keys(c)) if (p && p[k]) c[k] = p[k];
    return c;
}

function savePreset() {
    persistSettings({ preset: readSetupForm() });
    $('presetStatus').textContent = `Preset saved at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}!`;
}

function loadPreset() {
    const { preset } = store.getSettings();
    if (!preset) { $('presetStatus').textContent = 'No saved preset yet.'; return; }
    config = withDefaults(preset);
    writeSetupForm(config);
    $('presetStatus').textContent = 'Preset loaded.';
}

function refreshPresetStatus() {
    if (store.getSettings().preset) $('presetStatus').textContent = 'You have a saved preset. Tap Load preset to use it.';
}

// ---------------- theme ----------------
// 'night' (stadium dark, default) or 'day' (bright, high contrast for sunlight)
const isDay = () => document.documentElement.getAttribute('data-theme') === 'day';
function applyTheme(t) {
    const day = t === 'day' || t === 'light'; // 'light' = value saved by older versions
    document.documentElement.toggleAttribute('data-theme', false);
    if (day) document.documentElement.setAttribute('data-theme', 'day');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', day ? '#15803d' : '#14532d');
    document.querySelectorAll('[aria-label="Switch day or night mode"]').forEach(b => b.title = day ? 'Switch to night mode' : 'Switch to day mode');
}
function toggleTheme() {
    const next = isDay() ? 'night' : 'day';
    store.setTheme(next);
    applyTheme(next);
    document.querySelectorAll('#foul-team-group button').forEach(b => {
        if (b.style.borderColor && b.style.borderColor !== 'transparent') b.style.borderColor = teamSelectBorder();
    });
}
const teamSelectBorder = () => isDay() ? '#101a14' : '#ffffff';

function getContrastColor(hexColor) {
    const hex = hexColor.replace('#', '');
    const r = parseInt(hex.substr(0, 2), 16);
    const g = parseInt(hex.substr(2, 2), 16);
    const b = parseInt(hex.substr(4, 2), 16);
    return ((r * 299) + (g * 587) + (b * 114)) / 1000 >= 128 ? '#000000' : '#ffffff';
}

// ---------------- screens ----------------
const SCREENS = ['setupScreen', 'matchScreen', 'historyScreen', 'detailScreen', 'refevalScreen'];
function show(screen) {
    SCREENS.forEach(s => $(s).classList.toggle('hidden', s !== screen));
    if (screen !== 'matchScreen' && recognizer) { try { recognizer.abort(); } catch {} }
    if (screen !== 'matchScreen' && geminiRec) { geminiRec.cancel(); }
    if (screen === 'matchScreen') gemini.warmUp();
    updateMicVisibility();
}

function updateMicVisibility() {
    const onMatch = !$('matchScreen').classList.contains('hidden');
    const logsFull = $('logHistoryContainer').classList.contains('fullscreen-logs');
    $('micBtn').classList.toggle('hidden', !(onMatch && !logsFull && (voice.voiceSupported() || gemini.geminiAvailable())));
    if (!onMatch || logsFull) $('voiceBar').classList.add('hidden');
}

function applyConfigToDashboard() {
    $('lblRefName').textContent = config.refName;
    $('lblAR1Name').textContent = config.ar1Name;
    $('lblAR2Name').textContent = config.ar2Name;
    $('lbl4thName').textContent = config.fourthName;
    $('foulCountTeamALabel').textContent = config.teamAName;
    $('foulCountTeamBLabel').textContent = config.teamBName;

    const a = $('foulTeamABtn');
    a.textContent = config.teamAName;
    a.style.backgroundColor = config.teamAColor;
    a.style.color = getContrastColor(config.teamAColor);

    const b = $('foulTeamBBtn');
    b.textContent = config.teamBName;
    b.style.backgroundColor = config.teamBColor;
    b.style.color = getContrastColor(config.teamBColor);

    // Scoreboard and foul counters wear the team colours
    const paint = (el, color) => { el.style.backgroundColor = color; el.style.color = getContrastColor(color); };
    paint($('scoreHomeBox'), config.teamAColor);
    paint($('scoreAwayBox'), config.teamBColor);
    $('foulDotA').style.backgroundColor = config.teamAColor;
    $('foulDotB').style.backgroundColor = config.teamBColor;
}

async function commitSetup() {
    config = withDefaults(readSetupForm());
    if (!match) {
        match = {
            id: uid(),
            status: 'live',
            createdAt: Date.now(),
            updatedAt: Date.now(),
            config: { ...config },
            logs: [],
            elapsedMs: 0,
            runStartedAt: null
        };
        const s = store.getSettings();
        persistSettings({ lifetimeMatches: s.lifetimeMatches + 1 });
        updateMatchCounterUI();
    } else {
        match.config = { ...config };
    }
    await persistMatch(match, { immediate: true });
    applyConfigToDashboard();
    renderLogs();
    updateTimerButton();
    updateTimerDisplay();
    show('matchScreen');
}

function goBackToSetup() {
    writeSetupForm(config);
    refreshResumeBanner();
    show('setupScreen');
}

function resumeLiveMatch() {
    if (!match) return;
    config = withDefaults(match.config);
    applyConfigToDashboard();
    renderLogs();
    updateTimerButton();
    updateTimerDisplay();
    if (match.runStartedAt) { startTicking(); requestWakeLock(); }
    show('matchScreen');
}

function refreshResumeBanner() {
    const banner = $('resumeBanner');
    if (match) {
        const c = match.config;
        const { scoreHome, scoreAway } = computeCounters(match.logs);
        $('resumeBannerText').textContent = `${c.teamAName} ${scoreHome} – ${scoreAway} ${c.teamBName} · ${fmtTime(elapsedSeconds())} · ${match.logs.length} events`;
        banner.classList.remove('hidden');
        $('commitSetupBtn').innerHTML = 'Back to match dashboard &rarr;';
    } else {
        banner.classList.add('hidden');
        $('commitSetupBtn').innerHTML = 'Go to match dashboard &rarr;';
    }
}

// ---------------- incident selection (ported 1:1 from original) ----------------
function toggleFullscreenLogs() { $('logHistoryContainer').classList.toggle('fullscreen-logs'); updateMicVisibility(); }

function toggleMoreIncidents(el) {
    const panel = $('more-incidents-container');
    panel.classList.toggle('hidden');
    el.classList.toggle('selected', !panel.classList.contains('hidden'));
}

function animateSlidePanel(id, showIt) {
    const p = $(id);
    p.classList.toggle('hidden', !showIt);
    p.classList.toggle('flex', showIt);
}

function clearTeamSelection() {
    currentSelection.foulTeam = null;
    document.querySelectorAll('#foul-team-group button').forEach(b => b.style.borderColor = 'transparent');
}

function handleFoulToggle(el) {
    if (currentSelection.what.includes('Goal')) {
        $('btnGoal').classList.remove('selected');
        currentSelection.what = currentSelection.what.filter(i => i !== 'Goal');
    }
    toggleMulti('what', 'Foul', el);
    const active = currentSelection.what.includes('Foul');
    $('foulTeamPanelTitle').textContent = 'Team Committing Foul';
    animateSlidePanel('foul-team-container', active);
    evaluateFoulSectionVisibility();
    if (!active) clearTeamSelection();
}

function handleGoalToggle(el) {
    if (currentSelection.what.includes('Foul')) {
        $('btnFoul').classList.remove('selected');
        currentSelection.what = currentSelection.what.filter(i => i !== 'Foul');
    }
    toggleMulti('what', 'Goal', el);
    const active = currentSelection.what.includes('Goal');
    $('foulTeamPanelTitle').textContent = 'Team Scoring Goal';
    animateSlidePanel('foul-team-container', active);
    showOfficialAndEvaluationSections(!active);
    if (!active) clearTeamSelection();
    checkAutoCMIs();
}

function evaluateFoulSectionVisibility() {
    const w = currentSelection.what;
    showOfficialAndEvaluationSections(!((w.includes('Foul') && w.length === 1) || w.includes('Goal')));
}

function showOfficialAndEvaluationSections(showIt) {
    const v = showIt ? 'block' : 'none';
    $('officialSection').style.display = v;
    $('evaluationSection').style.display = v;
}

function selectFoulTeam(teamKey, el) {
    document.querySelectorAll('#foul-team-group button').forEach(b => b.style.borderColor = 'transparent');
    el.style.borderColor = teamSelectBorder();
    currentSelection.foulTeam = teamKey; // 'A' | 'B'
}

function handleOffsideToggle(el) {
    toggleMulti('what', 'Offside', el);
    checkDifficultyVisibility();
    checkAutoCMIs();
    evaluateFoulSectionVisibility();
    $('noFlagBtn').classList.toggle('hidden', !currentSelection.what.includes('Offside'));
}

function handleCMIToggle(val, el) {
    toggleMulti('what', val, el);
    checkDifficultyVisibility();
    checkAutoCMIs();
    evaluateFoulSectionVisibility();
}

function checkAutoCMIs() {
    const l = currentSelection.what;
    if (l.some(i => ['Penalty', 'Red', '2nd Yellow'].includes(i)) || (l.includes('Offside') && l.includes('Goal'))) {
        currentSelection.isCMI = true;
        $('cmiToggle').classList.add('cmi-selected');
    }
}

function checkDifficultyVisibility() {
    const has = currentSelection.what.some(i => ['Penalty', 'Offside', 'Yellow', 'Red', '2nd Yellow'].includes(i));
    animateSlidePanel('difficulty-options', has);
}

function selectDifficulty(val, el) {
    document.querySelectorAll('#difficulty-group button').forEach(b => b.classList.remove('diff-selected'));
    el.classList.add('diff-selected');
    currentSelection.difficulty = val;
}

function selectSingleRating(cat, val, el) {
    document.querySelectorAll('#rating-group button:not(#cmiToggle)').forEach(b => b.classList.remove('selected'));
    el.classList.add('selected');
    currentSelection.rating = val;
}

function selectSingleWho(cat, val, el) {
    document.querySelectorAll('#who-group button').forEach(b => b.classList.remove('selected'));
    el.classList.add('selected');
    currentSelection[cat] = val;
}

function toggleMulti(cat, val, el) {
    if (currentSelection[cat].includes(val)) {
        currentSelection[cat] = currentSelection[cat].filter(i => i !== val);
        el.classList.remove('selected');
    } else {
        currentSelection[cat].push(val);
        el.classList.add('selected');
    }
}

function clearMulti(cat) {
    currentSelection[cat] = [];
    document.querySelectorAll(`#${cat}-group button, #more-incidents-container button`).forEach(b => b.classList.remove('selected', 'cmi-selected'));
    $('btnMoreIncidents').classList.remove('selected');
    $('more-incidents-container').classList.add('hidden');
    $('noFlagBtn').classList.add('hidden');
    $('noFlagBtn').classList.remove('selected');
    animateSlidePanel('foul-team-container', false);
    animateSlidePanel('difficulty-options', false);
    clearTeamSelection();
    showOfficialAndEvaluationSections(true);
}

function toggleCMI() {
    currentSelection.isCMI = !currentSelection.isCMI;
    $('cmiToggle').classList.toggle('cmi-selected', currentSelection.isCMI);
}

function resetUI() {
    currentSelection = freshSelection();
    document.querySelectorAll('.selected, .cmi-selected, .diff-selected').forEach(el => el.classList.remove('selected', 'cmi-selected', 'diff-selected'));
    clearTeamSelection();
    $('noFlagBtn').classList.add('hidden');
    animateSlidePanel('foul-team-container', false);
    animateSlidePanel('difficulty-options', false);
    $('more-incidents-container').classList.add('hidden');
    $('quickNote').value = '';
    showOfficialAndEvaluationSections(true);
}

// ---------------- logging ----------------
function teamName(key, c = config) {
    if (key === 'A') return c.teamAName;
    if (key === 'B') return c.teamBName;
    return null;
}

function computeCounters(logs) {
    const c = { totalFouls: 0, teamAFouls: 0, teamBFouls: 0, scoreHome: 0, scoreAway: 0 };
    for (const l of logs) {
        if (l.kind === 'goal') {
            if (l.team === 'A') c.scoreHome++;
            else if (l.team === 'B') c.scoreAway++;
        }
        if (l.hasFoul) {
            c.totalFouls++;
            if (l.team === 'A') c.teamAFouls++;
            else if (l.team === 'B') c.teamBFouls++;
        }
    }
    return c;
}

// Running score after each goal, recomputed so deleting an earlier goal keeps later rows correct.
function withRunningScore(logs) {
    let h = 0, a = 0;
    return logs.map(l => {
        if (l.kind === 'goal') {
            if (l.team === 'A') h++; else if (l.team === 'B') a++;
            return { ...l, evaluation: `Score: ${h} - ${a}`, scoreString: `${h} - ${a}` };
        }
        return l;
    });
}

function updateCounterUI() {
    const c = computeCounters(match ? match.logs : []);
    $('foulCountTotal').textContent = c.totalFouls;
    $('foulCountTeamA').textContent = c.teamAFouls;
    $('foulCountTeamB').textContent = c.teamBFouls;
    $('scoreHomeBox').textContent = c.scoreHome;
    $('scoreAwayBox').textContent = c.scoreAway;
}

function logEvent() {
    if (!match) return;
    const timestamp = fmtTime(elapsedSeconds());
    const notes = $('quickNote').value.trim();
    let source = [...currentSelection.what];
    const hasGoal = source.includes('Goal');
    const hasFoul = source.includes('Foul');
    const team = currentSelection.foulTeam;
    const targetTeam = teamName(team) || 'Unknown Team';

    const base = { id: uid(), loggedAt: Date.now(), time: timestamp, coords: '', notes, team };

    if (hasGoal) {
        match.logs.push({
            ...base, kind: 'goal', hasFoul: false,
            officialRole: 'N/A', officialName: 'N/A',
            incidents: `Goal (${targetTeam})`, teamInvolved: targetTeam, difficulty: 'NA', cmi: 'NO'
        });
    } else if (hasFoul && source.length === 1) {
        match.logs.push({
            ...base, kind: 'foul', hasFoul: true,
            officialRole: 'N/A', officialName: 'N/A',
            incidents: 'Foul', teamInvolved: targetTeam, difficulty: 'RTN', evaluation: 'N/A', cmi: 'NO'
        });
    } else {
        let cardIcons = '';
        if (source.includes('2nd Yellow')) cardIcons = ' 🟨🟨=🟥';
        else if (source.includes('Yellow')) cardIcons = ' 🟨';
        else if (source.includes('Red')) cardIcons = ' 🟥';

        const offside = source.includes('Offside') || source.includes('No Flag');
        let items = [];
        if (source.includes('Foul')) { items.push(`Foul (${targetTeam})`); source = source.filter(i => i !== 'Foul'); }
        if (source.includes('Offside')) {
            items.push(source.includes('No Flag') ? 'Offside (Flag Down)' : 'Offside');
            source = source.filter(i => i !== 'Offside' && i !== 'No Flag');
        }
        items = items.concat(source);

        let role = 'REF', name = config.refName;
        if (currentSelection.who === 'AR1') { role = 'AR1'; name = config.ar1Name; }
        if (currentSelection.who === 'AR2') { role = 'AR2'; name = config.ar2Name; }
        if (currentSelection.who === '4th') { role = '4th'; name = config.fourthName; }

        match.logs.push({
            ...base, kind: 'decision', hasFoul,
            officialRole: role, officialName: name,
            incidents: items.join(' + '), teamInvolved: teamName(team) || 'N/A',
            difficulty: currentSelection.difficulty || 'NA',
            evaluation: currentSelection.rating || 'UNRATED',
            cmi: currentSelection.isCMI ? 'YES' : 'NO',
            offside, cardIcons,
            borderColor: currentSelection.isCMI ? '#ef4444' : (source.includes('Yellow') ? '#eab308' : '#3b82f6')
        });
    }

    persistMatch();
    renderLogs();
    resetUI();
}

// ---------------- voice / text commands ----------------
let recognizer = null;
let lastVoiceLogId = null;
let voiceBarTimer = null;

function hasManualSelection() {
    const s = currentSelection;
    return s.what.length > 0 || !!s.who || !!s.rating || !!s.foulTeam || s.isCMI || !!s.difficulty;
}

// Save button / Enter key: if nothing is tapped but the note box has a command
// ("yellow 16 blue team"), read it like a voice command.
function submitEvent() {
    if (!match) return;
    const text = $('quickNote').value.trim();
    if (!hasManualSelection() && text) {
        const p = voice.parseCommand(text, config);
        if (p.recognized) { applyCommand(p, text, 'Typed'); return; }
    }
    logEvent();
}

function applyCommand(p, heard, source = 'Voice') {
    currentSelection = {
        ...freshSelection(),
        who: p.who,
        what: p.what,
        foulTeam: p.team,
        rating: p.rating,
        isCMI: p.cmi,
        difficulty: p.difficulty
    };
    const noteParts = [];
    if (p.player) noteParts.push(`#${p.player}`);
    if (p.note) noteParts.push(p.note);
    $('quickNote').value = noteParts.join(' ');
    const before = match.logs.length;
    logEvent();
    if (match.logs.length > before) {
        lastVoiceLogId = match.logs[match.logs.length - 1].id;
        try { navigator.vibrate && navigator.vibrate(40); } catch {}
        showVoiceBar(`${source} · logged ${match.logs[match.logs.length - 1].time}`, voice.describe(p, config), heard, { undo: true });
    }
}

function showVoiceBar(label, text, heard = '', { undo = false, sticky = false } = {}) {
    $('voiceBarLabel').textContent = label;
    $('voiceBarText').textContent = text;
    $('voiceBarHeard').textContent = heard ? `“${heard}”` : '';
    $('voiceUndoBtn').classList.toggle('hidden', !undo);
    $('voiceBar').classList.remove('hidden');
    clearTimeout(voiceBarTimer);
    if (!sticky) voiceBarTimer = setTimeout(() => $('voiceBar').classList.add('hidden'), undo ? 7000 : 4000);
}

function setMicListening(on) {
    $('micBtn').classList.toggle('listening', on);
}

// ---- Gemini path (online): record a clip, let Gemini understand it ----
let geminiRec = null;
let geminiFailedAt = 0;
const useGemini = () => gemini.geminiAvailable() && Date.now() - geminiFailedAt > 120000;

function micErrorMessage(e) {
    const n = e && e.name;
    if (n === 'NotAllowedError' || n === 'SecurityError') return 'Microphone access is blocked. Allow it in your browser settings.';
    if (n === 'NotFoundError') return 'No microphone found.';
    return 'Couldn’t start the microphone.';
}

async function startGeminiVoice() {
    showVoiceBar('Starting mic…', 'One moment', '', { sticky: true });
    setMicListening(true);
    const rec = gemini.record({
        onReady: () => {
            showVoiceBar('Listening…', 'Speak now, e.g. “foul, home team”', '', { sticky: true });
            try { navigator.vibrate && navigator.vibrate(25); } catch {}
        },
        onSpeechStart: () => { $('voiceBarText').textContent = 'Listening… pause when you’re done'; }
    });
    geminiRec = rec;
    let wav;
    try { wav = await rec.done; }
    catch (e) { geminiRec = null; setMicListening(false); showVoiceBar('Voice', micErrorMessage(e)); return; }
    geminiRec = null;
    setMicListening(false);
    if (!wav) { $('voiceBar').classList.add('hidden'); return; }

    showVoiceBar('Understanding…', 'Gemini is listening back', '', { sticky: true });
    try {
        const ctx = { ...config, teamAColorName: voice.colorName(config.teamAColor), teamBColorName: voice.colorName(config.teamBColor) };
        const out = await gemini.understand(wav, ctx);
        let p = gemini.toCommand(out);
        // If Gemini's fields came back empty, try the on-device parser on its transcript
        if (!p.recognized && p.raw) { const lp = voice.parseCommand(p.raw, config); if (lp.recognized) p = lp; }
        if (!match) return;
        if (p.recognized) applyCommand(p, p.raw, 'Gemini');
        else {
            if (p.raw) $('quickNote').value = [$('quickNote').value, p.raw].filter(Boolean).join(' ');
            showVoiceBar('Not logged', 'No incident heard' + (p.raw ? '; the text is in the note box.' : '.'), p.raw);
        }
    } catch (e) {
        console.warn('Gemini voice failed', e);
        geminiFailedAt = Date.now();
        if (voice.voiceSupported() && match) {
            // Go straight to the phone's own recogniser so you only have to repeat it once
            toggleVoice();
            setTimeout(() => { if (recognizer) $('voiceBarText').textContent = 'Gemini didn’t answer. Say it again now'; }, 50);
        } else {
            showVoiceBar('Gemini unavailable', 'Type it in the note box, or try again shortly.', '');
        }
    }
}

function toggleVoice() {
    if (recognizer || geminiRec) { stopVoice(); return; }
    if (!match) return;
    if (useGemini()) { startGeminiVoice(); return; }
    if (!voice.voiceSupported()) { toast('Voice input is not supported in this browser'); return; }
    showVoiceBar('Starting mic…', 'Wait for “Speak now”', '', { sticky: true });
    setMicListening(true);
    recognizer = voice.listen({
        onReady: () => {
            showVoiceBar('Listening…', 'Speak now, e.g. “foul, home team”', '', { sticky: true });
            try { navigator.vibrate && navigator.vibrate(25); } catch {}
        },
        onInterim: (t) => { $('voiceBarText').textContent = t; },
        onFinal: (alts) => {
            // Pick the alternative that fills in the most fields
            let chosen = null, heard = alts[0], best = 0;
            for (const a of alts) {
                const p = voice.parseCommand(a, config);
                const sc = voice.scoreParse(p);
                if (sc > best) { best = sc; chosen = p; heard = a; }
            }
            if (chosen) applyCommand(chosen, heard, 'Voice');
            else {
                $('quickNote').value = [$('quickNote').value, heard].filter(Boolean).join(' ');
                showVoiceBar('Not logged', 'No incident heard; the text is in the note box.', heard);
            }
        },
        onError: (err) => {
            const msg = { 'not-allowed': 'Microphone access is blocked. Allow it in your browser settings.', 'service-not-allowed': 'Microphone access is blocked. Allow it in your browser settings.', 'no-speech': 'Didn’t hear anything.', 'network': 'Voice needs a connection on this device. Type the command in the note box instead.', 'audio-capture': 'No microphone found.' }[err] || `Voice error: ${err}`;
            if (err !== 'aborted') showVoiceBar('Voice', msg);
        },
        onEnd: (gotResult) => {
            recognizer = null;
            setMicListening(false);
            if (!gotResult && ['Listening…', 'Starting mic…'].includes($('voiceBarLabel').textContent)) $('voiceBar').classList.add('hidden');
        }
    });
    if (!recognizer) setMicListening(false);
}

function stopVoice() {
    // Tapping the mic again finishes now and logs what was heard
    if (geminiRec) { geminiRec.stop(); return; }
    if (recognizer) { try { recognizer.finish ? recognizer.finish() : recognizer.stop(); } catch {} }
}

function undoVoice() {
    if (!match || !lastVoiceLogId) return;
    deleteLogEntry(lastVoiceLogId);
    lastVoiceLogId = null;
    showVoiceBar('Undone', 'Last voice entry removed');
}

function updateColorNames() {
    $('setupTeamAColorName').textContent = voice.colorName($('setupTeamAColor').value) || '';
    $('setupTeamBColorName').textContent = voice.colorName($('setupTeamBColor').value) || '';
}
$('setupTeamAColor').addEventListener('input', updateColorNames);
$('setupTeamBColor').addEventListener('input', updateColorNames);
$('quickNote').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submitEvent(); } });

function logRowHTML(l, { swipe = true } = {}) {
    const noteBox = l.notes ? `<div class="text-slate-400 italic mt-1 text-[11px]">"${escapeHTML(l.notes)}"</div>` : '';
    let border, body;
    if (l.kind === 'goal') {
        border = '#10b981';
        body = `
            <div class="flex justify-between font-bold text-slate-200 items-center">
                <span class="flex items-center text-green-400 font-black tracking-wide">${escapeHTML(l.time)} | ${escapeHTML(l.incidents)} ⚽</span>
                <span class="text-slate-400 font-mono text-xs bg-slate-900 px-2 py-0.5 rounded border border-slate-800">${escapeHTML(l.scoreString || '')}</span>
            </div>${noteBox}`;
    } else if (l.kind === 'foul') {
        border = '#64748b';
        body = `
            <div class="flex justify-between font-bold text-slate-200">
                <span class="text-slate-300 font-black tracking-wide">${escapeHTML(l.time)} | Foul (${escapeHTML(l.teamInvolved)})</span>
            </div>${noteBox}`;
    } else {
        border = l.borderColor || '#3b82f6';
        body = `
            <div class="flex justify-between font-bold text-slate-200">
                <span class="tracking-wide">${escapeHTML(l.time)} | ${escapeHTML(l.officialRole)} (${escapeHTML(l.officialName)})${l.offside ? ' 🚩' : ''}${l.cardIcons || ''}</span>
            </div>
            <div class="text-slate-300 mt-1 font-sans text-xs">
                ${escapeHTML(l.incidents)}${l.teamInvolved && l.teamInvolved !== 'N/A' && !String(l.incidents).includes('(' + l.teamInvolved + ')') ? ` · ${escapeHTML(l.teamInvolved)}` : ''} [${escapeHTML(l.difficulty)}] &mdash; <span class="italic font-black text-blue-400">${escapeHTML(l.evaluation)}</span>
                ${l.cmi === 'YES' ? '<b class="text-red-400 ml-1 bg-red-500/10 px-1 rounded">[CMI]</b>' : ''}
            </div>${noteBox}`;
    }
    if (!swipe) return `<div class="log-row-wrapper shadow-sm"><div class="log-entry p-3 text-slate-100 border-l-4" style="border-color:${border}">${body}</div></div>`;
    return `
        <div class="log-row-wrapper shadow-sm" id="row-${l.id}" data-id="${l.id}">
            <div class="swipe-action-container">
                <div data-action="edit" class="swipe-action-btn bg-blue-600 rounded-l-xl">Edit</div>
                <div data-action="delete" class="swipe-action-btn bg-red-600 rounded-r-xl">Delete</div>
            </div>
            <div class="log-entry p-3 text-slate-100 border-l-4" style="border-color:${border}">${body}</div>
        </div>`;
}

function renderLogs() {
    const list = $('logList');
    const logs = withRunningScore(match ? match.logs : []);
    list.innerHTML = logs.slice().reverse().map(l => logRowHTML(l)).join('');
    list.querySelectorAll('.log-row-wrapper').forEach(row => attachSwipeGestures(row, row.dataset.id));
    activeOpenRowId = null;
    updateCounterUI();
}

// ---------------- swipe gestures ----------------
function attachSwipeGestures(rowWrapper, logId) {
    const entry = rowWrapper.querySelector('.log-entry');
    let startX = 0, currentX = 0, swiping = false;

    entry.addEventListener('touchstart', (e) => {
        if (activeOpenRowId && activeOpenRowId !== logId) closeActiveSwipeRow();
        startX = currentX = e.touches[0].clientX;
        swiping = true;
    }, { passive: true });

    entry.addEventListener('touchmove', (e) => {
        if (!swiping) return;
        currentX = e.touches[0].clientX;
        const diff = Math.max(-85, Math.min(85, currentX - startX));
        entry.style.transform = `translateX(${diff}px)`;
    }, { passive: true });

    entry.addEventListener('touchend', () => {
        swiping = false;
        const diff = currentX - startX;
        if (diff < -35) { entry.style.transform = 'translateX(-75px)'; activeOpenRowId = logId; }
        else if (diff > 35) { entry.style.transform = 'translateX(75px)'; activeOpenRowId = logId; }
        else { entry.style.transform = 'translateX(0px)'; if (activeOpenRowId === logId) activeOpenRowId = null; }
    });

    // Desktop fallback: click a row to reveal actions
    entry.addEventListener('click', () => {
        if (matchMedia('(hover: hover)').matches) {
            const open = entry.style.transform === 'translateX(-75px)';
            closeActiveSwipeRow();
            if (!open) { entry.style.transform = 'translateX(-75px)'; activeOpenRowId = logId; }
        }
    });
}

function closeActiveSwipeRow() {
    if (!activeOpenRowId) return;
    const w = document.getElementById(`row-${activeOpenRowId}`);
    const e = w && w.querySelector('.log-entry');
    if (e) e.style.transform = 'translateX(0px)';
    activeOpenRowId = null;
}

document.addEventListener('touchstart', (e) => {
    if (!e.target.closest('.log-row-wrapper')) closeActiveSwipeRow();
}, { passive: true });

$('logList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    e.stopPropagation();
    const id = btn.closest('.log-row-wrapper').dataset.id;
    if (btn.dataset.action === 'delete') deleteLogEntry(id);
    else editLogEntryNote(id);
});

function deleteLogEntry(id) {
    if (!match) return;
    match.logs = match.logs.filter(l => l.id !== id);
    persistMatch();
    renderLogs();
}

function openModal(id) {
    const m = $(id);
    m.classList.remove('opacity-0', 'pointer-events-none');
    m.children[0].classList.remove('scale-95');
}
function closeModal(id) {
    const m = $(id);
    m.classList.add('opacity-0', 'pointer-events-none');
    m.children[0].classList.add('scale-95');
}

function editLogEntryNote(id) {
    const rec = match && match.logs.find(l => l.id === id);
    if (!rec) return;
    editingLogIdTarget = id;
    $('modalNoteText').value = rec.notes || '';
    openModal('editNoteModal');
    closeActiveSwipeRow();
}

function closeEditNoteModal() { closeModal('editNoteModal'); editingLogIdTarget = null; }

function saveEditNoteModal() {
    const rec = match && match.logs.find(l => l.id === editingLogIdTarget);
    if (rec) {
        rec.notes = $('modalNoteText').value.trim();
        persistMatch();
        renderLogs();
    }
    closeEditNoteModal();
}

// ---------------- timer modal ----------------
function openTimerModal() {
    if (!match) return;
    pauseTimerIfRunning();
    const s = elapsedSeconds();
    $('modalMins').value = Math.floor(s / 60);
    $('modalSecs').value = s % 60;
    openModal('timerModal');
}
function closeTimerModal() { closeModal('timerModal'); }
function saveTimerModal() {
    const m = parseInt($('modalMins').value, 10) || 0;
    const s = parseInt($('modalSecs').value, 10) || 0;
    match.elapsedMs = (m * 60 + s) * 1000;
    match.runStartedAt = null;
    updateTimerDisplay();
    updateTimerButton();
    persistMatch();
    closeTimerModal();
}

// ---------------- CSV export ----------------
function buildCSV(m) {
    const forceText = (str) => (!str ? '""' : `"=""${String(str).replace(/"/g, '""')}"""`);
    const headers = 'Match Time,Official Position,Official Name,Field Coordinates,Incident Details,Infracting Team,Difficulty Tier,Evaluation,CMI Flag,Notes,' +
        'RefEval CMI Type,RefEval Involvement,RefEval Information,RefEval Difficulty,RefEval Shared,RefEval Difficulty Reason,RefEval CRE Type,RefEval CRE Accuracy\n';
    const rows = withRunningScore(m.logs).map(i => {
        const cmi = i.kind === 'decision' && i.cmi === 'YES' ? RE.cmiFor(i) : null;
        const cre = RE.isCreCandidate(i) ? RE.creFor(i) : null;
        return [
            i.time, i.officialRole, i.officialName, i.coords, i.incidents, i.teamInvolved, i.difficulty, i.evaluation, i.cmi, i.notes,
            cmi?.type, cmi?.involvement, cmi?.information, cmi?.difficulty, cmi?.shared, cmi?.reason,
            cre?.type, cre?.type ? cre.accuracy : ''
        ].map(forceText).join(',');
    }).join('\n');
    return headers + rows;
}

function downloadCSV(m) {
    if (!m || m.logs.length === 0) { toast('No events to export yet'); return; }
    const c = m.config;
    const date = new Date(m.createdAt).toISOString().slice(0, 10);
    const safe = (s) => String(s).replace(/[^\w-]+/g, '_');
    const filename = `Ref_Coach_${date}_${safe(c.teamAName)}_v_${safe(c.teamBName)}.csv`;
    const blob = new Blob([buildCSV(m)], { type: 'text/csv;charset=utf-8;' });

    // Prefer the share sheet on phones (lets you send straight to email/Drive/Files)
    const file = typeof File !== 'undefined' ? new File([blob], filename, { type: 'text/csv' }) : null;
    if (file && navigator.canShare && navigator.canShare({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
        navigator.share({ files: [file], title: filename }).catch(() => {});
        return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportLiveCSV() { downloadCSV(match); }

// ---------------- end match / history ----------------
async function endMatch() {
    if (!match) return;
    const empty = match.logs.length === 0;
    const msg = empty
        ? 'No events were logged. Discard this match and return to Setup?'
        : 'End this match, save it to History, and return to Setup?';
    if (!confirm(msg)) return;

    if (match.runStartedAt) { match.elapsedMs += Date.now() - match.runStartedAt; match.runStartedAt = null; }
    stopTicking();
    releaseWakeLock();

    if (empty) {
        match.deleted = true;
    } else {
        match.status = 'done';
        match.endedAt = Date.now();
    }
    await persistMatch(match, { immediate: true });
    if (!empty) toast('Match saved to History');

    match = null;
    resetUI();
    renderLogs();
    updateTimerDisplay();
    updateTimerButton();
    $('logHistoryContainer').classList.remove('fullscreen-logs');
    refreshResumeBanner();
    refreshHistoryCount();
    show('setupScreen');
}

async function refreshHistoryCount() {
    const done = await store.getCompletedMatches();
    $('historyCountDisplay').textContent = done.length;
}

async function openHistory() {
    await renderHistory();
    show('historyScreen');
}
function closeHistory() { refreshResumeBanner(); show('setupScreen'); }

async function renderHistory() {
    const done = await store.getCompletedMatches();
    $('historyCountDisplay').textContent = done.length;
    const list = $('historyList');
    if (done.length === 0) {
        list.innerHTML = `<p class="text-center text-slate-500 text-xs mt-10">No finished matches yet.<br>Use “End Match &amp; Save” after a game.</p>`;
        return;
    }
    list.innerHTML = done.map(m => {
        const c = m.config;
        const k = computeCounters(m.logs);
        const decisions = m.logs.filter(l => l.kind === 'decision');
        const correct = decisions.filter(l => l.evaluation === 'Correct').length;
        const incorrect = decisions.filter(l => l.evaluation === 'Incorrect' || l.evaluation === 'Missed').length;
        const d = new Date(m.createdAt);
        return `
        <button data-id="${m.id}" class="history-item w-full text-left bg-slate-900/60 border border-slate-800/80 rounded-2xl p-3.5 flex flex-col gap-1.5">
            <div class="flex justify-between items-center gap-2">
                <span class="text-xs font-black text-slate-100 truncate">
                    <span class="inline-block w-2.5 h-2.5 rounded-full align-middle mr-1" style="background:${escapeHTML(c.teamAColor)}"></span>${escapeHTML(c.teamAName)}
                    <span class="text-slate-500 mx-1">v</span>
                    <span class="inline-block w-2.5 h-2.5 rounded-full align-middle mr-1" style="background:${escapeHTML(c.teamBColor)}"></span>${escapeHTML(c.teamBName)}
                </span>
                <span class="font-mono text-sm font-black text-green-400 shrink-0">${k.scoreHome} – ${k.scoreAway}</span>
            </div>
            <div class="flex justify-between text-[11px] text-slate-400">
                <span>${d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })} · Ref ${escapeHTML(c.refName)}</span>
                <span class="shrink-0">${m.logs.length} events · <span class="text-green-400">${correct}✓</span> <span class="text-orange-400">${incorrect}✗</span></span>
            </div>
        </button>`;
    }).join('');
}

$('historyList').addEventListener('click', async (e) => {
    const item = e.target.closest('.history-item');
    if (!item) return;
    const m = await store.getMatch(item.dataset.id);
    if (m) openDetail(m);
});

function openDetail(m) {
    detailMatch = m;
    const c = m.config;
    const k = computeCounters(m.logs);
    const decisions = m.logs.filter(l => l.kind === 'decision');
    const correct = decisions.filter(l => l.evaluation === 'Correct').length;
    const incorrect = decisions.filter(l => l.evaluation === 'Incorrect' || l.evaluation === 'Missed').length;
    const cmis = m.logs.filter(l => l.cmi === 'YES').length;

    $('detailTitle').textContent = `${c.teamAName} ${k.scoreHome} – ${k.scoreAway} ${c.teamBName}`;
    $('detailSubtitle').textContent = `${new Date(m.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} · REF ${c.refName} · AR1 ${c.ar1Name} · AR2 ${c.ar2Name}`;
    const stat = (label, val, cls) => `<div class="bg-slate-900/60 border border-slate-800 rounded-xl py-2"><span class="text-[11px] text-slate-500 block font-black">${label}</span><span class="text-base font-black ${cls}">${val}</span></div>`;
    $('detailSummary').innerHTML =
        stat('Fouls', k.totalFouls, 'text-slate-200') +
        stat('Correct', correct, 'text-green-400') +
        stat('Incorrect', incorrect, 'text-orange-400') +
        stat('CMI', cmis, 'text-red-400');
    $('detailLogList').innerHTML = withRunningScore(m.logs).slice().reverse().map(l => logRowHTML(l, { swipe: false })).join('');
    show('detailScreen');
}

async function closeDetail() { detailMatch = null; await renderHistory(); show('historyScreen'); }
function exportDetailCSV() { downloadCSV(detailMatch); }

async function deleteDetailMatch() {
    if (!detailMatch) return;
    if (!confirm('Delete this match from History on all your devices? This cannot be undone.')) return;
    detailMatch.deleted = true;
    detailMatch.logs = [];
    await persistMatch(detailMatch, { immediate: true });
    toast('Match deleted');
    await closeDetail();
}

function reuseDetailSetup() {
    if (!detailMatch) return;
    if (match) { toast('Finish the current match first'); return; }
    config = withDefaults(detailMatch.config);
    writeSetupForm(config);
    detailMatch = null;
    $('presetStatus').textContent = 'Crew and teams copied from History.';
    show('setupScreen');
}

// ---------------- RefEval summary ----------------
let reMatch = null;      // match shown on the RefEval screen
let reOrigin = null;     // screen to return to
let reSaveTimer = null;

function openRefEvalLive() {
    if (!match) return;
    if (match.logs.length === 0) { toast('Log some events first'); return; }
    $('logHistoryContainer').classList.remove('fullscreen-logs');
    openRefEval(match, 'matchScreen');
}
function openRefEvalDetail() { if (detailMatch) openRefEval(detailMatch, 'detailScreen'); }

function openRefEval(m, origin) {
    reMatch = m;
    reOrigin = origin;
    m.refeval = m.refeval || { gameDifficulty: 'Normal', sections: {} };
    m.refeval.sections = m.refeval.sections || {};
    const c = m.config;
    $('refevalSubtitle').textContent = `${c.teamAName} vs ${c.teamBName} · ${new Date(m.createdAt).toLocaleDateString()}`;
    renderRefEval();
    show('refevalScreen');
    $('refevalBody').scrollTop = 0;
}

function closeRefEval() {
    flushRefEvalSave();
    const origin = reOrigin;
    if (origin === 'detailScreen' && detailMatch) openDetail(detailMatch);
    else if (origin === 'matchScreen' && match) { renderLogs(); show('matchScreen'); }
    else show('setupScreen');
    reMatch = null;
}

function scheduleRefEvalSave() {
    clearTimeout(reSaveTimer);
    reSaveTimer = setTimeout(flushRefEvalSave, 600);
}
function flushRefEvalSave() {
    clearTimeout(reSaveTimer);
    if (reMatch) persistMatch(reMatch);
}

const selectHTML = (options, value, attrs, { blank } = {}) => {
    const opts = (blank ? [`<option value="">${escapeHTML(blank)}</option>`] : [])
        .concat(options.map(o => `<option value="${escapeHTML(o)}"${o === value ? ' selected' : ''}>${escapeHTML(o)}</option>`));
    return `<select ${attrs} class="re-input w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-2 text-[11px] text-slate-100 font-medium focus:outline-none focus:border-green-400">${opts.join('')}</select>`;
};
const fieldLabel = (t) => `<span class="text-[11px] font-black text-slate-500 block mb-1">${t}</span>`;
const textareaHTML = (value, attrs, rows = 4) => `<textarea ${attrs} rows="${rows}" class="re-input w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-xs text-slate-100 font-medium focus:outline-none focus:border-green-400 resize-y">${escapeHTML(value)}</textarea>`;

function renderRefEval() {
    const m = reMatch;
    const c = m.config;
    const parts = [];

    parts.push(`
        <div class="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-3.5 flex flex-col gap-2">
            <p class="text-[11px] text-slate-400 leading-snug">Values below use the exact RefEval option names. Adjust anything, then copy each official's section into the matching RefEval form. Edits save automatically.</p>
            <div>${fieldLabel('Game Difficulty')}${selectHTML(RE.GAME_DIFFICULTY, m.refeval.gameDifficulty || 'Normal', 'data-scope="game"')}</div>
        </div>`);

    for (const role of RE.activeRoles(m)) {
        const s = RE.sectionState(m, role);
        const cats = RE.listFor(RE.CATEGORIES, role);
        const roleLogs = m.logs.filter(l => l.kind === 'decision' && RE.roleOf(l) === role);
        const cmis = roleLogs.filter(l => l.cmi === 'YES');
        const cres = roleLogs.filter(RE.isCreCandidate);
        const sec = [];

        sec.push(`
            <div class="flex items-center justify-between gap-2">
                <div class="min-w-0">
                    <span class="text-[11px] font-black text-green-400 block">${RE.ROLE_LABEL[role]}</span>
                    <span class="text-sm font-black text-slate-100 truncate block">${escapeHTML(RE.officialName(c, role))}</span>
                </div>
                <button data-copy-role="${role}" class="bg-slate-800 border border-slate-700 text-slate-200 font-bold text-[11px] px-3 py-1.5 rounded-lg shrink-0">Copy</button>
            </div>`);

        if (cats.length) {
            sec.push(`<div>${fieldLabel('General Performance (your score range)')}<div class="grid grid-cols-2 gap-2">` +
                cats.map(cat => `<label class="block"><span class="text-[11px] text-slate-400 block mb-0.5">${escapeHTML(cat)}</span>${selectHTML(RE.SCORE_RANGES, s.categories[cat] || '', `data-scope="cat" data-role="${role}" data-key="${escapeHTML(cat)}"`, { blank: '—' })}</label>`).join('') +
                `</div></div>`);
        }

        sec.push(`<div>${fieldLabel('Positive Areas')}${textareaHTML(s.positive, `data-scope="section" data-role="${role}" data-key="positive"`)}</div>`);
        sec.push(`<div>${fieldLabel('Areas for Development')}${textareaHTML(s.development, `data-scope="section" data-role="${role}" data-key="development"`)}</div>`);

        if (role === 'REF') {
            const em = RE.eventMetrics(m.logs);
            const cell = (v) => `<td class="py-1.5 text-center font-mono font-black text-slate-100">${v}</td>`;
            sec.push(`<div>${fieldLabel('Event Metrics')}
                <table class="w-full text-[11px] bg-slate-950 border border-slate-800 rounded-lg overflow-hidden">
                    <thead><tr class="text-slate-500"><th class="text-left p-1.5"></th><th class="p-1.5">Correctly Given</th><th class="p-1.5">Incorrectly Given</th><th class="p-1.5">Incorrectly Not Given</th></tr></thead>
                    <tbody>
                        <tr class="border-t border-slate-800"><td class="p-1.5 text-slate-300 font-bold">Cautions</td>${cell(em.cautions.correct)}${cell(em.cautions.incorrect)}${cell(em.cautions.missed)}</tr>
                        <tr class="border-t border-slate-800"><td class="p-1.5 text-slate-300 font-bold">Send-Offs</td>${cell(em.sendOffs.correct)}${cell(em.sendOffs.incorrect)}${cell(em.sendOffs.missed)}</tr>
                        <tr class="border-t border-slate-800"><td class="p-1.5 text-slate-300 font-bold">Penalty Kicks</td>${cell(em.penalties.correct)}${cell(em.penalties.incorrect)}${cell(em.penalties.missed)}</tr>
                    </tbody>
                </table></div>`);
        }

        sec.push(`<div>${fieldLabel(`Critical Match Incidents (${cmis.length})`)}` + (cmis.length ? '' : '<p class="text-[11px] text-slate-500 italic">None logged with the CMI flag.</p>') +
            cmis.map(l => {
                const x = RE.cmiFor(l);
                const a = (key) => `data-scope="cmi" data-id="${l.id}" data-key="${key}"`;
                return `<div class="bg-slate-950/60 border border-red-900/40 rounded-xl p-2.5 mb-2 flex flex-col gap-2">
                    <div class="flex justify-between text-[11px]"><span class="font-mono font-black text-red-300">${escapeHTML(x.time)}</span><span class="text-slate-400 truncate ml-2">${escapeHTML(l.incidents)}</span></div>
                    <div>${fieldLabel('Type')}${selectHTML(RE.listFor(RE.CMI_TYPES, role), x.type, a('type'))}</div>
                    <div class="grid grid-cols-2 gap-2">
                        <div>${fieldLabel('Involvement')}${selectHTML(RE.listFor(RE.INVOLVEMENT, role), x.involvement, a('involvement'), { blank: 'Select' })}</div>
                        <div>${fieldLabel('Information')}${selectHTML(RE.listFor(RE.INFORMATION, role), x.information, a('information'), { blank: 'Select' })}</div>
                        <div>${fieldLabel('Difficulty')}${selectHTML(RE.DIFFICULTY, x.difficulty, a('difficulty'))}</div>
                        <div>${fieldLabel('Shared')}${selectHTML(RE.listFor(RE.SHARED, role), x.shared, a('shared'))}</div>
                    </div>
                    <div>${fieldLabel('Difficulty Reason')}${selectHTML(RE.reasonsFor(role, x.difficulty), x.reason, a('reason'))}</div>
                    <div>${fieldLabel('Brief Description')}${textareaHTML(x.description, a('description'), 2)}</div>
                </div>`;
            }).join('') + `</div>`);

        const creTypes = RE.listFor(RE.CRE_TYPES, role);
        if (creTypes.length) {
            sec.push(`<div>${fieldLabel(`Clear Refereeing Errors — candidates (${cres.length})`)}` +
                (cres.length ? '<p class="text-[11px] text-slate-500 mb-1.5">Incorrect or missed decisions that weren\'t CMIs. Pick a type to include one; leave “Not a clear error” to skip.</p>' : '<p class="text-[11px] text-slate-500 italic">No incorrect or missed decisions logged.</p>') +
                cres.map(l => {
                    const x = RE.creFor(l);
                    const a = (key) => `data-scope="cre" data-id="${l.id}" data-key="${key}"`;
                    return `<div class="bg-slate-950/60 border ${x.type ? 'border-orange-800/60' : 'border-slate-800'} rounded-xl p-2.5 mb-2 flex flex-col gap-2">
                        <div class="flex justify-between text-[11px]"><span class="font-mono font-black text-orange-300">${escapeHTML(x.time)}</span><span class="text-slate-400 truncate ml-2">${escapeHTML(l.incidents)} · ${escapeHTML(l.evaluation)}</span></div>
                        <div>${fieldLabel('Type')}${selectHTML(creTypes, x.type, a('type'), { blank: 'Not a clear error' })}</div>
                        ${x.type ? `<div>${fieldLabel('Accuracy/Action')}${selectHTML(RE.CRE_ACCURACY, x.accuracy, a('accuracy'))}</div>
                        <div>${fieldLabel('Brief Description')}${textareaHTML(x.description, a('description'), 2)}</div>` : ''}
                    </div>`;
                }).join('') + `</div>`);
        }

        parts.push(`<section class="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-3.5 flex flex-col gap-3">${sec.join('')}</section>`);
    }

    $('refevalBody').innerHTML = parts.join('');
}

function onRefEvalEdit(e) {
    const el = e.target.closest('[data-scope]');
    if (!el || !reMatch) return;
    const { scope, role, key, id } = el.dataset;
    const v = el.value;
    const m = reMatch;
    let rerender = false;

    if (scope === 'game') m.refeval.gameDifficulty = v;
    else if (scope === 'section' || scope === 'cat') {
        // Only the edited field is stored; untouched text keeps auto-drafting from new log entries.
        const sec = m.refeval.sections[role] = m.refeval.sections[role] || {};
        if (scope === 'section') sec[key] = v;
        else { sec.categories = { ...(sec.categories || {}), [key]: v }; }
    } else if (scope === 'cmi' || scope === 'cre') {
        const log = m.logs.find(l => l.id === id);
        if (!log) return;
        const prop = scope === 'cmi' ? 're' : 'cre';
        log[prop] = { ...(log[prop] || {}), [key]: v };
        if (scope === 'cmi' && key === 'difficulty') { delete log.re.reason; rerender = true; }
        if (scope === 'cre' && key === 'type') rerender = true;
    }
    scheduleRefEvalSave();
    if (rerender && e.type === 'change') {
        const y = $('refevalBody').scrollTop;
        renderRefEval();
        $('refevalBody').scrollTop = y;
    }
}
$('refevalBody').addEventListener('input', (e) => { if (e.target.tagName === 'TEXTAREA') onRefEvalEdit(e); });
$('refevalBody').addEventListener('change', onRefEvalEdit);
$('refevalBody').addEventListener('click', (e) => {
    const b = e.target.closest('[data-copy-role]');
    if (b) copyText(RE.summaryText(reMatch, b.dataset.copyRole), `${RE.ROLE_LABEL[b.dataset.copyRole]} section copied`);
});

async function copyText(text, okMsg) {
    try {
        await navigator.clipboard.writeText(text);
        toast(okMsg || 'Copied');
    } catch {
        // Fallback for browsers that block the async clipboard API
        const ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); toast(okMsg || 'Copied'); } catch { toast('Copy failed: use Share instead'); }
        ta.remove();
    }
}

function copyRefEval() { if (reMatch) { flushRefEvalSave(); copyText(RE.summaryText(reMatch), 'RefEval summary copied'); } }

function shareRefEval() {
    if (!reMatch) return;
    flushRefEvalSave();
    const text = RE.summaryText(reMatch);
    const c = reMatch.config;
    const title = `RefEval – ${c.teamAName} vs ${c.teamBName}`;
    if (navigator.share) navigator.share({ title, text }).catch(() => {});
    else {
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = `${title.replace(/[^\w-]+/g, '_')}.txt`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
}

// ---------------- account / sync UI ----------------
function setSyncStatus(text, tone = 'muted') {
    const el = $('syncStatus');
    el.textContent = text;
    el.className = 'text-[11px] block truncate ' + ({ ok: 'text-green-400', warn: 'text-amber-400', error: 'text-red-400', muted: 'text-slate-400' }[tone] || 'text-slate-400');
}

function renderAccount(u) {
    const btn = $('accountBtn');
    const avatar = $('accountAvatar');
    if (!sync.isConfigured()) {
        $('accountName').textContent = 'Local mode';
        setSyncStatus('Saved on this device only');
        btn.classList.add('hidden');
        return;
    }
    if (u) {
        $('accountName').textContent = u.displayName || u.email;
        avatar.innerHTML = u.photoURL ? `<img src="${escapeHTML(u.photoURL)}" alt="" class="w-full h-full object-cover" referrerpolicy="no-referrer">` : '👤';
        btn.textContent = 'Sign out';
        btn.className = 'text-[11px] font-bold text-slate-400 bg-slate-800 px-3 py-2 rounded-lg border border-slate-700 shrink-0';
    } else {
        $('accountName').textContent = 'Not signed in';
        avatar.textContent = '☁️';
        setSyncStatus('Sign in to sync across devices');
        btn.textContent = 'Sign in';
        btn.className = 'text-[11px] font-bold text-green-400 bg-green-500/10 px-3 py-2 rounded-lg border border-green-500/20 shrink-0';
    }
}

async function handleAccountButton() {
    try {
        if (sync.currentUser()) {
            if (!confirm('Sign out? Your matches stay on this device.')) return;
            await sync.signOutUser();
        } else {
            setSyncStatus('Opening Google sign-in…');
            await sync.signIn();
        }
    } catch (e) {
        console.error(e);
        setSyncStatus('Sign-in failed: ' + (e.code || e.message), 'error');
    }
}

// Two-way merge: newest updatedAt wins per match; deletions travel as tombstones.
async function reconcile() {
    try {
        setSyncStatus('Syncing…');
        const remote = await sync.pullAll();
        if (!remote) return;
        const local = await store.getAllMatchesIncludingDeleted();
        const localById = new Map(local.map(m => [m.id, m]));
        const remoteById = new Map(remote.matches.map(m => [m.id, m]));

        for (const r of remote.matches) {
            const l = localById.get(r.id);
            if (!l || (r.updatedAt || 0) > (l.updatedAt || 0)) await store.putMatch(r);
        }
        for (const l of local) {
            const r = remoteById.get(l.id);
            if (!r || (l.updatedAt || 0) > (r.updatedAt || 0)) sync.pushMatch(l, 0);
        }

        const ls = store.getSettings();
        if (remote.settings && (remote.settings.updatedAt || 0) > ls.updatedAt) {
            store.setSettings({ preset: remote.settings.preset ?? ls.preset, lifetimeMatches: remote.settings.lifetimeMatches ?? ls.lifetimeMatches, updatedAt: remote.settings.updatedAt }, { touch: false });
        } else if (ls.updatedAt > 0) {
            sync.pushSettings(ls);
        }

        // Pick up a live match started on another device (only if none open here)
        if (!match) {
            const live = await store.getLiveMatch();
            if (live) { match = live; config = withDefaults(live.config); }
        } else {
            const fresh = await store.getMatch(match.id);
            if (fresh && fresh.updatedAt > match.updatedAt) { match = fresh; if (!$('matchScreen').classList.contains('hidden')) resumeLiveMatch(); }
            if (fresh && (fresh.deleted || fresh.status === 'done')) { match = null; show('setupScreen'); }
        }

        updateMatchCounterUI();
        refreshPresetStatus();
        refreshResumeBanner();
        refreshHistoryCount();
        if (!$('historyScreen').classList.contains('hidden')) renderHistory();
        setSyncStatus('Synced', 'ok');
    } catch (e) {
        console.error('reconcile', e);
        setSyncStatus(navigator.onLine ? 'Sync error: ' + (e.code || e.message) : 'Offline: will sync later', navigator.onLine ? 'error' : 'warn');
    }
}

// ---------------- lifecycle ----------------
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
        if (match) store.putMatch(match);
        sync.flushPending();
    } else {
        updateTimerDisplay();
        if (match && match.runStartedAt) requestWakeLock();
        if (sync.currentUser()) reconcile();
    }
});
window.addEventListener('online', () => { if (sync.currentUser()) reconcile(); });
window.addEventListener('offline', () => { if (sync.currentUser()) setSyncStatus('Offline: saving on device', 'warn'); });

async function boot() {
    $('appVersion').textContent = `v${APP_VERSION}`;
    applyTheme(store.getTheme());
    updateColorNames();
    updateMatchCounterUI();
    refreshPresetStatus();

    match = await store.getLiveMatch();
    if (match) {
        config = withDefaults(match.config);
        writeSetupForm(config);
        resumeLiveMatch(); // reopen straight into the dashboard after a reload / crash
    }
    refreshResumeBanner();
    refreshHistoryCount();

    renderAccount(null);
    sync.initSync({
        onUser: (u) => { renderAccount(u); if (u) reconcile(); },
        onStatus: setSyncStatus
    });

    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('sw.js').catch(err => console.warn('SW registration failed', err));
    }
}

// Expose handlers used by inline onclick attributes
Object.assign(window, {
    promptSetMatchCounter, savePreset, loadPreset, commitSetup, goBackToSetup, resumeLiveMatch,
    toggleTheme, toggleTimer, openTimerModal, closeTimerModal, saveTimerModal,
    selectSingleWho, selectSingleRating, toggleMulti, clearMulti, toggleCMI,
    handleFoulToggle, handleGoalToggle, handleOffsideToggle, handleCMIToggle, toggleMoreIncidents,
    selectDifficulty, selectFoulTeam, logEvent, toggleFullscreenLogs, exportLiveCSV, endMatch,
    closeEditNoteModal, saveEditNoteModal,
    openHistory, closeHistory, closeDetail, exportDetailCSV, deleteDetailMatch, reuseDetailSetup,
    openRefEvalLive, openRefEvalDetail, closeRefEval, copyRefEval, shareRefEval,
    submitEvent, toggleVoice, undoVoice,
    handleAccountButton
});

boot();
