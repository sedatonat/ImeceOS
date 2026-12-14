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

export const TR: Record<string, string> = { ...warehouse3d, ...lib, ...components, ...dcc, ...finance, ...tasks, ...quality, ...assets, ...rest, ...privacy, ...inventory, ...procureFin, ...supplyPerf, ...releaseNotes };
