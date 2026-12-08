// U.S. Soccer RefEval mapping: turns logged match events into the values the
// RefEval "Referee Evaluation" form asks for. Option strings are copied verbatim
// from the RefEval form so they can be matched 1:1 when filling it in.

export const ROLES = ['REF', 'AR1', 'AR2', '4th'];
export const ROLE_LABEL = { REF: 'Referee', AR1: 'Assistant Referee 1', AR2: 'Assistant Referee 2', '4th': 'Fourth Official' };

export const GAME_DIFFICULTY = ['Normal', 'Difficult', 'Very Difficult'];

export const SCORE_RANGES = ['< 7.0', '7.0 - 7.4', '7.5 - 7.9', '8.0 - 8.2', '8.3 - 8.4', '8.5', '8.6 - 8.7', '8.8 - 9.0', '> 9.0'];
export const CATEGORIES = {
    REF: ['Match Control', 'Interaction with Participants', 'Game Management', 'Teamwork', 'Positioning', 'Movement'],
    AR: ['Offside', 'Involvement & Assistance', 'Positioning', 'Movement'],
    '4th': []
};

const OTHER = 'Other decisions with game-changing impact';
const INV = 'Involvement/Information on';

export const CMI_TYPES = {
    REF: [
        'Penalty Kick',
        'Send-off (Direct) (players)',
        'Send-off (Direct) (team officials)',
        'Send-off (2nd CT) (players)',
        'Send-off (2nd CT) (team officials)',
        `${OTHER} (Retake of PK)`,
        `${OTHER} (Incorrect decision which directly leads to/negates clear goal-scoring opportunity/goal)`,
        `${OTHER} (Involvement/Information on AR Offside decision)`,
        `${OTHER} (Mistaken Identity)`,
        `${OTHER} (Other -- see brief description section)`
    ],
    AR: [
        'Offside leads to/negates clear goal-scoring opportunity or goal',
        `${INV} awarding a goal`,
        `${INV} PK`,
        `${INV} Send-off (Direct) (players)`,
        `${INV} Send-off (Direct) (team officials)`,
        `${INV} Send-off (2nd Caution) (players)`,
        `${INV} Send-off (2nd Caution) (team officials)`,
        `${INV} other decisions with game-changing impact (Retake of PK)`,
        `${INV} other decisions with game-changing impact (Incorrect decision which directly leads to/negates clear goal-scoring opportunity/goal)`,
        `${INV} other decisions with game-changing impact (Mistaken Identity)`,
        `${INV} other decisions with game-changing impact (Other -- see comment section)`
    ],
    '4th': [
        `${INV} Send-off (Direct) (players)`,
        `${INV} Send-off (Direct) (team officials)`,
        `${INV} Send-off (2nd CT) (players)`,
        `${INV} Send-off (2nd CT) (team officials)`,
        `${INV} other decisions with game-changing impact (Incorrect decision which directly leads to/negates clear goal-scoring opportunity/goal)`,
        `${INV} other decisions with game-changing impact (Mistaken Identity)`,
        `${INV} other decisions with game-changing impact (Other -- see comment section)`
    ]
};

export const INVOLVEMENT = {
    REF: ['Correct Given', 'Incorrect Given', 'Incorrect Not Given', 'N/A'],
    AR: ['Correct Given', 'N/A (Offside CMI Only)', 'Incorrect Given', 'Incorrect Not Given'],
    '4th': ['Correct Given', 'Incorrect Given', 'Incorrect Not Given', 'N/A']
};
export const INFORMATION = {
    REF: ['Correct Given', 'Incorrect Given', 'Incorrect Not Given'],
    AR: ['Correct Given', 'Correct Not Given (Offside CMI Only)', 'Incorrect Given', 'Incorrect Not Given'],
    '4th': ['Correct Given', 'Incorrect Given', 'Incorrect Not Given']
};
export const DIFFICULTY = ['Routine', 'Difficult', 'Impossible'];
export const SHARED = {
    REF: ['Not Shared', 'AR1', 'AR2', '4th', 'AR1/AR2', 'AR1/4th', 'AR2/4th', 'AR1/AR2/4th'],
    AR1: ['Not Shared', 'REF', '4th', 'REF/4th', 'REF/AR2', 'REF/AR2/4th'],
    AR2: ['Not Shared', 'REF', '4th', 'REF/4th', 'REF/AR1', 'REF/AR1/4th'],
    '4th': ['Not Shared', 'REF', 'REF/AR1', 'REF/AR2', 'REF/AR1/AR2']
};

