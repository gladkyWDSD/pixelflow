# PixelFlow

PixelFlow is a free, beginner-friendly photo and video editor that runs in the browser. It is designed for curious students and first-time editors: the main tools are visible, the wording is simple, and the project stays on the user's device.

## Run locally

Open `index.html` directly, or serve the folder with any static file server:

```sh
python3 -m http.server 8931
```

Then visit <http://127.0.0.1:8931>.

## What works

- Open a local image and edit it with brightness, contrast, saturation, filters, text, and a simple brush.
- Export an edited photo as a PNG.
- Switch to a separate video-maker workspace with a playhead, timeline, audio track, and clip upload flow.
- Save project preferences locally in the browser with no account or paid service.

The video timeline is intentionally a first-version prototype; real video rendering/export would be the next milestone.
