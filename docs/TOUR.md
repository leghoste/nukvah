# Interface tour: keep it in step with the site

The first-visit tour (since 0.14.4) frames the main controls of the Calculator, Alchemy, Allogenes and the Atlas one by
one, with a line on each and a button to use it at once. Standing rule (Max, 5 Dec 2026): **a change to the layout or a
new feature updates the tour in the same change.** A tour that points at a moved control, skips a new one or describes
an old flow is a bug.

## Where it lives

- `web/src/app/tourSteps.ts`: the steps per section. A step outlines the box around every match of its selectors
  (inside the first visible match of `scope`), can be `only: 'wide'` or `only: 'narrow'` (phones, ≤760 px), and has a
  title, a line and an optional button (`go`: a click on an element, or a section to open). A step whose elements are
  not on the page is passed over.
- `web/src/app/Tour.tsx`: the overlay (veil, dashed frame, card, step arrows), the first-visit question and the
  footer's «Сбросить обучение?».
- `web/src/app/tourState.ts`: the state in `localStorage['tour']`; `web/src/app/tour.css`: the look.
- `web/src/app/SiteFooter.tsx` draws the tour of the section it is given (`page`), and holds the Help button. Help
  resets every section's tour and opens the start tab, the calculator, from the top, wherever it was pressed; an empty
  team is replaced by the first-visit one there (`App.tsx`, `TOUR_FRESH`), so the steps have something to frame.

## What the calculator's tour frames

In order: the team button (`.team-pick-btn`, since 8 Dec 2026 a window, `app/TeamPicker.tsx`, with three tabs:
recommended teams, teams by character, saved teams with their tags); the phone's member strip; a member's card (portrait, level, constellation, talents, weapon,
set); the stats modes; the build finder; the team's damage (the results column, or the phone's bottom bar; a nuke
preset, `Rotation.once`, shows its window from the fight's start instead of a DPS); the
rotation timeline; the action order; **Share** (`.share-btn`, since 0.15.0: a choice between the team's picture,
`app/shareCard.ts`, and its short link); the sections menu. The other sections' steps are in `tourSteps.ts`.
Left out on purpose (8 Dec 2026): the constellation marks under a preset's description (`core/presets/consGaps.ts`) and
the rotation switch of a preset with a variant for a constellation (`presetRotations`, Mualani C0–C1 / C2+): they show
on some teams only, and explain themselves where they do.

## When the site changes

- **A control moved, renamed or restyled:** keep the step's selectors pointing at it. Prefer a stable class of the
  control itself; add one to the component when it has none (as `lib-enka`, `lib-transfer`).
- **A control removed:** remove or retarget its step.
- **A new feature that a newcomer needs:** add a step in the section's list, in the order a newcomer meets it, for
  both layouts if they differ. Keep the tour short: the main controls only.
- **A new section:** add its id to `TourPage` in `tourState.ts`, its steps to `TOUR_STEPS`, and pass the id to its
  `SiteFooter` (`tourPageOf` lists the sections with a tour).
- **A changed flow:** reword the step's line and button.

Texts: Russian and English, neutral wording (the site does not address the reader: no imperatives, no ты/твой, no
forms with a gender; in English no "you"), a title plus one short line. The tour presents the site's own engine as
the damage calculation; gcsim is the base for action timing only.

## Check

1. `npm test` runs `web/src/app/tourSteps.test.ts`: it fails when a step points at a class no component renders, a
   text lacks a language, a section has no steps for one layout, or a text addresses the reader.
2. Walk the tour in the browser at a computer width and at a phone width (390 px): open the site with
   `localStorage.tour` removed (first visit), or press Help in the footer. Each frame should sit on its control, the
   card should not cover it, and every button should do what it says.
