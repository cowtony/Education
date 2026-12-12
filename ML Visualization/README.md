# ML Visualization

An independently maintained learning site for foundational ML concepts:
gradients, optimizers, activation functions, recurrent networks, Seq2Seq, attention, DIN and
Transformer. Examples use synthetic data and declared reference calculations.
It is not a business-model repository or an export of another skill.

## Ownership

Edit this project directly. `site/lessons.json` owns lesson order and gallery
content; `site/viewer/demos/` owns examples, reference code and numerical tests.
Renderer components in `site/viewer/` are maintained here for teaching.
No local skill, private model checkout or external workspace is required.

The separate Model Architecture skill owns source-backed model diagrams,
feature routes, source-contract checks and private model examples. Do not copy
its model data, internal catalog, source manifests or case documentation here.
Generic component fixes may be ported deliberately; neither project overwrites
or automatically synchronizes the other.

## Develop

Requires Node.js 22+ and Python 3 for independent numerical-reference tests.
No npm dependencies or training frameworks are required.

~~~sh
cd "ML Visualization"
npm test
npm run build
~~~

Tests cover numerical/shape correctness and privacy-boundary negative controls.
With existing Chrome and Playwright, run
`PLAYWRIGHT_MODULE=/path/to/playwright node tests/browser.cjs` after the combined
build for real browser, navigation and video-progress checks.

To add a concept, author its page, fixed data, reference calculations and tests;
register it in `site/lessons.json`, and add reviewed files to
`site-manifest.json`. Build regenerates `site/lessons.js` and
`site/viewer/catalog.js` from this project's registry. Source files can be
edited normally: there is no external export hash lock. Do not hand-edit the
two generated catalogs. Design notes live in `notes/`.

## Publish

Only `dist/` is a standalone deployable site. From the Education repository root,
`node scripts/build-pages.mjs` creates the combined `_site/` artifact. Video
courses retain `/Education/`; diagrams use `/Education/ml-visualization/`.
The video service worker and progress storage remain separate from diagram
resources. `node scripts/serve-pages.mjs` previews both sites locally.

`site-manifest.json` is a reviewed source-file allowlist, not a content hash
snapshot. Unknown files, symlinks, sensitive markers and business-model
snapshots are rejected. Build copies only approved files, never unrelated
workspace content or Python/Finder caches. Review Git contents as well as build
output: a deploy filter cannot protect files already committed publicly.

Third-party notices are retained in `site/viewer/vendor/` for D3, Dagre,
Graphlib and Plotly. The optimizer lesson defaults to 3D using the vendored, MIT-licensed
`plotly.js-gl3d-dist-min` 4.3.1 bundle from the public npm registry. No CDN or
npm installation is needed to view the lesson; 2D remains available as a toggle
and automatic fallback when WebGL is unavailable. The site needs no account, analytics service, backend or
model weights.
