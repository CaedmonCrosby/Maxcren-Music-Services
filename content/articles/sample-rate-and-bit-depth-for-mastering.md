---
title: "What sample rate and bit depth to export for mastering?"
seo_title: "Sample rate and bit depth for a mastering export"
date: 2026-11-27
updated: 2026-11-27
author: "Caedmon Crosby"
tag: Mixing
read_time: 6 min read
description: "Export a 24-bit or 32-bit float WAV at your session's sample rate, with no limiter and no dither. When 16-bit is fine, and why not to convert the rate."
keywords: "sample rate and bit depth for mastering, 24 bit vs 32 bit float mastering, 44.1 vs 48 kHz, export settings for mastering, dither before mastering"
cta_heading: "Hear 30 seconds of your song mastered, free"
cta_body: "I master 30 seconds of your song. One per new artist. No card, no account. Master Only is $49/song with 1 revision round."
cta_link_label: "Get my free 30-second sample"
cta_link_url: "/free-mastering-sample"
faq:
  - q: "What sample rate should I export for mastering?"
    a: "The same rate as your session. Don't convert 44.1 kHz to 48 kHz, or the other way, just to send the mix."
  - q: "Is 24-bit better than 16-bit for a mastering export?"
    a: "Yes, if you still have the session. 16-bit is fine if it's the only file you have. Don't convert a 16-bit file up to 24-bit."
  - q: "Should I export 32-bit float?"
    a: "If your DAW offers it, yes. I take 24-bit or 32-bit float, and 32-bit float is the safest choice because peaks can't clip on export. Keep the limiter and dither off either way."
  - q: "Should I dither the file I send for mastering?"
    a: "No. Leave dither off. Dither belongs on the final master when the bit depth is reduced for delivery."
  - q: "Can I send an MP3?"
    a: "For a paid master, send a WAV or AIFF. The free mastering sample takes WAV or MP3 up to 150 MB."
skip_build: false
---

Export an uncompressed stereo WAV at the same sample rate as your session: 44.1 kHz if the session is 44.1 kHz, 48 kHz if it's 48 kHz. Use 24-bit or 32-bit float, and pick 32-bit float if you can, because peaks can't clip on export. Leave the limiter and dither off. Send 16-bit only if it's all you have.

**Key takeaways**

- Keep the session's sample rate. Don't convert it just to send the mix.
- 24-bit and 32-bit float are both fine. 32-bit float is the safest, because the file can't clip on export.
- 16-bit is fine if it's the only version you have. Don't convert it up to 24-bit.
- No limiter and no dither on the mix bus. Normalize off too.
- This is the file you send for mastering. The file you upload to a distributor is a separate decision.

## What should I export if I just want the default?

A WAV at your session's sample rate, at 24-bit or 32-bit float, with nothing on the master bus and dither and normalize off. That's the whole rule I use for every mix sent to me.

