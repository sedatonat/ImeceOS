/** Incoterms 2020: the 11 coded terms (mirror of ref_incoterms, 0095) and who does what. Pure. */
export type IncotermCode = 'EXW' | 'FCA' | 'CPT' | 'CIP' | 'DAP' | 'DPU' | 'DDP' | 'FAS' | 'FOB' | 'CFR' | 'CIF';
type Row = { anyMode: boolean; carriage: boolean; insurance: boolean; exportClear: boolean; importClear: boolean; unloads: boolean; risk: string };

// true = seller. insurance: seller covers the main-carriage risk (CIP/CIF by contract, D terms by bearing the risk).
export const INCOTERMS: Record<IncotermCode, Row> = {
  EXW: { anyMode: true, carriage: false, insurance: false, exportClear: false, importClear: false, unloads: false, risk: "At the seller's premises, when the goods are placed at the buyer's disposal" },
  FCA: { anyMode: true, carriage: false, insurance: false, exportClear: true, importClear: false, unloads: false, risk: "When the goods are handed to the buyer's carrier at the named place" },
  CPT: { anyMode: true, carriage: true, insurance: false, exportClear: true, importClear: false, unloads: false, risk: 'When the goods are handed to the first carrier' },
  CIP: { anyMode: true, carriage: true, insurance: true, exportClear: true, importClear: false, unloads: false, risk: 'When the goods are handed to the first carrier' },
  DAP: { anyMode: true, carriage: true, insurance: true, exportClear: true, importClear: false, unloads: false, risk: 'On arrival at the named place, ready for unloading' },
  DPU: { anyMode: true, carriage: true, insurance: true, exportClear: true, importClear: false, unloads: true, risk: 'When unloaded at the named place' },
  DDP: { anyMode: true, carriage: true, insurance: true, exportClear: true, importClear: true, unloads: false, risk: 'On arrival at the named place, import cleared, ready for unloading' },
  FAS: { anyMode: false, carriage: false, insurance: false, exportClear: true, importClear: false, unloads: false, risk: 'When the goods are placed alongside the ship at the port of shipment' },
  FOB: { anyMode: false, carriage: false, insurance: false, exportClear: true, importClear: false, unloads: false, risk: 'When the goods are on board the vessel at the port of shipment' },
  CFR: { anyMode: false, carriage: true, insurance: false, exportClear: true, importClear: false, unloads: false, risk: 'When the goods are on board the vessel at the port of shipment' },
  CIF: { anyMode: false, carriage: true, insurance: true, exportClear: true, importClear: false, unloads: false, risk: 'When the goods are on board the vessel at the port of shipment' },
};
export const INCOTERM_CODES = Object.keys(INCOTERMS) as IncotermCode[];

/** First three letters of a free text ("DAP Mersin" → DAP); null when they are not a known term. */
export function parseIncoterm(text: string | null | undefined): IncotermCode | null {
  const m = /^\s*([A-Za-z]{3})(?![A-Za-z])/.exec(text ?? '');
  const c = m?.[1].toUpperCase() as IncotermCode | undefined;
  return c && c in INCOTERMS ? c : null;
}

export type Party = 'seller' | 'buyer';
export type Responsibilities = { code: IncotermCode; mainCarriage: Party; insurance: Party; exportClearance: Party; importClearance: Party; unloading: Party; riskPoint: string; anyMode: boolean };

export function responsibilities(code: string | null | undefined): Responsibilities | null {
  const c = parseIncoterm(code);
  if (!c) return null;
  const r = INCOTERMS[c]; const p = (b: boolean): Party => (b ? 'seller' : 'buyer');
  return { code: c, mainCarriage: p(r.carriage), insurance: p(r.insurance), exportClearance: p(r.exportClear), importClearance: p(r.importClear), unloading: p(r.unloads), riskPoint: r.risk, anyMode: r.anyMode };
}

/** Sea-only terms where risk passes on board; for containers FCA / CPT / CIP fit better (handover at the terminal). */
export const CONTAINER_UNSUITED: Partial<Record<IncotermCode, IncotermCode>> = { FOB: 'FCA', CFR: 'CPT', CIF: 'CIP' };

/**
 * Form fields → PO / shipment columns. When the form has the coded select, the free-text `incoterms` is rebuilt
 * as "CODE place" so prints and older screens stay consistent; without a code the free text is kept as entered.
 */
export function incotermFields(f: FormData): { incoterms: string | null; incoterm_code?: string | null; incoterm_place?: string | null } {
  const s = (k: string) => { const v = f.get(k); return typeof v === 'string' && v.trim() ? v.trim() : null; };
  if (!f.has('incoterm_code')) return { incoterms: s('incoterms') };
  const code = parseIncoterm(s('incoterm_code')); const place = s('incoterm_place');
  return { incoterms: code ? [code, place].filter(Boolean).join(' ') : s('incoterms'), incoterm_code: code, incoterm_place: place };
}
