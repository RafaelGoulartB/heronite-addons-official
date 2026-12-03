# Boot Video

Plays a video of yours when Heronite starts, like a console booting up. The
window stays black until the video shows, so the app never flashes before
it; when the video ends (or you press any key, click, or press a controller
button) the app appears. It comes with no video: nothing plays until you
choose one.

- **Console mode**: the video you choose plays when Heronite starts in
  console mode and whenever it enters console mode.
- **Desktop**: the video you choose plays when Heronite starts.

## Settings

| Setting | What it does |
| --- | --- |
| Console mode video | A video of yours (mp4, webm, mkv); nothing plays in console mode without one. |
| Desktop video | A video of yours; nothing plays on the desktop without one. |
| Play its sound | On by default (sound plays where Heronite can play it). |
| Skip with any key, click or controller button | On by default. |

## What it needs

Heronite plays videos with **ffmpeg**: on Linux it is usually installed (or
one command away), and Heronite can download one for its trailers. Without
it the video is skipped and Heronite opens as usual. Sound plays on Linux
(with PulseAudio or PipeWire); elsewhere the video plays silent.

## How it works

It declares moments (`[[contributes.moments]]`, `boot` and
`console_enter`), which Heronite opens with the window black, and answers it with an `overlay`
surface holding one `video` node. A moment's `when_setting` names the
video's setting, so Heronite does not even start the extension while no
video is chosen. It reads only the files you pick, and nothing else; it
uses no network.

```sh
heronite-rs ext check .          # read it as an install does
heronite-rs --ext-dev .          # run it from this folder
```
