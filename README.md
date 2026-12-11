# PixelFlow

PixelFlow is a free, beginner-friendly photo and video editor that runs in the browser. It is designed for curious students and first-time editors: the main tools are visible, the wording is simple, and the project stays on the user's device.

## Run locally on Omarchy

PixelFlow includes a tiny dependency-free Rust server. It starts quickly and serves the app at `http://localhost:8931`.

```sh
cargo run --release
```

Then visit <http://localhost:8931>. Press `Ctrl+C` in the terminal to stop it.

Or use the shortcut:

```sh
./start.sh
```

For the fastest repeat launches, build it once:

```sh
cargo build --release
./target/release/pixelflow
```

## What works

- Open a local image and edit it with brightness, contrast, saturation, filters, text, and a simple brush.
- Work with layers: add images, select and move layers, change opacity, duplicate, copy, paste, delete, flip, rotate, and hide them.
- Add playful editable stickers and shapes, then give a picture a vignette, film grain, or neon glow.
- Use familiar shortcuts: `Ctrl/Cmd + Z` undo, `Ctrl/Cmd + Shift + Z` redo, `Ctrl/Cmd + C/V` copy and paste, `Ctrl/Cmd + J` duplicate, arrow keys to nudge, and `Delete` to remove a layer.
- Export an edited photo as a PNG.
- Switch to a separate video-maker workspace with a playhead, timeline, audio track, and clip upload flow.
- Save project preferences locally in the browser with no account or paid service.

The video timeline is intentionally a first-version prototype; real video rendering/export would be the next milestone.
