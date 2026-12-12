// UBL-TR 1.2 XML üretimi: e-fatura, e-arşiv fatura, e-irsaliye. Saf fonksiyonlar (testler: tests/edoc-payroll.test.mjs).
// UBL-TR 1.2 generator. Input is a source-independent invoice object: a client billing (hakediş), a sales invoice
// (Blok 4) or a manual entry all map into InvoiceData first (see sources.ts).
//
// İmza (XAdES, mali mühür) burada atılmaz: entegratör imzalar. ext:UBLExtensions ve cac:Signature yer tutucudur.

export type DocKind = 'efatura' | 'earsiv' | 'eirsaliye';
export type Scenario = 'TEMEL' | 'TICARI';
export type InvoiceTypeCode = 'SATIS' | 'TEVKIFAT' | 'ISTISNA' | 'IADE';

export type Party = {
  /** VKN (10 hane) ya da TCKN (11 hane). */
  id: string;
  name: string;
  /** TCKN'li kişide ad ve soyad zorunludur. */
  firstName?: string;
  familyName?: string;
  taxOffice?: string;
  street?: string;
  district?: string;
  city?: string;
  country?: string;
  email?: string;
};

export type InvoiceLine = {
  name: string;
  qty: number;
  /** UN/ECE birim kodu: C62 adet, MTR metre, KGM kg, MTK m², MTQ m³, HUR saat, DAY gün. */
  unit: string;
  unitPrice: number;
  discount?: number;
  /** KDV oranı, yüzde (0, 1, 10, 20). */
  vatRate: number;
  /** KDV tevkifat kodu (ör. 601 yapım işleri) ve oranı yüzde olarak (4/10 → 40). */
  withholdingCode?: string;
  withholdingRate?: number;
  /** KDV istisna kodu (ör. 301, 351) ve açıklaması; KDV oranı 0 ise zorunlu. */
  exemptionCode?: string;
  exemptionReason?: string;
};

export type InvoiceData = {
  kind: 'efatura' | 'earsiv';
  scenario: Scenario;
  typeCode: InvoiceTypeCode;
  ettn: string;
  number: string;
  issueDate: string;
  issueTime?: string;
  currency: string;
  /** Döviz faturasında TCMB kuru (1 döviz = x TRY). */
  fxRate?: number;
  supplier: Party;
  customer: Party;
  lines: InvoiceLine[];
  notes?: string[];
  /** İade faturasında iade edilen faturanın numarası ve tarihi. */
  returnRef?: { number: string; issueDate: string };
  orderRef?: { id: string; issueDate: string };
  /** e-arşivde gönderim şekli: ELEKTRONIK ya da KAGIT. */
  deliveryType?: 'ELEKTRONIK' | 'KAGIT';
};

export type DespatchLine = { name: string; qty: number; unit: string; orderLineRef?: string };
export type DespatchData = {
  ettn: string;
  number: string;
  issueDate: string;
  issueTime?: string;
  shipDate: string;
  shipTime?: string;
  supplier: Party;
  customer: Party;
  deliveryAddress?: Pick<Party, 'street' | 'district' | 'city' | 'country'>;
  plate?: string;
  driver?: { firstName: string; familyName: string; tckn: string };
  carrier?: Party;
  lines: DespatchLine[];
  notes?: string[];
  orderRef?: { id: string; issueDate: string };
};

const r2 = (x: number) => {
  const s = Number(x.toPrecision(15));
  const sign = s < 0 ? -1 : 1;
  return sign * Number(Math.round(Number(Math.abs(s) + 'e2')) + 'e-2');
};
const amt = (x: number) => r2(x).toFixed(2);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const q = (x: number) => String(Number(x.toPrecision(12)));

// ───────────── Kimlik numarası denetimi ─────────────

/** VKN (vergi kimlik no) kontrol hanesi. */
export function isValidVkn(v: string): boolean {
  if (!/^[0-9]{10}$/.test(v)) return false;
  const d = v.split('').map(Number);
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    const t = (d[i] + 9 - i) % 10;
    let x = (t * 2 ** (9 - i)) % 9;
    if (t !== 0 && x === 0) x = 9;
    sum += x;
  }
  return (10 - (sum % 10)) % 10 === d[9];
}

