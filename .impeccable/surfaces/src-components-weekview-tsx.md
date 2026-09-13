---
version: 1
slug: "src-components-weekview-tsx"
primary_target: "src/components/WeekView.tsx"
related_targets: ["src/index.css"]
---

# Week view under the Modern look

Scope: the week view when Settings › Appearance is set to Modern; mocked first on the "Clean or Modern" design canvas (2026-09-13), to be built into the app after. Mode: Operate.
Audience and job: Sarah and a few others; plan the week on a laptop in the morning, glance and tick on a phone through the day.
Content: the canvas's sample week (synthetic). Constraints: Clean stays the default look; every item, day and control stays reachable; light and dark; the accent swatches apply.
Unresolved: whether the phone layout needs its own pass under this skin.

## Direction contract

THESIS: The week grid as it is, five days, weekend and notes, dressed in the wall's material: tonal cards on a deep cool-neutral ground, today lifted and the rest receded. It refuses the paper look and, by the user's decision of 2026-09-13, the wall's rows.
OWN-WORLD: Deep cool-neutral ground (dark-first, light kept), cards and rows without borders or rules, colour only from content (calendar tint on event rows, goal hue on goal rows and chips) plus the accent on checks, the Today label and focus rings; Host Grotesk at 500/600; 10px cards, 6px rows; film grain and an offset-and-blur lift on today's card only.
STORY: Land on today, lifted and full; the other days are legible but quiet, receded by surface value and a step of text tone, never by fading. Every row shows its check, time and goal at rest.
FIRST VIEWPORT: 224px rail; 240px billboard, cover fading into the ground, title 40/600 bottom-left, intention under it, week dates, count and ⋯ bottom-right; the ten-column grid: five weekday cards, weekend spanning four, notes six; day name 15/600 with the date; 14px rows with a 16px check; a drawn plus "Add" row. Signature: today's card lifts 2px with grain; checking a row fills the check in the accent over 180 ms ease-out.
FORM: the world of challenger "streaming title-card wall" (pop-culture-shelf-streaming-title-card-wall) on the incumbent grid composition; seed key 069341d6.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
