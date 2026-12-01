# Courses

- [ML Infra](ML%20Infra/README.md): Markdown course collections and a mobile-first
  YouTube learning player with local resume progress.
- [ML Visualization](ML%20Visualization/README.md): Interactive synthetic lessons
  covering gradients, recurrent networks and attention.

The Pages workflow publishes both sites in one artifact: video courses remain
at `/Education/`; diagrams live at `/Education/ml-visualization/`. Build from
this repository root with `node scripts/build-pages.mjs`; only `_site/` is deployed.
