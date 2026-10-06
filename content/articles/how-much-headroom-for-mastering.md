---
title: "How much headroom should you leave for mastering?"
seo_title: "How Much Headroom to Leave for Mastering"
date: 2026-10-06
updated: 2026-10-06
author: "Caedmon Crosby"
tag: Mastering
read_time: 6 min read
description: "Leave headroom so your mix never clips: peaks roughly -3 to -6 dBFS, no limiter on the master bus. Why it matters and how to check it before you export."
keywords: "how much headroom should I leave for mastering, headroom for mastering, mix peak level before mastering, -6 dB headroom mastering, master bus limiter before mastering, LUFS of mix before mastering"
cta_heading: "Hear 30 seconds of your song mastered, free"
cta_body: "Send your mix with the limiter off. Caedmon, Maxcren's lead engineer, masters 30 seconds and emails it back, usually within 1–2 business days. One free sample per new artist. No card. The full master is $49."
cta_link_label: "Get the free sample"
cta_link_url: "/free-mastering-sample"
faq:
  - q: "Is -6 dB of headroom required?"
    a: "No. There's no official standard for mix headroom. -3 to -6 dBFS is a working range. The real rules are that nothing clips and the mastering chain has room to work."
  - q: "Is headroom the same as LUFS?"
    a: "No. Headroom is about your single loudest peak. LUFS measures average loudness over time. A mix can have plenty of headroom and still read loud or quiet in LUFS."
  - q: "Should I normalize my mix before sending it?"
    a: "No. Normalizing can push the peak right back up to 0 dBFS. Set your headroom with the master fader and export at that level."
  - q: "What if my mix sounds quiet without the limiter?"
    a: "That's expected. Mastering sets the final loudness. If you want a certain loudness or feel, say so in your notes or send a reference track."
  - q: "Can I send an MP3 for the free sample?"
    a: "Yes. The free mastering sample takes WAV or MP3 up to 150 MB. For a paid master, send WAV or AIFF."
skip_build: false
---

Headroom is the gap between the loudest peak in your mix and 0 dBFS, the ceiling of a digital file. For mastering, your mix should never clip, and its loudest peak should land around -3 to -6 dBFS. Bypass the limiter and any clipper on the master bus before you export. At this stage the peak level matters. The LUFS reading doesn't yet.

<!-- TODO(Caedmon): confirm -3 to -6 dBFS is the range you want for incoming mixes, or give your own number. It's used in this paragraph, the meta description, the table and the FAQ. If you confirm it, Marketing suggests the seo_title "How Much Headroom to Leave for Mastering (-3 to -6 dBFS)". -->

## What headroom means

A digital file has a hard ceiling at 0 dBFS (decibels relative to full scale). Nothing in a 24-bit WAV can go above it. When a mix tries to, the tops of the waveform get cut flat. That's clipping. Headroom is how far below the ceiling your loudest moment sits, so a mix that peaks at -5 dBFS has 5 dB of headroom.

