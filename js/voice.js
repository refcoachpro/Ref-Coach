// Voice commands: turns a spoken phrase like "yellow card number 16 blue team"
// into the same selections the buttons make. Works on the browser's speech
// recognizer, and the same parser also reads typed / keyboard-dictated text.

// ---------- jersey colour names (so "blue team" finds the right side) ----------
const PALETTE = [
    ['red', '#dc2626'], ['maroon', '#7f1d1d'], ['orange', '#f97316'], ['yellow', '#facc15'], ['gold', '#d4a017'],
    ['green', '#16a34a'], ['lime', '#84cc16'], ['teal', '#0d9488'], ['sky blue', '#38bdf8'], ['light blue', '#93c5fd'],
    ['blue', '#2563eb'], ['navy', '#1e3a8a'], ['purple', '#7e22ce'], ['pink', '#ec4899'], ['white', '#ffffff'],
    ['grey', '#9ca3af'], ['black', '#111111'], ['brown', '#78350f']
];
// Spoken words that should match each palette name
const COLOR_WORDS = {
    red: ['red', 'reds', 'scarlet', 'crimson'], maroon: ['maroon', 'burgundy', 'red'], orange: ['orange'],
    yellow: ['yellow', 'gold'], gold: ['gold', 'yellow'], green: ['green', 'greens'], lime: ['lime', 'green'],
    teal: ['teal', 'turquoise', 'green'], 'sky blue': ['sky blue', 'light blue', 'blue'], 'light blue': ['light blue', 'sky blue', 'blue'],
    blue: ['blue', 'blues', 'royal'], navy: ['navy', 'dark blue', 'blue'], purple: ['purple', 'violet'], pink: ['pink'],
    white: ['white', 'whites'], grey: ['grey', 'gray', 'silver'], black: ['black', 'blacks'], brown: ['brown']
};

const hexToRgb = (h) => { const x = h.replace('#', ''); return [0, 2, 4].map(i => parseInt(x.substr(i, 2), 16)); };
export function colorName(hex) {
    try {
        const [r, g, b] = hexToRgb(hex);
        let best = null, bestD = Infinity;
        for (const [name, ph] of PALETTE) {
            const [pr, pg, pb] = hexToRgb(ph);
            const d = (r - pr) ** 2 * 0.3 + (g - pg) ** 2 * 0.59 + (b - pb) ** 2 * 0.11;
            if (d < bestD) { bestD = d; best = name; }
        }
        return best;
    } catch { return null; }
}

