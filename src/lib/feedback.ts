import { tx } from './tx';

/** Row whose second cell (the label) is translated on each read; ids and class names are never translated. */
const row = <T extends string[]>(...r: T) => Object.defineProperty(r, 1, { enumerable: true, get: ((en) => () => tx(en))(r[1]) });

export const FB_STATUS: [string, string, string][] = [row('new', 'New', 'text-gold'), row('review', 'In key user review', 'text-warn'), row('planned', 'On the roadmap', 'text-accent'), row('progress', 'In development', 'text-warn'), row('released', 'Released', 'text-ok'), row('declined', 'Out of scope', 'text-muted')];
export const FB_KIND: [string, string][] = [row('idea', 'Idea / improvement'), row('bug', 'Bug'), row('question', 'Question'), row('data', 'Data correction')];
/** Module names are stored as they are in feedback.module (Turkish values); show them with fbModuleLabel(). */
export const FB_MODULES = ['MR / talep', 'RFQ / teklif', 'PO / sipariş', 'Çerçeve anlaşma', 'Takip / expediting', 'Sevkiyat / lojistik', 'Ambar', 'Malzeme kodu', 'Tedarikçi', 'Maliyet / bütçe', 'Hakediş / fatura', 'Saha', 'Kalite / İSG', 'Doküman', 'Raporlar / KPI', 'Genel / arayüz'];
const MODULE_EN: Record<string, string> = { 'MR / talep': 'MR / requisition', 'RFQ / teklif': 'RFQ / quotation', 'PO / sipariş': 'PO / order', 'Çerçeve anlaşma': 'Framework agreement', 'Takip / expediting': 'Follow-up / expediting', 'Sevkiyat / lojistik': 'Shipment / logistics', 'Ambar': 'Warehouse', 'Malzeme kodu': 'Material code', 'Tedarikçi': 'Vendor', 'Maliyet / bütçe': 'Cost / budget', 'Hakediş / fatura': 'Progress payment / invoice', 'Saha': 'Field / site', 'Kalite / İSG': 'Quality / HSE', 'Doküman': 'Documentation', 'Raporlar / KPI': 'Reports / KPI', 'Genel / arayüz': 'General / interface' };
export const fbModuleLabel = (m: string) => tx(MODULE_EN[m] ?? m);
