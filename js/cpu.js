class CPU6502 {
    static MODE_LEN = {
        IMP: 1, ACC: 1,
        IMM: 2, ZP: 2, ZPX: 2, ZPY: 2, IZX: 2, IZY: 2, REL: 2,
        ABS: 3, ABX: 3, ABY: 3, IND: 3,
    };

    static o = (type, mode, cycles, pc = false) =>
    ({ type, mode, cycles, len: CPU6502.MODE_LEN[mode], pc });

    static OPCODE_MAP = {
        0xA9: CPU6502.o("LDA", "IMM", 2), 0xA5: CPU6502.o("LDA", "ZP", 3),  0xB5: CPU6502.o("LDA", "ZPX", 4),
        0xAD: CPU6502.o("LDA", "ABS", 4), 0xBD: CPU6502.o("LDA", "ABX", 4, true), 0xB9: CPU6502.o("LDA", "ABY", 4, true),
        0xA1: CPU6502.o("LDA", "IZX", 6), 0xB1: CPU6502.o("LDA", "IZY", 5, true),
        0xA2: CPU6502.o("LDX", "IMM", 2), 0xA6: CPU6502.o("LDX", "ZP", 3),  0xB6: CPU6502.o("LDX", "ZPY", 4),
        0xAE: CPU6502.o("LDX", "ABS", 4), 0xBE: CPU6502.o("LDX", "ABY", 4, true),
        0xA0: CPU6502.o("LDY", "IMM", 2), 0xA4: CPU6502.o("LDY", "ZP", 3),  0xB4: CPU6502.o("LDY", "ZPX", 4),
        0xAC: CPU6502.o("LDY", "ABS", 4), 0xBC: CPU6502.o("LDY", "ABX", 4, true),
        0x85: CPU6502.o("STA", "ZP", 3),  0x95: CPU6502.o("STA", "ZPX", 4), 0x8D: CPU6502.o("STA", "ABS", 4),
        0x9D: CPU6502.o("STA", "ABX", 5), 0x99: CPU6502.o("STA", "ABY", 5), 0x81: CPU6502.o("STA", "IZX", 6),
        0x91: CPU6502.o("STA", "IZY", 6),
        0x86: CPU6502.o("STX", "ZP", 3),  0x96: CPU6502.o("STX", "ZPY", 4), 0x8E: CPU6502.o("STX", "ABS", 4),
        0x84: CPU6502.o("STY", "ZP", 3),  0x94: CPU6502.o("STY", "ZPX", 4), 0x8C: CPU6502.o("STY", "ABS", 4),

        0xAA: CPU6502.o("TAX", "IMP", 2), 0xA8: CPU6502.o("TAY", "IMP", 2), 0xBA: CPU6502.o("TSX", "IMP", 2),
        0x8A: CPU6502.o("TXA", "IMP", 2), 0x9A: CPU6502.o("TXS", "IMP", 2), 0x98: CPU6502.o("TYA", "IMP", 2),

        0x48: CPU6502.o("PHA", "IMP", 3), 0x08: CPU6502.o("PHP", "IMP", 3),
        0x68: CPU6502.o("PLA", "IMP", 4), 0x28: CPU6502.o("PLP", "IMP", 4),

        0x69: CPU6502.o("ADC", "IMM", 2), 0x65: CPU6502.o("ADC", "ZP", 3),  0x75: CPU6502.o("ADC", "ZPX", 4),
        0x6D: CPU6502.o("ADC", "ABS", 4), 0x7D: CPU6502.o("ADC", "ABX", 4, true), 0x79: CPU6502.o("ADC", "ABY", 4, true),
        0x61: CPU6502.o("ADC", "IZX", 6), 0x71: CPU6502.o("ADC", "IZY", 5, true),
        0xE9: CPU6502.o("SBC", "IMM", 2), 0xE5: CPU6502.o("SBC", "ZP", 3),  0xF5: CPU6502.o("SBC", "ZPX", 4),
        0xED: CPU6502.o("SBC", "ABS", 4), 0xFD: CPU6502.o("SBC", "ABX", 4, true), 0xF9: CPU6502.o("SBC", "ABY", 4, true),
        0xE1: CPU6502.o("SBC", "IZX", 6), 0xF1: CPU6502.o("SBC", "IZY", 5, true),

        0x29: CPU6502.o("AND", "IMM", 2), 0x25: CPU6502.o("AND", "ZP", 3),  0x35: CPU6502.o("AND", "ZPX", 4),
        0x2D: CPU6502.o("AND", "ABS", 4), 0x3D: CPU6502.o("AND", "ABX", 4, true), 0x39: CPU6502.o("AND", "ABY", 4, true),
        0x21: CPU6502.o("AND", "IZX", 6), 0x31: CPU6502.o("AND", "IZY", 5, true),
        0x09: CPU6502.o("ORA", "IMM", 2), 0x05: CPU6502.o("ORA", "ZP", 3),  0x15: CPU6502.o("ORA", "ZPX", 4),
        0x0D: CPU6502.o("ORA", "ABS", 4), 0x1D: CPU6502.o("ORA", "ABX", 4, true), 0x19: CPU6502.o("ORA", "ABY", 4, true),
        0x01: CPU6502.o("ORA", "IZX", 6), 0x11: CPU6502.o("ORA", "IZY", 5, true),
        0x49: CPU6502.o("EOR", "IMM", 2), 0x45: CPU6502.o("EOR", "ZP", 3),  0x55: CPU6502.o("EOR", "ZPX", 4),
        0x4D: CPU6502.o("EOR", "ABS", 4), 0x5D: CPU6502.o("EOR", "ABX", 4, true), 0x59: CPU6502.o("EOR", "ABY", 4, true),
        0x41: CPU6502.o("EOR", "IZX", 6), 0x51: CPU6502.o("EOR", "IZY", 5, true),
        0x24: CPU6502.o("BIT", "ZP", 3),  0x2C: CPU6502.o("BIT", "ABS", 4),

        0xC9: CPU6502.o("CMP", "IMM", 2), 0xC5: CPU6502.o("CMP", "ZP", 3),  0xD5: CPU6502.o("CMP", "ZPX", 4),
        0xCD: CPU6502.o("CMP", "ABS", 4), 0xDD: CPU6502.o("CMP", "ABX", 4, true), 0xD9: CPU6502.o("CMP", "ABY", 4, true),
        0xC1: CPU6502.o("CMP", "IZX", 6), 0xD1: CPU6502.o("CMP", "IZY", 5, true),
        0xE0: CPU6502.o("CPX", "IMM", 2), 0xE4: CPU6502.o("CPX", "ZP", 3),  0xEC: CPU6502.o("CPX", "ABS", 4),
        0xC0: CPU6502.o("CPY", "IMM", 2), 0xC4: CPU6502.o("CPY", "ZP", 3),  0xCC: CPU6502.o("CPY", "ABS", 4),

        0xE6: CPU6502.o("INC", "ZP", 5),  0xF6: CPU6502.o("INC", "ZPX", 6), 0xEE: CPU6502.o("INC", "ABS", 6),
        0xFE: CPU6502.o("INC", "ABX", 7),
        0xC6: CPU6502.o("DEC", "ZP", 5),  0xD6: CPU6502.o("DEC", "ZPX", 6), 0xCE: CPU6502.o("DEC", "ABS", 6),
        0xDE: CPU6502.o("DEC", "ABX", 7),
        0xE8: CPU6502.o("INX", "IMP", 2), 0xC8: CPU6502.o("INY", "IMP", 2),
        0xCA: CPU6502.o("DEX", "IMP", 2), 0x88: CPU6502.o("DEY", "IMP", 2),

        0x0A: CPU6502.o("ASL", "ACC", 2), 0x06: CPU6502.o("ASL", "ZP", 5),  0x16: CPU6502.o("ASL", "ZPX", 6),
        0x0E: CPU6502.o("ASL", "ABS", 6), 0x1E: CPU6502.o("ASL", "ABX", 7),
        0x4A: CPU6502.o("LSR", "ACC", 2), 0x46: CPU6502.o("LSR", "ZP", 5),  0x56: CPU6502.o("LSR", "ZPX", 6),
        0x4E: CPU6502.o("LSR", "ABS", 6), 0x5E: CPU6502.o("LSR", "ABX", 7),
        0x2A: CPU6502.o("ROL", "ACC", 2), 0x26: CPU6502.o("ROL", "ZP", 5),  0x36: CPU6502.o("ROL", "ZPX", 6),
        0x2E: CPU6502.o("ROL", "ABS", 6), 0x3E: CPU6502.o("ROL", "ABX", 7),
        0x6A: CPU6502.o("ROR", "ACC", 2), 0x66: CPU6502.o("ROR", "ZP", 5),  0x76: CPU6502.o("ROR", "ZPX", 6),
        0x6E: CPU6502.o("ROR", "ABS", 6), 0x7E: CPU6502.o("ROR", "ABX", 7),

        0x4C: CPU6502.o("JMP", "ABS", 3), 0x6C: CPU6502.o("JMP", "IND", 5),
        0x20: CPU6502.o("JSR", "ABS", 6), 0x60: CPU6502.o("RTS", "IMP", 6), 0x40: CPU6502.o("RTI", "IMP", 6),

        0x10: CPU6502.o("BPL", "REL", 2, true), 0x30: CPU6502.o("BMI", "REL", 2, true),
        0x50: CPU6502.o("BVC", "REL", 2, true), 0x70: CPU6502.o("BVS", "REL", 2, true),
        0x90: CPU6502.o("BCC", "REL", 2, true), 0xB0: CPU6502.o("BCS", "REL", 2, true),
        0xD0: CPU6502.o("BNE", "REL", 2, true), 0xF0: CPU6502.o("BEQ", "REL", 2, true),

        0x18: CPU6502.o("CLC", "IMP", 2), 0xD8: CPU6502.o("CLD", "IMP", 2),
        0x58: CPU6502.o("CLI", "IMP", 2), 0xB8: CPU6502.o("CLV", "IMP", 2),
        0x38: CPU6502.o("SEC", "IMP", 2), 0xF8: CPU6502.o("SED", "IMP", 2), 0x78: CPU6502.o("SEI", "IMP", 2),

        0xEA: CPU6502.o("NOP", "IMP", 2),
        0x00: { ...CPU6502.o("BRK", "IMP", 7), len: 2 },
    };

    static FLAG = { C: 0x01, Z: 0x02, I: 0x04, D: 0x08, B: 0x10, U: 0x20, V: 0x40, N: 0x80 };

    constructor(bus) {
        this.bus = bus;
        this.cycles = 0;
        this.registers = { A: 0, X: 0, Y: 0, SP: 0xFD, PC: 0, P: 0x24 };
    }

    resolveAddress(mode, operand) {
        const r = this.registers;
        switch (mode) {
            case "IMM": return { addr: (r.PC - 1) & 0xFFFF, crossed: false };
            case "ZP":  return { addr: operand & 0xFF, crossed: false };
            case "ZPX": return { addr: (operand + r.X) & 0xFF, crossed: false };
            case "ZPY": return { addr: (operand + r.Y) & 0xFF, crossed: false };
            case "ABS": return { addr: operand, crossed: false };
            case "ABX": {
                const addr = (operand + r.X) & 0xFFFF;
                return { addr, crossed: (addr & 0xFF00) !== (operand & 0xFF00) };
            }
            case "ABY": {
                const addr = (operand + r.Y) & 0xFFFF;
                return { addr, crossed: (addr & 0xFF00) !== (operand & 0xFF00) };
            }
            case "IND": {
                const lo = this.readFrom(operand);
                const hi = this.readFrom((operand & 0xFF00) | ((operand + 1) & 0x00FF));
                return { addr: lo | (hi << 8), crossed: false };
            }
            case "IZX": {
                const p = (operand + r.X) & 0xFF;
                const lo = this.readFrom(p);
                const hi = this.readFrom((p + 1) & 0xFF);
                return { addr: lo | (hi << 8), crossed: false };
            }
            case "IZY": {
                const lo = this.readFrom(operand & 0xFF);
                const hi = this.readFrom((operand + 1) & 0xFF);
                const base = lo | (hi << 8);
                const addr = (base + r.Y) & 0xFFFF;
                return { addr, crossed: (addr & 0xFF00) !== (base & 0xFF00) };
            }
            case "REL": {
                const offset = operand & 0x80 ? operand - 256 : operand;
                const addr = (r.PC + offset) & 0xFFFF;
                return { addr, crossed: (addr & 0xFF00) !== (r.PC & 0xFF00) };
            }
            case "IMP":
            case "ACC":
            default:    return { addr: null, crossed: false };
        }
    }

    setReg(name, v) {
        this.registers[name] = v & (name === "PC" ? 0xFFFF : 0xFF);
    }

    start() {
        this.running = true;
        if (!this.loop) {
            this.lastTime = performance.now();
            this.budget = 0;
            const frame = (now) => {
                if (!this.running) { this.loop = null; return; }
                this.next(now);
                this.loop = requestAnimationFrame(frame);
            };
            this.loop = requestAnimationFrame(frame);
        }
    }

    stop() {
        this.running = false;
        cancelAnimationFrame(this.loop);
        this.loop = null;
    }

    push(v) {
        this.writeAt(0x0100 | this.registers.SP, v);
        this.registers.SP = (this.registers.SP - 1) & 0xFF;
    }

    pull() {
        this.registers.SP = (this.registers.SP + 1) & 0xFF;
        return this.readFrom(0x0100 | this.registers.SP);
    }

    getFlag(f) { return (this.registers.P & f) !== 0; }

    setFlag(f, on) {
        if (on) this.registers.P |= f;
        else this.registers.P &= ~f;
    }

    setZN(v) {
        this.setFlag(CPU6502.FLAG.Z, v === 0);
        this.setFlag(CPU6502.FLAG.N, (v & 0x80) !== 0);
    }

    reset() {
        this.registers = { A: 0, X: 0, Y: 0, SP: 0xFD, PC: 0, P: 0x24 };
        this.registers.PC = this.readFrom(0xFFFC) | (this.readFrom(0xFFFD) << 8);
    }

    loadROM(address, bytes) {
        this.memory.set(bytes, address);
    }

    next(now) {
        const dt = Math.min(now - this.lastTime, 100);
        this.lastTime = now;
        this.budget += (dt / 1000) * this.clockHz;

        while (this.budget > 0 && this.running) {
            this.budget -= this.tick();
        }
        if (this.updateFunc) this.updateFunc(this);
    }

    adc(m) {
        const r = this.registers;
        const carryIn = this.getFlag(CPU6502.FLAG.C) ? 1 : 0;
        const sum = r.A + m + carryIn;
        const result = sum & 0xFF;

        this.setFlag(CPU6502.FLAG.C, sum > 0xFF);
        this.setFlag(CPU6502.FLAG.V, ((r.A ^ result) & (m ^ result) & 0x80) !== 0);

        r.A = result;
        this.setZN(result);
    }

    compare(reg, m) {
        this.setFlag(CPU6502.FLAG.C, reg >= m);
        this.setZN((reg - m) & 0xFF);
    }

    tick() {
        const pc = this.registers.PC;
        const opcode = this.readFrom(pc);
        const instr = CPU6502.OPCODE_MAP[opcode];

        if (!instr) {
            this.warn(`Invalid opcode 0x${opcode.toString(16)} at 0x${pc.toString(16).padStart(4, "0")}.`);
            this.registers.PC = (pc + 1) & 0xFFFF;
            this.cycles += 2;
            return 2;
        }

        const lo = instr.len > 1 ? this.readFrom((pc + 1) & 0xFFFF) : 0;
        const hi = instr.len > 2 ? this.readFrom((pc + 2) & 0xFFFF) : 0;
        const operand = lo | (hi << 8);

        this.registers.PC = (pc + instr.len) & 0xFFFF;

        return this.execute(instr, operand);
    }

    transfer(from, to) {
        this.setReg(to, this.registers[from]);
        if (to !== "SP") this.setZN(this.registers[to]);
    }

    shift(type, addr) {
        const r = this.registers;
        const m = addr === null ? r.A : this.readFrom(addr);
        const carryIn = this.getFlag(CPU6502.FLAG.C) ? 1 : 0;
        let result, carryOut;

        switch (type) {
            case "ASL": carryOut = (m & 0x80) !== 0; result = (m << 1) & 0xFF; break;
            case "LSR": carryOut = (m & 0x01) !== 0; result = m >> 1; break;
            case "ROL": carryOut = (m & 0x80) !== 0; result = ((m << 1) | carryIn) & 0xFF; break;
            case "ROR": carryOut = (m & 0x01) !== 0; result = (m >> 1) | (carryIn << 7); break;
        }

        this.setFlag(CPU6502.FLAG.C, carryOut);
        this.setZN(result);
        if (addr === null) r.A = result;
        else this.writeAt(addr, result);
    }

    makeInterrupt(vector, isBrk) {
        const ret = this.registers.PC;
        this.push(ret >> 8);
        this.push(ret & 0xFF);
        const p = this.registers.P | CPU6502.FLAG.U;
        this.push(isBrk ? (p | CPU6502.FLAG.B) : (p & ~CPU6502.FLAG.B));
        this.setFlag(CPU6502.FLAG.I, true);
        this.registers.PC = this.readFrom(vector) | (this.readFrom(vector + 1) << 8);
        return 7;
    }
    nmi() { const c = this.makeInterrupt(0xFFFA, false); this.cycles += c; return c; }
    irq() {
        if (this.getFlag(CPU6502.FLAG.I)) return 0;
        const c = this.makeInterrupt(0xFFFE, false); this.cycles += c; return c;
    }

    branch(cond, addr, crossed) {
        if (!cond) return 0;
        this.registers.PC = addr;
        return crossed ? 2 : 1;
    }

    execute(instr, operand) {
        const { addr, crossed } = this.resolveAddress(instr.mode, operand);
        let cycles = instr.cycles;
        if (instr.pc && crossed && instr.mode !== "REL") cycles += 1;

        //console.log(instr.type, "A=" + this.registers.A.toString(16), "P=" + this.registers.P.toString(2).padStart(8, "0"));

        switch (instr.type) {
            case "LDA": { const v = this.readFrom(addr); this.setReg("A", v); this.setZN(v); break; }
            case "LDX": { const v = this.readFrom(addr); this.setReg("X", v); this.setZN(v); break; }
            case "LDY": { const v = this.readFrom(addr); this.setReg("Y", v); this.setZN(v); break; }

            case "STA": this.writeAt(addr, this.registers.A); break;
            case "STX": this.writeAt(addr, this.registers.X); break;
            case "STY": this.writeAt(addr, this.registers.Y); break;

            case "TAX": this.transfer("A", "X"); break;
            case "TAY": this.transfer("A", "Y"); break;
            case "TXA": this.transfer("X", "A"); break;
            case "TYA": this.transfer("Y", "A"); break;
            case "TSX": this.transfer("SP", "X"); break;
            case "TXS": this.transfer("X", "SP"); break;

            case "PHA": this.push(this.registers.A); break;
            case "PHP": this.push(this.registers.P | CPU6502.FLAG.B | CPU6502.FLAG.U); break;
            case "PLA": this.setReg("A", this.pull()); this.setZN(this.registers.A); break;
            case "PLP": this.registers.P = (this.pull() & ~CPU6502.FLAG.B) | CPU6502.FLAG.U; break;

            case "AND": {
                const v = this.registers.A & this.readFrom(addr);
                this.setReg("A", v);
                this.setZN(v);
                break;
            };
            case "ORA": {
                const v = this.registers.A | this.readFrom(addr);
                this.setReg("A", v);
                this.setZN(v);
                break;
            }
            case "EOR": {
                const v = this.registers.A ^ this.readFrom(addr);
                this.setReg("A", v);
                this.setZN(v);
                break;
            }
            case "BIT": {
                const m = this.readFrom(addr);
                this.setFlag(CPU6502.FLAG.Z, (this.registers.A & m) === 0);
                this.setFlag(CPU6502.FLAG.N, (m & 0x80) !== 0);
                this.setFlag(CPU6502.FLAG.V, (m & 0x40) !== 0);
                break;
            }

            case "ADC": this.adc(this.readFrom(addr)); break;
            case "SBC": this.adc(this.readFrom(addr) ^ 0xFF); break;
            case "CMP": this.compare(this.registers.A, this.readFrom(addr)); break;
            case "CPX": this.compare(this.registers.X, this.readFrom(addr)); break;
            case "CPY": this.compare(this.registers.Y, this.readFrom(addr)); break;

            case "INC": { const v = (this.readFrom(addr) + 1) & 0xFF; this.writeAt(addr, v); this.setZN(v); break; }
            case "DEC": { const v = (this.readFrom(addr) - 1) & 0xFF; this.writeAt(addr, v); this.setZN(v); break; }
            case "INX": this.setReg("X", this.registers.X + 1); this.setZN(this.registers.X); break;
            case "INY": this.setReg("Y", this.registers.Y + 1); this.setZN(this.registers.Y); break;
            case "DEX": this.setReg("X", this.registers.X - 1); this.setZN(this.registers.X); break;
            case "DEY": this.setReg("Y", this.registers.Y - 1); this.setZN(this.registers.Y); break;

            case "ASL": case "LSR": case "ROL": case "ROR":
                this.shift(instr.type, addr);
                break;

            case "JMP": this.registers.PC = addr; break;
            case "JSR": {
                const ret = (this.registers.PC - 1) & 0xFFFF;
                this.push(ret >> 8); 
                this.push(ret & 0xFF); 
                this.registers.PC = addr; 
                break;
            }
            case "RTS": {
                const lo = this.pull(), hi = this.pull();
                this.registers.PC = (((hi << 8) | lo) + 1) & 0xFFFF; 
                break;
            }
            case "RTI": {
                this.registers.P = (this.pull() & ~CPU6502.FLAG.B) | CPU6502.FLAG.U;
                const lo = this.pull(), hi = this.pull(); 
                this.registers.PC = (hi << 8) | lo; 
                break;
            }

            case "BCC": cycles += this.branch(!this.getFlag(CPU6502.FLAG.C), addr, crossed); break;
            case "BCS": cycles += this.branch( this.getFlag(CPU6502.FLAG.C), addr, crossed); break;
            case "BEQ": cycles += this.branch( this.getFlag(CPU6502.FLAG.Z), addr, crossed); break;
            case "BNE": cycles += this.branch(!this.getFlag(CPU6502.FLAG.Z), addr, crossed); break;
            case "BMI": cycles += this.branch( this.getFlag(CPU6502.FLAG.N), addr, crossed); break;
            case "BPL": cycles += this.branch(!this.getFlag(CPU6502.FLAG.N), addr, crossed); break;
            case "BVS": cycles += this.branch( this.getFlag(CPU6502.FLAG.V), addr, crossed); break;
            case "BVC": cycles += this.branch(!this.getFlag(CPU6502.FLAG.V), addr, crossed); break;

            case "CLC": this.setFlag(CPU6502.FLAG.C, false); break;
            case "CLD": this.setFlag(CPU6502.FLAG.D, false); break;
            case "CLI": this.setFlag(CPU6502.FLAG.I, false); break;
            case "CLV": this.setFlag(CPU6502.FLAG.V, false); break;
            case "SEC": this.setFlag(CPU6502.FLAG.C, true);  break;
            case "SED": this.setFlag(CPU6502.FLAG.D, true);  break;
            case "SEI": this.setFlag(CPU6502.FLAG.I, true);  break;

            case "BRK": {
                this.makeInterrupt(0xFFFE, true);
                break;
            }
            case "NOP": break;
        }
        this.cycles += cycles;
        return cycles;
    }

    readFrom(a)   { return this.bus.read(a & 0xFFFF) & 0xFF; }
    writeAt(a, v) { this.bus.write(a & 0xFFFF, v & 0xFF); }

    warn(msg) { console.warn(msg); }
}

export { CPU6502 };