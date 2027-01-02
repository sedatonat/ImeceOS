'use client';
import { useMemo, type ReactNode } from 'react';
import type { Live } from '@/lib/auction';
import type { Line } from '@/lib/supplier';
import Auction, { database } from './Auction';
import Practice from './Practice';

/** The auction of an RFQ, read from and written to the database. */
export default function AuctionHere({ rfq, as, first, lines, children }: { rfq: string; as?: string; first: Live; lines: Line[]; children?: ReactNode }) {
  const source = useMemo(() => database(rfq, first.id, as), [rfq, first.id, as]);
  return <Auction first={first} source={source} lines={lines} talk={children} practice={first.engine === 'english' && first.kind !== 'criteria' && first.kind !== 'sale' && !first.looking ? <Practice a={first} /> : undefined} />;
}
