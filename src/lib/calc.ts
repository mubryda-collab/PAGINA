/**
 * Lógica de las herramientas. Todo son ESTIMACIONES de planeación basadas en reglas
 * generales de cocina casera; no son una norma oficial ni sustituyen tu criterio.
 */

// ---------- 1. Comida para reuniones ----------
export type EventType = 'comida' | 'cena' | 'botanas' | 'desayuno';
export type Appetite = 'ligero' | 'normal' | 'alto';

export interface GatheringInput {
  adults: number;
  kids: number;
  event: EventType;
  appetite: Appetite;
  hours: number;
}
export interface GatheringLine { item: string; amount: number; unit: string; note?: string }

const APPETITE_FACTOR: Record<Appetite, number> = { ligero: 0.8, normal: 1, alto: 1.25 };
const KID_FACTOR = 0.5;

// Gramos (peso crudo) por persona adulta con apetito normal. Valores de planeación.
const BASE_GRAMS: Record<EventType, { item: string; g: number; note?: string }[]> = {
  comida: [
    { item: 'Proteína principal (carne, pollo o pescado, peso crudo)', g: 180 },
    { item: 'Guarnición de arroz o pasta (peso en seco)', g: 70 },
    { item: 'Verduras o ensalada', g: 120 },
    { item: 'Tortillas', g: 90, note: 'unos 3 piezas' },
    { item: 'Frijoles cocidos (opcional)', g: 100 },
  ],
  cena: [
    { item: 'Proteína principal (peso crudo)', g: 150 },
    { item: 'Guarnición o pan', g: 80 },
    { item: 'Verduras o ensalada', g: 100 },
  ],
  botanas: [
    { item: 'Botanas saladas y frituras', g: 60 },
    { item: 'Salsas, dips y guacamole', g: 60 },
    { item: 'Fruta o verdura picada', g: 80 },
    { item: 'Quesos, embutidos o similares', g: 50 },
  ],
  desayuno: [
    { item: 'Huevo, chilaquiles o platillo principal', g: 200 },
    { item: 'Pan dulce o tortillas', g: 90 },
    { item: 'Fruta', g: 120 },
  ],
};

export function gatheringPlan(i: GatheringInput): { portions: number; lines: GatheringLine[]; drinksLiters: number; notes: string[] } {
  const adults = Math.max(0, Math.floor(i.adults));
  const kids = Math.max(0, Math.floor(i.kids));
  const hours = Math.min(Math.max(i.hours, 1), 12);
  const portions = adults + kids * KID_FACTOR;
  const f = APPETITE_FACTOR[i.appetite] ?? 1;
  const lines: GatheringLine[] = BASE_GRAMS[i.event].map((b) => {
    const grams = Math.round(b.g * portions * f);
    return grams >= 1000
      ? { item: b.item, amount: Math.round(grams / 100) / 10, unit: 'kg', note: b.note }
      : { item: b.item, amount: grams, unit: 'g', note: b.note };
  });
  // Bebidas: base 0.5 L por persona la primera hora y 0.3 L por hora adicional.
  const drinksLiters = Math.round((0.5 + 0.3 * (hours - 1)) * portions * 10) / 10;
  const notes = [
    'Son cantidades aproximadas. Ajusta si hay muchos comensales con apetito muy alto o muy bajo.',
    'Los niños se cuentan como media porción; si son adolescentes, cuéntalos como adultos.',
    'Si habrá varios platillos fuertes, reparte la proteína entre ellos en lugar de sumar porciones completas.',
  ];
  return { portions, lines, drinksLiters, notes };
}

// ---------- 2. Presupuesto de cena ----------
export interface BudgetItem { name: string; cost: number }
export interface BudgetInput { total: number; people: number; contingencyPct: number; items: BudgetItem[] }

// Reparto sugerido (editable por el usuario en la interfaz). Es una guía general.
export const DEFAULT_SPLIT = [
  { key: 'plato', label: 'Plato fuerte', pct: 50 },
  { key: 'guarnicion', label: 'Guarniciones y ensaladas', pct: 18 },
  { key: 'bebidas', label: 'Bebidas', pct: 15 },
  { key: 'postre', label: 'Postre', pct: 10 },
  { key: 'extras', label: 'Desechables y extras', pct: 7 },
] as const;

