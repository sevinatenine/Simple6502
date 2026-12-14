const GCR = [0x0A,0x0B,0x12,0x13,0x0E,0x0F,0x16,0x17,0x09,0x19,0x1A,0x1B,0x0D,0x1D,0x1E,0x15];
const spt = t => t < 18 ? 21 : t < 25 ? 19 : t < 31 ? 18 : 17;

function gcr4(out, b0, b1, b2, b3) {
    const n = [b0>>4, b0&15, b1>>4, b1&15, b2>>4, b2&15, b3>>4, b3&15].map(x => GCR[x]);
    out.push(
        (n[0]<<3) | (n[1]>>2),
        ((n[1]&3)<<6) | (n[2]<<1) | (n[3]>>4),
        ((n[3]&15)<<4) | (n[4]>>1),
        ((n[4]&1)<<7) | (n[5]<<2) | (n[6]>>3),
        ((n[6]&7)<<5) | n[7]
    );
}

export class Disk {
    constructor(d64) {
        this.tracks = [];
        let off = 0;
        const id1 = d64[0x16500 + 0xA2], id2 = d64[0x16500 + 0xA3];
        let tracks = 0, need = 0;
        for (let t = 1; t <= 42; t++) { need += spt(t) * 256; if (need <= d64.length) tracks = t; else break; }
        if (tracks < 35) tracks = 35;
        for (let t = 1; t <= tracks; t++) {
            const out = [];
            for (let s = 0; s < spt(t); s++) {
                const sec = d64.subarray(off, off + 256); off += 256;
                const hdr = [0x08, s ^ t ^ id2 ^ id1, s, t, id2, id1, 0x0F, 0x0F];
                for (let i = 0; i < 5; i++) out.push(0xFF);
                gcr4(out, hdr[0],hdr[1],hdr[2],hdr[3]); gcr4(out, hdr[4],hdr[5],hdr[6],hdr[7]);
                for (let i = 0; i < 9; i++) out.push(0x55);
                for (let i = 0; i < 5; i++) out.push(0xFF);
                let ck = 0; for (const b of sec) ck ^= b;
                const data = [0x07, ...sec, ck, 0, 0];
                for (let i = 0; i < data.length; i += 4) gcr4(out, data[i],data[i+1],data[i+2],data[i+3]);
                for (let i = 0; i < 8; i++) out.push(0x55);
            }
            this.tracks.push(Uint8Array.from(out));
        }
    }
}