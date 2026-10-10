# Maxcren — agent & product guidance

## Clarity over cleverness

**Prefer clearness over cleverness on every surface** (public site, dashboard, admin, emails, errors, empty states).

When writing copy or UI:

- Say what happened and what to do next in plain language.
- Prefer short, concrete labels over brand-y or insider jargon.
- Put important feedback where the user is looking (in the modal or next to the control), not only in a distant banner.
- Avoid packing multiple steps into one dense sentence; use short lines or numbered steps.
- Prefer obvious verbs: **Email client**, **Remove from list**, **Save**, **Download track**.
- Do not invent cute status names. Use words a tired admin or client can scan at a glance.
- Internal field names (`source_is_full_track`, `processing`) must never appear as user-facing text.

If a clever line and a clear line both work, **ship the clear one**.

## File endings

- Do not leave spaces or tabs at the bottom of files.
- End text files with exactly one newline and no whitespace-only lines after the final content.

## Stack (for agents)

- Static HTML + vanilla JS on Cloudflare Pages
- Supabase (auth, DB, storage, Edge Functions)
- Prefer small, local, reversible changes; commit and push to `main` when the user expects it
- Do not invent metrics, fake social proof, or unlimited free revisions

## Link and text contrast

- All text meets WCAG AA: 4.5:1, or 3:1 for large text (24px, or 18.66px bold). Hold every link to 4.5:1 in every state (default, hover, focus, visited).
- Links use `var(--link)` (#ffffff) from `link-colors.css`, which every page loads. Underline links that sit inside text.
- Red buttons with white text use `var(--button-red)` (#d91e48, 4.96:1). White on #ff2d55 is 3.6:1, so keep #ff2d55 for accents, not button fills.
- `npm run build` runs `check:link-colors` and fails on any other link color. `npm run check:contrast` renders every page and fails on any contrast problem; it runs on every pull request.