/** TCKN kontrol haneleri. */
export function isValidTckn(v: string): boolean {
  if (!/^[1-9][0-9]{10}$/.test(v)) return false;
  const d = v.split('').map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8], even = d[1] + d[3] + d[5] + d[7];
  if ((((odd * 7 - even) % 10) + 10) % 10 !== d[9]) return false;
  return d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}

export const isValidTaxId = (v: string) => (v.length === 10 ? isValidVkn(v) : isValidTckn(v));

// ───────────── Toplamlar ─────────────

export type LineCalc = { ext: number; discount: number; vat: number; withheld: number };
export type TaxGroup = { rate: number; taxable: number; tax: number; exemptionCode?: string; exemptionReason?: string };
export type WithholdingGroup = { code: string; rate: number; taxable: number; amount: number };
export type Totals = {
  lines: LineCalc[];
  lineExtension: number;
  allowance: number;
  taxExclusive: number;
  vat: number;
  taxInclusive: number;
  withheld: number;
  payable: number;
  taxGroups: TaxGroup[];
  withholdingGroups: WithholdingGroup[];
};

export function computeTotals(d: Pick<InvoiceData, 'lines'>): Totals {
  const lines = d.lines.map((l) => {
    const discount = r2(l.discount ?? 0);
    const ext = r2(r2(l.qty * l.unitPrice) - discount);
    const vat = r2(ext * l.vatRate / 100);
    const withheld = l.withholdingRate ? r2(vat * l.withholdingRate / 100) : 0;
    return { ext, discount, vat, withheld };
  });
  const groups = new Map<string, TaxGroup>();
  const wgroups = new Map<string, WithholdingGroup>();
  d.lines.forEach((l, i) => {
    const k = `${l.vatRate}|${l.exemptionCode ?? ''}`;
    const g = groups.get(k) ?? { rate: l.vatRate, taxable: 0, tax: 0, exemptionCode: l.exemptionCode, exemptionReason: l.exemptionReason };
    g.taxable = r2(g.taxable + lines[i].ext); g.tax = r2(g.tax + lines[i].vat);
    groups.set(k, g);
    if (l.withholdingCode && l.withholdingRate) {
      const wk = `${l.withholdingCode}|${l.withholdingRate}`;
      const w = wgroups.get(wk) ?? { code: l.withholdingCode, rate: l.withholdingRate, taxable: 0, amount: 0 };
      w.taxable = r2(w.taxable + lines[i].vat); w.amount = r2(w.amount + lines[i].withheld);
      wgroups.set(wk, w);
    }
  });
  const sum = (k: keyof LineCalc) => r2(lines.reduce((a, l) => a + l[k], 0));
  const lineExtension = sum('ext'), vat = sum('vat'), withheld = sum('withheld');
  const taxInclusive = r2(lineExtension + vat);
  return {
    lines, lineExtension, allowance: sum('discount'), taxExclusive: lineExtension, vat, taxInclusive, withheld,
    payable: r2(taxInclusive - withheld), taxGroups: [...groups.values()], withholdingGroups: [...wgroups.values()],
  };
}

// ───────────── Doğrulama ─────────────