export const DIFFICULTY_REASONS = {
    REF: {
        Routine: [
            'Clear view of incident',
            'Play occurs in isolation',
            'Low-moderate number/intensity of distractors/successive decisions',
            'Should have clar view with best positioning practices',
            'Incident is proximate to ball',
            'Incident slightly off-ball but within overall view of play',
            'Credible proximity to incident',
            'Law 12 - all elements of foul/misconduct severity identifiable or slight mix of considerations',
            'Law 12 - all elements of tactical considerations identifiable or slight mix of considerations',
            'Law 11 - elements of offside to be provided to AR are identifiable'
        ],
        Difficult: [
            'View moderately obstructed despite best positioning practices',
            'Needs extreme position to view incident',
            'High number/intensity of distractors/successive decisions',
            'Incident occurs moderately away from ball and out of normal view',
            'Proximity moderately affected by unexpected/unusual aspect of the play',
            'Law 12 - some elements of foul/misconduct severity not identifiable or significant mix of considerations',
            'Law 12 - some elements of tactical considerations not identifiable or significant mix of considerations',
            'Law 11 - elements of offside to be provided to AR not clearly identifiable'
        ],
        Impossible: [
            'View completely obstructed despite best positioning practices',
            'Very high number/intensity of distractors/successive decisions',
            'Incident occurs significantly away from ball and/or completely out of normal view',
            'Proximity significantly affected by unexpected/unusual aspect of the play',
            'Law 12 - no elements of foul/misconduct severity were identifiable',
            'Law 12 - no elements of tactical considerations were identifiable',
            'Law 11 - elements of offside to be provided to AR not identifiable'
        ]
    },
    AR: {
        Routine: [
            'Attacker(s) and defender(s) moving in same direction',
            'Attacker(s) and defender(s) separated in space across field but moving in same direction',
            'Defender(s) or Attacker(s) are stationary',
            'Ball in same view as players',
            'Ball from moderate distance to players',
            'Ball within peripheral view of AR despite closer to near-side touchline and to the left of the AR',
            'Low-moderate number/intensity of distractors/successive decisions or competing decisions',
            'Law 11 - all elements of offside identifable, with or without Referee information',
            "Law 12 - elements of severity, tactical, or other considerations are identifiable and within AR's normal area of patrol"
        ],
        Difficult: [
            'Attacker(s) and defender(s) moving in opposite directions',
            'Ball from long distance to players or view of ball partially obstructed',
            'Ball at edge of peripheral view of AR at near-side touchline and to the left of the AR',
            'High number/intensity of distractors/successive decisions or competing decisions',
            'Law 11 - some elements of offside not identifable, with or without Referee information',
            "Law 12 - some elements of severity, tactical, or other considerations not identifiable, some mix of considerations, or at periphery of AR's normal area of patrol"
        ],
        Impossible: [
            'View of attacker(s) and/or defender(s) completely obstructed',
            'View of ball completely obstructed',
            'Ball outside peripheral view of AR at near-side touchline and to the left of the AR',
            'Very high number/intensity of distractors/successive decisions or competing decisions at speed',
            'Law 11 - relevant elements of offside not identifable, with or without Referee information',
            "Law 12 - relevant elements of severity, tactical, or other considerations not identifiable, significant mix of considerations, or outside of AR's normal area of patrol"
        ]
    },
    '4th': {
        Routine: [
            'Low-moderate number/intensity of distractors/successive decisions or competing decisions',
            "Law 12 - elements of severity, tactical, or other considerations are identifiable and within 4th's normal area of patrol"
        ],
        Difficult: [
            'High number/intensity of distractors/successive decisions or competing decisions',
            "Law 12 - some elements of severity, tactical, or other considerations not identifiable, some mix of considerations, or at periphery of 4th's normal area of patrol"
        ],
        Impossible: [
            'Very high number/intensity of distractors/successive decisions or competing decisions at speed',
            "Law 12 - relevant elements of severity, tactical, or other considerations not identifiable, significant mix of considerations, or outside of 4th's normal area of patrol"
        ]
    }
};

