// Turkish texts, one file per area. Keys are the English source strings.
import { lib } from './lib';
import { components } from './components';
import { dcc } from './dcc';
import { finance } from './finance';
import { tasks } from './tasks';
import { quality } from './quality';
import { assets } from './assets';
import { rest } from './rest';

export const TR: Record<string, string> = { ...lib, ...components, ...dcc, ...finance, ...tasks, ...quality, ...assets, ...rest };
