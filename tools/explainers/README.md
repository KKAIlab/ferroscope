# Explainer animations

The videos in `media/` are rendered from two text files, so a correction is an edit and a re-render:

- `data/explainers.json`: titles, step times, captions in three languages, boundaries and sources
- `scenes.js`: the drawings, each a pure function of time

```bash
cd tools/explainers
npm install                              # fonts and Playwright; ffmpeg must be on the PATH
npx playwright install chromium          # or set CHROMIUM_PATH to an installed browser
node render.mjs                          # all videos
node render.mjs lipid-chain --stills /tmp/stills   # one frame per second, to check a change
```

Editing caption text needs no re-render. Changing a step time or the duration does, because the scenes are timed to the steps. Molecule names are the only text drawn into the video, besides its English title and a few short labels.

An explainer may show only what the glossary or its listed papers state. `sources` are read papers in `data/papers-en.json`; a paper checked only through its abstract goes in `abstractSources`, which the player labels as such. It stays `ai-draft` until a named reviewer sets `status: "reviewed"` with `reviewedBy` and `reviewedAt`.