export function validateInvoice(d: InvoiceData): string[] {
  const e: string[] = [];
  if (!/^[A-Z0-9]{3}[0-9]{13}$/.test(d.number)) e.push('Fatura numarası 3 harf + yıl + 9 hane olmalı (ör. IME2026000000001).');
  if (d.number.slice(3, 7) !== d.issueDate.slice(0, 4)) e.push('Fatura numarasındaki yıl, düzenleme tarihiyle aynı olmalı.');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(d.ettn)) e.push('ETTN geçerli bir UUID olmalı.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.issueDate)) e.push('Düzenleme tarihi YYYY-AA-GG olmalı.');
  for (const [who, p] of [['Satıcı', d.supplier], ['Alıcı', d.customer]] as const) {
    if (!isValidTaxId(p.id)) e.push(`${who} VKN/TCKN geçersiz.`);
    if (!p.name?.trim()) e.push(`${who} unvanı boş.`);
    if (p.id.length === 11 && (!p.firstName || !p.familyName)) e.push(`${who} TCKN'li: ad ve soyad gerekli.`);
  }
  if (d.kind === 'efatura' && d.supplier.id.length === 10 && !d.supplier.taxOffice) e.push('Satıcının vergi dairesi gerekli.');
  if (d.kind === 'earsiv' && d.scenario !== 'TEMEL') e.push('e-Arşiv faturada senaryo TEMEL olmalı (profil EARSIVFATURA).');
  if (d.currency !== 'TRY' && !(d.fxRate && d.fxRate > 0)) e.push('Döviz faturasında kur gerekli.');
  if (!d.lines.length) e.push('En az bir satır gerekli.');
  d.lines.forEach((l, i) => {
    const n = i + 1;
    if (!l.name?.trim()) e.push(`Satır ${n}: mal/hizmet adı boş.`);
    if (!(l.qty > 0)) e.push(`Satır ${n}: miktar sıfırdan büyük olmalı.`);
    if (!(l.unitPrice >= 0)) e.push(`Satır ${n}: birim fiyat negatif olamaz.`);
    if (![0, 1, 8, 10, 18, 20].includes(l.vatRate)) e.push(`Satır ${n}: KDV oranı tanınmıyor (${l.vatRate}).`);
    if (l.vatRate === 0 && !l.exemptionCode) e.push(`Satır ${n}: KDV %0 ise istisna kodu gerekli.`);
    if (l.withholdingCode && !(l.withholdingRate && l.withholdingRate > 0 && l.withholdingRate <= 100)) e.push(`Satır ${n}: tevkifat oranı 1–100 arası olmalı.`);
  });
  const hasWh = d.lines.some((l) => l.withholdingCode);
  if (hasWh && d.typeCode !== 'TEVKIFAT') e.push('Tevkifatlı satır varsa fatura tipi TEVKIFAT olmalı.');
  if (!hasWh && d.typeCode === 'TEVKIFAT') e.push('TEVKIFAT tipinde en az bir satırda tevkifat kodu olmalı.');
  if (d.typeCode === 'ISTISNA' && !d.lines.some((l) => l.exemptionCode)) e.push('ISTISNA tipinde istisna kodu gerekli.');
  if (d.typeCode === 'IADE' && !d.returnRef) e.push('İade faturasında iade edilen fatura bilgisi gerekli.');
  return e;
}

export function validateDespatch(d: DespatchData): string[] {
  const e: string[] = [];
  if (!/^[A-Z0-9]{3}[0-9]{13}$/.test(d.number)) e.push('İrsaliye numarası 3 harf + yıl + 9 hane olmalı.');
  for (const [who, p] of [['Gönderen', d.supplier], ['Alıcı', d.customer]] as const) {
    if (!isValidTaxId(p.id)) e.push(`${who} VKN/TCKN geçersiz.`);
    if (!p.name?.trim()) e.push(`${who} unvanı boş.`);
  }
  if (!d.plate && !d.carrier) e.push('Araç plakası ya da taşıyıcı firma gerekli.');
  if (d.driver && !isValidTckn(d.driver.tckn)) e.push('Şoför TCKN geçersiz.');
  if (!d.lines.length) e.push('En az bir satır gerekli.');
  d.lines.forEach((l, i) => { if (!(l.qty > 0)) e.push(`Satır ${i + 1}: miktar sıfırdan büyük olmalı.`); });
  return e;
}

// ───────────── XML parçaları ─────────────

const NS_INV = 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2';
const NS_DESP = 'urn:oasis:names:specification:ubl:schema:xsd:DespatchAdvice-2';
const NS_COMMON = [
  'xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"',
  'xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"',
  'xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2"',
  'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"',
].join(' ');

const tag = (name: string, value: string | number | undefined | null, attrs = '') =>
  value === undefined || value === null || value === '' ? '' : `<${name}${attrs ? ' ' + attrs : ''}>${esc(String(value))}</${name}>`;
const money = (name: string, v: number, cur: string) => `<${name} currencyID="${esc(cur)}">${amt(v)}</${name}>`;