// ---------- number words ----------
const ONES = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
function wordsToDigits(s) {
    return s
        .replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[\s-]+(one|two|three|four|five|six|seven|eight|nine)\b/g, (_, t, o) => String(TENS[t] + ONES[o]))
        .replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b/g, (_, t) => String(TENS[t]))
        .replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)\b/g, (_, o) => String(ONES[o]));
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------- common mishearings ----------
// Browser speech engines have no idea this is football, so short words like
// "foul" and "goal" come back as everyday words. Map the usual suspects back.
const SOUND_ALIKES = [
    // foul
    [/\b(?:bow|bowl|bowls|fowl|fowls|foal|fall|full|howl|fool|file|foll|fault|vowel|towel|cowl|owl|fouls)\b/g, 'foul'],
    // goal
    [/\b(?:gold|golds|gol|goals|cold|coal|gall|gal|ghoul|gaul|go all|whole|bowl's)\b/g, 'goal'],
    // away / away team
    [/\b(?:hunting|a weighed|a weigh|away's|aweigh|always|anyway|a wait|await|weigh team|way team)\b/g, 'away'],
    [/\bgoal\s+(?:in|on)\s+team\b/g, 'goal away team'],
    // home
    [/\b(?:hum|holm|homes|hone|ohm|om|whom|foam|comb)\b(?=\s+(?:team|side)\b)/g, 'home'],
    [/\b(?:home's|homie|homey)\b/g, 'home'],
    // team
    [/\b(?:teem|teen|tim|tame|deem|team's|teams)\b/g, 'team'],
    // offside
    [/\b(?:upside|outside|off-side|of side|offsite|off site|offsides)\b/g, 'offside'],
    // cards
    [/\b(?:hello|jello|yello|yellow's|mellow)\b/g, 'yellow'],
    [/\b(?:read|reed|rad|bread)\s+(card|car|cards)\b/g, 'red card'],
    [/\b(?:cushion|caution's|kosher|portion)\b/g, 'caution'],
    // penalty
    [/\b(?:penalties|penalty's|penny|plenty)\b/g, 'penalty'],
    // offside "no flag"
    [/\bno flake\b|\bnot flag\b/g, 'no flag'],
    // correct / missed
    [/\b(?:corrected|correctly|kerect)\b/g, 'correct'],
    [/\b(?:mist|missed it|mest)\b/g, 'missed']
];
function fixSoundAlikes(s) {
    let out = s;
    for (const [re, rep] of SOUND_ALIKES) out = out.replace(re, rep);
    return out;
}

// How complete a parse is, so we can pick the best of several speech alternatives
export function scoreParse(p) {
    if (!p.recognized) return 0;
    return p.what.length * 3 + (p.team ? 2 : 0) + (p.player ? 1 : 0) + (p.rating ? 1 : 0) + (p.who ? 1 : 0) + (p.difficulty ? 0.5 : 0);
}

// ---------- main parser ----------
// Returns { who, what[], team, player, rating, difficulty, cmi, note, recognized }
export function parseCommand(raw, config) {
    const result = { who: null, what: [], team: null, player: null, rating: null, difficulty: null, cmi: false, note: '', recognized: false, raw };
    if (!raw || !raw.trim()) return result;

    let s = ' ' + raw.toLowerCase().replace(/[’']/g, "'").replace(/[,.!?;]/g, ' ').replace(/\s+/g, ' ') + ' ';

    // Free-text note: everything after "note"/"notes"/"comment"
    const noteM = s.match(/\b(?:note|notes|comment|comments)\b[:\s]*(.*)$/);
    if (noteM) { result.note = raw.slice(raw.toLowerCase().search(/\b(?:note|notes|comment|comments)\b/)).replace(/^\s*(note|notes|comment|comments)\s*:?\s*/i, '').trim(); s = s.slice(0, noteM.index) + ' '; }

    s = fixSoundAlikes(s);

    // "AR 1" / "assistant one" before digits are turned into player numbers
    s = s.replace(/\b(?:a\s?r|assistant(?: referee)?|line(?:s)?(?:man|woman|person)?|lino|flag)\s*(?:#|number\s*)?(1|one|won)\b/g, ' __ar1__ ')
         .replace(/\b(?:a\s?r|assistant(?: referee)?|line(?:s)?(?:man|woman|person)?|lino|flag)\s*(?:#|number\s*)?(2|two|to|too)\b/g, ' __ar2__ ')
         .replace(/\b(?:4th|fourth|forth)(?: official)?\b/g, ' __4th__ ')
         // Card phrases become tokens first, so "red card" / "yellow card" are never mistaken for a team colour
         .replace(/\b(?:2nd|second|two|2)[\s-]*(?:yellow[\s-]*(?:cards?|car)?|yellowcards?|cautions?|bookings?|bookable offen[cs]e)\b|\bsecond[\s-]?yellow\b|\bdouble[\s-]?yellow\b|\btwo[\s-]?yellows\b/g, ' __2y__ ')
         .replace(/\b(?:red[\s-]*(?:cards?|car|carded)|redcards?|straight[\s-]?red|send(?:ing)?[\s-]?(?:him |her |them |the player )?off|sendoff|sent[\s-]?off|dismiss(?:al|ed)?|eject(?:ion|ed)?|expelled)\b/g, ' __rc__ ')
         .replace(/\b(?:yellow[\s-]*(?:cards?|car|carded)|yellowcards?|yellowed|caution(?:ed|s)?|book(?:ed|ing|ings)?)\b/g, ' __yc__ ');

    s = wordsToDigits(s);

    // ---- team (do this before card colours so "red team" isn't read as a red card) ----
    const teams = [
        { key: 'A', name: (config.teamAName || 'Home').toLowerCase(), color: colorName(config.teamAColor || '#3b82f6'), side: ['home', 'hometeam', 'host', 'hosts', 'host team', 'local'] },
        { key: 'B', name: (config.teamBName || 'Away').toLowerCase(), color: colorName(config.teamBColor || '#ef4444'), side: ['away', 'awayteam', 'a way', 'visitor', 'visitors', 'visiting', 'visiting team', 'guest', 'guests', 'road', 'road team'] }
    ];
    const colorWordsFor = (t) => (COLOR_WORDS[t.color] || [t.color]).filter(Boolean);
    const otherColorWords = (t) => colorWordsFor(teams.find(x => x !== t));
    const tryTeam = (pattern) => { const m = s.match(pattern); if (m) { s = s.replace(m[0], ' '); return true; } return false; };

    for (const t of teams) {
        if (result.team) break;
        const nameParts = [t.name, ...t.name.split(' ').filter(w => w.length > 3 && !['team', 'club', 'united', 'city', 'soccer', 'football'].includes(w))];
        const sideRe = new RegExp(`\\b(?:${t.side.map(esc).join('|')})(?:\\s+(?:team|side))?\\b`);
        const nameRe = new RegExp(`\\b(?:${nameParts.map(esc).join('|')})\\b`);
        // colour only counts as a team when followed by team/side/shirts or preceded by "for"/"by"/"against",
        // and only if the other team's colour doesn't share the word
        const cw = colorWordsFor(t).filter(w => !otherColorWords(t).includes(w));
        const colorRe = cw.length ? new RegExp(`\\b(?:(?:for|by|on|to|against)\\s+(?:the\\s+)?(?:${cw.map(esc).join('|')})(?:\\s+(?:team|side|shirts?|jerseys?|kits?))?|(?:${cw.map(esc).join('|')})\\s+(?:team|side|shirts?|jerseys?|kits?))\\b`) : null;
        if (tryTeam(sideRe) || tryTeam(nameRe) || (colorRe && tryTeam(colorRe))) result.team = t.key;
    }
    // Bare colour word as a last resort, when it isn't a card colour
    if (!result.team) {
        for (const t of teams) {
            const cw = colorWordsFor(t).filter(w => !otherColorWords(t).includes(w) && !['yellow', 'red', 'gold', 'reds'].includes(w));
            if (cw.length && tryTeam(new RegExp(`\\b(?:${cw.map(esc).join('|')})\\b`))) { result.team = t.key; break; }
        }
    }

    // ---- official ----
    if (s.includes('__ar1__')) result.who = 'AR1';
    else if (s.includes('__ar2__')) result.who = 'AR2';
    else if (s.includes('__4th__')) result.who = '4th';
    else if (/\b(?:ref|referee|center|centre|cr)\b/.test(s)) result.who = 'Ref';

    // ---- player number ----
    const numM = s.match(/(?:#|\bnumber\s*|\bno\.?\s+|\bplayer\s*)(\d{1,2})\b/) || s.match(/\b(\d{1,2})\b/);
    if (numM) { result.player = numM[1]; s = s.replace(numM[0], ' '); }

    // ---- incidents ----
    const what = new Set();
    const add = (v) => what.add(v);
    if (s.includes('__2y__')) add('2nd Yellow');
    if (!what.has('2nd Yellow') && (s.includes('__rc__') || /\bred\b/.test(s))) add('Red');
    if (!what.has('2nd Yellow') && !what.has('Red') && (s.includes('__yc__') || /\b(?:yellow|card(?:ed)?)\b/.test(s))) add('Yellow');
    if (/\b(?:penalty(?: kick)?|pk|p k|spot kick)\b/.test(s)) add('Penalty');
    if (/\b(?:goal|scored|scores|score)\b/.test(s) && !/\b(?:goal\s*kick|goalkeeper|goalie|goal\s*line)\b/.test(s)) add('Goal');
    if (/\boff\s?sides?\b/.test(s)) add('Offside');
    if (/\b(?:no flag|flag down|stayed down|kept (?:the )?flag down|didn'?t flag|onside)\b/.test(s)) { add('Offside'); add('No Flag'); }
    if (/\badvantage\b/.test(s)) add('Advantage');
    if (/\bmistaken(?: id| identity)?\b|\bwrong player\b/.test(s)) add('Mistaken ID');
    if (/\b(?:foul|fouled|free kick|fk|tripp?(?:ed|ing)?|push(?:ed)?|holding|handball|hand ball)\b/.test(s)) add('Foul');
    if (/\b(?:cmi|critical)\b/.test(s)) result.cmi = true;

    // Goal and foul are mutually exclusive in the app (a goal is logged on its own)
    if (what.has('Goal') && what.has('Foul') && what.size === 2) what.delete('Foul');
    result.what = [...what];

    // ---- rating ----
    if (/\b(?:missed|miss|no call|should have|should've|not given|didn'?t (?:call|give))\b/.test(s)) result.rating = 'Missed';
    else if (/\b(?:incorrect|wrong|bad call|mistake|error|not correct)\b/.test(s)) result.rating = 'Incorrect';
    else if (/\b(?:correct|good call|right call|great call|good decision|accurate|spot on|well done)\b/.test(s)) result.rating = 'Correct';

    // ---- difficulty ----
    if (/\b(?:impossible|no chance)\b/.test(s)) result.difficulty = 'IMP';
    else if (/\b(?:difficult|hard|tough|tight|close)\b/.test(s)) result.difficulty = 'DIF';
    else if (/\b(?:routine|easy|simple|clear|obvious)\b/.test(s)) result.difficulty = 'RTN';

    // Auto-CMI rules (same as tapping the buttons)
    if (result.what.some(i => ['Penalty', 'Red', '2nd Yellow'].includes(i)) || (result.what.includes('Offside') && result.what.includes('Goal'))) result.cmi = true;

    result.recognized = result.what.length > 0;
    return result;
}

// Short human readout of a parse, e.g. "Yellow · Blue (#16) · Correct"
export function describe(p, config) {
    const team = p.team === 'A' ? config.teamAName : p.team === 'B' ? config.teamBName : null;
    const bits = [];
    if (p.who && p.who !== 'Ref') bits.push(p.who);
    bits.push(p.what.filter(w => w !== 'No Flag').join(' + ') + (p.what.includes('No Flag') ? ' (flag down)' : ''));
    if (team) bits.push(team);
    if (p.player) bits.push(`#${p.player}`);
    if (p.rating) bits.push(p.rating);
    if (p.cmi) bits.push('CMI');
    return bits.filter(Boolean).join(' · ');
}

// ---------- speech recognition wrapper ----------
const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
export const voiceSupported = () => !!SR;

// Listens until you pause (about 1.2 s of silence after speech) instead of
// stopping at the first gap, so "foul ... home team" arrives as one phrase.
// onReady fires when the mic is actually open, so the first word isn't clipped.
export function listen({ onReady, onInterim, onFinal, onError, onEnd, lang }) {
    if (!SR) { onError && onError('not-supported'); return null; }
    const rec = new SR();
    rec.lang = lang || (navigator.language && navigator.language.startsWith('en') ? navigator.language : 'en-US');
    rec.interimResults = true;
    rec.continuous = true;
    rec.maxAlternatives = 5;

    let finals = [];          // one entry per finished segment: [alt1, alt2, ...]
    let interimText = '';
    let silenceTimer = null, hardTimer = null, stopped = false;
    const SILENCE_MS = 1200, MAX_MS = 9000;

    const stop = () => { if (stopped) return; stopped = true; clearTimeout(silenceTimer); clearTimeout(hardTimer); try { rec.stop(); } catch {} };
    const armSilence = () => { clearTimeout(silenceTimer); silenceTimer = setTimeout(stop, SILENCE_MS); };

    rec.onstart = () => { onReady && onReady(); hardTimer = setTimeout(stop, MAX_MS); };
    rec.onresult = (e) => {
        interimText = '';
        finals = [];
        for (let i = 0; i < e.results.length; i++) {
            const r = e.results[i];
            if (r.isFinal) finals.push([...r].map(a => a.transcript.trim()));
            else interimText += ' ' + r[0].transcript;
        }
        const shown = (finals.map(f => f[0]).join(' ') + interimText).trim();
        if (shown && onInterim) onInterim(shown);
        armSilence();
    };
    rec.onerror = (e) => { if (e.error !== 'no-speech' || !finals.length) onError && onError(e.error); };
    rec.onend = () => {
        clearTimeout(silenceTimer); clearTimeout(hardTimer);
        // Build candidate phrases: the top guess for every segment, plus each
        // alternative of the segments; include unfinished speech if the engine stopped mid-word.
        const segs = finals.length ? finals : (interimText.trim() ? [[interimText.trim()]] : []);
        const cands = [];
        if (segs.length) {
            const top = segs.map(s => s[0]);
            cands.push(top.join(' '));
            segs.forEach((s, i) => s.slice(1).forEach(alt => { const t = top.slice(); t[i] = alt; cands.push(t.join(' ')); }));
        }
        if (cands.length && onFinal) onFinal([...new Set(cands)]);
        onEnd && onEnd(cands.length > 0);
    };
    try { rec.start(); } catch (e) { onError && onError(e.message); return null; }
    rec.finish = stop;
    return rec;
}
