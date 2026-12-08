// Gemini voice commands (Firebase AI Logic). Records a short clip with the
// phone's mic, then asks Gemini – told it's listening to a soccer assessor and
// which teams are playing – to return the incident as structured fields.

import { SDK, getFirebaseApp, isConfigured } from './sync.js';
import { geminiModels } from './firebase-config.js';

let ai = null;          // { mod, ai }
let workingModel = null;

export const geminiAvailable = () => isConfigured() && navigator.onLine && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && !!(window.AudioContext || window.webkitAudioContext);

async function loadAI() {
    if (ai) return ai;
    const [app, mod] = await Promise.all([getFirebaseApp(), import(`${SDK}/firebase-ai.js`)]);
    ai = { mod, inst: mod.getAI(app, { backend: new mod.AgentPlatformBackend() }) };
    return ai;
}
// Start loading early so the first command isn't slowed by downloads
export function warmUp() { if (isConfigured() && navigator.onLine) loadAI().catch(() => {}); }

// ---------------- recording (16 kHz mono WAV, which Gemini accepts on every platform) ----------------
// Stops automatically after ~1.1 s of quiet once you've started talking, or after 8 s.
export function record({ onReady, onLevel, onSpeechStart } = {}) {
    let stopFn = null;
    const done = new Promise(async (resolve, reject) => {
        let stream, ctx, src, proc;
        const chunks = [];
        let stopped = false, spoke = false, lastLoud = 0, started = performance.now();
        const finish = (cancel) => {
            if (stopped) return; stopped = true;
            try { proc && proc.disconnect(); src && src.disconnect(); } catch {}
            try { stream && stream.getTracks().forEach(t => t.stop()); } catch {}
            const rate = ctx ? ctx.sampleRate : 48000;
            try { ctx && ctx.close(); } catch {}
            if (cancel || !spoke) { resolve(null); return; }
            resolve(encodeWav(chunks, rate, 16000));
        };
        stopFn = (cancel) => finish(cancel);
        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
            if (stopped) { stream.getTracks().forEach(t => t.stop()); return; }
            const AC = window.AudioContext || window.webkitAudioContext;
            ctx = new AC();
            if (ctx.state === 'suspended') await ctx.resume();
            src = ctx.createMediaStreamSource(stream);
            proc = ctx.createScriptProcessor(4096, 1, 1);
            let noiseFloor = 0.01;
            proc.onaudioprocess = (e) => {
                if (stopped) return;
                const data = e.inputBuffer.getChannelData(0);
                chunks.push(new Float32Array(data));
                let sum = 0; for (let i = 0; i < data.length; i += 4) sum += data[i] * data[i];
                const rms = Math.sqrt(sum / (data.length / 4));
                const now = performance.now();
                if (now - started < 400) noiseFloor = Math.max(noiseFloor, rms * 1.2); // learn background noise
                const loud = rms > Math.max(0.02, noiseFloor * 2.2);
                onLevel && onLevel(Math.min(1, rms * 8));
                if (loud) { if (!spoke) { spoke = true; onSpeechStart && onSpeechStart(); } lastLoud = now; }
                if (spoke && now - lastLoud > 1100) finish(false);
                if (now - started > 8000) finish(false);
                if (!spoke && now - started > 6000) finish(true); // nothing said
            };
            src.connect(proc); proc.connect(ctx.destination);
            onReady && onReady();
        } catch (e) { finish(true); reject(e); }
    });
    return { done, stop: () => stopFn && stopFn(false), cancel: () => stopFn && stopFn(true) };
}

function encodeWav(chunks, inRate, outRate) {
    const total = chunks.reduce((n, c) => n + c.length, 0);
    const input = new Float32Array(total);
    let o = 0; for (const c of chunks) { input.set(c, o); o += c.length; }
    const ratio = inRate / outRate;
    const outLen = Math.floor(input.length / ratio);
    const pcm = new Int16Array(outLen);
    for (let i = 0; i < outLen; i++) {
        const start = Math.floor(i * ratio), end = Math.min(input.length, Math.floor((i + 1) * ratio));
        let s = 0; for (let j = start; j < end; j++) s += input[j];
        const v = Math.max(-1, Math.min(1, s / Math.max(1, end - start)));
        pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
    const buf = new ArrayBuffer(44 + pcm.length * 2);
    const dv = new DataView(buf);
    const w = (off, str) => { for (let i = 0; i < str.length; i++) dv.setUint8(off + i, str.charCodeAt(i)); };
    w(0, 'RIFF'); dv.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, outRate, true); dv.setUint32(28, outRate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    w(36, 'data'); dv.setUint32(40, pcm.length * 2, true);
    new Int16Array(buf, 44).set(pcm);
    return new Blob([buf], { type: 'audio/wav' });
}

const toBase64 = (blob) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.onerror = rej;
    r.readAsDataURL(blob);
});

// ---------------- understanding ----------------
const INCIDENTS = ['Foul', 'Offside', 'No Flag', 'Advantage', 'Penalty', 'Yellow', '2nd Yellow', 'Red', 'Mistaken ID', 'Goal'];

