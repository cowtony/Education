# ML Visualization

Interactive teaching diagrams for gradients, activation functions, RNN/LSTM,
Seq2Seq, attention, DIN and Transformer. The public edition contains 12 lessons
and an additional backpropagation-through-time view, with synthetic examples
and executable reference calculations.

## Build

Requires Node.js 22 or later. No npm installation or backend is needed.

```sh
cd "ML Visualization"
npm test
npm run build
```

Only `dist/` is a standalone deployable website. From the Education repository
root, `node scripts/build-pages.mjs` builds the combined Pages artifact at
`_site/`: the existing video player stays at `/Education/`, and these lessons
are under `/Education/ml-visualization/`. They are separate pages, not one app
screen. The video player's storage keys and URL do not change.

The video service worker does not cache or intercept this subsite. The diagrams
need no account, backend, analytics service or model repositories.

## Publication Boundary

The `site/viewer` runtime, selected synthetic lesson files and previews are a
reviewed static export. `export-manifest.json` records an explicit file list
and hashes. The build rejects unknown files, unreviewed changed export bytes,
symlinks and source snapshots. Export refreshes must be reviewed before commit.
The gallery and dropdown are generated from the public lesson list only.

No business-model diagrams, feature registries, training jobs, private model
source, checkpoints, skill instructions or internal case documentation belong
in this directory. Do not copy a complete model-visualization workspace here.

`site/index.html`, `site/styles.css`, `site/gallery.js` and `site/public-home.js`
are the public collection shell. The logo in each lesson returns to this
directory. The collection's Video courses link returns to the existing player.

Third-party runtime notices are retained in `site/viewer/vendor/` for D3,
Dagre and Graphlib. All resources used to render diagrams are bundled locally.