This page only covers sample rate and bit depth. For the rest of the prep (stems vs a stereo mix, references, file names), see the [export settings in my mix prep guide](/articles/how-to-prepare-stems-for-mastering#export-settings) and its [full checklist](/articles/how-to-prepare-stems-for-mastering#checklist).

| Setting | What to choose | Why |
|---|---|---|
| Format | WAV (AIFF also works) | Uncompressed. MP3 and other lossy formats throw away data mastering can't put back. |
| Bit depth | 32-bit float or 24-bit; 16-bit only if that's all you have | 32-bit float can't clip on export. 24-bit keeps more low-level detail than 16-bit. |
| Sample rate | Same as the session | Converting adds a step and gains nothing for the master. |
| Dither | Off | Dither belongs on the finished master when it's reduced to 16-bit. |
| Normalize | Off | It can push the peak back up to 0 dBFS. |

*This table is for the file you send for mastering, not the file you upload to a distributor.*

## Why 24-bit instead of 16-bit?

If you still have the session, a 24-bit export keeps more low-level detail than a 16-bit one: quiet tails, reverb decays, the soft start of a song. Mastering works on that material, so it helps to send all of it.

16-bit isn't a problem if it's the only file you have. Maybe the session is gone, or the computer it lived on is. Send the 16-bit WAV and I'll work from it.

What I'd skip is converting a 16-bit file up to 24-bit and calling it a 24-bit mix. The file gets bigger, but the detail that was lost at 16-bit doesn't come back. The original 16-bit file is the more honest thing to send.

## What if my session is 32-bit float?

Then export 32-bit float if your DAW offers it. Of the formats I take, it's the safest.

Here's why. A 16-bit or 24-bit file is fixed-point, with a hard ceiling at 0 dBFS. Nothing in it can go above that line, so any peak that tries gets cut flat. That's clipping. A float session works differently: the master meter can go past 0 without anything clipping inside the session. The clip only happens when you bounce to a 16-bit or 24-bit file. A 32-bit float file doesn't have that ceiling, so an over in the session isn't cut off on the way out.

That doesn't mean levels stop mattering. Keep your loudest moment below 0 dBFS on the meter and nothing clipping, the same as the prep checklist says. If you do export 24-bit from a float session, treat 0 as a hard wall. [How much headroom to leave for mastering](/articles/how-much-headroom-for-mastering) covers how to check that without me repeating it here.

One practical note: a 32-bit float file is about a third larger than the same mix at 24-bit. That's normal and nothing to worry about.

## Should I export at 44.1 kHz, 48 kHz, or a higher rate?

Match the session. A 44.1 kHz project exports at 44.1 kHz. A 48 kHz project exports at 48 kHz. I don't ask anyone to convert the rate before they send a mix.

Don't convert 44.1 kHz to 48 kHz, or 48 kHz to 44.1 kHz, just to send it. And don't upsample a 44.1 kHz or 48 kHz session to 88.2, 96 or 192 kHz for mastering. Upsampling makes a bigger file. It doesn't add detail that wasn't recorded.

If your project is for something with its own delivery spec, like a film or a game, tell me before you export. Don't guess at a rate.

A higher sample rate also won't make the song louder. Loudness is set in mastering. If you want to know how streaming services handle it, see [LUFS for streaming](/articles/lufs-streaming-explained).

The file you send for mastering also isn't the file you upload to your distributor. That's a different choice, and you make it later, from the finished master.

## Should I dither before I send the mix?

No. Leave dither off on the bounce you send me, and keep the limiter off the mix bus too.

Dither is for a bit-depth reduction on the finished master, for example 24-bit or 32-bit float down to 16-bit. If you dither the mix and the master gets dithered again later, it's been done twice for no reason. If you send 32-bit float or 24-bit, there's no reduction happening, so there's nothing to dither.

The same goes for a limiter. A limiter on the mix bus makes the decisions mastering is supposed to make, and it can't be undone in the file you send. Bypass it, along with any clipper, compressor or saturation you put there to make the mix sound louder.

Normalize stays off as well. It can push the peak right back up to 0 dBFS after you've set the level with the master fader.

## How do I export the file, step by step?

1. Bypass everything on the master bus: limiter, clipper, compressor and saturation.
2. Play the loudest part of the song and check the master meter stays below 0 dBFS.
3. Open your DAW's export or bounce window and choose WAV, stereo.
4. Set the bit depth to 32-bit float. If that isn't offered, use 24-bit.
5. Set the sample rate to match your session. Check the project settings if you're not sure what it is.
6. Turn dither off and normalize off.
7. Export the whole song, from the start to the end of the session.
8. Open the file's properties to confirm the format, bit depth and sample rate. Then play it through once.

## What does a release-ready master come back as?

Two files, both included at no extra charge: a hi-res 24-bit WAV at the native project sample rate (44.1 kHz or 48 kHz), and a 16-bit file at 44.1 kHz or 48 kHz. That's why I want your mix at its own rate. The 24-bit master can stay there, with no conversion in between.

I do the mastering myself, and I make notes against the references you send. [Master Only is $49/song and Mix + Master is $99/song](/mixing-mastering). A standard order includes 1 revision round, or 3 with Pro at $29/month. A single song's first delivery usually takes 2–4 business days. That's an estimate, not a guarantee.

If you want to hear how your mix comes back, [get a free mastering sample](/free-mastering-sample): 30 seconds of your song, mastered. One per new artist. No card, no account.

If you have a question this page doesn't answer, the [FAQ](/faq) covers more of how I work.

*Last updated November 27, 2026.*

<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  "itemListElement": [
    { "@type": "ListItem", "position": 1, "name": "Home", "item": "https://maxcren.com/" },
    { "@type": "ListItem", "position": 2, "name": "Articles", "item": "https://maxcren.com/articles/" },
    { "@type": "ListItem", "position": 3, "name": "What sample rate and bit depth to export for mastering?", "item": "https://maxcren.com/articles/sample-rate-and-bit-depth-for-mastering" }
  ]
}
</script>

<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "HowTo",
  "name": "How to export your mix for mastering",
  "step": [
    { "@type": "HowToStep", "position": 1, "text": "Bypass everything on the master bus: limiter, clipper, compressor and saturation." },
    { "@type": "HowToStep", "position": 2, "text": "Play the loudest part of the song and check the master meter stays below 0 dBFS." },
    { "@type": "HowToStep", "position": 3, "text": "Open your DAW's export or bounce window and choose WAV, stereo." },
    { "@type": "HowToStep", "position": 4, "text": "Set the bit depth to 32-bit float. If that isn't offered, use 24-bit." },
    { "@type": "HowToStep", "position": 5, "text": "Set the sample rate to match your session. Check the project settings if you're not sure what it is." },
    { "@type": "HowToStep", "position": 6, "text": "Turn dither off and normalize off." },
    { "@type": "HowToStep", "position": 7, "text": "Export the whole song, from the start to the end of the session." },
    { "@type": "HowToStep", "position": 8, "text": "Open the file's properties to confirm the format, bit depth and sample rate. Then play it through once." }
  ]
}
</script>
