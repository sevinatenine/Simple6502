import { VIA } from "./c64via6522.js";
import { CPU6502 } from "./cpu.js";

export class Drive1541 {
    constructor({ rom }) {
        this.rom = rom;
        this.ram = new Uint8Array(0x800);
        this.via1 = new VIA(); this.via2 = new VIA();
        this.ratio = 1_000_000 / 1_022_727;
        this.disk = null;
        this.resetMech();

        this.via2.readPortA = () => this.cur;
        this.via2.readPortB = () => 0x10 | (this.sync ? 0 : 0x80);
        this.via2.onPortB = v => {
            const ddr = this.via2.ddrb;
            const phase = v & 3;
            if ((ddr & 3) === 3) {
                const d = (phase - this.lastPhase) & 3;
                if (d === 1) this.halfTrack++; else if (d === 3) this.halfTrack--;
                this.halfTrack = Math.max(0, Math.min(69, this.halfTrack));
            }
            this.lastPhase = phase;
            this.motor = !!(ddr & 4) && !!(v & 4);
            this.led   = !!(ddr & 8) && !!(v & 8);
        };

        const self = this;
        this.bus = {
            read(a) {
                if (a < 0x0800) return self.ram[a];
                if (a >= 0x8000) return self.rom[a & 0x3FFF];
                if (a >= 0x1800 && a < 0x1C00) return self.via1.read(a & 15);
                if (a >= 0x1C00 && a < 0x2000) return self.via2.read(a & 15);
                return 0;
            },
            write(a, v) {
                if (a < 0x0800) self.ram[a] = v;
                else if (a >= 0x1800 && a < 0x1C00) self.via1.write(a & 15, v);
                else if (a >= 0x1C00 && a < 0x2000) self.via2.write(a & 15, v);
            },
        };
        this.cpu = new CPU6502(this.bus);
        this.cpu.warn = msg => console.warn("DRIVE:", msg);
    }

    resetMech() {
        this.halfTrack = 0; this.lastPhase = 0;
        this.bytePos = 0; this.rotAcc = 0;
        this.prev = 0; this.cur = 0; this.sync = false;
        this.motor = false; this.led = false;
    }

    advance(c64Cycles) {
        this.budget += c64Cycles * this.ratio;
        while (this.budget > 0) {
            const used = this.cpu.tick();
            this.via1.advance(used);
            this.via2.advance(used);
            this.spin(used);
            if (this.via1.irq || this.via2.irq) this.cpu.irq();
            this.budget -= used;
        }
    }

    spin(used) {
        if (!this.disk || !this.motor) { this.sync = false; return; }
        const track = this.halfTrack >> 1;
        const t = this.disk.tracks[track];
        if (!t) return;
        this.rotAcc += used;
        const per = [26, 28, 30, 32][track < 17 ? 0 : track < 24 ? 1 : track < 30 ? 2 : 3];
        while (this.rotAcc >= per) {
            this.rotAcc -= per;
            this.bytePos %= t.length;
            this.prev = this.cur;
            this.cur = t[this.bytePos++];
            this.sync = this.prev === 0xFF && this.cur === 0xFF;
            if (!this.sync) {
                this.via2.setCA1(true); this.via2.setCA1(false);
                this.cpu.registers.P |= CPU6502.FLAG.V;
            }
        }
    }

    reset(rom) {
        if (rom) this.rom = rom;
        this.ram.fill(0);
        this.via1.reset(); this.via2.reset();
        this.resetMech();
        this.budget = 0;
        this.cpu.reset();
    }
}