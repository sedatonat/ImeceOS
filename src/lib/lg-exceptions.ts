// Labels for the shipment exception log and delay causes (keys are the values stored in the database, 0084).
import { L } from './tx';

export const EXC_TYPES = L<[string, string][]>([['delay', 'Delay'], ['damage', 'Damage'], ['short_over', 'Short / over delivery'], ['wrong_item', 'Wrong item'], ['customs_hold', 'Customs hold'], ['documentation', 'Documentation'], ['other', 'Other']]);
export const DELAY_CAUSES = L<[string, string][]>([['vendor', 'Vendor'], ['our_side', 'Our side / approval'], ['logistics', 'Logistics'], ['customs', 'Customs'], ['force_majeure', 'Force majeure'], ['design_change', 'Design change']]);

/** Open exception past its due date. */
export const excOverdue = (r: { status: string; due_date: string | null }, today: string) => r.status === 'open' && !!r.due_date && r.due_date < today;
