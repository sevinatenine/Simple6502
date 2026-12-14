const bcdInc = v => ((v & 0x0F) === 9 ? (v + 7) & 0xFF : v + 1);

class C64CIA {
    constructor({ clockHz = 1_022_727 } = {}) {
        this.readPortA = () => 0xFF;
        this.readPortB = () => 0xFF;
        this.onPortAChange = null;
        this.onPortBChange = null;
        this.onSP = null;
        this.joystick1 = 0xFF;
        this.joystick2 = 0xFF;

        this.cntLevel = true;
        this.flagLevel = true;
        this.sp = 1;

        this.cyclesPerTenth = Math.round(clockHz / 10);
        this.reset();
    }

    setJoystick1(value) {
        this.joystick1 = value & 0xFF;
    }

    setJoystick2(value) {
        this.joystick2 = value & 0xFF;
    }

    reset() {
        this.pra = this.prb = this.ddra = this.ddrb = 0;
        this.ta = this.tb = this.taLatch = this.tbLatch = 0xFFFF;
        this.cra = this.crb = 0;
        this.icrData = this.icrMask = 0;
        this.joystick2 = 0xFF;

        this.tAToggle = false; this.tBToggle = false;
        this.tAPulse = false;  this.tBPulse = false;

        this.tod = new Uint8Array([0, 0, 0, 0x01]);
        this.alarm = new Uint8Array(4);
        this.todLatch = new Uint8Array(4);
        this.todLatched = false;
        this.todStopped = false;
        this.todAcc = 0;

        this.sdr = 0;
        this.shiftOut = 0; this.shiftLeft = 0; this.sdrPending = false;
        this.shiftIn = 0; this.shiftCount = 0;

        this.portAChanged();
        this.portBChanged();
    }

    get irq() { return (this.icrData & this.icrMask) !== 0; }

    cnt(level) {
        const rising = level && !this.cntLevel;
        this.cntLevel = level;
        if (!rising) return;

        if ((this.cra & 1) && (this.cra & 0x20)) this.decA();

        const bm = this.crb & 0x60;
        if ((this.crb & 1) && bm === 0x20) this.decB();

        if (!(this.cra & 0x40)) this.shiftInBit();
    }

    flag(level) {
        if (this.flagLevel && !level) this.icrData |= 0x10;
        this.flagLevel = level;
    }

    advance(cycles) {
        for (let i = 0; i < cycles; i++) this.tick();

        if (!this.todStopped) {
            this.todAcc += cycles;
            while (this.todAcc >= this.cyclesPerTenth) {
                this.todAcc -= this.cyclesPerTenth;
                this.todTick();
            }
        }
    }

    tick() {
        this.tAPulse = false; this.tBPulse = false;
        if ((this.cra & 1) && !(this.cra & 0x20)) this.decA();
        if ((this.crb & 1) && (this.crb & 0x60) === 0) this.decB();
    }

    decA() { if (this.ta === 0) this.underflowA(); else this.ta--; }
    decB() { if (this.tb === 0) this.underflowB(); else this.tb--; }

    underflowA() {
        this.ta = this.taLatch;
        this.icrData |= 1;
        if (this.cra & 4) this.tAToggle = !this.tAToggle; else this.tAPulse = true;
        if (this.cra & 8) this.cra &= ~1; 

        const bm = this.crb & 0x60;
        if ((this.crb & 1) && (bm === 0x40 || (bm === 0x60 && this.cntLevel))) this.decB();

        if ((this.cra & 0x40) && this.shiftLeft > 0) this.shiftOutStep();
    }

    underflowB() {
        this.tb = this.tbLatch;
        this.icrData |= 2;
        if (this.crb & 4) this.tBToggle = !this.tBToggle; else this.tBPulse = true;
        if (this.crb & 8) this.crb &= ~1;
    }

    shiftOutStep() {
        const n = 16 - this.shiftLeft;
        if (n % 2 === 0) {
            this.onSP?.((this.shiftOut >> 7) & 1);
            this.shiftOut = (this.shiftOut << 1) & 0xFF;
        }
        if (--this.shiftLeft === 0) {
            this.icrData |= 8;
            if (this.sdrPending) { this.sdrPending = false; this.startShift(); }
        }
    }

    startShift() { this.shiftOut = this.sdr; this.shiftLeft = 16; }

    shiftInBit() {
        this.shiftIn = ((this.shiftIn << 1) | (this.sp ? 1 : 0)) & 0xFF;
        if (++this.shiftCount === 8) {
            this.shiftCount = 0;
            this.sdr = this.shiftIn;
            this.icrData |= 8;
        }
    }

