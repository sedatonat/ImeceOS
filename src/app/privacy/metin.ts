/**
 * KVKK privacy notice and terms of use: versioned. When the text changes the version changes, and the user
 * accepts the new version on the privacy page. Consent is written to `core_consents` (user, kind, version, time; no IP).
 * Parts in square brackets are filled in per organization. DRAFT: the legal department must approve it before release.
 * This file holds the English text; the Turkish text is in src/locales/tr/privacy-notice.ts. Change both together.
 */
export const PRIVACY_VERSION = '2027-01-02';
export const TERMS_VERSION = '2026-12-12';

export const CONSENTS = [
  { kind: 'privacy_notice', version: PRIVACY_VERSION },
  { kind: 'terms', version: TERMS_VERSION },
] as const;

export const TERMS_TEXT = 'I accept that my account is opened after approval by the organization administrator and that the actions I take in the system are written to the audit trail.';

export const PRIVACY_SECTIONS: { title: string; body: string[] }[] = [
  {
    title: '1. Data controller',
    body: [
      'This notice has been prepared under art. 10 of the Turkish Personal Data Protection Law No. 6698 (KVKK). The data controller is [Company legal name] ([Address]; KEP (registered e-mail): [KEP address]; e-mail: [Contact email]), and ImeceOS is the business software this company operates on its own server.',
    ],
  },
  {
    title: '2. Personal data processed',
    body: [
      'Account information: first name, last name, e-mail, optional company and sign-up note; when signing in with Google or Apple, the name and e-mail shared by the provider.',
      'If you are an employee, your personnel card: staff number, job title, department, dates of hiring and leaving, work e-mail and phone, leave records, professional certificates; also, kept closed, your date of birth, address and emergency contact person.',
      'If you sign in for a supplier: your name, e-mail address and phone, the firm you act for, the quotes, auction bids, messages and files you send for your firm, and the times you opened a request or took part in an auction.',
      'Transaction records: the documents you create and approve (requisition, order, expense, leave etc.), their times and status changes.',
      'Visitors without an account: pages opened, referring site, device type and country are counted with a random number kept in the browser; no cookie, IP address or name is kept, and signed-in staff are not counted.',
      'Not processed: there is no location tracking, screen or keystroke monitoring, biometric attendance recording or ranking of people by speed. Special categories of personal data, such as health data, are not requested.',
    ],
  },
  {
    title: '3. Purposes and legal grounds',
    body: [
      'Opening the account, authorization and running the workflows — establishment and performance of a contract (KVKK art. 5/2-c).',
      'Leave entitlement, personnel file, occupational health and safety documents — legal obligation (art. 5/2-ç; Labour Law art. 53, 56, 75).',
      'Inviting suppliers to requests for quotation and auctions, receiving their quotes and bids and evaluating them — steps taken before a contract and its performance (art. 5/2-c) and legitimate interest (art. 5/2-f).',
      'Prevention of misuse through the audit trail and the read log — legitimate interest (art. 5/2-f).',
    ],
  },
  {
    title: '4. Who sees the data and to whom it is transferred',
    body: [
      'Within the organization, data is open only to people who are authorized because their duties require it; authorizations are enforced in the database. The name of anyone who opens the closed section of your personnel card, and the time, are logged; you can also see this log on your personnel card.',
      'People of a supplier see only the requests their firm was invited to and their own firm\'s quotes, messages and result. They never see the name, the price or the messages of another firm; in an auction they see only what its rules show, such as their own place.',
      'Data is not sold to third parties and is not used for marketing. Hosting is provided by [Hosting provider, country]; if data is hosted abroad, the conditions of KVKK art. 9 are met. Where legally required, data may be transferred to competent authorities.',
    ],
  },
  {
    title: '5. Collection method and retention period',
    body: [
      'Data is collected electronically from the sign-up form and from the records that you or authorized employees enter into the application.',
      'Data is kept for as long as the processing purpose and the statutory retention periods require (e.g. the personnel file for 10 years after leaving employment). When the period expires, it is deleted or anonymized. The organization\'s retention schedule is on the administration screen.',
    ],
  },
  {
    title: '6. Your rights (KVKK art. 11) and how to apply',
    body: [
      'You have the right to learn whether your data is processed, to request information, to request its correction or deletion, to know the people to whom it has been transferred, to object, and to request compensation for damage.',
      'You can apply using the form on this page (while signed in) or by writing to [Contact email]. Applications are answered free of charge within 30 days at the latest (art. 13). Transaction records subject to a statutory retention period are not deleted; they are kept with your name removed.',
    ],
  },
];