export const CRE_TYPES = {
    REF: [
        'UB - Reckless',
        'UB - SPA (H) (Outside PA)',
        'UB - SPA (H) (Deliberate Inside PA)',
        'UB - SPA (F) (Outside PA)',
        'UB - SPA (F) (No attempt inside PA)',
        'UB - DOGSO (F) (Downgraded to Caution)',
        'UB - Handball - Attempts to / Scores a goal',
        'UB - Handball - Unsuccessful attempt to prevent goal'
    ],
    AR: ['Incorrect offside decision that leads to or negates a promising attack'],
    '4th': []
};
export const CRE_ACCURACY = ['Incorrectly Not Given', 'Incorrectly Given'];

// ---------- helpers ----------
const group = (role) => (role === 'AR1' || role === 'AR2') ? 'AR' : (role === '4th' ? '4th' : 'REF');
export const listFor = (table, role) => table[role] || table[group(role)] || [];
export const reasonsFor = (role, difficulty) => (DIFFICULTY_REASONS[group(role)] || {})[difficulty] || [];

export function roleOf(log) {
    if (log.kind !== 'decision') return 'REF';
    return ROLES.includes(log.officialRole) ? log.officialRole : 'REF';
}

const has = (log, word) => (log.incidents || '').includes(word);
const DIFF_MAP = { RTN: 'Routine', DIF: 'Difficult', IMP: 'Impossible' };

function outcome(log) {
    // 'Correct' | 'Incorrect' | 'Missed' | null
    if (log.evaluation === 'Correct' || log.evaluation === 'Incorrect' || log.evaluation === 'Missed') return log.evaluation;
    return null;
}

function involvementFrom(log, role) {
    const o = outcome(log);
    const offsideNoFlag = has(log, 'Offside (Flag Down)');
    if (group(role) === 'AR' && offsideNoFlag && o === 'Correct') return { involvement: 'N/A (Offside CMI Only)', information: 'Correct Not Given (Offside CMI Only)' };
    const m = { Correct: 'Correct Given', Incorrect: 'Incorrect Given', Missed: 'Incorrect Not Given' }[o] || '';
    return { involvement: m, information: m };
}

function suggestCmiType(log, role) {
    const g = group(role);
    const goalish = has(log, 'Goal');
    if (g === 'REF') {
        if (has(log, 'Penalty')) return 'Penalty Kick';
        if (has(log, '2nd Yellow')) return 'Send-off (2nd CT) (players)';
        if (has(log, 'Red')) return 'Send-off (Direct) (players)';
        if (has(log, 'Mistaken ID')) return `${OTHER} (Mistaken Identity)`;
        if (has(log, 'Offside')) return `${OTHER} (Involvement/Information on AR Offside decision)`;
        if (goalish) return `${OTHER} (Incorrect decision which directly leads to/negates clear goal-scoring opportunity/goal)`;
        return `${OTHER} (Other -- see brief description section)`;
    }
    if (g === 'AR') {
        if (has(log, 'Offside')) return 'Offside leads to/negates clear goal-scoring opportunity or goal';
        if (has(log, 'Penalty')) return `${INV} PK`;
        if (has(log, '2nd Yellow')) return `${INV} Send-off (2nd Caution) (players)`;
        if (has(log, 'Red')) return `${INV} Send-off (Direct) (players)`;
        if (has(log, 'Mistaken ID')) return `${INV} other decisions with game-changing impact (Mistaken Identity)`;
        if (goalish) return `${INV} awarding a goal`;
        return `${INV} other decisions with game-changing impact (Other -- see comment section)`;
    }
    if (has(log, '2nd Yellow')) return `${INV} Send-off (2nd CT) (players)`;
    if (has(log, 'Red')) return `${INV} Send-off (Direct) (players)`;
    if (has(log, 'Mistaken ID')) return `${INV} other decisions with game-changing impact (Mistaken Identity)`;
    return `${INV} other decisions with game-changing impact (Other -- see comment section)`;
}

