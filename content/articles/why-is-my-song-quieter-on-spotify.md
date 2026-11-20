---
title: "Why is my song quieter on Spotify than other songs?"
seo_title: "Why is my song quieter on Spotify?"
date: 2026-11-20
updated: 2026-11-20
author: "Caedmon Crosby"
tag: Mastering
read_time: 6 min read
description: "Per Spotify for Artists, loud tracks are turned down and quiet ones raised only as far as their peaks allow. Why your song can sound quieter or flatter."
keywords: "why is my song quieter on spotify, spotify normalization turned my song down, song sounds different on spotify, loud master sounds worse on spotify, spotify volume normalization"
cta_heading: "Hear 30 seconds of your song mastered, free"
cta_body: "I master 30 seconds of your song. One per new artist. No card, no account. Master Only is $49/song with 1 revision round."
cta_link_label: "Get my free 30-second sample"
cta_link_url: "/free-mastering-sample"
faq:
  - q: "Does Spotify turn my song down?"
    a: "Yes, if it's louder than the listener's normalization level. The default, Normal, is -14 integrated LUFS. That's negative gain, and Spotify for Artists says no additional distortion occurs."
  - q: "Why is my song louder in the web player than in the app?"
    a: "Because, per Spotify for Artists, the web player and 3rd-party devices like TVs or speakers don't use loudness normalization. Compare in the Spotify app on Normal."
  - q: "Should I master louder so my song isn't quieter than others?"
    a: "No. On Normal, a louder master is turned down to the same level as everything else. It can sound flatter once that gain comes off, and Spotify asks loud masters to keep true peak below -2 dBTP."
  - q: "Do Loud, Normal and Quiet change how my song compares to other tracks?"
    a: "Those Premium settings change the playback level to -11, -14 or -19 LUFS. Loud also uses a limiter on soft dynamic tracks. Compare songs on the same setting, preferably Normal."
  - q: "Does normalization change the file I uploaded?"
    a: "No. Spotify measures loudness at upload but doesn't process or change your audio before playback. Normalization is a gain change while the song plays."
skip_build: false
---

Spotify doesn't play every song at the level it was mastered. Per [Spotify for Artists](https://support.spotify.com/us/artists/article/loudness-normalization/), it turns louder masters down and softer ones up toward -14 integrated LUFS on the default Normal setting, and only lifts a quiet song as far as its true peak allows. Your file isn't changed. A loud, heavily limited master can therefore play quieter than it does in your DAW, and sound flatter next to other songs.

The official numbers for each platform are in [LUFS for streaming: official platform targets](/articles/lufs-streaming-explained). This page is about the symptom: why your song sounds quieter or different on Spotify, and what to check before you change the master.

**Key takeaways**

- On Normal, Spotify turns loud masters down to -14 LUFS. Mastering louder doesn't make a song louder in the app.
- Quiet masters are turned up only as far as their peaks allow, so a quiet, peaky song can stay below -14 LUFS.
- The web player and 3rd-party devices don't normalize, so they're a poor place to compare loudness.
- Shuffle and playlists use track-level normalization, which can change how a song sits next to others.

## Why does a loud master sound quieter on Spotify?

Because Spotify turns it down. Spotify for Artists calls this negative gain: "Negative gain is applied to louder masters so the loudness level is -14 dB LUFS." It also says no additional distortion occurs from that change.

So a song that sounded huge at full scale in your session will play lower in the app. The amount is simple arithmetic: a master at -8 integrated LUFS is turned down about 6 dB on Normal. A master at -14 LUFS isn't turned down at all.

None of this touches your upload. Spotify says it measures loudness during the upload process but doesn't process or change your audio before playback. Normalization is a playback gain change.

## If my master is quieter than other songs, will Spotify turn it up?

Yes, but only so far. Spotify applies positive gain to softer masters, and it "leave[s] 1 dB headroom for lossy encodings to preserve audio quality."

Spotify gives its own example: a track at -20 LUFS with a true-peak maximum of -5 dBFS is lifted only to -16 LUFS, not to -14. Raising it 4 dB brings the peak to -1 dBFS, and that's where the lift stops.

That's one reason a quiet, dynamic master with tall peaks can sit below other songs in a playlist. The [true peak section of the LUFS guide](/articles/lufs-streaming-explained#true-peak) covers what true peak is and how it's measured.

## Could it be my Spotify setting, or the web player?

Often, yes. Check these before you touch the master.

**The listener's setting.** Premium listeners can choose a normalization level in the app settings:

- Loud: -11 LUFS. Spotify sets this level regardless of maximum true peak, and applies a limiter to soft dynamic tracks that engages at -1 dB (sample values), with a 5 ms attack and a 100 ms decay.
- Normal: -14 LUFS.
- Quiet: -19 LUFS.

