---
title: "What file format should you upload to your distributor?"
seo_title: "What format to upload music to your distributor"
date: 2026-11-17
updated: 2026-11-17
author: "Caedmon Crosby"
tag: Release
read_time: 6 min read
description: "Upload a stereo lossless file, usually WAV. Bit depth and sample rate depend on your distributor. When 24-bit or 16-bit is right, and when to dither."
keywords: "what format to upload music to distributor, wav 16 bit or 24 bit for streaming, best export settings for distribution, dither before upload"
cta_heading: "Hear 30 seconds of your song mastered, free"
cta_body: "I master 30 seconds of your song. One per new artist. No card, no account. Master Only is $49/song with 1 revision round."
cta_link_label: "Get my free 30-second sample"
cta_link_url: "/free-mastering-sample"
faq:
  - q: "Can I upload an MP3 to my distributor?"
    a: "Some distributors accept it, but if you have a WAV or FLAC, use that. An MP3 has already thrown away audio data, and the stores encode again from whatever you send."
  - q: "Is 24-bit better than 16-bit for streaming?"
    a: "24-bit is the higher-resolution file to upload when your distributor accepts it. It doesn't mean every store will stream it at 24-bit. Follow your distributor's list of accepted formats."
  - q: "Do I need to convert 48 kHz to 44.1 kHz?"
    a: "Only if your distributor requires 44.1 kHz. Otherwise, leave the master at its own sample rate."
  - q: "Should I dither a 24-bit master before I upload it?"
    a: "Not if it stays at 24-bit. Dither when you reduce it to 16-bit."
  - q: "What format does Maxcren deliver?"
    a: "A hi-res 24-bit WAV at the native project sample rate (44.1 kHz or 48 kHz), plus a standard 16-bit master at 44.1 kHz or 48 kHz. Both are included at no extra charge."
skip_build: false
---

Upload a stereo lossless master, usually a WAV, or a FLAC if your distributor asks for one. Don't upload an MP3 if you still have the lossless file. Bit depth and sample rate aren't universal: some distributors take 16-bit or 24-bit at a range of rates, and some ask for 16-bit, 44.1 kHz. Dither only when you reduce bit depth.

**Key takeaways**

- Read your distributor's current upload help page before you export anything.
- Send a stereo WAV or FLAC of the finished master. Use MP3 only if it's all you have.
- If 24-bit is accepted, upload the 24-bit master. If only 16-bit is accepted, export a 16-bit version with dither.
- Keep the master's sample rate unless the distributor requires a different one.
- Type your title and artist name into the distributor's form. Don't count on tags inside the file.

## Is there one correct format for every distributor?

No. Distributors' own upload help pages don't agree.

Some accept almost any lossless format at any common sample rate. Some ask for 16-bit, 44.1 kHz WAV or FLAC and nothing else. One asks for FLAC or MP3 and doesn't list WAV at all. Another recommends 24-bit at 192 kHz while still accepting 16-bit, 44.1 kHz.

Open your distributor's current help page, then export to match it. Don't upsample a 44.1 kHz or 48 kHz master to 96 kHz or 192 kHz because a help page recommends a high rate. Upsampling makes a bigger file. It doesn't add detail that wasn't in the master.

## Should I upload WAV, FLAC or MP3?

Upload lossless: WAV or FLAC, whichever your distributor lists. FLAC carries the same audio in a smaller file.

Several distributors accept MP3 but warn against it, and their reason holds up. When your release goes out, the stores encode it into their own formats. An MP3 has already lost data, and that second encode stacks more loss on top. Starting from a lossless file gives every store the full master to work from.

The same goes for M4A, WMA and other lossy types. If you have the WAV, send the WAV.

## Should I upload 16-bit or 24-bit?

It depends on what your distributor accepts. If 24-bit is on the list, upload the 24-bit master. That's the higher-resolution file you already have, and there's no reason to throw it away.

If the distributor only takes 16-bit, export a 16-bit version and dither on the way down.

Some distributors say they convert higher-resolution files to 16-bit, 44.1 kHz for most stores and send 24-bit only to a few. So what reaches each store may be converted in ways you don't control. Your job is to send the highest-quality file that distributor accepts.

## What sample rate should I use?

Keep the master's sample rate unless the distributor requires a specific one. Often that's 44.1 kHz. If your master is 48 kHz and they accept 48 kHz, upload it as it is. Don't convert from 48 kHz to 44.1 kHz, or the other way round, unless their specs say you must.

If a conversion is required, do it once, from the highest-quality master you have. Don't convert a file that's already been converted, and don't do it in an app that saves to a lossy format.

## Should I dither before I upload?

Dither when you reduce bit depth, for example from 24-bit or 32-bit float down to 16-bit. Leave it off if the file stays at 24-bit. Don't dither twice. If your 16-bit master already has dither, don't add more when you export it again.

