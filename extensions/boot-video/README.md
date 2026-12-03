# Boot Video

Plays a video of yours when Heronite starts, like a console booting up. The
window stays black while the video starts (a few seconds at most), so the
app does not flash before it; when the video ends, or you press any key or
click (or a controller button in console mode), the app appears. It comes
with no video: nothing plays until you choose one.

- **Console mode**: the video you choose plays when Heronite starts in
  console mode and whenever it enters console mode.
- **Desktop**: the video you choose plays when Heronite starts.

## Settings

| Setting | What it does |
| --- | --- |
| Console mode video | A video of yours (mp4, webm, mkv, mov, m4v); nothing plays in console mode without one. |
| Desktop video | A video of yours (mp4, webm, mkv, mov, m4v); nothing plays on the desktop without one. |
| Play the video's sound | On by default (sound plays on Linux). |

The video is shown whole, with black bars where its shape is not the
window's, and can always be skipped.

## What it needs

Heronite plays videos with **ffmpeg**: on Linux it is usually installed (or
one command away); on Windows, Heronite offers to download it when you
play a store trailer. Without it, or when the file was moved, Heronite
opens as usual and says why the video did not play. Sound plays on Linux
(with PulseAudio or PipeWire); elsewhere the video plays silent.

## How it works

It declares moments (`[[contributes.moments]]`, `boot` and
`console_enter`), which Heronite opens with the window black, and answers
them with an `overlay` surface holding one `video` node. A moment's
`when_setting` names the video's setting, so Heronite does not even start
the extension while no video is chosen. It reads only the files you pick,
and nothing else; it uses no network.

```sh
heronite-rs ext check .          # read it as an install does
heronite-rs --ext-dev .          # run it from this folder
```

## What changed in 1.0.2

- No built-in video: nothing plays until you choose one, in console mode as
  on the desktop (the switch for console mode is gone: choosing or clearing
  the video does it).
- Always skippable, shown whole, and a notice when the video cannot play.