function party(p: Party, wrapper: string): string {
  const scheme = p.id.length === 11 ? 'TCKN' : 'VKN';
  const addr = `<cac:PostalAddress>${tag('cbc:StreetName', p.street)}${tag('cbc:CitySubdivisionName', p.district ?? p.city ?? '-')}${tag('cbc:CityName', p.city ?? '-')}<cac:Country>${tag('cbc:Name', p.country ?? 'Türkiye')}</cac:Country></cac:PostalAddress>`;
  const taxScheme = p.taxOffice ? `<cac:PartyTaxScheme><cac:TaxScheme>${tag('cbc:Name', p.taxOffice)}</cac:TaxScheme></cac:PartyTaxScheme>` : '';
  const contact = p.email ? `<cac:Contact>${tag('cbc:ElectronicMail', p.email)}</cac:Contact>` : '';
  const person = scheme === 'TCKN' ? `<cac:Person>${tag('cbc:FirstName', p.firstName)}${tag('cbc:FamilyName', p.familyName)}</cac:Person>` : '';
  return `<cac:${wrapper}><cac:Party><cac:PartyIdentification><cbc:ID schemeID="${scheme}">${esc(p.id)}</cbc:ID></cac:PartyIdentification>`
    + `${scheme === 'VKN' ? `<cac:PartyName>${tag('cbc:Name', p.name)}</cac:PartyName>` : ''}${addr}${taxScheme}${contact}${person}</cac:Party></cac:${wrapper}>`;
}

function signature(p: Party): string {
  return `<cac:Signature><cbc:ID schemeID="VKN_TCKN">${esc(p.id)}</cbc:ID><cac:SignatoryParty><cac:PartyIdentification><cbc:ID schemeID="${p.id.length === 11 ? 'TCKN' : 'VKN'}">${esc(p.id)}</cbc:ID></cac:PartyIdentification>`
    + `<cac:PostalAddress>${tag('cbc:CitySubdivisionName', p.district ?? p.city ?? '-')}${tag('cbc:CityName', p.city ?? '-')}<cac:Country>${tag('cbc:Name', p.country ?? 'Türkiye')}</cac:Country></cac:PostalAddress></cac:SignatoryParty>`
    + `<cac:DigitalSignatureAttachment><cac:ExternalReference><cbc:URI>#Signature_${esc(p.id)}</cbc:URI></cac:ExternalReference></cac:DigitalSignatureAttachment></cac:Signature>`;
}

const EXT = '<ext:UBLExtensions><ext:UBLExtension><ext:ExtensionContent/></ext:UBLExtension></ext:UBLExtensions>';

export function profileId(d: Pick<InvoiceData, 'kind' | 'scenario'>): string {
  return d.kind === 'earsiv' ? 'EARSIVFATURA' : d.scenario === 'TICARI' ? 'TICARIFATURA' : 'TEMELFATURA';
}

