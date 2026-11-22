/* Cost tables and estimating logic. No DOM access, so it can be tested in Node.
 *
 * Prices are rough US national-average figures per unit (materials and labor
 * listed separately for Budget / Standard / Premium quality). They are
 * ballpark planning numbers, not quotes. Edit the tables below to tune them.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Costs = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const TIERS = [
    { id: 'budget', label: 'Budget' },
    { id: 'standard', label: 'Standard' },
    { id: 'premium', label: 'Premium' },
  ];

  // Multiplier applied to labor in full, and to materials at 40% strength
  // (materials cost about the same everywhere; labor varies a lot).
  const REGIONS = [
    { id: 'low', label: 'Lower-cost area', factor: 0.85 },
    { id: 'avg', label: 'National average', factor: 1.0 },
    { id: 'high', label: 'Higher-cost metro', factor: 1.25 },
    { id: 'very-high', label: 'Very high-cost metro (NYC, SF, ...)', factor: 1.45 },
  ];
  const MATERIAL_REGION_WEIGHT = 0.4;

  // The range shown around the middle estimate.
  const LOW_FACTOR = 0.85;
  const HIGH_FACTOR = 1.25;

  // mode: how quantity is measured
  //   area   -> length x width (sq ft)       walls -> perimeter x height (sq ft)
  //   linear -> linear feet                  count -> number of items
  // mat / labor: [budget, standard, premium] cost per unit
  // waste: extra material to buy (cuts, spills, breakage)
  const PROJECTS = [
    { id: 'paint-interior', name: 'Interior painting', icon: '🎨', mode: 'walls', unit: 'sq ft of wall',
      mat: [0.35, 0.6, 1.0], labor: [1.5, 2.0, 2.75], waste: 0.1,
      note: 'Walls only, one primer + two coats. Subtract large windows and doors yourself if you enter the total directly.' },
    { id: 'paint-exterior', name: 'Exterior painting', icon: '🏠', mode: 'walls', unit: 'sq ft of wall',
      mat: [0.5, 0.85, 1.3], labor: [1.75, 2.5, 3.5], waste: 0.1,
      note: 'Includes basic scraping and prep. Heavy repairs cost extra.' },
    { id: 'floor-hard', name: 'Laminate / vinyl plank / hardwood', icon: '🪵', mode: 'area', unit: 'sq ft',
      mat: [2.0, 4.5, 9.0], labor: [1.5, 2.5, 4.0], waste: 0.1,
      note: 'Budget is laminate, Standard is luxury vinyl plank, Premium is hardwood.' },
    { id: 'floor-carpet', name: 'Carpet', icon: '🧶', mode: 'area', unit: 'sq ft',
      mat: [2.0, 3.5, 6.0], labor: [1.0, 1.5, 2.5], waste: 0.08,
      note: 'Includes pad and installation.' },
    { id: 'floor-tile', name: 'Tile flooring', icon: '🔲', mode: 'area', unit: 'sq ft',
      mat: [3.0, 7.0, 15.0], labor: [6.0, 9.0, 14.0], waste: 0.12,
      note: 'Includes thinset and grout. Subfloor repair is extra.' },
    { id: 'drywall', name: 'Drywall install / repair', icon: '🧱', mode: 'area', unit: 'sq ft',
      mat: [0.6, 0.8, 1.1], labor: [1.5, 2.2, 3.0], waste: 0.1,
      note: 'Hang, tape, mud and sand. Enter the area of wall or ceiling to be covered.' },
    { id: 'insulation', name: 'Insulation', icon: '🧤', mode: 'area', unit: 'sq ft',
      mat: [0.8, 1.4, 2.2], labor: [0.7, 1.2, 1.8], waste: 0.05,
      note: 'Attic or wall cavity area. Spray foam is at the Premium end.' },
    { id: 'kitchen', name: 'Kitchen remodel', icon: '🍳', mode: 'area', unit: 'sq ft of kitchen',
      mat: [60, 110, 200], labor: [40, 70, 110], waste: 0.05,
      note: 'Cabinets, counters, flooring, fixtures and installation. Moving plumbing or walls is extra.' },
    { id: 'bathroom', name: 'Bathroom remodel', icon: '🛁', mode: 'count', unit: 'bathroom',
      mat: [4000, 8000, 16000], labor: [3500, 6000, 10000], waste: 0.05,
      note: 'Full gut-and-replace of a typical full bathroom.' },
    { id: 'deck', name: 'Deck', icon: '🌳', mode: 'area', unit: 'sq ft',
      mat: [15, 28, 50], labor: [12, 20, 30], waste: 0.1,
      note: 'Budget is pressure-treated lumber, Standard is composite, Premium is hardwood or high-end composite.' },
    { id: 'roof', name: 'Roof replacement', icon: '🏚️', mode: 'area', unit: 'sq ft of roof',
      mat: [2.5, 4.0, 7.5], labor: [2.5, 3.5, 5.0], waste: 0.1,
      note: 'Tear-off and replace. Roof area is larger than the floor plan because of pitch.' },
    { id: 'fence', name: 'Fence', icon: '🚧', mode: 'linear', unit: 'linear ft',
      mat: [15, 28, 50], labor: [12, 18, 28], waste: 0.05,
      note: 'Budget is chain link or basic wood, Premium is vinyl, iron or cedar.' },
    { id: 'windows', name: 'Window replacement', icon: '🪟', mode: 'count', unit: 'window',
      mat: [300, 600, 1200], labor: [150, 250, 400], waste: 0,
      note: 'Standard-size double-hung windows, installed.' },
    { id: 'doors', name: 'Interior doors', icon: '🚪', mode: 'count', unit: 'door',
      mat: [80, 200, 450], labor: [100, 175, 275], waste: 0,
      note: 'Pre-hung interior door with hardware.' },
    { id: 'electrical', name: 'Outlets / fixtures', icon: '💡', mode: 'count', unit: 'outlet or fixture',
      mat: [15, 40, 90], labor: [100, 150, 225], waste: 0,
      note: 'Replacing or adding to an existing circuit. A new panel or rewiring is far more.' },
  ];

  const byId = (list, id, what) => {
    const found = list.find((x) => x.id === id);
    if (!found) throw new Error('Unknown ' + what + ': ' + id);
    return found;
  };
  const round2 = (n) => Math.round(n * 100) / 100;
  const num = (v) => (typeof v === 'number' ? v : parseFloat(v));

  /** Quantity from room dimensions, or null if the inputs are not all positive numbers. */
  function quantityFromDims(mode, d) {
    const l = num(d.length), w = num(d.width), h = num(d.height);
    const ok = (...v) => v.every((x) => Number.isFinite(x) && x > 0);
    if (mode === 'area') return ok(l, w) ? round2(l * w) : null;
    if (mode === 'walls') return ok(l, w, h) ? round2(2 * (l + w) * h) : null;
    return null;
  }

  /**
   * Estimate one project.
   * input: { projectId, tier, quantity, regionId, contingency }  (contingency is a fraction, 0.1 = 10%)
   * Returns null if quantity is not a positive number; throws on unknown ids.
   */
  function estimate(input) {
    const project = byId(PROJECTS, input.projectId, 'project');
    const tierIdx = TIERS.findIndex((t) => t.id === input.tier);
    if (tierIdx < 0) throw new Error('Unknown tier: ' + input.tier);
    const region = byId(REGIONS, input.regionId || 'avg', 'region');
    const qty = num(input.quantity);
    if (!Number.isFinite(qty) || qty <= 0) return null;
    const cont = Number.isFinite(num(input.contingency)) ? Math.max(0, num(input.contingency)) : 0.1;

    const matFactor = 1 + (region.factor - 1) * MATERIAL_REGION_WEIGHT;
    const materials = round2(qty * project.mat[tierIdx] * (1 + project.waste) * matFactor);
    const labor = round2(qty * project.labor[tierIdx] * region.factor);
    const contingency = round2((materials + labor) * cont);
    const total = round2(materials + labor + contingency);
    return {
      quantity: qty, unit: project.unit,
      materials, labor, contingency, total,
      low: round2(total * LOW_FACTOR), high: round2(total * HIGH_FACTOR),
    };
  }

  /** Add up a list of estimates (nulls are skipped). */
  function sum(estimates) {
    const t = { materials: 0, labor: 0, contingency: 0, total: 0, low: 0, high: 0 };
    for (const e of estimates) {
      if (!e) continue;
      for (const k of Object.keys(t)) t[k] = round2(t[k] + e[k]);
    }
    return t;
  }

  return { TIERS, REGIONS, PROJECTS, LOW_FACTOR, HIGH_FACTOR, quantityFromDims, estimate, sum };
});
