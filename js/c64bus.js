export class C64Bus {
    constructor() {
        this.ram = new Uint8Array(0x10000);
        this.basic = new Uint8Array(0x2000);
        this.kernal = new Uint8Array(0x2000);
        this.chars = new Uint8Array(0x1000);
        this.ddr = 0x2F;
        this.port = 0x37;
        this.onWrite = null;
        this.ioRead = () => 0;
        this.ioWrite = () => {};
    }

    portValue() { return ((this.port & this.ddr) | (~this.ddr & 0x37)) & 0xFF; }

    read(a) {
        if (a === 0) return this.ddr;
        if (a === 1) return this.portValue();

        const p = this.portValue() & 7;
        const loram = p & 1, hiram = (p >> 1) & 1, charen = (p >> 2) & 1;

        if (a >= 0xA000 && a <= 0xBFFF && loram && hiram) return this.basic[a - 0xA000];
        if (a >= 0xE000 && hiram) return this.kernal[a - 0xE000];
        if (a >= 0xD000 && a <= 0xDFFF && (loram || hiram))
            return charen ? (this.ioRead(a) & 0xFF) : this.chars[a - 0xD000];
        return this.ram[a];
    }

    peek(a) {
        if (a === 0) return this.ddr;
        if (a === 1) return this.portValue();

        const p = this.portValue() & 7;
        const loram = p & 1, hiram = (p >> 1) & 1, charen = (p >> 2) & 1;

        if (a >= 0xA000 && a <= 0xBFFF && loram && hiram) return this.basic[a - 0xA000];
        if (a >= 0xE000 && hiram) return this.kernal[a - 0xE000];
        if (a >= 0xD000 && a <= 0xDFFF && (loram || hiram))
            return charen ? 0 : this.chars[a - 0xD000];
        return this.ram[a];
    }

    write(a, v) {
        v &= 0xFF;
        if (a === 0) { this.ddr = v; this.onBankChange?.(); return; }
        if (a === 1) { this.port = v; this.onBankChange?.(); return; }

        const p = this.portValue() & 7;
        if (a >= 0xD000 && a <= 0xDFFF && (p & 3) && (p & 4)) {
            this.ioWrite(a, v);
            return;
        }
        this.ram[a] = v;
        this.onWrite?.(a, v);
    }
}