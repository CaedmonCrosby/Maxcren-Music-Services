---
title: "How much headroom should you leave for mastering?"
seo_title: "How much headroom to leave for mastering"
date: 2026-10-07
updated: 2026-11-22
author: "Caedmon Crosby"
tag: Mastering
read_time: 6 min read
description: "There is no exact peak number to hit before mastering. Your mix needs no clipping and no limiter on the master bus. Why it matters and how to check it."
keywords: "how much headroom should I leave for mastering, headroom for mastering, mix peak level before mastering, clipping before mastering, master bus limiter before mastering, LUFS of mix before mastering"
cta_heading: "Hear 30 seconds of your song mastered, free"
cta_body: "Send your mix with the limiter off. Caedmon, Maxcren's lead engineer, masters 30 seconds and emails it back, usually within 1–2 business days. One free sample per new artist. No card. The full master is $49."
cta_link_label: "Get my free 30-second sample"
cta_link_url: "/free-mastering-sample"
faq:
  - q: "Is there a required amount of headroom?"
    a: "No. There's no official standard for mix headroom. What matters is that nothing clips and there's no limiter or clipper on the master bus."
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

Headroom is the gap between the loudest peak in your mix and 0 dBFS, the ceiling of a 16- or 24-bit file. You don't need to hit an exact number for mastering. Two things matter: the mix never clips, and there's no limiter or clipper on the master bus making it louder. Leave some room below 0 dBFS, bypass those plugins before you export, and the file is ready. At this stage the peak level matters. The LUFS reading doesn't yet.

## What headroom means

A fixed-point file (16- or 24-bit) has a hard ceiling at 0 dBFS (decibels relative to full scale). Nothing in a 24-bit WAV can go above it. When a mix tries to, the tops of the waveform get cut flat. That's clipping. Headroom is how far below the ceiling your loudest moment sits, so a mix that peaks at -5 dBFS has 5 dB of headroom.

Most DAW meters show sample peak, the highest value among the stored samples. The waveform a converter actually plays back can rise a little above those values, in between samples. True-peak meters estimate that, using the method in [ITU-R BS.1770](https://www.itu.int/rec/R-REC-BS.1770). You don't need to chase true peak in a mix with a few dB of headroom. It matters on the final master, which the [true peak section of the LUFS guide](/articles/lufs-streaming-explained#true-peak) covers.

## How much headroom should a mix have?

Enough that nothing clips. There's no official standard for mix headroom, and engineers ask for different amounts. If the loudest peak in the whole song stays below 0 dBFS and nothing on the master bus is there to make it louder, the mix has the room mastering needs.

The exact figure matters very little. The same mix peaking a couple of dB higher or lower is still the same mix, and mastering sets the final level either way. A mix that clipped on export is a different file. The flattened peaks are part of it now.

If your session runs in 32-bit float, watch the export. Inside a float session the master meter can go past 0 without anything clipping. The clip happens when you bounce to a 16- or 24-bit file, because neither can store anything above 0 dBFS. Treat 0 as a hard wall on the meter even when your DAW doesn't.

Send a 24-bit or 32-bit float WAV. If the only version you have is a 16-bit WAV, I'll take that too. For the sample rate and dither settings, see [what sample rate and bit depth to export for mastering](/articles/sample-rate-and-bit-depth-for-mastering).

## Why does mastering need headroom?

Mastering is EQ, compression and limiting on one stereo file. A low-end boost raises peaks. Some compression settings do too. The limiter at the end raises the level to release loudness and catches those peaks. If your file arrives peaking at 0 dBFS, it usually gets turned down first. That's fine if the file is clean. If it already clipped, turning it down only gives you a quieter clipped file.

A mix bounced through a limiter has a different problem. The transients the limiter flattened are gone, and no plugin puts them back. Everything in the master then sits on top of that.

## Should I take the limiter off my master bus?

Yes, for the file you send. Bypass the limiter, the clipper, and anything else on the master bus that's there to make the mix louder or denser. Plenty of producers mix into a limiter so they can hear something close to a finished level. That's a reasonable way to work. Switch it off before the bounce.

If the mix falls apart without the limiter, with the vocal jumping out or the low end swelling, the limiter was doing mix work. Fix that in the mix first. [Mixing vs mastering](/articles/mixing-vs-mastering) covers how to tell which stage a problem belongs to.

## Does the mix's LUFS matter?

Not yet. LUFS measures average loudness over time. Peak level measures the single loudest point. They answer different questions. A mix with no limiter will read quiet in LUFS, often well below a released song, and that's normal. Final loudness is set in mastering, and streaming services adjust playback volume anyway. Spotify, for example, normalizes to -14 LUFS by default. The details are in [LUFS for streaming](/articles/lufs-streaming-explained).

## How do I check headroom in my DAW?

1. Bypass the limiter, any clipper, and anything else on the master bus that's there for loudness, then play the whole song from the top. Don't just loop the chorus. The loudest peak might be a snare hit in the bridge.
2. Read the peak-hold number on the master meter. That's the highest value it reached, not where it's moving now.
3. If the peak hits 0 dBFS or the clip light came on, pull the master fader down until the peak sits comfortably below 0. Don't use a limiter to do it. In most DAWs the master fader sits after the master-bus plugins, so turning it down won't change how a bus compressor you've kept on is working.
4. Export with normalize off and dither off.
5. Check the exported file, not just the session. Drop it on a new track and play it through a meter, or read the peak in your DAW's file info if it shows one.

## Mix export check

| Setting | What to send | Why |
| --- | --- | --- |
| Peak level | Below 0 dBFS, no clipping | Room for EQ, compression and limiting |
| Master-bus processing | Bypassed | Limiting can't be undone |
| Format | WAV or AIFF | Uncompressed. MP3 throws audio away |
| Bit depth | 24-bit or 32-bit float; 16-bit only if that's all you have | 24-bit and 32-bit float keep more low-level detail. Dither comes later |
| Sample rate | Your session's rate | Any conversion happens in mastering |
| Dither | Off | Applied once, on the final master |
| Normalize | Off | It can push the peak back to 0 dBFS |

For the rest of what goes with the file, such as reference tracks and notes, see the [full mix-prep checklist](/articles/how-to-prepare-stems-for-mastering#checklist) and the [export settings](/articles/how-to-prepare-stems-for-mastering#export-settings) in the stems guide.

## What if I already exported too hot, or limited?

If you still have the session, fix it and export again. It takes a few minutes and the master starts from a clean file. If you can't, because the session is gone or the beat came as a finished bounce, send what you have and say so in your notes.

When a mix comes in clipped or limited, I ask for a re-export. If the clipping is minor, I turn the gain down, run iZotope RX 9 De-clip, and carry on with the request. That helps, but it doesn't fully restore the peaks, so a clean export is always better.

If you want to hear how your mix holds up before you book, the [free mastering sample](/free-mastering-sample) takes a WAV or MP3 up to 150 MB, and you get 30 seconds of it back mastered.
