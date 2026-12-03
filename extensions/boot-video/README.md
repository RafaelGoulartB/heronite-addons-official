# Boot Video

Plays an intro video when Heronite starts, like a console booting up. The
window stays black until the video shows, so the app never flashes before
it; when the video ends (or you press any key, click, or press a controller
button) the app appears.

- **Console mode**: plays the built-in intro, or the video you choose, when
  Heronite starts in console mode and whenever it enters console mode.
- **Desktop**: plays only when you choose a video.

## Settings

| Setting | What it does |
| --- | --- |
| Play when Heronite starts in or enters console mode | On by default. |
| Console mode video | A video of yours (mp4, webm, mkv); empty for the built-in intro. |
| Desktop video | A video of yours; nothing plays on the desktop without one. |
| Play its sound | On by default (sound plays where Heronite can play it). |
| Skip with any key, click or controller button | On by default. |

## What it needs

Heronite plays videos with **ffmpeg**: on Linux it is usually installed (or
one command away), and Heronite can download one for its trailers. Without
it the intro is skipped and Heronite opens as usual. Sound plays on Linux
(with PulseAudio or PipeWire); elsewhere the intro plays silent.

## How it works

It declares moments (`[[contributes.moments]]`, `boot` and
`console_enter`), which Heronite opens with the window black, and answers it with an `overlay`
surface holding one `video` node. It reads only the files you pick, and
nothing else; it uses no network.

The built-in intro (`assets/boot-console.mp4`) is an original animation made
with ffmpeg (`.tools/render-intro.sh`, kept out of the package); no console maker's footage is used.

```sh
heronite-rs ext check .          # read it as an install does
heronite-rs --ext-dev .          # run it from this folder
```
