// Turkish texts, one file per area. Keys are the English source strings.
import { lib } from './lib';
import { components } from './components';
import { dcc } from './dcc';
import { finance } from './finance';
import { tasks } from './tasks';
import { quality } from './quality';
import { assets } from './assets';
import { rest } from './rest';
import { warehouse3d } from './warehouse3d';
import { privacy } from './privacy';
import { inventory } from './inventory';
import { procureFin } from './procure-fin';
import { supplyPerf } from './supply-perf';
import { releaseNotes } from './release-notes';
import { wave2Procurement } from './wave2-procurement';
import { wave2Control } from './wave2-control';
import { wave2Warehouse } from './wave2-warehouse';
import { siteVisits } from './site-visits';
import { wave3Procurement } from './wave3-procurement';
import { wave3Supply } from './wave3-supply';
import { wave3Control } from './wave3-control';

export const TR: Record<string, string> = { ...siteVisits, ...wave2Warehouse, ...warehouse3d,...lib, ...components, ...dcc, ...finance, ...tasks, ...quality, ...assets, ...rest, ...privacy, ...inventory, ...procureFin, ...supplyPerf, ...releaseNotes, ...wave2Control, ...wave2Procurement, ...wave3Procurement, ...wave3Supply, ...wave3Control };