/** UBL-TR 1.2 fatura XML'i. Önce validateInvoice çağrılmalı. */
export function buildInvoiceXml(d: InvoiceData): string {
  const t = computeTotals(d);
  const cur = d.currency;
  const notes = [...(d.notes ?? [])];
  if (d.kind === 'earsiv') notes.push(`Gönderim Şekli: ${d.deliveryType ?? 'ELEKTRONIK'}`);
  const taxSub = (g: TaxGroup) =>
    `<cac:TaxSubtotal>${money('cbc:TaxableAmount', g.taxable, cur)}${money('cbc:TaxAmount', g.tax, cur)}<cbc:Percent>${q(g.rate)}</cbc:Percent>`
    + `<cac:TaxCategory>${tag('cbc:TaxExemptionReasonCode', g.exemptionCode)}${tag('cbc:TaxExemptionReason', g.exemptionReason)}`
    + `<cac:TaxScheme><cbc:Name>KDV</cbc:Name><cbc:TaxTypeCode>0015</cbc:TaxTypeCode></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal>`;
  const whSub = (w: WithholdingGroup) =>
    `<cac:TaxSubtotal>${money('cbc:TaxableAmount', w.taxable, cur)}${money('cbc:TaxAmount', w.amount, cur)}<cbc:Percent>${q(w.rate)}</cbc:Percent>`
    + `<cac:TaxCategory><cac:TaxScheme><cbc:Name>KDV TEVKİFAT</cbc:Name><cbc:TaxTypeCode>${esc(w.code)}</cbc:TaxTypeCode></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal>`;

  const lines = d.lines.map((l, i) => {
    const c = t.lines[i];
    const allowance = c.discount ? `<cac:AllowanceCharge><cbc:ChargeIndicator>false</cbc:ChargeIndicator>${money('cbc:Amount', c.discount, cur)}${money('cbc:BaseAmount', r2(l.qty * l.unitPrice), cur)}</cac:AllowanceCharge>` : '';
    const wh = l.withholdingCode && l.withholdingRate
      ? `<cac:WithholdingTaxTotal>${money('cbc:TaxAmount', c.withheld, cur)}${whSub({ code: l.withholdingCode, rate: l.withholdingRate, taxable: c.vat, amount: c.withheld })}</cac:WithholdingTaxTotal>` : '';
    return `<cac:InvoiceLine><cbc:ID>${i + 1}</cbc:ID><cbc:InvoicedQuantity unitCode="${esc(l.unit)}">${q(l.qty)}</cbc:InvoicedQuantity>${money('cbc:LineExtensionAmount', c.ext, cur)}${allowance}`
      + `<cac:TaxTotal>${money('cbc:TaxAmount', c.vat, cur)}${taxSub({ rate: l.vatRate, taxable: c.ext, tax: c.vat, exemptionCode: l.exemptionCode, exemptionReason: l.exemptionReason })}</cac:TaxTotal>${wh}`
      + `<cac:Item>${tag('cbc:Name', l.name)}</cac:Item><cac:Price>${money('cbc:PriceAmount', l.unitPrice, cur)}</cac:Price></cac:InvoiceLine>`;
  }).join('');

  const fx = cur !== 'TRY' && d.fxRate
    ? `<cac:PricingExchangeRate><cbc:SourceCurrencyCode>${esc(cur)}</cbc:SourceCurrencyCode><cbc:TargetCurrencyCode>TRY</cbc:TargetCurrencyCode><cbc:CalculationRate>${q(d.fxRate)}</cbc:CalculationRate><cbc:Date>${esc(d.issueDate)}</cbc:Date></cac:PricingExchangeRate>` : '';
  const billingRef = d.returnRef
    ? `<cac:BillingReference><cac:InvoiceDocumentReference>${tag('cbc:ID', d.returnRef.number)}${tag('cbc:IssueDate', d.returnRef.issueDate)}<cbc:DocumentTypeCode>IADE</cbc:DocumentTypeCode></cac:InvoiceDocumentReference></cac:BillingReference>` : '';
  const orderRef = d.orderRef ? `<cac:OrderReference>${tag('cbc:ID', d.orderRef.id)}${tag('cbc:IssueDate', d.orderRef.issueDate)}</cac:OrderReference>` : '';

  return `<?xml version="1.0" encoding="UTF-8"?>\n<Invoice xmlns="${NS_INV}" ${NS_COMMON}>${EXT}`
    + `<cbc:UBLVersionID>2.1</cbc:UBLVersionID><cbc:CustomizationID>TR1.2</cbc:CustomizationID><cbc:ProfileID>${profileId(d)}</cbc:ProfileID>`
    + `<cbc:ID>${esc(d.number)}</cbc:ID><cbc:CopyIndicator>false</cbc:CopyIndicator><cbc:UUID>${esc(d.ettn)}</cbc:UUID>`
    + `<cbc:IssueDate>${esc(d.issueDate)}</cbc:IssueDate>${tag('cbc:IssueTime', d.issueTime)}<cbc:InvoiceTypeCode>${d.typeCode}</cbc:InvoiceTypeCode>`
    + notes.map((n) => tag('cbc:Note', n)).join('')
    + `<cbc:DocumentCurrencyCode>${esc(cur)}</cbc:DocumentCurrencyCode><cbc:LineCountNumeric>${d.lines.length}</cbc:LineCountNumeric>`
    + orderRef + billingRef + signature(d.supplier) + party(d.supplier, 'AccountingSupplierParty') + party(d.customer, 'AccountingCustomerParty') + fx
    + `<cac:TaxTotal>${money('cbc:TaxAmount', t.vat, cur)}${t.taxGroups.map(taxSub).join('')}</cac:TaxTotal>`
    + (t.withholdingGroups.length ? `<cac:WithholdingTaxTotal>${money('cbc:TaxAmount', t.withheld, cur)}${t.withholdingGroups.map(whSub).join('')}</cac:WithholdingTaxTotal>` : '')
    + `<cac:LegalMonetaryTotal>${money('cbc:LineExtensionAmount', t.lineExtension, cur)}${money('cbc:TaxExclusiveAmount', t.taxExclusive, cur)}`
    + `${money('cbc:TaxInclusiveAmount', t.taxInclusive, cur)}${money('cbc:AllowanceTotalAmount', t.allowance, cur)}${money('cbc:PayableAmount', t.payable, cur)}</cac:LegalMonetaryTotal>`
    + lines + `</Invoice>`;
}

