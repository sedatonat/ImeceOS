import { L } from '@/lib/tx';
export const SH_STATUS: Record<string, string> = L({ ready: 'Ready to ship', on_way: 'On the way', at_port: 'At port', at_site: 'On site' });
export const FLAGS: [string, string][] = L([['special_packing', 'Special packing'], ['vibration', 'Vibration sensitive'], ['temperature', 'Temperature controlled'], ['humidity', 'Humidity sensitive'], ['stackable', 'Stackable']]);

// Route line: ready → on the way → port → site (route steps in the shipment row, as on Pinterest logistics screens).
export const SH_STEPS = ['ready', 'on_way', 'at_port', 'at_site'];