    todTick() {
        const t = this.tod;
        if (++t[0] > 9) {
            t[0] = 0;
            t[1] = bcdInc(t[1]);
            if (t[1] >= 0x60) {
                t[1] = 0;
                t[2] = bcdInc(t[2]);
                if (t[2] >= 0x60) {
                    t[2] = 0;
                    let h = t[3] & 0x1F, pm = t[3] & 0x80;
                    if (h === 0x11) pm ^= 0x80;
                    h = (h === 0x12) ? 0x01 : bcdInc(h);
                    t[3] = h | pm;
                }
            }
        }
        const a = this.alarm;
        if (t[0] === a[0] && t[1] === a[1] && t[2] === a[2] && t[3] === a[3]) this.icrData |= 4;
    }

    todRead(i) {
        if (i === 3 && !this.todLatched) {
            this.todLatch.set(this.tod);
            this.todLatched = true;
        }
        const v = this.todLatched ? this.todLatch[i] : this.tod[i];
        if (i === 0) this.todLatched = false;
        return v;
    }

    todWrite(i, v) {
        const mask = [0x0F, 0x7F, 0x7F, 0x9F][i];
        if (this.crb & 0x80) { this.alarm[i] = v & mask; return; }
        this.tod[i] = v & mask;
        if (i === 3) this.todStopped = true;
        if (i === 0) { this.todStopped = false; this.todAcc = 0; }
    }

    portAChanged() { this.onPortAChange?.((this.pra | ~this.ddra) & 0xFF); }
    portBChanged() { this.onPortBChange?.((this.prb | ~this.ddrb) & 0xFF); }

    read(r) {
        switch (r) {
            case 0x0:
                return ((this.pra & this.ddra) | ~this.ddra) & this.readPortA() & 0xFF;
            case 0x1: {
                let v = ((this.prb & this.ddrb) | ~this.ddrb) & this.readPortB() & 0xFF;
                if (this.cra & 2) v = (v & ~0x40) | ((this.cra & 4 ? this.tAToggle : this.tAPulse) ? 0x40 : 0);
                if (this.crb & 2) v = (v & ~0x80) | ((this.crb & 4 ? this.tBToggle : this.tBPulse) ? 0x80 : 0);
                return v;
            }
            case 0x2: return this.ddra;
            case 0x3: return this.ddrb;
            case 0x4: return this.ta & 0xFF;
            case 0x5: return this.ta >> 8;
            case 0x6: return this.tb & 0xFF;
            case 0x7: return this.tb >> 8;
            case 0x8: case 0x9: case 0xA: case 0xB: return this.todRead(r - 8);
            case 0xC: return this.sdr;
            case 0xD: {
                const v = this.icrData | (this.irq ? 0x80 : 0);
                this.icrData = 0;
                return v;
            }
            case 0xE: return this.cra & ~0x10;
            case 0xF: return this.crb & ~0x10;
        }
        return 0;
    }

    write(r, v) {
        v &= 0xFF;
        switch (r) {
            case 0x0: this.pra = v;  this.portAChanged(); break;
            case 0x1: this.prb = v;  this.portBChanged(); break;
            case 0x2: this.ddra = v; this.portAChanged(); break;
            case 0x3: this.ddrb = v; this.portBChanged(); break;
            case 0x4: this.taLatch = (this.taLatch & 0xFF00) | v; break;
            case 0x5:
                this.taLatch = (this.taLatch & 0x00FF) | (v << 8);
                if (!(this.cra & 1)) this.ta = this.taLatch;
                break;
            case 0x6: this.tbLatch = (this.tbLatch & 0xFF00) | v; break;
            case 0x7:
                this.tbLatch = (this.tbLatch & 0x00FF) | (v << 8);
                if (!(this.crb & 1)) this.tb = this.tbLatch;
                break;
            case 0x8: case 0x9: case 0xA: case 0xB: this.todWrite(r - 8, v); break;
            case 0xC:
                this.sdr = v;
                if (this.cra & 0x40) {
                    if (this.shiftLeft === 0) this.startShift(); else this.sdrPending = true;
                }
                break;
            case 0xD:
                if (v & 0x80) this.icrMask |= (v & 0x1F);
                else this.icrMask &= ~(v & 0x1F);
                break;
            case 0xE:
                if ((v & 1) && !(this.cra & 1)) this.tAToggle = true;
                if (v & 0x10) this.ta = this.taLatch;
                this.cra = v & ~0x10;
                break;
            case 0xF:
                if ((v & 1) && !(this.crb & 1)) this.tBToggle = true;
                if (v & 0x10) this.tb = this.tbLatch;
                this.crb = v & ~0x10;
                break;
        }
    }
}

export { C64CIA };