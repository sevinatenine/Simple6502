// NOTE: AI did help me with this
// because i'm too stupid to fully understand the protocal
// and i was having a lot of bugs

import { VIA } from "./c64via6522.js";
import { CPU6502 } from "./cpu.js";

const WP_DELAY = 150_000;

const JOB_NAMES = {
    0x00: "idle", 0x01: "OK", 0x02: "hdr not found", 0x03: "no sync", 0x04: "data blk not found",
    0x05: "data checksum", 0x07: "verify err", 0x08: "write protect", 0x09: "hdr checksum",
    0x0B: "ID mismatch", 0x0F: "drive not ready",
    0x80: "READ queued", 0x90: "WRITE queued", 0xA0: "VERIFY queued",
    0xB0: "SEEK queued", 0xC0: "BUMP queued", 0xD0: "JUMP queued", 0xE0: "EXEC queued",
};
const hex = (v, n = 2) => (v & ((1 << (n * 4)) - 1)).toString(16).padStart(n, "0");

export class Drive1541 {
    constructor({ rom }) {
        this.rom = rom;
        this.ram = new Uint8Array(0x800);
        this.via1 = new VIA(); this.via2 = new VIA();
        this.ratio = 1_000_000 / 1_022_727;
        this.disk = null;
        this.pendingDisk = null;
        this.writeProtected = false;
        this.budget = 0;
        this.cycles = 0;
        this.trace = [];
        this.events = [];
        this.jobLog = [];
        this.resetMech();

        this.wpPhase = "idle";
        this.wpTimer = 0;
        this.lastWp = true;

        this.via2.readPortA = () => this.cur;
        this.via2.readPortB = () => {
            if (this.sync) this.stats.pbSync++;
            if (this.soeCapture) { this.stats.winPolls++; if (this.sync) this.stats.winPollSync++; }
            return (this.wpSense() ? 0x10 : 0) | (this.sync ? 0 : 0x80);
        };

        this.via2.onPortB = v => {
            const oldMotor = this.motor, oldTrack = this.halfTrack >> 1;
            const ddr = this.via2.ddrb;
            const phase = v & 3;
            if ((ddr & 3) === 3) {
                const d = (phase - this.lastPhase) & 3;
                if (d === 1) this.halfTrack++; else if (d === 3) this.halfTrack--;
                this.halfTrack = Math.max(0, Math.min(83, this.halfTrack));
            }
            this.lastPhase = phase;
            this.motor = !!(ddr & 4) && !!(v & 4);
            this.led   = !!(ddr & 8) && !!(v & 8);
            if (this.motor !== oldMotor) this.log(this.motor ? "motor ON" : "motor off");
            if ((this.halfTrack >> 1) !== oldTrack) this.log(`track ${(this.halfTrack >> 1) + 1}`);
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
                if (a === 0x1C0C) {
                    const soeOn = (v & 0x0E) === 0x0E;
                    if (soeOn && !self.soeCapture) { self.soeCapture = []; self.soeCount++; }
                    else if (!soeOn && self.soeCapture) { self.lastSoe = self.soeCapture; self.soeCapture = null; }
                }
                if (a >= 0x1804 && a <= 0x1807) {
                    self.v1Writes.push(`${self.cycles} pc=${hex(self.cpu.registers.PC, 4)} $${hex(a, 4)}=${hex(v)}`);
                    if (self.v1Writes.length > 10) self.v1Writes.shift();
                }
                if (a < 0x0800) {
                    if (a < 6 && self.ram[a] !== v) self.logJob(a, self.ram[a], v);
                    self.ram[a] = v;
                }
                else if (a >= 0x1800 && a < 0x1C00) self.via1.write(a & 15, v);
                else if (a >= 0x1C00 && a < 0x2000) self.via2.write(a & 15, v);
            },
        };

        this.cpu = new CPU6502(this.bus);
        this.cpu.warn = msg => console.warn("DRIVE:", msg);

