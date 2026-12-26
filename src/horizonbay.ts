// Horizon Bay är ordinarie bana 1 (godkänd 2026-12-25): staden vid havet med 188 byggnader, Building Diversity V2,
// havets horisontspeglingar, grönskan, det sammankopplade trafiknätet, den blå energiringen, kameraläget 6 % och
// stencilfria målbilder på bana 1. Varje val har kvar sin dev-parameter för A/B; i produktionsbygget gäller alltid standarden.
// Sedan 2026-12-26: Horizon Bay Mall i stadens mitt (i stället för Project Phantom) med huvudinfart, trädallé och utökat trafiknät (`mall`),
// och dämpad neon på höghusmodell 1 och 2 (`hogneon`). 183 byggnader. Dev: `&mall=0` ger Project Phantom, `&hogneon=0` den tidigare neonstyrkan.
const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
/** Bara dev: `&stadgammal` ger den tidigare staden (alla Horizon Bay-val av), för jämförelse. */
const OLD = import.meta.env.DEV && !!q && q.has('stadgammal');
export const HB_DEFAULTS: Record<string, string> = { kvarter: '1', hav: '1', energibage: 'bla', havkant: '6', havspegel: '3', husv2: '3', stadgron: '1', stadtrafik: '2', fpsopt: '1', mall: '1', hogneon: '0.7,0.75,12' };
/** Värdet för ett Horizon Bay-val: dev-adressens värde om det finns, annars den godkända standarden (null med `&stadgammal`). */
export function hb(key: keyof typeof HB_DEFAULTS & string): string | null {
  const v = import.meta.env.DEV && q ? q.get(key) : null;
  return v ?? (OLD ? null : HB_DEFAULTS[key]);
}