function schema(S) {
    return S.object({
        properties: {
            heard: S.string({ description: 'Exact words the speaker said' }),
            incidents: S.array({ items: S.enumString({ enum: INCIDENTS }) }),
            team: S.enumString({ enum: ['home', 'away', 'none'] }),
            player: S.string({ description: 'Shirt number if said, else empty' }),
            official: S.enumString({ enum: ['REF', 'AR1', 'AR2', '4th', 'none'] }),
            rating: S.enumString({ enum: ['Correct', 'Incorrect', 'Missed', 'none'] }),
            difficulty: S.enumString({ enum: ['Routine', 'Difficult', 'Impossible', 'none'] }),
            cmi: S.boolean(),
            note: S.string({ description: 'Any extra comment, else empty' })
        },
        optionalProperties: ['player', 'note']
    });
}

function instructions(config) {
    return [
        'You transcribe and structure short voice notes spoken by a soccer referee assessor during a match.',
        'Step 1: write exactly what was said in "heard". The speaker almost always uses this small vocabulary, so when a sound is unclear pick the closest of these words:',
        'foul, offside, no flag, flag down, stayed down, advantage, penalty, PK, yellow card, caution, booking, second yellow, red card, send off, sent off, mistaken identity, goal,',
        'home team, away team, home, away, number, player, referee, ref, AR1, AR2, assistant one, assistant two, fourth official,',
        'correct, good call, incorrect, wrong, missed, routine, difficult, impossible, CMI, note.',
        `Team names and kit colours: home team "${config.teamAName}" (${config.teamAColorName || 'colour unknown'}), away team "${config.teamBName}" (${config.teamBColorName || 'colour unknown'}). The speaker may name a team by side, by name, or by kit colour ("blue team").`,
        `Officials' names, only relevant if spoken: referee ${config.refName}, AR1 ${config.ar1Name}, AR2 ${config.ar2Name}, fourth official ${config.fourthName}. Do not insert names that were not said.`,
        'Step 2: fill the fields. "Yellow card"/"caution"/"booking" = Yellow; "red card"/"send off" = Red; "second yellow" = 2nd Yellow; "PK" = Penalty; "flag down"/"no flag"/"stayed down" = No Flag (also add Offside).',
        'Only include what was actually said. Use "none" for enum fields not mentioned and an empty string for player/note when not said; never guess a difficulty or rating. "cmi" is true only if they say CMI or critical. Anything after the word "note" goes in note.'
    ].join('\n');
}

async function callModel(name, parts, config) {
    const { mod, inst } = await loadAI();
    const model = mod.getGenerativeModel(inst, {
        model: name,
        systemInstruction: instructions(config),
        generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: schema(mod.Schema),
            temperature: 0,
            thinkingConfig: { thinkingLevel: mod.ThinkingLevel.MINIMAL }
        }
    });
    const res = await model.generateContent(parts);
    return JSON.parse(res.response.text());
}

export async function understand(wavBlob, config) {
    const parts = [
        { inlineData: { mimeType: 'audio/wav', data: await toBase64(wavBlob) } },
        { text: 'Extract the incident from this clip.' }
    ];
    const order = workingModel ? [workingModel, ...geminiModels.filter(m => m !== workingModel)] : geminiModels;
    let lastErr;
    for (const name of order) {
        try {
            const out = await callModel(name, parts, config);
            workingModel = name;
            return out;
        } catch (e) {
            lastErr = e;
            // try the next model only for "model not found / unsupported" style errors
            if (!/not found|404|unsupported|invalid argument|thinking/i.test(String(e && (e.message || e)))) break;
        }
    }
    throw lastErr;
}

// Convert Gemini's answer to the same shape as voice.parseCommand()
export function toCommand(out) {
    const what = (out.incidents || []).filter(i => INCIDENTS.includes(i));
    if (what.includes('No Flag') && !what.includes('Offside')) what.push('Offside');
    if (what.includes('Goal') && what.includes('Foul') && what.length === 2) what.splice(what.indexOf('Foul'), 1);
    const who = { REF: 'Ref', AR1: 'AR1', AR2: 'AR2', '4th': '4th' }[out.official] || null;
    const p = {
        who,
        what,
        team: out.team === 'home' ? 'A' : out.team === 'away' ? 'B' : null,
        player: (String(out.player || '').match(/\d{1,2}/) || [null])[0],
        rating: ['Correct', 'Incorrect', 'Missed'].includes(out.rating) ? out.rating : null,
        difficulty: { Routine: 'RTN', Difficult: 'DIF', Impossible: 'IMP' }[out.difficulty] || null,
        cmi: !!out.cmi,
        note: /^(none|n\/a|null)?$/i.test((out.note || '').trim()) ? '' : out.note.trim(),
        raw: out.heard || ''
    };
    if (what.some(i => ['Penalty', 'Red', '2nd Yellow'].includes(i)) || (what.includes('Offside') && what.includes('Goal'))) p.cmi = true;
    p.recognized = what.length > 0;
    return p;
}