This is the other half of the rule in my guide on [how to prepare your mix for mastering](/articles/how-to-prepare-stems-for-mastering#export-settings). The mix you send to a mastering engineer goes out with dither off. Dither belongs on the final master, when the bit depth is reduced for delivery.

## What else should I check before I hit upload?

The upload file is the finished master, not the pre-master. The limiter and final loudness are already on it. That's different from the mix you'd send for mastering, which has nothing on the master bus and [some headroom left](/articles/how-much-headroom-for-mastering). Loudness is decided in mastering, not at upload. If you want the background, [LUFS for streaming](/articles/lufs-streaming-explained) covers how the stores adjust playback volume.

Make sure the file is stereo. A leftover mono bounce is a common slip. Upload mono only if the release really is mono and your distributor allows it.

Keep the filename plain. Letters, numbers, hyphens and underscores are safe everywhere. Several help pages warn that characters like `\ / : * ? " < > |` can make an upload fail.

Don't rely on the title and artist tags embedded in the file. More than one distributor says that information isn't passed on to stores. Enter it in the distributor's form.

### How to export your file for upload

1. Open your distributor's current upload help page. Write down the accepted formats, bit depths, sample rates and channel setting.
2. Start from the finished master, not the mix you sent for mastering.
3. Choose WAV or FLAC, whichever the distributor lists.
4. Pick the bit depth. Use 24-bit if it's accepted. If only 16-bit is accepted, export 16-bit with dither on, once.
5. Keep the master's sample rate. Convert only if the distributor requires a different rate, and do it once from the highest-quality master.
6. Name the file using letters, numbers, hyphens and underscores only.
7. Check the exported file's properties for format, stereo, bit depth and sample rate. Then play it all the way through.
8. Upload the file, and type your track details into the distributor's form.

## What upload settings should I use?

Use this as a starting point when a help page is unclear. It doesn't replace your distributor's own list.

| Setting | Safe starting point | Why you still have to check |
| --- | --- | --- |
| File format | Stereo lossless WAV, or FLAC if requested | At least one distributor asks for FLAC or MP3, not WAV |
| Bit depth | 24-bit if accepted, otherwise 16-bit with dither | Some accept both. Some take 16-bit only |
| Sample rate | Keep the master's rate unless they require 44.1 kHz | Accepted rates vary from 44.1 kHz only to 192 kHz |
| MP3 | Only if you no longer have a lossless file | Some accept it, but stores encode it again |
| Dither | Only when you reduce bit depth | Dithering a 24-bit file adds noise for no reason |
| Filename | Letters, numbers, hyphens, underscores | Other characters can make an upload fail |

## What file does Maxcren deliver?

When I master a song at [Maxcren Music Services](/mixing-mastering), you get two files, both included at no extra charge:

- **Hi-res digital master:** 24-bit WAV at the native project sample rate (44.1 kHz or 48 kHz).
- **Standard digital master:** 16-bit at 44.1 kHz or 48 kHz.

Check which file matches your distributor's list before you upload. If neither matches, ask me before you convert one yourself.

If you still need a release-ready master before you upload, [get a free mastering sample](/free-mastering-sample): 30 seconds of your song, mastered.

The full service is a fixed price. [Master Only is $49/song](/mixing-mastering#packages), and Mix + Master is $99/song. A standard order includes 1 revision round, or 3 with Pro at $29/month. The first delivery of a single song usually takes 2–4 business days. That's an estimate, not a guarantee.

*Last updated November 17, 2026. Distributors change their upload specs, so check their help page on the day you upload.*

<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  "itemListElement": [
    { "@type": "ListItem", "position": 1, "name": "Home", "item": "https://maxcren.com/" },
    { "@type": "ListItem", "position": 2, "name": "Articles", "item": "https://maxcren.com/articles/" },
    { "@type": "ListItem", "position": 3, "name": "What file format should you upload to your distributor?", "item": "https://maxcren.com/articles/what-format-to-upload-to-distributor" }
  ]
}
</script>

<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "HowTo",
  "name": "How to export your file for upload",
  "step": [
    { "@type": "HowToStep", "position": 1, "text": "Open your distributor's current upload help page. Write down the accepted formats, bit depths, sample rates and channel setting." },
    { "@type": "HowToStep", "position": 2, "text": "Start from the finished master, not the mix you sent for mastering." },
    { "@type": "HowToStep", "position": 3, "text": "Choose WAV or FLAC, whichever the distributor lists." },
    { "@type": "HowToStep", "position": 4, "text": "Pick the bit depth. Use 24-bit if it's accepted. If only 16-bit is accepted, export 16-bit with dither on, once." },
    { "@type": "HowToStep", "position": 5, "text": "Keep the master's sample rate. Convert only if the distributor requires a different rate, and do it once from the highest-quality master." },
    { "@type": "HowToStep", "position": 6, "text": "Name the file using letters, numbers, hyphens and underscores only." },
    { "@type": "HowToStep", "position": 7, "text": "Check the exported file's properties for format, stereo, bit depth and sample rate. Then play it all the way through." },
    { "@type": "HowToStep", "position": 8, "text": "Upload the file, and type your track details into the distributor's form." }
  ]
}
</script>
