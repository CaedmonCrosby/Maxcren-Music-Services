---
title: "True peak for streaming: should you use -1 dBTP or -2 dBTP?"
seo_title: "True peak for streaming: -1 dBTP or -2 dBTP?"
date: 2026-11-13
updated: 2026-11-13
author: "Caedmon Crosby"
tag: Mastering
read_time: 6 min read
description: "Spotify for Artists says keep true peak under -1 dBTP, or -2 dBTP if louder than -14 integrated LUFS. What true peak is, why codecs clip, how to check."
keywords: "true peak for streaming, -1 dbtp vs -2 dbtp, spotify true peak, true peak vs sample peak, inter-sample peaks, true peak limiter settings, why does my master clip after upload"
cta_heading: "Hear 30 seconds of your song mastered, free"
cta_body: "I master 30 seconds of your song. One per new artist. No card, no account. Master Only is $49/song with 1 revision round."
cta_link_label: "Get my free 30-second sample"
cta_link_url: "/free-mastering-sample"
faq:
  - q: "Is 0 dBFS okay for a streaming master?"
    a: "Not by Spotify's guidance. Spotify for Artists asks for true peak below -1 dBTP, or below -2 dBTP if the master is louder than -14 integrated LUFS. A file that peaks at 0 dBFS on a sample-peak meter can already be over 0 on true peak, and lossy encoding can push it higher."
  - q: "What does dBTP mean?"
    a: "Decibels relative to full scale, true peak. It's a peak level measured with the true-peak method in ITU-R BS.1770, which estimates the peaks between samples, not only the stored sample values."
  - q: "What true peak does Apple Music want?"
    a: "Apple doesn't publish a dBTP number that I could find. Its Apple Digital Masters guide asks you to avoid clipping, suggests leaving at least 1 dB of headroom, and provides afconvert and afclip so you can encode to AAC and check the encoded file for clipping."
  - q: "Is -0.1 dBTP safe if I use a true-peak limiter?"
    a: "It's safe for the file you export, but not for the encode. A true-peak limiter controls peaks in your WAV. Lossy codecs change the waveform afterwards, which is why Spotify asks for -1 dBTP, or -2 dBTP for loud masters."
  - q: "Does true peak affect loudness normalization?"
    a: "Mostly no. Spotify turns loud tracks down, which true peak doesn't change. It can matter for quiet tracks: Spotify only turns them up as far as their true peak allows, leaving 1 dB of headroom."
skip_build: false
---