Most DAW meters show sample peak, the highest value among the stored samples. The waveform a converter actually plays back can rise a little above those values, in between samples. True-peak meters estimate that, using the method in [ITU-R BS.1770](https://www.itu.int/rec/R-REC-BS.1770). You don't need to chase true peak in a mix with a few dB of headroom. It matters on the final master, which the [true peak section of the LUFS guide](/articles/lufs-streaming-explained#true-peak) covers.

## How much headroom should a mix have?

Somewhere between -3 and -6 dBFS on the loudest peak. There's no official standard for this. Some engineers ask for -6 dBFS as a floor, and others are fine with less. The two things that matter are that nothing clips and that the master has room to move.

It's a range rather than one number because the exact figure changes very little. A mix peaking at -4 dBFS and the same mix peaking at -6 dBFS are the same mix, 2 dB apart, and mastering sets the final level either way. A mix that clipped on export is a different file. The flattened peaks are part of it now.

If your session runs in 32-bit float, watch the export. Inside a float session the master meter can go past 0 without anything clipping. The clip happens when you bounce to a 24-bit file, because 24-bit can't store anything above 0 dBFS. Treat 0 as a hard wall on the meter even when your DAW doesn't.

<!-- TODO(Caedmon): the stems guide says to export at 24-bit. Do you also accept 32-bit float WAVs? If yes, add a line here and update the table. -->

## Why does mastering need headroom?

Mastering is EQ, compression and limiting on one stereo file. A low-end boost raises peaks. Some compression settings do too. The limiter at the end raises the level to release loudness and catches those peaks. If your file arrives at 0 dBFS, the first move has to be turning it down before anything else. That's fine if the file is clean. If it already clipped, turning it down only gives you a quieter clipped file.

A mix bounced through a limiter has a different problem. The transients the limiter flattened are gone, and no plugin puts them back. Everything in the master then sits on top of that.

## Should I take the limiter off my master bus?

Yes, for the file you send. Bypass the limiter, the clipper, and anything else on the master bus that's there to make the mix louder or denser. Plenty of producers mix into a limiter so they can hear something close to a finished level. That's a reasonable way to work. Switch it off before the bounce.

If the mix falls apart without the limiter, with the vocal jumping out or the low end swelling, the limiter was doing mix work. Fix that in the mix first. [Mixing vs mastering](/articles/mixing-vs-mastering) covers how to tell which stage a problem belongs to.

<!-- TODO(Caedmon): do you want a second bounce with the limiter on, as a reference for the feel you're after? If yes, add one or two sentences here. If no, delete this note. -->

## Does the mix's LUFS matter?

Not yet. LUFS measures average loudness over time. Peak level measures the single loudest point. They answer different questions. A mix with no limiter will read quiet in LUFS, often well below a released song, and that's normal. Final loudness is set in mastering, and streaming services adjust playback volume anyway. Spotify, for example, normalizes to -14 LUFS by default. The details are in [LUFS for streaming](/articles/lufs-streaming-explained).

## How do I check headroom in my DAW?

1. Bypass everything on the master bus, then play the whole song from the top. Don't just loop the chorus. The loudest peak might be a snare hit in the bridge.
2. Read the peak-hold number on the master meter. That's the highest value it reached, not where it's moving now.
3. If the peak is above your target or the clip light came on, pull the master fader down until the peak sits in range. Don't use a limiter to do it. If you have a compressor or other dynamics on the master bus, lower the level before it instead (trim your tracks or the mix-bus gain), so the processing you've dialed in keeps behaving the same.
4. Export with normalize off and dither off.
5. Check the exported file, not just the session. Drop it on a new track and play it through a meter, or read the peak in your DAW's file info if it shows one.

## Mix export check

| Setting | What to send | Why |
| --- | --- | --- |
| Peak level | -3 to -6 dBFS, never 0 | Room for EQ, compression and limiting |
| Master-bus processing | Bypassed | Limiting can't be undone |
| Format | WAV or AIFF | Uncompressed. MP3 throws audio away |
| Bit depth | 24-bit | Keeps low-level detail. Dither comes later |
| Sample rate | Your session's rate | Any conversion happens in mastering |
| Dither | Off | Applied once, on the final master |
| Normalize | Off | It can push the peak back to 0 dBFS |

For the rest of what goes with the file, such as reference tracks and notes, see the [full mix-prep checklist](/articles/how-to-prepare-stems-for-mastering#checklist) and the [export settings](/articles/how-to-prepare-stems-for-mastering#export-settings) in the stems guide.

## What if I already exported too hot, or limited?

If you still have the session, fix it and export again. It takes a few minutes and the master starts from a clean file. If you can't, because the session is gone or the beat came as a finished bounce, send what you have and say so in your notes. Turning a clipped file down doesn't undo the clipping, but knowing about it up front changes how the master is approached.

<!-- TODO(Caedmon): in one or two sentences, what do you do when a mix arrives clipped or limited? Ask for a re-export, or work with it? Replace the last sentence above with your answer. -->

If you want to hear how your mix holds up before you book, the [free mastering sample](/free-mastering-sample) takes a WAV or MP3 up to 150 MB, and Caedmon, Maxcren's lead engineer, masters 30 seconds of it. One free sample per new artist.
