---
title: "How to prepare your mix and stems for mastering"
seo_title: "How to prepare your mix and stems for mastering | Maxcren"
date: 2026-06-15
updated: 2026-10-21
author: "Caedmon Crosby"
tag: Mastering
read_time: 7 min read
description: "What to send for mastering: a clean WAV or AIFF mix or stems, nothing on the master bus, native sample rate, dither off, plus 1–3 references and notes."
keywords: "stem and mix prep for mastering, how to prepare mix for mastering, how to export stems for mastering, what to send a mastering engineer, mastering checklist, export settings for mastering, reference tracks for mastering"
cta_heading: "Hear 30 seconds of your song mastered, free"
cta_body: "I master 30 seconds of your song, free. One per new artist. No card, no account. Master Only is $49/song with 1 revision round, usually 2–4 business days (an estimate)."
cta_link_label: "Get my free 30-second sample"
cta_link_url: "/mixing-mastering#free-preview-form"
faq:
  - q: "Should I send stems or a stereo mix for mastering?"
    a: "For Master Only, send one stereo mix. Stems are for Mix + Master, where I balance the parts myself. If you're not sure which you need, the service page explains both."
  - q: "Do I need to send the audio file of my reference track?"
    a: "No. The track name and artist are enough. I can find the same commercial release you're listening to."
  - q: "Can I send an MP3 for mastering?"
    a: "For a paid master, send WAV or AIFF. MP3 throws away audio data that mastering can't put back. The free mastering sample takes WAV or MP3 up to 150 MB."
  - q: "What file format do you accept?"
    a: "WAV or AIFF for a paid master. I prefer 24-bit and accept 16-bit. For Mix + Master, send WAV or AIFF stems that are all the same length."
  - q: "What happens if my mix is clipping?"
    a: "I'll usually ask you to export it again with the master fader turned down. If the clipping is minor, I can turn the file down and repair it with iZotope RX 9 De-clip."
skip_build: false
---

Send one uncompressed stereo WAV or AIFF of the finished mix (or stems for Mix + Master), with nothing on the master bus, no clipping, the session's own sample rate, and dither and normalize off. Add 1–3 reference tracks and short notes on what to keep. This guide is for independent artists who have finished a mix and are about to send it to me for mastering.

<h2 id="headroom">How much headroom should my mix have?</h2>

There's no exact peak number to hit, and I don't ask for one. The loudest moment should stay below 0 dBFS, nothing should clip, and the limiter should be off. If the master bus meter shows red, pull the master fader down and export again. For how to check the file, see [how much headroom to leave for mastering](/articles/how-much-headroom-for-mastering).

<h2 id="no-master-processing">Should I take plugins off the master bus?</h2>

Yes. Bypass the limiter, clipper, bus compressor, saturation and any master EQ before you export.

Plenty of producers mix into a limiter so they can hear roughly how loud the song will feel. That's fine while mixing. But a limiter flattens transients, and I can't undo that in mastering. Anything I add goes on top of it.

Without the limiter, your mix will sound quieter and maybe less exciting. That's expected. Mastering sets the final loudness. If the mix only works with the limiter holding it together, it may need more work before it's ready.

If the music is for a format with its own delivery spec, like film or a game, tell me before you export.

<h2 id="export-settings">What export settings should I use?</h2>

Keep the export simple:

1. **Format:** WAV or AIFF. Not MP3, AAC or OGG, because those formats discard audio data that can't be restored.
2. **Bit depth:** I prefer 24-bit and accept 16-bit. If your session runs in 32-bit float, export at 24-bit. A 16-bit file is fine if it's the only version you have.
3. **Sample rate:** match your session. A 44.1 kHz session exports at 44.1 kHz, and a 48 kHz session at 48 kHz. Don't convert during the export.
4. **Dither:** off. Dither belongs on the final master when the bit depth is reduced for delivery.
5. **Normalize:** off. Normalizing can push the peak back up to 0 dBFS. Export at the level you set with the master fader.