Keep true peak below -1 dBTP, and below -2 dBTP if your master is louder than -14 integrated LUFS. That's [Spotify for Artists' guidance](https://support.spotify.com/us/artists/article/loudness-normalization/), because lossy encodes like Ogg/Vorbis and AAC can create peaks above the original. Measure it with a true-peak meter, as defined in ITU-R BS.1770, not a sample-peak meter.

The loudness side of this, what -14 LUFS means and what each platform publishes, is in [LUFS for streaming: what each platform actually publishes](/articles/lufs-streaming-explained). This page covers the peak side: what true peak is, which ceiling to use, and how to check it.

**Key takeaways**

- Spotify for Artists asks for true peak below -1 dBTP, or below -2 dBTP if the master is louder than -14 integrated LUFS.
- Sample peak and true peak are different readings. A file can show 0 dBFS on a sample-peak meter and still be over on true peak.
- Spotify says the same guidance applies to tracks delivered for lossless playback.
- Apple, YouTube and Amazon don't publish a dBTP number that I could find. Spotify's figures are the only official ones here.

## What is true peak, and how is it different from sample peak?

A digital file stores the waveform as a series of samples. A sample-peak meter shows the highest of those stored values. When the file plays, the converter rebuilds a smooth waveform between the samples, and that waveform can rise above the highest sample. Those are inter-sample peaks.

A true-peak meter estimates them. The method is set out in [ITU-R BS.1770](https://www.itu.int/rec/R-REC-BS.1770), the same standard that defines LUFS. The unit is dBTP, decibels relative to full scale, true peak.

| | Sample peak | True peak |
|---|---|---|
| What it measures | The highest stored sample value | The estimated peak of the rebuilt waveform, including between samples |
| Unit | dBFS | dBTP |
| Meter | Most DAW channel and master meters | A meter or limiter with a true-peak mode (BS.1770) |
| Used for | Checking a mix doesn't clip on export | Setting and checking the ceiling of a final master |

In a mix with a few dB of headroom, the difference doesn't matter much. That's why [how much headroom to leave in your mix](/articles/how-much-headroom-for-mastering) is about sample peak. On a loud final master, where the limiter holds peaks right under the ceiling, it matters.

## Why does my master clip after upload?

Streaming services don't play your WAV. Spotify lists Ogg/Vorbis and AAC as its lossy formats. Encoding to either one changes the waveform, and the peaks of the encoded file can come out higher than the peaks of your master.

Spotify for Artists says louder tracks are more susceptible to this extra distortion. A dense master that sits right against its ceiling has the least room for those new peaks. That's the reason for the tighter -2 dBTP number on loud masters.

## Should you use -1 dBTP or -2 dBTP?

Use the integrated loudness of your master to decide. This table is Spotify for Artists' guidance, checked on November 13, 2026.

| Integrated loudness of your master | Keep true peak below | Source |
|---|---|---|
| -14 LUFS or quieter | -1 dBTP | [Spotify for Artists](https://support.spotify.com/us/artists/article/loudness-normalization/) |
| Louder than -14 LUFS | -2 dBTP | [Spotify for Artists](https://support.spotify.com/us/artists/article/loudness-normalization/) |

What about the other platforms? I couldn't find a published dBTP number from Apple Music, YouTube or Amazon Music. Apple's [Apple Digital Masters guide](https://www.apple.com/apple-music/apple-digital-masters/docs/apple-digital-masters.pdf) asks you to avoid clipping and recommends leaving at least 1 dB of headroom. Since Spotify is the one platform that states a true-peak number, its rule is a sensible baseline for a single master you send everywhere.

<!-- TODO(Caedmon): Do you change your ceiling for loud genres (trap, EDM) vs dynamic ones? One or two sentences in your words, e.g. "In my experience...". Leave out if you'd rather not say. -->

## Does true peak matter for lossless streaming?

Yes, by Spotify's account. Spotify for Artists says its mastering guidelines also apply to tracks delivered for lossless playback. It processes every delivered file for both compressed and lossless streaming, and you send one stereo master per track.

So you don't need a separate lossless master with a higher ceiling. One file, below -1 dBTP (or -2 dBTP if loud), covers both.

## How do you set and check true peak?

These steps work in any DAW and with any limiter that has a true-peak or oversampling mode.

1. **Turn on true-peak mode on your final limiter.** Some limiters call it true peak, others oversampling. Without it, the limiter only watches sample peaks.
2. **Set the ceiling from the table.** -1 dBTP if the master is -14 integrated LUFS or quieter, -2 dBTP if it's louder. Measure integrated loudness over the whole song, not a loud section.
3. **Export the master.** Use the format and bit depth you'll deliver. The [export settings for mastering](/articles/how-to-prepare-stems-for-mastering#export-settings) guide covers the mix side of this.
4. **Measure the exported file.** Load the WAV back in and read the maximum true peak across the whole file. The session meter isn't enough, because dither and bit-depth conversion happen on export.
5. **Optional: check an encoded copy.** On a Mac, Apple's `afconvert` tool encodes to AAC the way Apple does at ingest, and `afclip` flags any clipped samples in the encoded file. Apple says this matters because levels that show no overs in the PCM file can still clip when encoded.

<!-- TODO(Caedmon): Do you oversample or use a true-peak limiter mode, and what ceiling do you actually use on most masters? General terms only, no plugin names unless you want them. -->

If you'd rather not chase inter-sample peaks yourself, [get a free mastering sample](/free-mastering-sample) and hear 30 seconds of your song mastered.

## Does a lower ceiling make my song quieter on Spotify?

Usually not. Spotify normalizes playback to -14 LUFS, per Spotify for Artists. A loud master gets turned down to that level, and dropping its ceiling from -1 to -2 dBTP doesn't change where it lands.

Quiet, dynamic tracks are the exception. Spotify turns them up only as far as their true peak allows, leaving 1 dB of headroom for lossy encodings. Spotify's own example is a track at -20 LUFS with a true peak of -5 dBFS. It gets raised only to -16 LUFS, not to -14.

For a quiet master, extra true-peak headroom costs nothing, and peaks close to the ceiling limit how far Spotify can raise it. The [LUFS guide](/articles/lufs-streaming-explained) explains integrated loudness and normalization in more detail.

## Where does this fit in mastering?

Setting the ceiling is the last step of mastering. It doesn't fix a mix. If the master distorts at -1 dBTP, the problem is usually earlier, in how hard the limiter is working or in the mix itself. [Mixing vs mastering](/articles/mixing-vs-mastering) covers which problems belong to which stage.

When I master a song on [Master Only ($49/song)](/mixing-mastering), I work it myself, not through a preset chain, and you get notes against your references and 1 revision round. First delivery usually takes 2–4 business days, which is an estimate, not a guarantee.
