/** Conflict-of-interest declaration per RFQ and user (W3-06). Same rule as the database guard rfq_coi_guard() (0092). */
export type CoiDecl = { has_conflict: boolean; conflict_vendor_ids?: string[] | null } | null | undefined;

/** May this user score / evaluate / award this vendor? Not required → yes; required → a declaration without this vendor. */
export function canScore(decl: CoiDecl, vendorId: string, required: boolean): boolean {
  if (!required) return true;
  if (!decl) return false;
  return !(decl.has_conflict && (decl.conflict_vendor_ids ?? []).includes(vendorId));
}