/** UBL-TR 1.2 e-irsaliye XML'i (TEMELIRSALIYE, SEVK). */
export function buildDespatchXml(d: DespatchData): string {
  const addr = d.deliveryAddress ?? d.customer;
  const driver = d.driver ? `<cac:DriverPerson>${tag('cbc:FirstName', d.driver.firstName)}${tag('cbc:FamilyName', d.driver.familyName)}${tag('cbc:Title', 'Şoför')}${tag('cbc:NationalityID', d.driver.tckn)}</cac:DriverPerson>` : '';
  const plate = d.plate ? `<cac:TransportHandlingUnit><cac:TransportEquipment><cbc:ID schemeID="PLAKA">${esc(d.plate)}</cbc:ID></cac:TransportEquipment></cac:TransportHandlingUnit>` : '';
  const carrier = d.carrier ? `<cac:CarrierParty><cac:PartyIdentification><cbc:ID schemeID="${d.carrier.id.length === 11 ? 'TCKN' : 'VKN'}">${esc(d.carrier.id)}</cbc:ID></cac:PartyIdentification><cac:PartyName>${tag('cbc:Name', d.carrier.name)}</cac:PartyName></cac:CarrierParty>` : '';
  const lines = d.lines.map((l, i) =>
    `<cac:DespatchLine><cbc:ID>${i + 1}</cbc:ID><cbc:DeliveredQuantity unitCode="${esc(l.unit)}">${q(l.qty)}</cbc:DeliveredQuantity>`
    + `<cac:OrderLineReference><cbc:LineID>${esc(l.orderLineRef ?? String(i + 1))}</cbc:LineID></cac:OrderLineReference><cac:Item>${tag('cbc:Name', l.name)}</cac:Item></cac:DespatchLine>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<DespatchAdvice xmlns="${NS_DESP}" ${NS_COMMON}>${EXT}`
    + `<cbc:UBLVersionID>2.1</cbc:UBLVersionID><cbc:CustomizationID>TR1.2.1</cbc:CustomizationID><cbc:ProfileID>TEMELIRSALIYE</cbc:ProfileID>`
    + `<cbc:ID>${esc(d.number)}</cbc:ID><cbc:CopyIndicator>false</cbc:CopyIndicator><cbc:UUID>${esc(d.ettn)}</cbc:UUID>`
    + `<cbc:IssueDate>${esc(d.issueDate)}</cbc:IssueDate>${tag('cbc:IssueTime', d.issueTime ?? '00:00:00')}<cbc:DespatchAdviceTypeCode>SEVK</cbc:DespatchAdviceTypeCode>`
    + (d.notes ?? []).map((n) => tag('cbc:Note', n)).join('') + `<cbc:LineCountNumeric>${d.lines.length}</cbc:LineCountNumeric>`
    + (d.orderRef ? `<cac:OrderReference>${tag('cbc:ID', d.orderRef.id)}${tag('cbc:IssueDate', d.orderRef.issueDate)}</cac:OrderReference>` : '')
    + signature(d.supplier) + party(d.supplier, 'DespatchSupplierParty') + party(d.customer, 'DeliveryCustomerParty')
    + `<cac:Shipment><cbc:ID>1</cbc:ID><cac:GoodsItem/><cac:ShipmentStage>${driver}</cac:ShipmentStage>${plate}`
    + `<cac:Delivery><cac:DeliveryAddress>${tag('cbc:StreetName', addr.street)}${tag('cbc:CitySubdivisionName', addr.district ?? addr.city ?? '-')}${tag('cbc:CityName', addr.city ?? '-')}<cac:Country>${tag('cbc:Name', addr.country ?? 'Türkiye')}</cac:Country></cac:DeliveryAddress>`
    + `${carrier}<cac:Despatch><cbc:ActualDespatchDate>${esc(d.shipDate)}</cbc:ActualDespatchDate><cbc:ActualDespatchTime>${esc(d.shipTime ?? '00:00:00')}</cbc:ActualDespatchTime></cac:Despatch></cac:Delivery></cac:Shipment>`
    + lines + `</DespatchAdvice>`;
}
