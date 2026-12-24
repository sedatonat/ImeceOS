// "What's new": user-visible releases, newest first. Add a new entry (rev + 1) at the top with every
// user-visible release. Notes are plain language (no technical words); Turkish lives in src/locales/tr/release-notes.ts.
// Seen state is per device in localStorage, like Taakkul's content changes (no database).

export interface Release {
  rev: number;
  /** YYYY-MM-DD */
  date: string;
  /** English; shown through tx(). */
  note: string;
}

export const RELEASES: Release[] = [
  { rev: 35, date: '2026-12-24', note: 'A new module, Property: the units of a building seen from the front, with what is free, held, sold and rented. A sale has its own payment plan that always adds up, the buyer’s right to give up and the promised day of the keys against the programme of the site. A lease says when the rent may go up and by how much the law allows. Collections shows whom to call today and what the next twelve months bring. Rents that accounting already invoices are linked, so nothing is entered twice. Every page of the program also opens faster.' },
  { rev: 34, date: '2026-12-24', note: 'A new module, Camp and meals: who sleeps in which bed, beds that look taken although nobody is there, how many meals to order for tomorrow, the invoice of the caterer against our own count, how full the shuttles are, and the beds and meals each subcontractor owes at the end of the month, with proof. Human Resources has a headcount plan that first shows who becomes free on another site, a recruitment page from the request of the site to the personnel card, and one list for everybody who starts or leaves, shared with IT, the camp, safety and payroll.' },
  { rev: 33, date: '2026-12-24', note: 'A new module, Commissioning and handover: for every system the next certificate, its day, and everything that still stands before the signature, counted from the punch list, the inspections, the welds, the commissioning steps and the papers. The steps have a week plan, the papers of the handover file are followed until the client accepts them, and after the handover each warranty defect is followed to the firm that repairs it. Quality has a weld log: the joints are pasted from Excel, and it says which ones must be tested and how many more after a bad one.' },
  { rev: 32, date: '2026-12-24', note: 'A new module, Design: the list of drawings with the day each one is needed on site, who holds it now, and the works that wait for it; open questions with the work and the price they touch; and the information one discipline waits for from another. The look-ahead now asks this list whether the drawings of a work are ready. Prints on site: every paper copy gets a label, whoever scans it sees whether the drawing is still valid, and when a new revision comes the list tells you which copies to collect.' },
  { rev: 31, date: '2026-12-24', note: 'A new module, Tender and estimating: every tender in hand with its dates on one line, eight questions that help to decide whether to bid, the list of papers that must be ready and a warning when one of them ends before the bid day, a bill pasted from Excel and priced with what our own sites needed and what we paid before, the reasons we win and lose, and a hand-over that turns the bill into the budget and shows the site what the price rests on.' },
  { rev: 30, date: '2026-12-24', note: 'A new module, Contracts and claims: every date that costs a right, money or a permit when it is missed, on one page with the person in charge. Claims run by the time limits of their own contract, the letter is prepared for you, and days the site stopped go into the file from the daily reports. An instruction given by word of mouth is recorded on the phone and put in writing in time. Insurance, permits, powers of attorney and disputes have their own lists.' },
  { rev: 29, date: '2026-12-24', note: 'An administrator can take out all data of the company in one file: every kind of record as an Excel or CSV table, with the attached files. The export is logged and the other administrators are told.' },
  { rev: 28, date: '2026-12-24', note: 'When an action is refused, a Why? link now explains which permission it needs, why it is closed to you, who can do it, and lets you ask for it. The people who give permissions can open it for one person, also for a limited time.' },
  { rev: 27, date: '2026-12-24', note: 'Many records can now be changed at once from Excel: download the list, change it, see every difference before it is applied, and take the whole update back with one click. It works for vendor contact details, employee cards, machine cards, stock codes, delivery dates of orders and schedule activities.' },
  { rev: 26, date: '2026-12-24', note: 'A new month end page lists what is still missing before the month is closed, together with your own steps. Fixed assets now have cards, and the depreciation of the month is booked with one button and can be taken back.' },
  { rev: 25, date: '2026-12-24', note: 'Changes can now be negotiated in the same record: offers of both sides round by round, a decision for each line, lines left for later in a new draft, and a hold with a condition. A new page shows every open change, the gap and who has to answer.' },
  { rev: 24, date: '2026-12-24', note: 'Before a payment, ImeceOS checks the documents you want to see: social security and tax clearance, insurance and others. A missing or expired document shows a warning on the payment list, the invoice and the progress payment. The payment is not stopped; what was missing is kept on it.' },
  { rev: 23, date: '2026-12-24', note: 'Approval tracking shows every record you sent for approval, who has it now, for how many days it has waited, and what was decided. You can remind the people who decide once a day. Administrators see the whole company and the roles that nobody holds.' },
  { rev: 22, date: '2026-12-24', note: 'Reports has a report builder for the whole company: choose from 13 kinds of record, group and add up, set rules and a period, see the chart, open the records behind a number, keep the report, share it, or take it to Excel. Amounts in different currencies are never added together.' },
  { rev: 21, date: '2026-12-24', note: 'My to-dos has its own button at the bottom of the menu, above Task Management. On laptop screens the summary panel next to the organisation chart now starts closed; one click opens it.' },
  { rev: 20, date: '2026-12-24', note: 'Site operations has a 6-week work plan: six constraints per activity, the material one filled in from purchasing and the warehouse, promises for each week, and the share of promises kept. The new site centre shows every site on one day: people, weather, daily report, late work and open findings. The project card opens with Project 360, and all projects can be compared against their plan. The HSE centre lists expired permits first and closes them with a note. The people centre shows documents running out; adding someone with expired safety training to a work permit warns and tells their manager. Notifications come one line per topic, at the time you choose. Daily reports, defects and goods receipts can be recorded on the phone without a connection; they are sent once when it is back. In the quote comparison the old award now stays in place when a new one is refused, and the conflict-of-interest declaration is asked for on the same page.' },
  { rev: 19, date: '2026-12-24', note: 'Messages and Task Management are linked: every card has its own conversation in Messages, and what is written there is also on the card. A card number in a message shows the card next to the chat, the card button attaches one, and any message can be made into a card or put on your to-do list.' },
  { rev: 18, date: '2026-12-24', note: 'My to-dos is a personal page in Task Management: My Day, Important, Planned, your own lists and list groups, steps, reminders, repeats and a 30-day trash. Cards assigned to you appear among them, and a to-do can be turned into a card. Only you see your list.' },
  { rev: 17, date: '2026-12-23', note: 'Task Management now works like the boards many teams know: every company has its own spaces, a finished card goes to your manager and then to their manager, and once it has moved up you cannot take it back. Cards have a category, time class, complexity, impact, routine code, related people and an expected finish date. Recurring work waits in its own column and finished recurring cards go to the archive at night.' },
  { rev: 15, date: '2026-12-23', note: 'WMS has five new pages: one search box that tells everything about a material, a warehouse plan where the search lights up the shelf, a stock health chart, a count programme for the next two weeks, and the daily pulse of goods in and out.' },
  { rev: 14, date: '2026-12-23', note: 'Logistics has five new pages: corridors that show every lane as a straight road with its vehicles, an arrival calendar where a vehicle can be dragged to another unloading day, a document check for trips abroad, a freight analysis that compares each trip with similar ones, and the site gate with waiting times.' },
  { rev: 13, date: '2026-12-23', note: 'Procurement has six new pages: a flow board where a card is dropped on a buyer to hand it over, buyer desks with the first jobs of the day and a suggestion that evens out the load, a quote comparison with weights you can change, a vendor league, a category strategy matrix, and price tracking for every material.' },
  { rev: 12, date: '2026-12-23', note: 'Supply Chain is now a main module with its own screens: a metro line that shows where material piles up, a map of vehicles with arrivals for the next three weeks, a scorecard against targets you can set, and a scenario desk for questions such as a closed port or slower vendors. Procurement, Logistics and WMS sit under it. Stock health, ABC classes and count suggestions in the warehouse show their data again.' },
  { rev: 11, date: '2026-12-15', note: "Three rule changes: an order may now exceed the approved request with tiered approval (up to 5% the preparer gives a reason, up to 10% the manager, above that the whole approval chain; a setting); what counts as a chronic nonconformity is a setting and chronic groups appear on the red-flag board; and whoever created or approved an order can no longer receive its goods, with no exception." },
  { rev: 10, date: '2026-12-15', note: "Tenders, contracts and oversight: quote rounds that reuse unchanged lines, follow-up of vendors who have not quoted, a question-and-answer room with addenda, itemised bid adjustments and a minimum bid period; order quantity limited to the approved request, contract steps and clause checklist, payments tied to milestones or acceptance, a quality gate for critical items and a vendor claims register; a request line status list, NCR ageing, Pareto charts, a KPI portfolio, a red-flag board and a segregation-of-duties report. What's new now has a year and day timeline, so every earlier release stays one click away." },
  { rev: 9, date: '2026-12-14', note: 'Supply chain, part two: weighted bid evaluation with total cost of ownership; a change log for revised orders; expected payments from order payment terms; a quality hold for received goods awaiting inspection; a shipment exception log; delay causes on late deliveries; price trends; earned value by cost code with alerts; KPIs flagged when there is too little data; a supply control centre; and delivery date ranges with the chance of meeting the site date.' },
  { rev: 8, date: '2026-12-14', note: 'Supply chain, part one: invoice matching tolerances; float between order date and the date needed on site, with late-delivery alerts; a bonds and guarantees register; a currency exposure page; inventory planning (order quantity fix, daily usage, ABC classes, safety stock suggestion, stock health and dead stock, count suggestions); vendor performance and a scorecard without price; new supply KPIs with targets and owners; a single-source alert and a supply risk register.' },
  { rev: 7, date: '2026-12-13', note: 'The whole app now speaks English and Turkish, with a TR/EN switch. Page addresses are in English and old links still work. New stone-and-rust look, a dark theme, a sidebar that stays on every page and an organisation chart on sign-in. Visitors can browse read-only without an account, and vendors come from the TradeArtery directory.' },
  { rev: 6, date: '2026-12-12', note: 'Top management, project and purchasing boards; dates show the day name. Accounting, e-documents, payroll, work schedule and HR privacy features, automatic minimum-stock requests, year-end closing and expense claims.' },
  { rev: 5, date: '2026-12-10', note: 'Today screen with one-click approvals and overdue tasks, reminders, a tender and opportunity board, expense requests, price history, remaining annual leave and staff documents. Prices are hidden from people without permission.' },
  { rev: 4, date: '2026-12-09', note: 'Approvals are stricter: only the person holding the role can act on a step, orders and requests cannot be approved before all steps are done, and lines of submitted receipts are locked.' },
  { rev: 3, date: '2026-12-08', note: 'Organisation management: units, modules, members, permission profiles and history. HR and IT modules, payment lists with partial payments, project closing, shipment-to-warehouse receipts, numbers read correctly (1.250 and 1.234,56) and double submissions blocked.' },
  { rev: 2, date: '2026-12-07', note: 'First release of ImeceOS.' },
];

export const latestRev = (list: Release[] = RELEASES) => list.reduce((m, r) => Math.max(m, r.rev), 0);

const SEEN_KEY = 'imeceos.release.seenRev';

/** True once: the first page load whose latest rev is newer than the one this device last saw. A first visit only records the rev. */
export function shouldNotify(rev: number, seen: number | null, list: Release[] = RELEASES): boolean {
  if (seen === null) return false;
  return rev > seen && list.some((r) => r.rev > seen);
}

export function readSeen(store: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): number | null {
  try {
    const raw = store?.getItem(SEEN_KEY);
    return raw === null || raw === undefined ? null : Number(raw) || 0;
  } catch {
    return null;
  }
}

export function writeSeen(rev: number, store: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage) {
  try {
    store?.setItem(SEEN_KEY, String(rev));
  } catch {
    // private window: the notice may show again next time
  }
}
