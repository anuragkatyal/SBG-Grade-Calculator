// Runs the page's own script against rules written out separately here, for
// every combination of sliders. Usage: node tests/grades.mjs
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('..', import.meta.url));
const SLIDER_MAX = { coreTargets: 10, otherTargets: 6, absences: 20, finalExam: 100 };

// Loads a copy of the page into a minimal stand-in for the browser.
function load(html, search = '') {
    const elements = {};
    const element = () => ({
        textContent: '', style: {}, value: '0', min: '0', checked: false, children: [], attrs: {},
        appendChild(c) { this.children.push(c); },
        setAttribute(k, v) { this.attrs[k] = v; },
        getAttribute(k) { return this.attrs[k]; },
        addEventListener() {},
    });
    const byId = id => (elements[id] ??= Object.assign(element(), { max: String(SLIDER_MAX[id] ?? '') }));
    const context = vm.createContext({
        document: { getElementById: byId, createElement: element, documentElement: element() },
        window: { location: { search } }, URLSearchParams, localStorage: {},
    });
    vm.runInContext(html.match(/<script>\s*\/\/ =+[\s\S]*?<\/script>/)[0].replace(/<\/?script>/g, ''), context);
    return {
        text: id => byId(id).textContent,
        list: id => byId(id).children.map(li => li.innerHTML),
        marks: id => byId(id).children.map(m => String(m.textContent)),
        set(core, other, absences, exam, missed) {
            byId('coreTargets').value = String(core);
            byId('otherTargets').value = String(other);
            byId('absences').value = String(absences);
            byId('finalExam').value = String(exam);
            byId('missedFinal').checked = missed;
            context.calculateGrade();
            assert.equal(byId('otherTargets').value, String(other), 'the OTHER slider was moved');
            return byId('result').textContent.slice(-1);
        },
    };
}

// The syllabus, written independently of the page. Grades are 0 (F) to 4 (A).
function expected(core, other, absences, exam, missed, limits) {
    if (missed || exam < 35) return 'F';
    if (absences > limits.target && other === 6) other = 5;
    let points = 0;
    if (core === 10) points = other >= 4 ? 4 : other >= 2 ? 3 : 2;
    if (core === 9) points = other >= 4 ? 2 : 1;
    if (core === 8) points = other >= 5 ? 2 : 1;
    if (exam >= 85) points += 2;
    else if (exam >= 70) points += 1;
    else if (exam < 50) points -= 2;
    else if (exam < 60) points -= 1;
    points = Math.min(4, Math.max(0, points));
    if (absences >= limits.b) points = Math.min(points, 3);
    if (absences >= limits.c) points = Math.min(points, 2);
    return 'FDCBA'[points];
}

const html = readFileSync(`${root}/index.html`, 'utf8');
const EXAMS = [0, 34, 35, 49, 50, 59, 60, 69, 70, 84, 85, 100];

function* combinations() {
    for (let core = 0; core <= 10; core++)
        for (let other = 0; other <= 6; other++)
            for (let absences = 0; absences <= 20; absences++)
                for (const exam of EXAMS)
                    for (const missed of [false, true]) yield [core, other, absences, exam, missed];
}

let checked = 0;
for (const [search, limits] of [
    ['', { target: 6, b: 9, c: 11 }],
    ['?target=2&cap=3:B,5:C', { target: 2, b: 3, c: 5 }],
]) {
    const page = load(html, search);
    for (const combo of combinations()) {
        const [, other, absences] = combo;
        const label = `${search} ${combo}`;
        assert.equal(page.set(...combo), expected(...combo, limits), label);
        const highest = absences >= limits.c ? 'C' : absences >= limits.b ? 'B' : null;
        const title = highest ? `Highest grade you can get: ${highest}` : '';
        const range = highest === 'C' ? `${limits.c} or more` : `${limits.b} or ${limits.b + 1}`;
        assert.equal(page.text('capTitle'), title, label);
        assert.equal(page.text('resultCapTitle'), title, label);
        assert.equal(page.text('capReason'), highest
            ? `With ${range} absences, whatever your final exam score.` : '', label);
        assert.equal(page.text('absenceImpact') !== '', highest !== null, label);
        assert.equal(page.text('otherNote') !== '', absences > limits.target, label);
        assert.equal(page.text('otherNote').includes('calculated with 5'), absences > limits.target && other === 6, label);
        checked++;
    }
}

