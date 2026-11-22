# Home Improvement Estimator

A small web app for ballpark home-improvement costs. No build step. The estimator itself runs
entirely in the browser; a small Python server adds the optional AI feature.

## Run it

```bash
pip install -r requirements.txt            # only needed for AI
export ANTHROPIC_API_KEY=sk-ant-...        # optional: turns on AI suggestions
python3 server.py                          # http://127.0.0.1:8080
```

Without a key (or if you just open `index.html` / run `python3 -m http.server`) everything works
except the AI panel, which stays hidden or shows a setup hint. Set `HOST=0.0.0.0` to share it on
your network, `PORT` to change the port, and `ANTHROPIC_MODEL` to use a different Claude model
(default `claude-opus-5-5`).

## AI-assisted estimates

Describe the work in plain language ("repaint the 12x10 master bedroom, new vinyl plank floor,
and 3 windows, mid-range") and Claude turns it into line items: which catalog project, quality
tier and quantity (it does the room-dimension math and shows its reasoning). Review the
suggestions, then **Add** them individually or **Add all** to your budget.

- **Prices still come from the cost tables.** Claude never invents dollar figures. It only
  chooses catalog items and quantities, so AI and manual estimates are consistent.
- Work the tables can't price (plumbing, HVAC, ...) is listed as "not covered", along with
  assumptions it made and questions that would sharpen the estimate.
- The API key stays on the server. The server validates every answer (unknown projects, bad
  tiers and nonsensical quantities are dropped), accepts same-origin requests only, caps request
  size and rate-limits to 10 requests a minute per client. Each suggestion is one API call, billed to your key.
- If Claude's safety classifiers decline a request, the server's `fallbacks` setting lets the API
  retry on another model automatically.

## Manual estimates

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

```bash
node test.js                          # estimating math, plus a check that catalog.json matches costs.js
python3 -m unittest test_server -v    # server and AI endpoint, using a fake Claude (no key needed)
```

`catalog.json` is the project list sent to Claude. If you add or change projects in `costs.js`,
regenerate it (`node test.js` tells you when it is stale).