Spotify says these settings apply across all playback formats, including lossless. If you listen on Quiet and a friend listens on Normal, you're hearing your song at different levels.

**The web player.** Spotify for Artists states: "The web player and 3rd-party devices (like TVs or speakers) don't use loudness normalization." I checked this on November 20, 2026. A loud master will sound louder in the web player or on a TV than it does in the app, and a quieter, more open master will sound quieter there. That isn't how most app listeners hear it, so compare in the Spotify app on Normal.

## Why does my song change in a playlist or on shuffle?

Spotify normalizes differently depending on how the song is played:

- **Album order.** Spotify normalizes a whole album at once, so the gain doesn't change between tracks. Softer tracks stay as soft as you intended.
- **Shuffle or playlists.** When someone shuffles an album or plays tracks from several albums, as in a playlist, Spotify adjusts each track on its own.

So a quiet intro track can sound right in album order and different in a playlist, where it's normalized by itself. Both behaviors are on Spotify's [loudness normalization page](https://support.spotify.com/us/artists/article/loudness-normalization/).

## Why does a dynamic master feel different from a loud one?

Spotify for Artists has a page for this exact question, [Track not as loud as others?](https://support.spotify.com/us/artists/article/track-not-as-loud-as-others/). Its first point: a very dynamic track mastered to -14 LUFS keeps its peaks intact, while a loudly mastered track (Spotify's example is -6 LUFS) is reduced in volume. Both play at the same perceived loudness, but the dynamic track's peaks may feel louder in contrast.

The other side of that is what makes a loud master sound flat. Once Spotify takes the gain off, what's left is the shape the limiter gave it: small peaks over a dense average. Next to a more open song at the same loudness, it can sound smaller. The LUFS guide's section on [over-limiting](/articles/lufs-streaming-explained#over-limiting) goes into that tradeoff.

## What else can make my track sound quieter or different?

Spotify's "Track not as loud as others?" page lists three more causes:

1. **Inaudible high frequencies.** Content you can't hear can make the loudness measurement read too high, because ITU 1770 doesn't apply a lowpass filter. A track measured as louder than it sounds gets turned down more than it should be.
2. **True peaks above -2 dB on loud masters.** Spotify says these can introduce distortion during encoding, which can increase perceived loudness but not necessarily improve quality. Its mastering tips ask loud masters to keep true peak below -2 dB for that reason.
3. **The playback system.** On speakers that emphasize certain frequencies, tracks with more energy in those ranges may sound louder.

| What you notice | Likely cause | What to check |
|---|---|---|
| Quieter in the app than in your DAW | Negative gain on a loud master | Integrated LUFS of the whole file |
| Louder in the web player than in the app | Web player doesn't normalize | Compare in the app on Normal |
| Quieter than other playlist tracks | Positive gain limited by true peak | Max true peak and integrated LUFS |
| Different on shuffle than in album order | Track-level vs album-level normalization | Play it both ways |
| Peaks feel smaller next to other songs | Loud master turned down | How hard the limiter is working |

## What should I check before I change the master?

Work through these before you raise the limiter. Turning it up to "win" the playlist usually means more gain gets taken off on Normal.

1. **Measure integrated loudness over the whole song.** Use any meter that reads integrated LUFS (ITU-R BS.1770), and measure the full exported file, not a loud section.
2. **Read the maximum true peak.** Use a true-peak meter, not a sample-peak one. If the master is louder than -14 LUFS and peaks above -2 dBTP, that's worth fixing.
3. **Listen in the Spotify app on Normal.** Not the web player, not a TV or smart speaker.
4. **Compare against 1–3 reference songs in the same playlist.** Play them back to back in the app, so all of them are normalized the same way.
5. **Check your own setting.** Make sure you aren't on Loud or Quiet while your references were judged on Normal.

If the numbers look reasonable and the song still sounds small, the cause is usually in the mix or the master's balance, not in Spotify. [Mixing vs mastering](/articles/mixing-vs-mastering) covers which stage fixes which problem. If you're sending a new mix to be mastered, [how to prepare your mix for mastering](/articles/how-to-prepare-stems-for-mastering) covers the export.

If you'd rather have a person check the master against your references, [get a free mastering sample](/free-mastering-sample) and hear 30 seconds of your song mastered.

## What can a new master fix?

A new master can't change how Spotify normalizes, and no master makes a song louder than others on Normal. What it can change is what's left after normalization: how much the limiter flattens the peaks, the balance across the frequency range, and the true-peak level that decides how far a quiet song can be lifted.

When I master a song on [Master Only ($49/song)](/mixing-mastering), I work it myself, not through a preset chain. You get notes against your references and 1 revision round on a standard order. If you need the mix done too, Mix + Master is $99/song. First delivery usually takes 2–4 business days, which is an estimate, not a guarantee.
