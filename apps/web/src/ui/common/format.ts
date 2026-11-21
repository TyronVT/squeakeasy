/** Gold amounts: `1,234` (SPEC: gold is "gold", never tokens). */
export const goldNum = (n: number): string => Math.round(n).toLocaleString('en-US');

/** `1,234 gold` */
export const gold = (n: number): string => `${goldNum(n)} gold`;

/** `+6`, `−8`, `0` (true minus sign). */
export const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');