In short: 24-bit WAV, native sample rate, no normalize, no dither, nothing on the master bus.

<h2 id="what-to-send">What should I send for Master Only vs Mix + Master?</h2>

What you send depends on the service. Both are on the [mixing and mastering page](/mixing-mastering).

### Master Only

Send a single stereo WAV or AIFF of the finished mix, exported with the settings above.

### Mix + Master

Send stems or individual tracks in WAV or AIFF, not a stereo bounce. I need the separate parts to balance them. For any set of stems, a few rules always apply:

- Every file starts at the same point (bar 1, or the session start) and runs to the same end, so they line up when I import them.
- Played together at unity gain with no master processing, the stems should sound like your rough mix.
- Use the same sample rate and bit depth for every file.
- Name each file so I can tell what it is without opening it, for example "Lead vocal" or "Bass DI".

TODO(Caedmon): how you want stems grouped (by instrument group or every track separately), whether effects like reverb and delay should be printed, sent as separate returns, or left off, and whether you'll take the multitrack session or only stems.

TODO(Caedmon): any maximum stem count or file-size limit, and the upload method for Mix + Master if it differs from what /mixing-mastering shows.

### Notes to include with either service

A few lines of context help me more than most artists expect:

- Tempo and key, if you know them
- Where the song will be released. Streaming services adjust playback loudness, which the [LUFS and streaming guide](/articles/lufs-streaming-explained) explains
- Any deadline
- Anything you want kept as it is, like a vocal sound or the low end

"I want it wide but controlled" tells me more than "make it sound good."

Not sure your mix is ready? You can send 30 seconds first. [Get my free 30-second sample](/mixing-mastering#free-preview-form). It's one per new artist, and I master every sample myself.

<h2 id="references">How do I choose a reference track?</h2>

A reference is a released song whose overall tone, width and energy are close to what you want. It doesn't have to be in your genre.

Pick songs you know well on the speakers or headphones you mix on. You know how those tracks sound in your room, so you can hear how your mix compares.

Send 1–3 references. More than that tends to pull in different directions. The track name and artist are enough. You don't need to send the audio file.

TODO(Caedmon): confirm the track name and artist are still enough, or whether you'd rather have the audio files.

<h2 id="common-mistakes">What are the most common mix prep mistakes?</h2>

1. **Leaving the limiter on the master bus.** This is the one I'd check first.
2. **Exporting with clipping.** The flattened peaks are baked into the file. I'll usually ask for a new export. If the clipping is minor, I can turn the file down and repair it with iZotope RX 9 De-clip, but a clean export is better.
3. **Sending an MP3 as the final mix.** Send WAV or AIFF for a paid master.
4. **Over-compressing single tracks.** Mastering can't bring back transients that were squashed in the mix.
5. **Sending no notes.** A file with no context on references, release plans or deadline is harder to master well.

TODO(Caedmon): one "in my experience" line on the prep problem you see most often (no client names). Leave this out if you'd rather not.

I don't need a separate limited version of your mix to compare against. Send the clean export only.

<h2 id="checklist">What should be on my mastering prep checklist?</h2>

| Item | What to do |
|---|---|
| Master bus plugins | Bypassed: limiter, clipper, compressor, saturation all off |
| Peak level | Below 0 dBFS, nothing clipping |
| File format | WAV or AIFF, not MP3 |
| Bit depth | 24-bit preferred, 16-bit accepted |
| Sample rate | Same as the session, no conversion |
| Dither | Off |
| Normalize | Off |
| Stems (Mix + Master) | Same start and length, same format, clearly named |
| References | 1–3 released tracks, name and artist |
| Notes | Tempo, key, release plans, deadline, what to keep |

File format questions are also answered on the [FAQ page](/faq).

The hardest part of all this is remembering to turn the limiter off before you bounce. Do that, and the master starts from a clean signal.
