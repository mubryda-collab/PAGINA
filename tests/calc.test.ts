import { describe, it, expect } from 'vitest';
import { gatheringPlan, budgetPlan, weeklyMenu, convert, cToF, fToC, rng, CUP_ML } from '../src/lib/calc';

describe('gatheringPlan', () => {
  it('cuenta niños como media porción', () => {
    expect(gatheringPlan({ adults: 10, kids: 4, event: 'comida', appetite: 'normal', hours: 3 }).portions).toBe(12);
  });
  it('escala con el apetito', () => {
    const n = gatheringPlan({ adults: 10, kids: 0, event: 'comida', appetite: 'normal', hours: 3 }).lines[0].amount;
    const h = gatheringPlan({ adults: 10, kids: 0, event: 'comida', appetite: 'alto', hours: 3 }).lines[0].amount;
    expect(h).toBeGreaterThan(n);
  });
  it('10 adultos comida normal = 1.8 kg de proteína', () => {
    const l = gatheringPlan({ adults: 10, kids: 0, event: 'comida', appetite: 'normal', hours: 3 }).lines[0];
    expect(l.amount).toBe(1.8);
    expect(l.unit).toBe('kg');
  });
  it('no truena con valores negativos', () => {
    expect(gatheringPlan({ adults: -5, kids: -1, event: 'cena', appetite: 'ligero', hours: 0 }).portions).toBe(0);
  });
});

describe('budgetPlan', () => {
  it('reparte el presupuesto y detecta excesos', () => {
    const r = budgetPlan({ total: 2000, people: 8, contingencyPct: 10, items: [{ name: 'Pavo', cost: 1500 }, { name: 'Postre', cost: 400 }] });
    expect(r.perPerson).toBe(250);
    expect(r.usable).toBe(1800);
    expect(r.overBudget).toBe(true);
    expect(r.suggested.reduce((s, x) => s + x.amount, 0)).toBeCloseTo(1800, 1);
  });
  it('evita dividir entre cero', () => {
    expect(budgetPlan({ total: 100, people: 0, contingencyPct: 0, items: [] }).perPerson).toBe(100);
  });
});

describe('weeklyMenu', () => {
  const base = { days: 7, maxCost: 2 as const, includeMeals: ['desayuno', 'comida', 'cena'] as const, avoid: [] as never[], seed: 42 };
  it('es repetible con la misma semilla', () => {
    expect(weeklyMenu({ ...base, includeMeals: [...base.includeMeals] })).toEqual(weeklyMenu({ ...base, includeMeals: [...base.includeMeals] }));
  });
  it('respeta tope de costo y proteínas excluidas', () => {
    const m = weeklyMenu({ ...base, includeMeals: [...base.includeMeals], avoid: ['res', 'cerdo', 'pescado'] });
    for (const d of m) for (const x of d.meals) { expect(x.dish.cost).toBeLessThanOrEqual(2); expect(['res', 'cerdo', 'pescado']).not.toContain(x.dish.protein); }
  });
  it('genera el número de días pedido', () => {
    expect(weeklyMenu({ ...base, days: 3, includeMeals: ['comida'] })).toHaveLength(3);
  });
  it('rng está en [0,1)', () => { const r = rng(1); for (let i = 0; i < 100; i++) { const v = r(); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); } });
});

describe('convert', () => {
  it('volumen a volumen', () => {
    expect(convert(1, 'taza', 'ml').result).toBe(240);
    expect(convert(1, 'taza', 'ml', { cupMl: CUP_ML.mx }).result).toBe(250);
    expect(convert(3, 'cdta', 'cda').result).toBeCloseTo(1);
  });
  it('masa a masa', () => {
    expect(convert(1, 'kg', 'g').result).toBe(1000);
    expect(convert(1, 'lb', 'g').result).toBeCloseTo(453.592, 2);
  });
  it('volumen a masa requiere ingrediente y se marca aproximado', () => {
    expect(convert(1, 'taza', 'g').result).toBeNull();
    const r = convert(1, 'taza', 'g', { gramsPerCup: 125 });
    expect(r.result).toBeCloseTo(125);
    expect(r.approximate).toBe(true);
  });
  it('temperatura', () => { expect(cToF(180)).toBe(356); expect(fToC(212)).toBe(100); });
});