export function budgetPlan(i: BudgetInput) {
  const total = Math.max(0, i.total);
  const people = Math.max(1, Math.floor(i.people));
  const contingency = total * (Math.min(Math.max(i.contingencyPct, 0), 50) / 100);
  const usable = total - contingency;
  const planned = i.items.reduce((s, it) => s + (Number.isFinite(it.cost) && it.cost > 0 ? it.cost : 0), 0);
  return {
    perPerson: round2(total / people),
    contingency: round2(contingency),
    usable: round2(usable),
    suggested: DEFAULT_SPLIT.map((s) => ({ ...s, amount: round2((usable * s.pct) / 100) })),
    planned: round2(planned),
    remaining: round2(usable - planned),
    overBudget: planned > usable,
  };
}
const round2 = (n: number) => Math.round(n * 100) / 100;
export const mxn = (n: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(n);

// ---------- 3. Menú semanal ----------
export interface Dish { name: string; protein: 'res' | 'pollo' | 'cerdo' | 'pescado' | 'huevo' | 'vegetariano' | 'leguminosa'; cost: 1 | 2 | 3; href?: string }

export const DISHES: Record<'desayuno' | 'comida' | 'cena', Dish[]> = {
  desayuno: [
    { name: 'Huevos a la mexicana con frijoles', protein: 'huevo', cost: 1 },
    { name: 'Chilaquiles verdes con huevo', protein: 'huevo', cost: 2 },
    { name: 'Avena con fruta y canela', protein: 'vegetariano', cost: 1 },
    { name: 'Molletes con pico de gallo', protein: 'vegetariano', cost: 1 },
    { name: 'Hot cakes caseros con fruta', protein: 'huevo', cost: 2, href: '/articulo/hot-cakes-caseros-esponjosos' },
    { name: 'Huevos divorciados', protein: 'huevo', cost: 2 },
    { name: 'Quesadillas con frijoles y salsa', protein: 'vegetariano', cost: 1 },
    { name: 'Licuado de plátano con avena y pan tostado', protein: 'vegetariano', cost: 1 },
  ],
  comida: [
    { name: 'Sopa de lentejas con verduras', protein: 'leguminosa', cost: 1, href: '/articulo/sopa-de-lentejas-economica' },
    { name: 'Arroz rojo con pollo y verduras', protein: 'pollo', cost: 2 },
    { name: 'Tinga de pollo con tostadas', protein: 'pollo', cost: 2, href: '/articulo/tinga-de-pollo-para-rendir' },
    { name: 'Picadillo con papa y zanahoria', protein: 'res', cost: 2 },
    { name: 'Frijoles de la olla con arroz y huevo', protein: 'leguminosa', cost: 1, href: '/articulo/frijoles-de-la-olla-sin-fallar' },
    { name: 'Caldo de pollo con verduras', protein: 'pollo', cost: 2 },
    { name: 'Pasta con jitomate y verduras', protein: 'vegetariano', cost: 1 },
    { name: 'Calabacitas con elote y queso', protein: 'vegetariano', cost: 1 },
    { name: 'Tacos de papa con salsa', protein: 'vegetariano', cost: 1 },
    { name: 'Pescado empanizado al horno con ensalada', protein: 'pescado', cost: 3 },
    { name: 'Carne de puerco en salsa verde', protein: 'cerdo', cost: 3 },
    { name: 'Enchiladas de queso o pollo', protein: 'pollo', cost: 2 },
    { name: 'Sopa de fideo seco con ensalada', protein: 'vegetariano', cost: 1 },
    { name: 'Guisado de nopales con huevo', protein: 'huevo', cost: 1 },
  ],
  cena: [
    { name: 'Sincronizadas con ensalada', protein: 'vegetariano', cost: 1 },
    { name: 'Sopa de verduras ligera', protein: 'vegetariano', cost: 1 },
    { name: 'Tostadas de frijol con aguacate', protein: 'leguminosa', cost: 1 },
    { name: 'Omelette de espinaca y queso', protein: 'huevo', cost: 2 },
    { name: 'Quesadillas de champiñón', protein: 'vegetariano', cost: 2 },
    { name: 'Pan tostado con frijoles y huevo', protein: 'huevo', cost: 1 },
    { name: 'Pechuga a la plancha con verduras salteadas', protein: 'pollo', cost: 2 },
    { name: 'Crema de calabaza con pan', protein: 'vegetariano', cost: 1 },
  ],
};

/** Generador pseudoaleatorio determinista (mulberry32) para poder repetir un menú con la misma semilla. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface MenuInput { days: number; maxCost: 1 | 2 | 3; includeMeals: ('desayuno' | 'comida' | 'cena')[]; avoid: Dish['protein'][]; seed: number }
export interface MenuDay { day: string; meals: { meal: string; dish: Dish }[] }
const DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

export function weeklyMenu(i: MenuInput): MenuDay[] {
  const rand = rng(i.seed);
  const days = Math.min(Math.max(Math.floor(i.days), 1), 7);
  const used = new Set<string>();
  const out: MenuDay[] = [];
  for (let d = 0; d < days; d++) {
    const meals: MenuDay['meals'] = [];
    for (const meal of i.includeMeals) {
      let pool = DISHES[meal].filter((x) => x.cost <= i.maxCost && !i.avoid.includes(x.protein));
      if (pool.length === 0) pool = DISHES[meal].filter((x) => !i.avoid.includes(x.protein));
      if (pool.length === 0) pool = DISHES[meal];
      const fresh = pool.filter((x) => !used.has(x.name));
      const pick = (fresh.length ? fresh : pool)[Math.floor(rand() * (fresh.length ? fresh : pool).length)];
      used.add(pick.name);
      meals.push({ meal, dish: pick });
    }
    out.push({ day: DAY_NAMES[d], meals });
  }
  return out;
}

// ---------- 4. Conversor de cocina ----------
export type Unit = 'ml' | 'l' | 'cdta' | 'cda' | 'taza' | 'g' | 'kg' | 'oz' | 'lb';
const VOLUME_ML: Record<string, number> = { ml: 1, l: 1000, cdta: 5, cda: 15 };
const MASS_G: Record<string, number> = { g: 1, kg: 1000, oz: 28.3495, lb: 453.592 };
export const CUP_ML = { us: 240, mx: 250 } as const;

/** Gramos por taza (taza de 240 ml). Valores aproximados: varían con la marca y la forma de llenar la taza. */
export const INGREDIENTS: { key: string; label: string; gramsPerCup: number }[] = [
  { key: 'harina', label: 'Harina de trigo', gramsPerCup: 125 },
  { key: 'azucar', label: 'Azúcar blanca', gramsPerCup: 200 },
  { key: 'azucar-glass', label: 'Azúcar glass', gramsPerCup: 120 },
  { key: 'azucar-mascabado', label: 'Azúcar morena', gramsPerCup: 213 },
  { key: 'arroz', label: 'Arroz crudo', gramsPerCup: 185 },
  { key: 'avena', label: 'Avena en hojuelas', gramsPerCup: 90 },
  { key: 'cacao', label: 'Cacao en polvo', gramsPerCup: 85 },
  { key: 'mantequilla', label: 'Mantequilla', gramsPerCup: 227 },
  { key: 'leche', label: 'Leche', gramsPerCup: 245 },
  { key: 'agua', label: 'Agua', gramsPerCup: 240 },
  { key: 'miel', label: 'Miel', gramsPerCup: 340 },
  { key: 'lentejas', label: 'Lentejas crudas', gramsPerCup: 192 },
  { key: 'frijol', label: 'Frijol crudo', gramsPerCup: 185 },
];

export function convert(value: number, from: Unit, to: Unit, opts: { cupMl?: number; gramsPerCup?: number } = {}): { result: number | null; approximate: boolean; message?: string } {
  const cupMl = opts.cupMl ?? CUP_ML.us;
  if (!Number.isFinite(value)) return { result: null, approximate: false, message: 'Escribe un número válido.' };
  const volMl = (u: string) => (u === 'taza' ? cupMl : VOLUME_ML[u]);
  const isVol = (u: string) => u === 'taza' || u in VOLUME_ML;
  const isMass = (u: string) => u in MASS_G;
  if (isVol(from) && isVol(to)) return { result: (value * volMl(from)) / volMl(to), approximate: false };
  if (isMass(from) && isMass(to)) return { result: (value * MASS_G[from]) / MASS_G[to], approximate: false };
  // Entre volumen y peso se necesita la densidad del ingrediente.
  if (!opts.gramsPerCup) return { result: null, approximate: true, message: 'Para convertir entre volumen y peso elige un ingrediente.' };
  const gramsPerMl = opts.gramsPerCup / CUP_ML.us;
  if (isVol(from) && isMass(to)) return { result: (value * volMl(from) * gramsPerMl) / MASS_G[to], approximate: true };
  if (isMass(from) && isVol(to)) return { result: (value * MASS_G[from]) / gramsPerMl / volMl(to), approximate: true };
  return { result: null, approximate: false, message: 'Conversión no disponible.' };
}

export const cToF = (c: number) => (c * 9) / 5 + 32;
export const fToC = (f: number) => ((f - 32) * 5) / 9;
