export class Bus {
    constructor() {
        this.memory = new Uint8Array(0x10000);
        this.map = [];
        this.onWrite = null;
    }
    loadConfig(map) { this.map = map; }
    loadROM(address, bytes) { this.memory.set(bytes, address); }

    region(a) { for (const r of this.map) if (a >= r[1] && a <= r[2]) return r; return null; }

    read(a) {
        const r = this.region(a);
        if (!r) return 0;
        if (r[0] === "IO") return r[3] ? (r[3](a) ?? 0) & 0xFF : 0;
        return this.memory[a];
    }
    write(a, v) {
        const r = this.region(a);
        if (r?.[0] === "RAM") { this.memory[a] = v; this.onWrite?.(a, v); }
        else if (r?.[0] === "IO") r[4]?.(a, v);
    }
}