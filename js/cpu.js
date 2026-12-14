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


    static _illegal = (() => {
        const o = CPU6502.o, M = CPU6502.OPCODE_MAP;
        const add = (type, list) => { for (const [op, mode, cyc, pc] of list) M[op] = o(type, mode, cyc, !!pc); };
        const rmw = (type, ops) => {
            const modes = ["ZP", "ZPX", "ABS", "ABX", "ABY", "IZX", "IZY"], cyc = [5, 6, 6, 7, 7, 8, 8];
            add(type, ops.map((op, i) => [op, modes[i], cyc[i]]));
        };
        add("LAX", [[0xA7,"ZP",3],[0xB7,"ZPY",4],[0xAF,"ABS",4],[0xBF,"ABY",4,1],[0xA3,"IZX",6],[0xB3,"IZY",5,1],[0xAB,"IMM",2]]);
        add("SAX", [[0x87,"ZP",3],[0x97,"ZPY",4],[0x8F,"ABS",4],[0x83,"IZX",6]]);
        rmw("SLO", [0x07,0x17,0x0F,0x1F,0x1B,0x03,0x13]);
        rmw("RLA", [0x27,0x37,0x2F,0x3F,0x3B,0x23,0x33]);
        rmw("SRE", [0x47,0x57,0x4F,0x5F,0x5B,0x43,0x53]);
        rmw("RRA", [0x67,0x77,0x6F,0x7F,0x7B,0x63,0x73]);
        rmw("DCP", [0xC7,0xD7,0xCF,0xDF,0xDB,0xC3,0xD3]);
        rmw("ISC", [0xE7,0xF7,0xEF,0xFF,0xFB,0xE3,0xF3]);
        add("ANC", [[0x0B,"IMM",2],[0x2B,"IMM",2]]);
        add("ALR", [[0x4B,"IMM",2]]);
        add("ARR", [[0x6B,"IMM",2]]);
        add("SBX", [[0xCB,"IMM",2]]);
        add("SBC", [[0xEB,"IMM",2]]);
        add("NOP", [
            [0x1A,"IMP",2],[0x3A,"IMP",2],[0x5A,"IMP",2],[0x7A,"IMP",2],[0xDA,"IMP",2],[0xFA,"IMP",2],
            [0x80,"IMM",2],[0x82,"IMM",2],[0x89,"IMM",2],[0xC2,"IMM",2],[0xE2,"IMM",2],
            [0x04,"ZP",3],[0x44,"ZP",3],[0x64,"ZP",3],
            [0x14,"ZPX",4],[0x34,"ZPX",4],[0x54,"ZPX",4],[0x74,"ZPX",4],[0xD4,"ZPX",4],[0xF4,"ZPX",4],
            [0x0C,"ABS",4],
            [0x1C,"ABX",4,1],[0x3C,"ABX",4,1],[0x5C,"ABX",4,1],[0x7C,"ABX",4,1],[0xDC,"ABX",4,1],[0xFC,"ABX",4,1],
        ]);
        add("SHA", [[0x9F,"ABY",5],[0x93,"IZY",6]]);
        add("SHX", [[0x9E,"ABY",5]]);
        add("SHY", [[0x9C,"ABX",5]]);
        add("TAS", [[0x9B,"ABY",5]]);
        add("LAS", [[0xBB,"ABY",4,1]]);
        add("ANE", [[0x8B,"IMM",2]]);
        add("LXA", [[0xAB,"IMM",2]]);
        return true;
    })();

    static RMW = new Set(["INC","DEC","ASL","LSR","ROL","ROR","SLO","RLA","SRE","RRA","DCP","ISC"]);
    static STORE = new Set(["STA","STX","STY","SAX","SHA","SHX","SHY","TAS","PHA","PHP"]);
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

    adcBin(m) {
        const r = this.registers;
        const carryIn = this.getFlag(CPU6502.FLAG.C) ? 1 : 0;
        const sum = r.A + m + carryIn;
        const result = sum & 0xFF;

        this.setFlag(CPU6502.FLAG.C, sum > 0xFF);
        this.setFlag(CPU6502.FLAG.V, ((r.A ^ result) & (m ^ result) & 0x80) !== 0);

        r.A = result;
        this.setZN(result);
    }

    adc(m) {
        if (!this.getFlag(CPU6502.FLAG.D)) return this.adcBin(m);
        const r = this.registers, F = CPU6502.FLAG;
        const a = r.A, c = this.getFlag(F.C) ? 1 : 0;
        const bin = (a + m + c) & 0xFF;
        let al = (a & 0x0F) + (m & 0x0F) + c;
        if (al >= 0x0A) al = ((al + 0x06) & 0x0F) + 0x10;
        let sum = (a & 0xF0) + (m & 0xF0) + al;
        this.setFlag(F.N, (sum & 0x80) !== 0);
        this.setFlag(F.V, ((a ^ sum) & (m ^ sum) & 0x80) !== 0);
        this.setFlag(F.Z, bin === 0);
        if (sum >= 0xA0) sum += 0x60;
        this.setFlag(F.C, sum >= 0x100);
        r.A = sum & 0xFF;
    }

    sbc(m) {
        if (!this.getFlag(CPU6502.FLAG.D)) return this.adcBin(m ^ 0xFF);
        const r = this.registers;
        const a = r.A, c = this.getFlag(CPU6502.FLAG.C) ? 1 : 0;
        this.adcBin(m ^ 0xFF);
        let al = (a & 0x0F) - (m & 0x0F) + c - 1;
        if (al < 0) al = ((al - 0x06) & 0x0F) - 0x10;
        let res = (a & 0xF0) - (m & 0xF0) + al;
        if (res < 0) res -= 0x60;
        r.A = res & 0xFF;
    }

    compare(reg, m) {
        this.setFlag(CPU6502.FLAG.C, reg >= m);
        this.setZN((reg - m) & 0xFF);
    }

    tick() {
        const pc = this.registers.PC;
        this.curPC = pc;
        const opcode = this.readFrom(pc);
        const instr = CPU6502.OPCODE_MAP[opcode];

        if (!instr) {
            this.warn(`Invalid opcode 0x${opcode.toString(16)} at 0x${pc.toString(16).padStart(4, "0")}.`);
            this.registers.PC = (pc + 1) & 0xFFFF;
            this.cycles += 2; this.lastWrites = 0;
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
        if (addr !== null) this.writeAt(addr, m);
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
        return result;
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

        this._n = cycles; this._wn = 0;
        this._rmw = CPU6502.RMW.has(instr.type) && instr.mode !== "ACC" && instr.mode !== "IMP";
        this._w = this._rmw ? 2 : CPU6502.STORE.has(instr.type) ? 1 : 0;
        this.lastWrites = this._w;
        this._inExec = true;

        if (crossed && (instr.mode === "ABX" || instr.mode === "ABY" || instr.mode === "IZY")) {
            const dummy = ((((addr >> 8) - 1) & 0xFF) << 8) | (addr & 0xFF);
            if (dummy >= 0xD000 && dummy < 0xE000) this.dummyRead(dummy);
        }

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
            case "SBC": this.sbc(this.readFrom(addr)); break;
            case "CMP": this.compare(this.registers.A, this.readFrom(addr)); break;
            case "CPX": this.compare(this.registers.X, this.readFrom(addr)); break;
            case "CPY": this.compare(this.registers.Y, this.readFrom(addr)); break;

            case "INC": { const o = this.readFrom(addr); this.writeAt(addr, o); const v = (o + 1) & 0xFF; this.writeAt(addr, v); this.setZN(v); break; }
            case "DEC": { const o = this.readFrom(addr); this.writeAt(addr, o); const v = (o - 1) & 0xFF; this.writeAt(addr, v); this.setZN(v); break; }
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
            case "LAX": { const v = this.readFrom(addr); this.registers.A = v; this.registers.X = v; this.setZN(v); break; }
            case "SAX": this.writeAt(addr, this.registers.A & this.registers.X); break;
            case "SLO": { const v = this.shift("ASL", addr); this.registers.A |= v; this.setZN(this.registers.A); break; }
            case "RLA": { const v = this.shift("ROL", addr); this.registers.A &= v; this.setZN(this.registers.A); break; }
            case "SRE": { const v = this.shift("LSR", addr); this.registers.A ^= v; this.setZN(this.registers.A); break; }
            case "RRA": { const v = this.shift("ROR", addr); this.adc(v); break; }
            case "DCP": { const o = this.readFrom(addr); this.writeAt(addr, o); const v = (o - 1) & 0xFF; this.writeAt(addr, v); this.compare(this.registers.A, v); break; }
            case "ISC": { const o = this.readFrom(addr); this.writeAt(addr, o); const v = (o + 1) & 0xFF; this.writeAt(addr, v); this.sbc(v); break; }
            case "ANC": {
                const r = this.registers; r.A &= this.readFrom(addr);
                this.setZN(r.A); this.setFlag(CPU6502.FLAG.C, (r.A & 0x80) !== 0); break;
            }
            case "ALR": {
                const r = this.registers; r.A &= this.readFrom(addr);
                this.setFlag(CPU6502.FLAG.C, (r.A & 1) !== 0); r.A >>= 1; this.setZN(r.A); break;
            }
            case "ARR": {
                const r = this.registers, F = CPU6502.FLAG;
                const cin = this.getFlag(F.C) ? 0x80 : 0;
                const t2 = r.A & this.readFrom(addr);
                let t = (t2 >> 1) | cin;
                if (this.getFlag(F.D)) {
                    this.setZN(t);
                    this.setFlag(F.V, ((t ^ t2) & 0x40) !== 0);
                    if (((t2 & 0x0F) + (t2 & 0x01)) > 5) t = (t & 0xF0) | ((t + 6) & 0x0F);
                    if (((t2 + (t2 & 0x10)) & 0x1F0) > 0x50) { this.setFlag(F.C, true); t = (t + 0x60) & 0xFF; }
                    else this.setFlag(F.C, false);
                } else {
                    this.setZN(t);
                    this.setFlag(F.C, (t & 0x40) !== 0);
                    this.setFlag(F.V, (((t >> 6) ^ (t >> 5)) & 1) !== 0);
                }
                r.A = t & 0xFF;
                break;
            }
            case "SBX": {
                const r = this.registers, m = this.readFrom(addr), t = r.A & r.X;
                this.setFlag(CPU6502.FLAG.C, t >= m); r.X = (t - m) & 0xFF; this.setZN(r.X); break;
            }
            case "SHA": case "SHX": case "SHY": case "TAS": {
                const r = this.registers;
                const baseHi = instr.mode === "IZY" ? this.readFrom((operand + 1) & 0xFF) : (operand >> 8) & 0xFF;
                let v;
                if (instr.type === "SHA") v = r.A & r.X;
                else if (instr.type === "SHX") v = r.X;
                else if (instr.type === "SHY") v = r.Y;
                else { r.SP = r.A & r.X; v = r.SP; }
                v &= (baseHi + 1) & 0xFF;
                this.writeAt(crossed ? ((v << 8) | (addr & 0xFF)) : addr, v);
                break;
            }
            case "LAS": {
                const r = this.registers, v = this.readFrom(addr) & r.SP;
                r.A = r.X = r.SP = v; this.setZN(v); break;
            }
            case "ANE": {
                const r = this.registers;
                r.A = (r.A | 0xEE) & r.X & this.readFrom(addr); this.setZN(r.A); break;
            }
            case "LXA": {
                const r = this.registers;
                r.A = r.X = (r.A | 0xEE) & this.readFrom(addr); this.setZN(r.A); break;
            }
            case "NOP": break;
        }
        this._inExec = false;
        this.cycles += cycles;
        return cycles;
    }

    readFrom(a) {
        a &= 0xFFFF;
        if (this._inExec && this.ioHook && a >= 0xD000 && a < 0xE000)
            this.ioHook(this._rmw ? this._n - 2 : this._n, this._w);
        return this.bus.read(a) & 0xFF;
    }
    dummyRead(a) {
        if (this.ioHook) this.ioHook(this._rmw ? this._n - 3 : this._n - 1, this._w);
        this.bus.read(a & 0xFFFF);
    }
    writeAt(a, v) {
        a &= 0xFFFF;
        if (this._inExec && this.ioHook && a >= 0xD000 && a < 0xE000) {
            const c = this._rmw ? this._n - 1 + this._wn : this._n;
            this.ioHook(c, this._w);
        }
        this._wn++;
        this.bus.write(a, v & 0xFF);
    }

    warn(msg) { console.warn(msg); }
}

export { CPU6502 };