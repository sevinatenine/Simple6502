export const SPRITE_P0 = 58;
export const BAD_BA_FIRST = 12, BAD_AEC_FIRST = 15, BAD_LAST = 54;

export function buildStallTables(cpl) {
    const wrap = k => (((k - 1) % cpl) + cpl) % cpl + 1;
    const ba = [], aec = [];
    for (let n = 0; n < 8; n++) {
        const b = new Uint8Array(cpl + 2), a = new Uint8Array(cpl + 2);
        const p = wrap(SPRITE_P0 + 2 * n);
        for (let d = -2; d <= 2; d++) b[wrap(p + d)] = 1;
        for (let d = 1; d <= 2; d++) a[wrap(p + d)] = 1;
        ba.push(b); aec.push(a);
    }
    const any = new Uint8Array(cpl + 2);
    for (let n = 0; n < 8; n++) for (let k = 1; k <= cpl; k++) if (ba[n][k]) any[k] = 1;
    return { cpl, ba, aec, any };
}

export function cpuStalled(t, k, isWrite, badActive, sprDma) {
    let ba = false, aec = false;
    if (badActive && k >= BAD_BA_FIRST && k <= BAD_LAST) { ba = true; if (k >= BAD_AEC_FIRST) aec = true; }
    if (t.any[k]) for (let n = 0; n < 8; n++) {
        const s = sprDma[n];
        if (s !== true && !(s && s.dma)) continue;
        if (t.ba[n][k]) ba = true;
        if (t.aec[n][k]) aec = true;
    }
    return aec || (!isWrite && ba);
}