// With no absences, results and explanations are the same as before absences
// were added, except that a final that cannot move an A up or an F down now
// says so, and a move cut short by the end of the scale gives its real size.
// Skipped in a shallow clone, which lacks that commit.
let old;
try {
    old = execFileSync('git', ['-C', root, 'show', 'b206599:index.html'], { encoding: 'utf8', stdio: 'pipe' });
} catch { console.log('Old page not available: comparison skipped'); }
if (old) {
    const before = load(old), after = load(html);
    for (let core = 0; core <= 10; core++)
        for (let other = 0; other <= 6; other++)
            for (let exam = 0; exam <= 100; exam++)
                for (const missed of [false, true]) {
                    before.set(core, other, 0, exam, missed);
                    after.set(core, other, 0, exam, missed);
                    for (const id of ['result', 'initialGradeText'])
                        assert.equal(after.text(id), before.text(id));
                    const base = after.text('initialGradeText').match(/grade: (.)/)[1];
                    let impact = before.text('finalExamImpact');
                    if (!missed && base === 'A' && exam >= 70)
                        impact = `Final exam: ${exam}% - An A is the highest grade, so it stays an A`;
                    if (!missed && base === 'F' && exam >= 35 && exam < 60)
                        impact = `Final exam: ${exam}% - An F is the lowest grade, so it stays an F`;
                    if (!missed && base === 'B' && exam >= 85)
                        impact = `Final exam: ${exam}% - Grade improved from B to A! (+1 letter grade)`;
                    if (!missed && base === 'D' && exam >= 35 && exam < 50)
                        impact = `Final exam: ${exam}% - Grade lowered from D to F (-1 letter grade)`;
                    assert.equal(after.text('finalExamImpact'), impact);
                    checked++;
                }
    for (const id of ['gradingScaleList', 'finalExamRulesList'])
        assert.deepEqual(after.list(id), before.list(id));
}

// Links: what the rules box shows is what is in force.
const ranges = search => load(html, search).list('absenceRulesList')
    .map(row => row.replace(/<strong>(.*):<\/strong>.* (\S+)$/, '$1=$2')).join(' | ');
const DEFAULT = 'More than 6=5 | 9 or 10=B | 11 or more=C';
assert.equal(ranges(''), DEFAULT);
assert.equal(ranges('?target=2&cap=3:B,5:C'), 'More than 2=5 | 3 or 4=B | 5 or more=C');
assert.equal(ranges('?cap=5%3Ac,%203:b'), 'More than 6=5 | 3 or 4=B | 5 or more=C');
assert.equal(ranges('?target=0&cap=2:B,3:C,8:D'), 'More than 0=5 | 2=B | 3–7=C | 8 or more=D');
for (const bad of ['?target=', '?target=-1', '?target=2.5', '?target=20', '?target=abc', '?target=<b>',
    '?cap=', '?cap=3', '?cap=3:F', '?cap=3:A', '?cap=0:B', '?cap=21:B', '?cap=3:B,', '?cap=3:B,3:C',
    '?cap=3:C,5:B', '?cap=3:B,5:B', '?cap=x:B', '?cap=<img>:B', '?other=1'])
    assert.equal(ranges(bad), DEFAULT, bad);
assert.equal(ranges('?target=2&cap=bad'), 'More than 2=5 | 9 or 10=B | 11 or more=C');

assert.deepEqual(load(html).marks('absenceHashmarks'), ['0', '7', '9', '11', '20+']);
assert.deepEqual(load(html, '?target=2&cap=3:B,4:C').marks('absenceHashmarks'), ['0', '', '4', '20+']);

console.log(`All ${checked} combinations and the link checks pass`);
