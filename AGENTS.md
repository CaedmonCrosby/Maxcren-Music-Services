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

## Link colors

- Pages keep their own brand link colors (green links, #ff2d55 red buttons).
- No link may fall back to the browser's default blue or visited purple. `link-colors.css`, loaded on every page, gives unstyled links a color.
- `npm run build` runs `check:link-colors`, and `npm run check:contrast` renders every page on every pull request. Both fail only on default-blue or unstyled links.
