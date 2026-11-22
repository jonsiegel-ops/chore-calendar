# Home Improvement Estimator

A small web app for ballpark home-improvement costs. No build step and no backend:
open `index.html`, or serve the folder (`python3 -m http.server`).

- **Estimate** a project: pick a type (painting, flooring, kitchen, roof, ...), a quality tier
  (Budget / Standard / Premium) and a size. Enter room dimensions or a total you already know.
- **See the split**: materials, labor and contingency, plus a likely low–high range (-15% / +25%).
- **Adjust** for region (labor scales fully, materials at 40%) and contingency percentage.
- **Save and compare**: add estimates to a whole-home budget. It is kept in your browser's local storage.
- **Share**: download a CSV, or use Print / PDF for a clean printout.

## Tuning the prices

All numbers live in the `PROJECTS` and `REGIONS` tables at the top of `costs.js`. They are rough
US national-average planning figures, not quotes. Update them for your market.

## Tests

`node test.js` checks the estimating math (hand-computed cases, tier ordering, bad input).