// Full CMI record for a log: user overrides (log.re) on top of suggestions.
export function cmiFor(log) {
    const role = roleOf(log);
    const difficulty = DIFF_MAP[log.difficulty] || 'Routine';
    const reasons = reasonsFor(role, difficulty);
    const base = {
        role,
        time: log.time,
        type: suggestCmiType(log, role),
        ...involvementFrom(log, role),
        difficulty,
        shared: 'Not Shared',
        reason: reasons[0] || '',
        description: log.notes || log.incidents || ''
    };
    const merged = { ...base, ...(log.re || {}) };
    if (!reasonsFor(role, merged.difficulty).includes(merged.reason)) merged.reason = reasonsFor(role, merged.difficulty)[0] || '';
    return merged;
}

// Clear Refereeing Error candidate: an incorrect/missed decision that isn't a CMI.
export function isCreCandidate(log) {
    return log.kind === 'decision' && log.cmi !== 'YES' && (outcome(log) === 'Incorrect' || outcome(log) === 'Missed');
}

export function creFor(log) {
    const role = roleOf(log);
    const types = listFor(CRE_TYPES, role);
    const base = {
        role,
        time: log.time,
        type: '', // '' means "not a clear error" until the assessor picks a type
        accuracy: outcome(log) === 'Missed' ? 'Incorrectly Not Given' : 'Incorrectly Given',
        description: log.notes || log.incidents || ''
    };
    if (group(role) === 'AR' && has(log, 'Offside')) base.type = types[0];
    const merged = { ...base, ...(log.cre || {}) };
    if (merged.type && !types.includes(merged.type)) merged.type = '';
    return merged;
}

// Event Metrics block (Referee form): cautions, send-offs, penalty kicks.
export function eventMetrics(logs) {
    const blank = () => ({ correct: 0, incorrect: 0, missed: 0 });
    const m = { cautions: blank(), sendOffs: blank(), penalties: blank() };
    for (const l of logs) {
        if (l.kind !== 'decision') continue;
        const o = outcome(l);
        const key = o === 'Correct' ? 'correct' : o === 'Incorrect' ? 'incorrect' : o === 'Missed' ? 'missed' : null;
        if (!key) continue;
        if (has(l, '2nd Yellow') || has(l, 'Red')) m.sendOffs[key]++;
        else if (has(l, 'Yellow')) m.cautions[key]++;
        if (has(l, 'Penalty')) m.penalties[key]++;
    }
    return m;
}

const line = (l) => `${l.time} ${l.incidents}${l.teamInvolved && l.teamInvolved !== 'N/A' ? ` (${l.teamInvolved})` : ''}${l.notes ? ` - ${l.notes}` : ''}`;

// Draft text for "Positive Areas" / "Areas for Development" from the assessor's notes.
export function feedbackDrafts(logs, role) {
    const mine = logs.filter(l => l.kind === 'decision' && roleOf(l) === role);
    const positive = mine.filter(l => outcome(l) === 'Correct').map(line);
    const development = mine.filter(l => outcome(l) === 'Incorrect' || outcome(l) === 'Missed').map(l => `${line(l)} [${outcome(l) === 'Missed' ? 'missed' : 'incorrect'}]`);
    return { positive: positive.join('\n'), development: development.join('\n') };
}

export function officialName(config, role) {
    return { REF: config.refName, AR1: config.ar1Name, AR2: config.ar2Name, '4th': config.fourthName }[role];
}

