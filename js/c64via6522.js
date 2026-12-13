export class VIA {
    constructor() {
        this.onPortB = null; this.onPortA = null;
        this.readPortA = () => 0xFF; this.readPortB = () => 0xFF;
        this.reset();
    }

    reset() {
        this.orb = this.ora = this.ddrb = this.ddra = 0;
        this.t1 = this.t1Latch = this.t2 = this.t2Latch = 0xFFFF;
        this.acr = this.pcr = this.ifr = this.ier = 0;
        this.t1Armed = false; this.t2Armed = false;
        this.t1Reload = false;
        this.ca1 = true;
        this.paLatch = 0xFF;
        this.stats = { t1Irq: 0, t2Irq: 0, ca1Edges: 0, latches: 0, paReads: 0, pbReads: 0 };
    }

    get irq() { return (this.ifr & this.ier & 0x7F) !== 0; }

    setCA1(level) {
        const old = this.ca1;
        this.ca1 = level;
        const edge = (this.pcr & 1) ? (!old && level) : (old && !level);
        if (edge) {
            this.ifr |= 0x02;
            this.stats.ca1Edges++;
            if (this.acr & 1) {
                this.paLatch = this.readPortA() & 0xFF;
                this.stats.latches++;
            }
        }
    }

    advance(cycles) {
        for (let i = 0; i < cycles; i++) {
            if (this.t1Reload) {
                this.t1 = this.t1Latch;
                this.t1Reload = false;
            } else {
                this.t1 = (this.t1 - 1) & 0xFFFF;
                if (this.t1 === 0xFFFF) {
                    this.t1Reload = true;
                    if (this.t1Armed || (this.acr & 0x40)) { this.ifr |= 0x40; this.stats.t1Irq++; }
                    if (!(this.acr & 0x40)) this.t1Armed = false;
                }
            }

            if (!(this.acr & 0x20)) {
                this.t2 = (this.t2 - 1) & 0xFFFF;
                if (this.t2 === 0xFFFF && this.t2Armed) {
                    this.ifr |= 0x20; this.t2Armed = false; this.stats.t2Irq++;
                }
            }
        }
    }

    read(r) {
        switch (r & 15) {
            case 0: {
                this.stats.pbReads++;
                this.ifr &= ~0x18;
                return (this.orb & this.ddrb) | (this.readPortB() & ~this.ddrb & 0xFF);
            }
            case 1: {
                this.stats.paReads++;
                this.ifr &= ~0x03;
                const pins = (this.acr & 1) ? this.paLatch : this.readPortA();
                return (this.ora & this.ddra) | (pins & ~this.ddra & 0xFF);
            }
            case 15: {
                this.stats.paReads++;
                const pins = (this.acr & 1) ? this.paLatch : this.readPortA();
                return (this.ora & this.ddra) | (pins & ~this.ddra & 0xFF);
            }
            case 2: return this.ddrb;  case 3: return this.ddra;
            case 4: this.ifr &= ~0x40; return this.t1 & 0xFF;
            case 5: return (this.t1 >> 8) & 0xFF;
            case 6: return this.t1Latch & 0xFF;  case 7: return this.t1Latch >> 8;
            case 8: this.ifr &= ~0x20; return this.t2 & 0xFF;
            case 9: return (this.t2 >> 8) & 0xFF;
            case 11: return this.acr;  case 12: return this.pcr;
            case 13: return this.ifr | (this.irq ? 0x80 : 0);
            case 14: return this.ier | 0x80;
        }
        return 0;
    }

    write(r, v) {
        v &= 0xFF;
        switch (r & 15) {
            case 0: this.orb = v; this.ifr &= ~0x18; this.onPortB?.((this.orb | ~this.ddrb) & 0xFF); break;
            case 1: this.ora = v; this.ifr &= ~0x03; this.onPortA?.((this.ora | ~this.ddra) & 0xFF); break;
            case 15: this.ora = v; this.onPortA?.((this.ora | ~this.ddra) & 0xFF); break;
            case 2: this.ddrb = v; this.onPortB?.((this.orb | ~this.ddrb) & 0xFF); break;
            case 3: this.ddra = v; break;
            case 4: case 6: this.t1Latch = (this.t1Latch & 0xFF00) | v; break;
            case 5: this.t1Latch = (this.t1Latch & 0xFF) | (v << 8);
                    this.t1 = this.t1Latch; this.t1Reload = false;
                    this.ifr &= ~0x40; this.t1Armed = true; break;
            case 7: this.t1Latch = (this.t1Latch & 0xFF) | (v << 8); this.ifr &= ~0x40; break;
            case 8: this.t2Latch = (this.t2Latch & 0xFF00) | v; break;
            case 9: this.t2 = this.t2Latch | (v << 8); this.ifr &= ~0x20; this.t2Armed = true; break;
            case 11: this.acr = v; break;
            case 12: this.pcr = v; break;
            case 13: this.ifr &= ~(v & 0x7F); break;
            case 14: if (v & 0x80) this.ier |= v & 0x7F; else this.ier &= ~(v & 0x7F); break;
        }
    }
}