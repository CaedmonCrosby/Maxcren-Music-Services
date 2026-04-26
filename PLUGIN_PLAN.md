# Plugin Plan: DAW Notes Handoff

Build this as two connected pieces: first, make mixing/mastering notes structured and exportable from the web app; second, build a separate Waveform 13-first desktop/plugin tool that imports that portable note package and shows full text plus cue-style markers. Do not treat "Waveform first" as "all DAWs automatically". Cross-DAW support must be added through explicit format adapters such as VST3, AU, or AAX.

## Steps

1. Phase 1 - Define the portable handoff contract. Create a versioned "session brief" data model for mixing/mastering requests that includes request id, artist, song title, selected plan, reference-track links, reference notes, special notes, deadlines or turnaround, release goals, attachment metadata, and a cue list for marker-style references. This contract is the dependency for every later step because the admin export and the DAW-side tool must read the same shape.
2. Phase 2 - Normalize request-note storage in the site database. Add structured storage for future mixing/mastering submissions instead of burying note fields inside `service_requests.description`. Recommended shape: either dedicated columns for `reference_track_links`, `reference_notes`, `special_notes`, and `daw_cues`, or a single `intake_notes jsonb` payload plus targeted helper fields. Keep legacy compatibility by continuing to derive or preserve the human-readable description string for older surfaces that still expect it. This blocks Phase 3 and reduces parsing fragility.
3. Phase 3 - Backfill and legacy parsing. Add a migration or backfill routine that parses existing mixing/mastering descriptions for labels already present today, especially `Reference notes:` and `Notes:` from `mixing-mastering.html`, so historical requests can still be exported into the DAW tool. Use the existing description-field parsing utilities as the compatibility boundary instead of scattering new regex logic across admin screens. This depends on Phase 2.
4. Phase 4 - Update submission flows for new structured fields. Update the mixing/mastering intake so the existing `Reference Notes` and `Special Notes` form fields write into the new structured storage while still supporting current request creation, payment, and notifications. If the generic request flow should ever feed the same DAW export, decide whether to extend it now or explicitly exclude it. This depends on Phase 2 and can run in parallel with early admin UI work once the schema is fixed.
5. Phase 5 - Add an admin request-detail surface for notes. Extend the admin request table with an openable details drawer or modal that renders the structured notes, reference links, and cue list for each mixing/mastering request. Make this detail view the main operator surface for audio engineers, with an export action and a fallback parser for legacy requests that only have the old description string. This depends on Phases 2 and 3.
6. Phase 6 - Add session-brief export from the admin panel. Add an authenticated export or download action in the admin panel that generates the portable session brief for one request at a time. Reuse the existing Blob-download pattern first; only add a Supabase Edge Function and temporary storage URL if server-side generation or signed distribution is needed. Include schema versioning and request metadata so the DAW-side tool can validate imports. This depends on Phases 1 and 5.
7. Phase 7 - Build the Waveform 13-first DAW-side tool outside this web repo. Recommended first milestone: a standalone desktop companion or Waveform-compatible import tool for Windows and macOS that opens the exported session brief, shows full text sections, and renders cue-style markers in a dedicated panel. If Waveform exposes a safe host API for creating native markers, add that as a Waveform-specific adapter. Otherwise keep marker references inside the tool UI for v1. This depends on Phase 6.
8. Phase 8 - Package for cross-platform use. Produce signed Windows and macOS builds for the DAW-side tool and document installation steps in the admin panel or help docs. If you later require a true in-DAW plugin, treat that as a separate adapter track: VST3 can cover many DAWs, AU is needed for Logic Pro on macOS, and AAX is a distinct Pro Tools-specific track with extra SDK and licensing constraints. This depends on Phase 7.
9. Phase 9 - Optional cross-DAW expansion. After the Waveform-first import path works, add other DAW adapters against the same session-brief contract rather than changing the web app again. This phase is parallelizable per DAW after the contract is stable.

## Relevant Files

- `mixing-mastering.html` - Already captures `reference-notes` and `message` separately and currently flattens them into the description string. This is the primary intake surface to update.
- `js/public-request-submit.js` - Generic intake helper that may need to carry structured note payloads cleanly instead of only a prebuilt description string.
- `admin.html` - Needs a request-detail panel or drawer and an export action for audio engineers.
- `js/admin.js` - Currently hydrates request descriptions but does not render notes. This is the main admin control surface for request details and export.
- `supabase/auth_schema.sql` - Shows that `public.service_requests` currently stores only a single `description` field, which is the root schema constraint to remove.
- `js/request-benefits.js` - Existing description-field utilities are the best place to reuse for legacy parsing and backfill compatibility.
- `supabase/functions/create-service-request/index.ts` - Useful reference for how request payloads and description field decoration are handled in server-side request creation paths.
- `supabase/functions/get-service-payment-session/index.ts` - Review if mixing/mastering payment-session creation needs to preserve or surface the new structured note payload during the paid-request flow.
- `supabase/functions/submit-mixing/index.ts` - Review if finalization or notifications currently assume the flattened description contract.

## Verification

1. Submit a new mixing/mastering request and confirm `reference_notes`, `special_notes`, reference links, and any cue data are stored in the new structured format while the legacy description remains readable where still needed.
2. Open an older mixing/mastering request created before the schema change and confirm the admin details view reconstructs the note sections from the legacy description labels without losing content.
3. In the admin panel, open a request detail view and verify the engineer can read the notes, copy links, and download a session brief without using the database directly.
4. Import a generated session brief into the Waveform-first tool on Windows and macOS and confirm the engineer sees the full note body plus the cue list or marker references.
5. If native Waveform marker creation is attempted, verify markers land correctly and fail gracefully when the host API does not support the operation.
6. Regression-test mixing/mastering checkout and finalization so the note-storage changes do not break request creation, payment, notification, or request-history rendering.
7. Confirm permission boundaries: only admins can export any client brief, and clients can only see their own requests if any customer-facing notes view is added later.

## Decisions

- Included scope: mixing/mastering request notes, admin-side viewing and export, structured future storage, legacy backfill or parsing, and a separate Waveform 13-first DAW-side tool.
- Excluded from v1: automatic support for all DAWs, direct plugin execution inside the web admin panel, and full bi-directional DAW sync back into Supabase.
- Recommended architecture: keep the web app responsible for authenticated data access and export, and keep the DAW-side tool responsible for local display and import. Do not embed Supabase admin credentials or direct admin-panel auth inside the DAW tool for v1.
- Marker rule: treat markers as a cue list in the portable contract first, and promote them to true host-native markers only where the target DAW exposes a supported API.
- Cross-DAW reality: a Waveform 13-first build does not automatically become universal. VST3, AU, and AAX are separate distribution targets with different technical and licensing requirements.

## Further Considerations

1. Storage shape recommendation: prefer a single versioned `intake_notes jsonb` plus a few indexed helper fields over many new columns if the intake form is likely to keep evolving.
2. v1 delivery recommendation: prefer a portable export plus standalone or Waveform-first tool before attempting a full in-DAW plugin, because it meets the "engineer can reliably see the notes while working" requirement with much lower platform risk.
3. Cue authoring recommendation: decide whether cues are created manually by admin or engineer after intake review or inferred only from the submitted notes, because automatic cue extraction from freeform prose will otherwise be inconsistent.