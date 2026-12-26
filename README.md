# Standards-Based Grade Calculator

A single-page, dependency-free web app that lets students see their projected
final letter grade under a **standards-based grading (SBG)** scheme. Students
drag four sliders — CORE Learning Targets mastered, OTHER Learning Targets
mastered, Absences, and Final Exam score — and the grade updates live, along with a
plain-language explanation of how it was computed.

> **Live site:** https://anuragkatyal.github.io/SBG-Grade-Calculator/

The entire app is one file: [`index.html`](index.html). HTML, CSS, and
JavaScript are inline, there is no build step, and the only external resource is
the Inter font loaded from Google Fonts.

---

## How the grade is calculated

There are three stages: a **base grade** from learning targets, then a **final
exam adjustment**, then a **highest grade for absences**. All of them — and the
rule lists shown to students — are driven by data tables near the top of the
`<script>` block, `DEFAULT_ABSENCE_RULES`, `BASE_GRADE_RULES`, and `EXAM_RULES`. These are the single source of truth:
changing a rule there updates the calculation and the on-screen explanation
together.

### 1. Base grade from Learning Targets (LTs)

`calculateStandardsGrade(core, other)` walks `BASE_GRADE_RULES` top to bottom
and returns the first matching rule's grade. It maps the number of mastered
CORE LTs (0–10) and OTHER LTs (0–6) to a letter:

| CORE LTs | OTHER LTs        | Grade |
|----------|------------------|-------|
| 10       | 4, 5, or 6       | A     |
| 10       | 2 or 3           | B     |
| 10       | 0 or 1           | C     |
| 9        | 4, 5, or 6       | C     |
| 9        | 0–3              | D     |
| 8        | 5 or 6           | C     |
| 8        | 0–4              | D     |
| ≤ 7      | (any)            | F     |

### 2. Final exam adjustment

The base grade is then nudged up or down by `adjustGrade()` using the delta from
`EXAM_RULES` (looked up by `examRuleFor()`), based on the final exam score:

| Final exam | Letter-grade change |
|------------|---------------------|
| ≥ 85%      | up to **+2**        |
| 70–84.99%  | up to **+1**        |
| 60–69.99%  | no change           |
| 50–59.99%  | up to **−1**        |
| 35–49.99%  | up to **−2**        |
| Below 35%, or a missed part of the final exam | **Automatic F** |

"Up to" is enforced by clamping: grades never go above A or below F. The grade
order used for adjustment is `['F', 'D', 'C', 'B', 'A']` — note there is no
distinction between, say, A and A+; this is a 5-level scale.

The bottom row is not a delta — it's an override. In `EXAM_RULES`, that row's
`delta` is the string `'F'` rather than a number; `calculateGrade()` checks for
this sentinel (or the "I missed a part of the final exam" checkbox) and, if
either is true, sets the final grade straight to F, skipping `adjustGrade()`
entirely. This matters because a numeric delta is only ever a few steps on the
five-level ladder — a student with a base grade of A can't be pushed down to F
by a large negative delta, so the override exists specifically to guarantee F
regardless of how strong the standards-based grade was.

### 3. Absences

| Absences    | Effect |
|-------------|--------|
| More than 6 | The Attendance target, one of the 6 OTHER targets, is not earned: OTHER counts as at most 5 |
| 9 or 10     | The highest course grade is a **B** |
| 11 or more  | The highest course grade is a **C** |

The highest grade is applied last, after the final exam adjustment. It never
raises a grade, and it never makes an F.

---

## Using it locally

Because everything is inline and static, you can just open the file:

```bash
open index.html        # macOS
```

Or, if you prefer serving it over HTTP (closer to how it runs in production):

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

No `npm install`, no bundler, no framework.

---

## Deployment

Deployment is automatic via GitHub Pages. The workflow in
[`.github/workflows/static.yml`](.github/workflows/static.yml) uploads the whole
repository and publishes it whenever you **push to `main`** (or trigger the
workflow manually from the Actions tab).

To deploy a change:

```bash
git add index.html
git commit -m "Update grading rules"
git push origin main
```

The Pages deployment runs on push and the live site updates within a minute or
two.

---

## Modifying it

Everything you'd want to change lives in [`index.html`](index.html). The most
common edits:

### Change the grading thresholds
Edit the `BASE_GRADE_RULES` table at the top of the `<script>` block. Each row is
`{ grade, core, other }`: `core` is the qualifying CORE count (or `'any'`),
`other` is the list of qualifying OTHER counts (or `'any'`). Rows are evaluated
top to bottom, first match wins, so keep the `F` catch-all row last. The
**Standards-Based Grading Scale** shown on the page is generated from this same
table — no need to edit any HTML.

### Change the final-exam impact rules
Edit the `EXAM_RULES` table — each row is `{ min, delta }`, evaluated high to low.
The **Final Exam Impact Rules** list on the page is generated from it. `delta` is
normally a number of letter grades, but the string `'F'` marks an override row
(automatic F, bypassing the standards-based grade) instead of a numeric nudge.
An optional `note` field appends parenthetical text to that row's display
phrase — used for "or missed a part of the final exam" on the override row.

### Change the absence limits
For every visitor, edit `DEFAULT_ABSENCE_RULES`. For one course, leave the file
alone and give students a link with other limits:

```
https://anuragkatyal.github.io/SBG-Grade-Calculator/?target=2&cap=3:B,5:C
```

`target=2` means the Attendance target is lost with more than 2 absences;
`cap=3:B,5:C` means the highest grade is a B from 3 absences and a C from 5.
Highest grades can be B, C, or D. A part that is missing or makes no sense
keeps its default. The **Absences** rules on the page show the limits in force.

### Change the number of CORE / OTHER targets
Set `max` on the `<input type="range">` elements (`id="coreTargets"`,
`id="otherTargets"`). The hashmarks read this `max` automatically, so the only
other thing to update is the `<label>` text ("out of 10" / "out of 6"). Remember
to adjust the `other` lists in `BASE_GRADE_RULES` if the OTHER range changes.

### Restyle
All styling is in the `<style>` block in `<head>`. The per-letter result colors
are the `.grade-A` … `.grade-F` gradient rules; the accent color used for
sliders and readouts is `#4f46e5`.

### Single source of truth
The rule tables drive both the math and the rule lists students read, so the
displayed rules can't fall out of sync with the calculation. The letter-grade
order (used for the exam adjustment, the A→F display order, and the `grade-*` CSS
classes) all derives from one `GRADE_LADDER` constant.

---

## File structure

```
SBG-Grade-Calculator/
├── index.html                  # the entire app (HTML + CSS + JS)
├── README.md                   # this file
├── tests/grades.mjs            # checks every combination: node tests/grades.mjs
└── .github/workflows/static.yml  # GitHub Pages deploy workflow
```

## Accessibility notes

The result region uses `aria-live="polite"` so screen readers announce the new
grade as sliders move, and the range inputs have visible `:focus-visible`
outlines for keyboard users. Keep these in mind if you refactor the markup.