        const origTick = this.cpu.tick.bind(this.cpu);
        this.cpu.tick = () => {
            const pc = this.cpu.registers.PC;
            this.trace.push(pc);
            if (this.trace.length > 64) this.trace.shift();
            if (this.soeCapture && this.soeCapture.length < 120) this.soeCapture.push(pc);
            return origTick();
        };
    }

    wpSense() {
        if (this.wpPhase === "detach") return true;
        if (this.wpPhase === "attach") return false;
        return !this.writeProtected;
    }

    insertDisk(disk) {
        const had = !!this.disk;
        this.pendingDisk = disk;
        if (had) {
            this.disk = null;
            this.wpPhase = "detach"; this.wpTimer = WP_DELAY;
        } else {
            this.wpPhase = "attach"; this.wpTimer = WP_DELAY;
            this.disk = disk; this.pendingDisk = null;
        }
        this.log(`disk inserted (${had ? "swap" : "fresh"})`);
    }

    stepWp(used) {
        if (this.wpTimer > 0) {
            this.wpTimer -= used;
            if (this.wpTimer <= 0) {
                if (this.wpPhase === "detach") {
                    this.wpPhase = "attach"; this.wpTimer = WP_DELAY;
                    this.disk = this.pendingDisk; this.pendingDisk = null;
                } else if (this.wpPhase === "attach") {
                    this.wpPhase = "idle";
                }
            }
        }
        const wp = this.wpSense();
        if (wp !== this.lastWp) { this.log(`WPS -> ${wp ? "1 (open)" : "0 (blocked)"}`); this.lastWp = wp; }
    }

    resetMech() {
        this.halfTrack = 0; this.lastPhase = 0;
        this.bytePos = 0; this.rotAcc = 0;
        this.prev = 0; this.cur = 0; this.sync = false;
        this.motor = false; this.led = false;
        this.firstBytes = {};
        this.stats = { bytes: 0, pbSync: 0, irqs: 0, motorCycles: 0, syncStarts: 0, winMotor: 0, winSync: 0, winCycles: 0, winPolls: 0, winPollSync: 0 };
        this.events = [];
        this.jobLog = [];
        this.errSnap = null;
        this.soeCapture = null;
        this.lastSoe = [];
        this.soeCount = 0;
        this.v1Writes = [];
    }

    advance(c64Cycles) {
        this.budget += c64Cycles * this.ratio;
        while (this.budget > 0) {
            let used = this.cpu.tick();
            this.elapse(used);
            if (this.via1.irq || this.via2.irq) {
                const extra = this.cpu.irq();
                if (extra) { this.stats.irqs++; this.elapse(extra); used += extra; }
            }
            this.budget -= used;
        }
    }

    elapse(n) {
        this.cycles += n;
        this.stepWp(n);
        this.via1.advance(n);
        this.via2.advance(n);
        this.spin(n);
    }

    log(msg) {
        this.events.push(`${this.cycles} ${msg}`);
        if (this.events.length > 60) this.events.shift();
    }

    logJob(idx, oldV, newV) {
        this.jobLog.push(`${this.cycles} job${idx}: ${hex(oldV)}->${hex(newV)} (${JOB_NAMES[newV] ?? "?"})`);
        if (this.jobLog.length > 20) this.jobLog.shift();
        if (newV >= 0x02 && newV < 0x10) {
            this.errSnap = {
                cycle: this.cycles, job: idx, code: newV,
                pcs: this.trace.slice(-40),
                v1t1: this.via1.t1, v1ifr: this.via1.ifr, v1acr: this.via1.acr,
                sync: this.sync, wps: this.wpSense(), pcr: this.via2.pcr,
            };
        }
    }

    peek(a) {
        if (a < 0x0800) return this.ram[a];
        if (a >= 0x8000) return this.rom[a & 0x3FFF];
        return 0;
    }

    disasm(pc) {
        const op = this.peek(pc), ins = CPU6502.OPCODE_MAP[op];
        if (!ins) return `${hex(pc, 4)}  ${hex(op)}        ???`;
        const b1 = this.peek((pc + 1) & 0xFFFF), b2 = this.peek((pc + 2) & 0xFFFF);
        const w = b1 | (b2 << 8);
        const o = {
            IMP: "", ACC: "A", IMM: `#$${hex(b1)}`, ZP: `$${hex(b1)}`, ZPX: `$${hex(b1)},X`, ZPY: `$${hex(b1)},Y`,
            ABS: `$${hex(w, 4)}`, ABX: `$${hex(w, 4)},X`, ABY: `$${hex(w, 4)},Y`, IND: `($${hex(w, 4)})`,
            IZX: `($${hex(b1)},X)`, IZY: `($${hex(b1)}),Y`,
            REL: `$${hex((pc + 2 + (b1 & 0x80 ? b1 - 256 : b1)) & 0xFFFF, 4)}`,
        }[ins.mode];
        return `${hex(pc, 4)}  ${ins.type} ${o}`;
    }

    spin(used) {
        if (this.soeCapture) this.stats.winCycles += used;
        if (!this.disk || !this.motor) { this.sync = false; return; }
        this.stats.motorCycles += used;
        if (this.soeCapture) this.stats.winMotor += used;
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
            const wasSync = this.sync;
            this.sync = this.prev === 0xFF && this.cur === 0xFF;
            if (this.sync && !wasSync) { this.stats.syncStarts++; if (this.soeCapture) this.stats.winSync++; }
            if (wasSync && !this.sync) {
                const k = hex(this.cur);
                this.firstBytes[k] = (this.firstBytes[k] || 0) + 1;
            }
            if (!this.sync) {
                this.via2.setCA1(true); this.via2.setCA1(false);
                if ((this.via2.pcr & 0x0E) === 0x0E) this.cpu.registers.P |= CPU6502.FLAG.V;
                this.stats.bytes++;
            }
        }
    }

    reset(rom) {
        if (rom) this.rom = rom;
        this.ram.fill(0);
        this.via1.reset(); this.via2.reset();
        this.resetMech();
        this.budget = 0; this.cycles = 0;
        this.wpPhase = "idle"; this.wpTimer = 0; this.lastWp = true;
        this.cpu.reset();
    }

    dump() {
        const r = this.ram, v1 = this.via1, v2 = this.via2;
        const jobs = Array.from(r.slice(0, 6)).map((x, i) => `${i}:${hex(x)}`).join(" ");
        const decoded = Array.from(r.slice(0, 6)).map(x => JOB_NAMES[x] ?? "?").join(" | ");
        const ts = [];
        for (let i = 0; i < 6; i++) ts.push(`${hex(r[6 + i * 2])}/${hex(r[7 + i * 2])}`);

        return [
            `disk:${!!this.disk} motor:${this.motor} led:${this.led} track:${(this.halfTrack >> 1) + 1} (half ${this.halfTrack}) sync:${this.sync}`,
            `bytes:${this.stats.bytes} pos:${this.bytePos} cur:${hex(this.cur)} drive cycles:${this.cycles} irqs:${this.stats.irqs}`,
            `WPS:${this.wpSense() ? 1 : 0} phase:${this.wpPhase} timer:${Math.max(0, this.wpTimer)}`,
            `first bytes after sync: ${JSON.stringify(this.firstBytes)}`,
            ``,
            `JOBS  ${jobs}`,
            `      ${decoded}`,
            `T/S   ${ts.join(" ")}   (job0..5, track/sector)`,
            `ID    zp12/13=${hex(r[0x12])}${hex(r[0x13])}  zp16/17=${hex(r[0x16])}${hex(r[0x17])}`,
            ``,
            `VIA1 ifr:${hex(v1.ifr)} ier:${hex(v1.ier)} acr:${hex(v1.acr)} pcr:${hex(v1.pcr)} t1:${hex(v1.t1, 4)}`,
            `VIA2 ifr:${hex(v2.ifr)} ier:${hex(v2.ier)} acr:${hex(v2.acr)} pcr:${hex(v2.pcr)} t1:${hex(v2.t1, 4)} latch:${hex(v2.t1Latch, 4)}`,
            `VIA2 SOE(CA2):${(v2.pcr & 0x0E) === 0x0E ? "ON" : "off"}  paLatch:${hex(v2.paLatch)}  ddrb:${hex(v2.ddrb)} orb:${hex(v2.orb)}`,
            `VIA2 stats ca1Edges:${v2.stats.ca1Edges} latches:${v2.stats.latches} paReads:${v2.stats.paReads} pbReads:${v2.stats.pbReads} t1Irq:${v2.stats.t1Irq} t2Irq:${v2.stats.t2Irq}`,
            `SYNC  started:${this.stats.syncStarts}  motorCycles:${this.stats.motorCycles}  PB7 polls that saw sync:${this.stats.pbSync}`,
            `IRQ-WINDOW (pcr ee..ec)  cycles:${this.stats.winCycles}  motor-on cycles:${this.stats.winMotor}  syncs started:${this.stats.winSync}  PB polls:${this.stats.winPolls}  polls that saw sync:${this.stats.winPollSync}`,
            `VIA1 stats t1Irq:${v1.stats.t1Irq} pbReads:${v1.stats.pbReads}`,
            ``,
            `PC trace: ${this.trace.slice(-24).map(p => hex(p, 4)).join(" ")}`,
            ``,
            `-- VIA1 timer writes (sync timeout setup) --`,
            ...this.v1Writes,
            ``,
            this.errSnap
                ? `-- last job error: job${this.errSnap.job}=${hex(this.errSnap.code)} @${this.errSnap.cycle}  sync:${this.errSnap.sync} wps:${this.errSnap.wps ? 1 : 0} pcr:${hex(this.errSnap.pcr)} v1t1:${hex(this.errSnap.v1t1, 4)} v1ifr:${hex(this.errSnap.v1ifr)} v1acr:${hex(this.errSnap.v1acr)}\n   code run just before it (oldest first):\n` +
                  this.compress(this.errSnap.pcs).map(l => "   " + l).join("\n")
                : `-- no job error captured yet --`,
            ``,
            `-- last SOE-enabled window (pcr ee..ec), seen ${this.soeCount}x, ${this.lastSoe.length} instrs --`,
            ...this.compress(this.lastSoe).slice(0, 45).map(l => "   " + l),
            ``,
            `-- job changes --`,
            ...this.jobLog.slice(-10),
            `-- events --`,
            ...this.events.slice(-14),
        ].join("\n");
    }

    compress(pcs) {
        const out = [];
        for (let i = 0; i < pcs.length; i++) {
            let found = false;
            for (let len = 1; len <= 8 && !found; len++) {
                let reps = 1;
                while (i + (reps + 1) * len <= pcs.length &&
                       pcs.slice(i, i + len).every((p, k) => p === pcs[i + reps * len + k])) reps++;
                if (reps >= 3) {
                    out.push(`-- loop x${reps} --`);
                    for (let k = 0; k < len; k++) out.push(this.disasm(pcs[i + k]));
                    i += reps * len - 1; found = true;
                }
            }
            if (!found) out.push(this.disasm(pcs[i]));
        }
        return out;
    }
}