// Which crew members have anything to report (REF always; others if they logged decisions).
export function activeRoles(m) {
    const used = new Set(m.logs.filter(l => l.kind === 'decision').map(roleOf));
    return ROLES.filter(r => r === 'REF' || used.has(r));
}

export function sectionState(m, role) {
    const saved = (m.refeval && m.refeval.sections && m.refeval.sections[role]) || {};
    const drafts = feedbackDrafts(m.logs, role);
    return {
        positive: saved.positive ?? drafts.positive,
        development: saved.development ?? drafts.development,
        categories: saved.categories || {}
    };
}

// Plain-text summary laid out in RefEval form order, ready to paste.
export function summaryText(m, roleFilter = null) {
    const c = m.config;
    const date = new Date(m.createdAt).toLocaleDateString([], { year: 'numeric', month: 'numeric', day: 'numeric' });
    const gd = (m.refeval && m.refeval.gameDifficulty) || 'Normal';
    const out = [];
    if (!roleFilter) {
        out.push(`REFEVAL SUMMARY - ${c.teamAName} vs ${c.teamBName} | ${date}`);
        out.push(`Crew: REF ${c.refName} | AR1 ${c.ar1Name} | AR2 ${c.ar2Name}${c.fourthName && c.fourthName !== '4th' ? ` | 4th ${c.fourthName}` : ''}`);
        out.push('');
    }
    for (const role of (roleFilter ? [roleFilter] : activeRoles(m))) {
        const logs = m.logs.filter(l => roleOf(l) === role || (role === 'REF' && l.kind !== 'decision'));
        const s = sectionState(m, role);
        out.push(`=== ${ROLE_LABEL[role].toUpperCase()}: ${officialName(c, role)} ===`);
        out.push(`Game Difficulty: ${gd}`);
        const cats = listFor(CATEGORIES, role);
        if (cats.length) {
            out.push('General Performance:');
            cats.forEach(cat => out.push(`  ${cat}: ${s.categories[cat] || '-'}`));
        }
        out.push('');
        out.push('Positive Areas:');
        out.push(s.positive || '-');
        out.push('');
        out.push('Areas for Development:');
        out.push(s.development || '-');
        out.push('');
        if (role === 'REF') {
            const em = eventMetrics(m.logs);
            const row = (label, x) => `  ${label}: Correctly Given ${x.correct} | Incorrectly Given ${x.incorrect} | Incorrectly Not Given ${x.missed}`;
            out.push('Event Metrics:');
            out.push(row('Cautions', em.cautions));
            out.push(row('Send-Offs', em.sendOffs));
            out.push(row('Penalty Kicks', em.penalties));
            out.push('');
        }
        const cmis = logs.filter(l => l.kind === 'decision' && l.cmi === 'YES' && roleOf(l) === role).map(cmiFor);
        out.push(`Critical Match Incidents (${cmis.length}):`);
        cmis.forEach((x, i) => {
            out.push(`  ${i + 1}. Time ${x.time}`);
            out.push(`     Type: ${x.type}`);
            out.push(`     Involvement: ${x.involvement || '-'} | Information: ${x.information || '-'}`);
            out.push(`     Difficulty: ${x.difficulty} | Shared: ${x.shared}`);
            out.push(`     Difficulty Reason: ${x.reason}`);
            out.push(`     Brief Description: ${x.description}`);
        });
        if (!cmis.length) out.push('  None');
        out.push('');
        const cres = logs.filter(l => isCreCandidate(l) && roleOf(l) === role).map(creFor).filter(x => x.type);
        out.push(`Clear Refereeing Errors (${cres.length}):`);
        cres.forEach((x, i) => {
            out.push(`  ${i + 1}. Time ${x.time}`);
            out.push(`     Type: ${x.type}`);
            out.push(`     Accuracy/Action: ${x.accuracy}`);
            out.push(`     Brief Description: ${x.description}`);
        });
        if (!cres.length) out.push('  None');
        out.push('');
    }
    return out.join('\n').trim() + '\n';
}
