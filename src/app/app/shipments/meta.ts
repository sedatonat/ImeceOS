export const SH_STATUS: Record<string, string> = { ready: 'Sevke hazır', on_way: 'Yolda', at_port: 'Limanda', at_site: 'Sahada' };
export const FLAGS: [string, string][] = [['special_packing', 'Özel ambalaj'], ['vibration', 'Titreşime hassas'], ['temperature', 'Sıcaklık kontrollü'], ['humidity', 'Neme hassas'], ['stackable', 'İstiflenebilir']];

// Yol çizgisi: hazır → yolda → liman → saha (Pinterest lojistik ekranlarında sevkiyat satırında güzergâh adımları).
export const SH_STEPS = ['ready', 'on_way', 'at_port', 'at_site'];
