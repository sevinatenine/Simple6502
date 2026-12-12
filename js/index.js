import { CPU6502 } from "./cpu.js";
import { Bus } from "./bus.js";
import { C64Bus } from "./c64bus.js";
import { C64CIA } from "./c64cia.js";
import { Machine } from "./machine.js";
import { Drive1541 } from "./c64drive1541.js";
import { Disk } from "./c64disk.js";

const pcDisplayDec = document.getElementById("pcDec");
const xDisplayDec = document.getElementById("xDec");
const yDisplayDec = document.getElementById("yDec");
const aDisplayDec = document.getElementById("aDec");
const spDisplayDec = document.getElementById("spDec");

const pcDisplayHex = document.getElementById("pcHex");
const xDisplayHex = document.getElementById("xHex");
const yDisplayHex = document.getElementById("yHex");
const aDisplayHex = document.getElementById("aHex");
const spDisplayHex = document.getElementById("spHex");

const flagsDisplay = document.getElementById("flags");
const memory = document.getElementById("memory");

const startStopButton = document.getElementById("startStop");
const resetButton = document.getElementById("reset");
const stepButton = document.getElementById("step");

const c64Display = document.getElementById("c64Display");
const c64Ctx = c64Display.getContext("2d");

const speedInput = document.getElementById("speed");
speedInput.addEventListener("input", () => {
    machine.speed = Math.max(0.01, parseFloat(speedInput.value) || 1);
});

function dec(v, p = 3) {
    return v.toString().padStart(p, "0");
}

function hex(v, p = 2) {
    return "0x" + v.toString(16).padStart(p, "0");
}

const memoryStart = 0x0000;
const memoryEnd = 0x0100;
const displaySize = 16;

function buildMemoryTable() {
    const length = memoryEnd - memoryStart;
    const rows = Math.ceil(length / displaySize);

    for (let row = 0; row < rows; row++) {
        const r = document.createElement("tr");

        const label = document.createElement("td");
        label.textContent = (memoryStart + row * displaySize).toString(16).padStart(4, "0");
        r.appendChild(label);

        for (let col = 0; col < displaySize; col++) {
            const cell = document.createElement("td");
            const addr = memoryStart + row * displaySize + col;
            cell.textContent = addr < memoryEnd ? "00" : "";
            r.appendChild(cell);
        }

        memory.appendChild(r);
    }
}

function updateMemory(addr, value) {
    if (addr < memoryStart || addr >= memoryEnd) return;
    const offset = addr - memoryStart;
    const row = Math.floor(offset / displaySize);
    const col = offset % displaySize;
    memory.rows[row].cells[col + 1].textContent = value.toString(16).padStart(2, "0");
}

function loadMemory(buffer) {
    for (let i = 0; i < buffer.length; i++) updateMemory(i, buffer[i]);
}

buildMemoryTable();

function updateDebugging(cpu) {
    const r = cpu.registers;

    xDisplayHex.textContent = hex(r.X);
    yDisplayHex.textContent = hex(r.Y);
    aDisplayHex.textContent = hex(r.A);
    spDisplayHex.textContent = hex(r.SP);
    pcDisplayHex.textContent = hex(r.PC, 4);

    xDisplayDec.textContent = dec(r.X);
    yDisplayDec.textContent = dec(r.Y);
    aDisplayDec.textContent = dec(r.A);
    spDisplayDec.textContent = dec(r.SP);
    pcDisplayDec.textContent = dec(r.PC, 5);

    let flags = "";
    for (const [name, mask] of Object.entries(CPU6502.FLAG)) {
        flags += (r.P & mask) ? name : "-";
    }
    flagsDisplay.textContent = flags;
}

function update(cpu) {
    updateDebugging(cpu);
    stepPaste(cpu);
}

function vicRead(a) {
    const bank = (~cia2.read(0)) & 3;
    a &= 0x3FFF;
    if ((bank === 0 || bank === 2) && a >= 0x1000 && a < 0x2000) return bus.chars[a - 0x1000];
    return bus.ram[bank * 0x4000 + a];
}

const vic = {
    regs: new Uint8Array(64),
    cycles: 0,
    raster: 0,
    advance(c) {
        this.cycles += c;
        while (this.cycles >= 65) {
            this.cycles -= 65;
            this.raster = (this.raster + 1) % 263;
            if (this.raster === this.rasterCompare) this.irqFlags |= 1;
        }
    },
    read(r) {
        if (r === 0x11) return (this.regs[0x11] & 0x7F) | ((this.raster >> 8) << 7);
        if (r === 0x12) return this.raster & 0xFF;
        if (r === 0x19) return this.irqFlags | 0x70 | (this.irq ? 0x80 : 0);
        return this.regs[r];
    },
    write(r, v) {
        if (r === 0x19) { this.irqFlags &= ~(v & 0x0F); return; }
        this.regs[r] = v;
    },
    irqFlags: 0,
    get irq() { return (this.irqFlags & this.regs[0x1A] & 0x0F) !== 0; },
    get rasterCompare() { return this.regs[0x12] | ((this.regs[0x11] & 0x80) << 1); },
};

const colorRam = new Uint8Array(0x400);

const cia1 = new C64CIA();
const cia2 = new C64CIA();

const matrix = new Uint8Array(8).fill(0xFF);

const bus = new C64Bus();
bus.ioRead = c64IoRead;
bus.ioWrite = c64IoWrite;

const cpu = new CPU6502(bus);const machine = new Machine({
    cpu, clockHz: 1_022_727, onFrame: update,
    devices: [vic, cia1, cia2],
    irqDevices: [vic, cia1],
    nmiDevices: [cia2],
});

const drive8 = new Drive1541({ rom: new Uint8Array(0x4000) });
machine.devices.push(drive8);

drive8.via1.readPortB = () =>
    (iec.data ? 0 : 0x01) | (iec.clk ? 0 : 0x04) | (iec.atn ? 0 : 0x80);

drive8.via2.readPortB = () => 0x90;

document.getElementById("d64Upload8").addEventListener("change", async e => {
    const f = e.target.files[0];
    if (f) drive8.disk = new Disk(new Uint8Array(await f.arrayBuffer()));
});

cia1.readPortA = () => 0xFF;
cia1.readPortB = () => {
    const cols = cia1.pra | ~cia1.ddra;
    let rows = 0xFF;
    for (let c = 0; c < 8; c++) if (!(cols & (1 << c))) rows &= matrix[c];
    return rows;
};

const iec = {
    c64: { atn:false, clk:false, data:false },
    devices: [],
    get clk()  { return !(this.c64.clk  || this.devices.some(d => d.clk));  },
    get data() { return !(this.c64.data || this.devices.some(d => d.data)); },
    get atn()  { return !(this.c64.atn  || this.devices.some(d => d.atn));  },
};

const driveIec = { atn: false, clk: false, data: false };
iec.devices.push(driveIec);

function updateDriveOut() {
    const v1 = drive8.via1;
    const out = v1.orb & v1.ddrb;
    const atnAsserted = !iec.atn;
    const atnAck = !!(out & 0x10);
    driveIec.clk  = !!(out & 0x08);
    driveIec.data = !!(out & 0x02) || (atnAck !== atnAsserted);
}

drive8.via1.onPortB = updateDriveOut;

iec.onChange = () => {
    drive8.via1.setCA1(!iec.atn);
    updateDriveOut();
};

cia2.onPortAChange = (out) => {
    const old = { atn: iec.atn, clk: iec.clk, data: iec.data };
    iec.c64.atn  = !!(out & 0x08);
    iec.c64.clk  = !!(out & 0x10);
    iec.c64.data = !!(out & 0x20);
    if (old.atn !== iec.atn || old.clk !== iec.clk || old.data !== iec.data)
        iec.onChange?.(iec);
};

cia2.readPortA = () =>
    0x3F | (iec.clk ? 0x40 : 0) | (iec.data ? 0x80 : 0);

const keyMap = {
    Backspace:[0,0], Enter:[0,1], ArrowRight:[0,2], ArrowLeft:[0,2,true],
    F7:[0,3], F8:[0,3,true], F1:[0,4], F2:[0,4,true], F3:[0,5], F4:[0,5,true],
    F5:[0,6], F6:[0,6,true], ArrowDown:[0,7], ArrowUp:[0,7,true],
    "3":[1,0], w:[1,1], a:[1,2], "4":[1,3], z:[1,4], s:[1,5], e:[1,6],
    "5":[2,0], r:[2,1], d:[2,2], "6":[2,3], c:[2,4], f:[2,5], t:[2,6], x:[2,7],
    "7":[3,0], y:[3,1], g:[3,2], "8":[3,3], b:[3,4], h:[3,5], u:[3,6], v:[3,7],
    "9":[4,0], i:[4,1], j:[4,2], "0":[4,3], m:[4,4], k:[4,5], o:[4,6], n:[4,7],
    p:[5,1], l:[5,2], q:[7,6],
    "1":[7,0], "2":[7,3], " ":[7,4], Escape:[7,7], Home:[6,3],

    "+":[5,0,false], "-":[5,3,false], ".":[5,4,false], ":":[5,5,false], "@":[5,6,false], ",":[5,7,false],
    "*":[6,1,false], ";":[6,2,false], "=":[6,5,false], "/":[6,7,false], "^":[6,6,false], "_":[7,1,false],
    "!":[7,0,true], '"':[7,3,true], "#":[1,0,true], "$":[1,3,true], "%":[2,0,true],
    "&":[2,3,true], "'":[3,0,true], "(":[3,3,true], ")":[4,0,true],
    "<":[5,7,true], ">":[5,4,true], "?":[6,7,true], "[":[5,5,true], "]":[6,2,true],
};

const codeMap = { Tab:[7,2], ControlLeft:[7,5] };

const held = new Map();
const shiftCodes = new Set();

function rebuildMatrix() {
    matrix.fill(0xFF);
    let shift = shiftCodes.size > 0;
    for (const k of held.values()) {
        matrix[k[0]] &= ~(1 << k[1]);
        if (k[2] !== undefined) shift = k[2];
    }
    if (shift) matrix[1] &= ~(1 << 7);
}

function releaseAllKeys() {
    held.clear(); shiftCodes.clear(); rebuildMatrix();
}

function lookup(e) {
    return codeMap[e.code] ?? keyMap[e.key.length === 1 ? e.key.toLowerCase() : e.key];
}

const PASTE_CYCLES = 40000;
let pasteQueue = [];
let pasteDown = false;
let pasteNext = 0;

function pasteKeyFor(ch) {
    if (ch === "\n") return keyMap.Enter;
    return keyMap[ch.toLowerCase()];
}

function startPaste(text) {
    pasteQueue = [...text.replace(/\r\n?/g, "\n")].map(pasteKeyFor).filter(Boolean);
    pasteDown = false;
    pasteNext = 0;
}

function cancelPaste() {
    pasteQueue.length = 0;
    pasteDown = false;
    held.delete("paste");
    rebuildMatrix();
}

function stepPaste(cpu) {
    if (!pasteQueue.length || cpu.cycles < pasteNext) return;
    if (!pasteDown) {
        held.set("paste", pasteQueue[0]);
        pasteDown = true;
    } else {
        held.delete("paste");
        pasteQueue.shift();
        pasteDown = false;
    }
    rebuildMatrix();
    pasteNext = cpu.cycles + PASTE_CYCLES;
}

window.addEventListener("paste", e => {
    if (e.target instanceof HTMLInputElement) return;
    e.preventDefault();
    startPaste(e.clipboardData.getData("text"));
});

window.addEventListener("keydown", e => {
    if (e.target instanceof HTMLInputElement) return;
    if ((e.ctrlKey || e.metaKey) && e.code === "KeyV") { releaseAllKeys(); return; }
    if (e.code === "Escape") cancelPaste();
    if (e.code.startsWith("Shift")) { shiftCodes.add(e.code); rebuildMatrix(); return; }
    const k = lookup(e); if (!k) return;
    held.set(e.code, k); rebuildMatrix(); e.preventDefault();
});

window.addEventListener("keyup", e => {
    if (e.code.startsWith("Shift")) { shiftCodes.delete(e.code); rebuildMatrix(); return; }
    if (held.delete(e.code)) { rebuildMatrix(); e.preventDefault(); }
});
window.addEventListener("blur", releaseAllKeys);

function c64IoRead(addr) {
    if (addr < 0xD400) return vic.read(addr & 0x3F);
    if (addr < 0xD800) return 0;
    if (addr < 0xDC00) return colorRam[addr - 0xD800] | 0xF0;
    if (addr < 0xDD00) return cia1.read(addr & 0xF);
    if (addr < 0xDE00) return cia2.read(addr & 0xF);
    return 0;
}

function c64IoWrite(addr, value) {
    if (addr < 0xD400) vic.write(addr & 0x3F, value);
    else if (addr >= 0xD800 && addr < 0xDC00) colorRam[addr - 0xD800] = value & 0x0F;
    else if (addr >= 0xDC00 && addr < 0xDD00) cia1.write(addr & 0xF, value);
    else if (addr >= 0xDD00 && addr < 0xDE00) cia2.write(addr & 0xF, value);
}

const shadow = new Int16Array(0x10000).fill(-1);
const dirty = new Uint8Array(0x10000);
let anyDirty = false;
let allDirty = true;

function flushMemory() {
    if (!anyDirty && !allDirty) return;
    for (let a = memoryStart; a < memoryEnd; a++) {
        if (!allDirty && !dirty[a]) continue;
        dirty[a] = 0;
        const v = bus.peek(a);
        if (shadow[a] === v) continue;
        shadow[a] = v;
        const offset = a - memoryStart;
        const row = offset >> 4, col = offset & 15;
        memory.rows[row].cells[col + 1].textContent = v.toString(16).padStart(2, "0");
    }
    anyDirty = allDirty = false;
}

bus.onWrite = (addr) => { dirty[addr] = 1; anyDirty = true; };
bus.onBankChange = () => { allDirty = true; };

setInterval(flushMemory, 250);

const history = [];
const origTick = cpu.tick.bind(cpu);
cpu.tick = () => {
    history.push(cpu.registers.PC);
    if (history.length > 64) history.shift();
    return origTick();
};
cpu.warn = (msg) => {
    console.warn(msg);
    machine.stop();
    startStopButton.textContent = "Start";
    console.log("last PCs:", history.map(p => p.toString(16)).join(" "));
};

async function loadBinary(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to load ${url}: ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
}

function romChecksum(bytes) {
    let a = 0, c = 0;
    for (const b of bytes) { const s = a + b + c; a = s & 255; c = s >> 8; }
    return (a + c) & 255;
}

async function resetFully() {
    machine.stop();
    startStopButton.textContent = "Start";

    bus.ram.fill(0);
    colorRam.fill(0);
    vic.regs.fill(0);
    vic.raster = 0;
    vic.cycles = 0;
    vic.irqFlags = 0;
    cia1.reset();
    cia2.reset();
    releaseAllKeys();
    cancelPaste();
    machine.budget = 0;
    machine.nmiLine = false

    try {
        bus.basic.set(await loadBinary("roms/basic.bin"));
        bus.kernal.set(await loadBinary("roms/kernal.bin"));
        bus.chars.set(await loadBinary("roms/chars.bin"));
        const rom1541 = await loadBinary("roms/1541.bin");
        console.log("1541 ROM:", rom1541.length,
            romChecksum(rom1541.subarray(0, 0x2000)) === 0xC0 ? "low ok" : "LOW BAD",
            romChecksum(rom1541.subarray(0x2000)) === 0xE0 ? "high ok" : "HIGH BAD");
        drive8.reset(rom1541);

    } catch (err) {
        console.error(err);
    }

    console.log("kernal bytes:", bus.kernal.length,
    "nonzero:", bus.kernal.some(b => b !== 0),
    "vector:", hex(bus.peek(0xFFFD), 2), hex(bus.peek(0xFFFC), 2));
    cpu.reset();
    allDirty = true;
    update(cpu);
}

function toggleStartStop() {
    if (machine.running) {
        machine.stop();
        startStopButton.textContent = "Start";
    } else {
        machine.start();
        startStopButton.textContent = "Stop";
    }
}

startStopButton.addEventListener("click", toggleStartStop);
resetButton.addEventListener("click", resetFully);
stepButton.addEventListener("click", () => {
    if (!machine.running) machine.step();
});

resetFully();

const palette = [
    0x000000, 0xFFFFFF, 0x68372B, 0x70A4B2, 0x6F3D86, 0x588D43, 0x352879, 0xB8C76F,
    0x6F4F25, 0x433900, 0x9A6759, 0x444444, 0x6C6C6C, 0x9AD284, 0x6C5EB5, 0x959595,
].map(h => [(h >> 16) & 255, (h >> 8) & 255, h & 255]);

const W = 384, H = 240;
const OFFSET_X = (W - 320) / 2;
const OFFSET_Y = (H - 200) / 2;

const img = c64Ctx.createImageData(384, 240);

function renderC64Screen() {
    const border = palette[vic.regs[0x20] & 15];
    const bg = palette[vic.regs[0x21] & 15];
    const screenBase = ((vic.regs[0x18] >> 4) & 15) * 0x400;
    const charBase   = ((vic.regs[0x18] >> 1) & 7) * 0x800;
    const d = img.data;

    for (let i = 0; i < d.length; i += 4) {
        d[i] = border[0]; d[i + 1] = border[1]; d[i + 2] = border[2]; d[i + 3] = 255;
    }

    for (let row = 0; row < 25; row++) {
        for (let col = 0; col < 40; col++) {
            const code = vicRead(screenBase + row*40 + col);
            const fg = palette[colorRam[row * 40 + col] & 15];
            for (let y = 0; y < 8; y++) {
                const bits = vicRead(charBase + code*8 + y);
                for (let x = 0; x < 8; x++) {
                    const c = (bits & (0x80 >> x)) ? fg : bg;
                    const px = OFFSET_X + col * 8 + x;
                    const py = OFFSET_Y + row * 8 + y;
                    const i = (py * W + px) * 4;
                    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
                }
            }
        }
    }
    c64Ctx.putImageData(img, 0, 0);
}

setInterval(renderC64Screen, 1000 / 60);

const hist = new Map();
setInterval(() => {
    console.log(drive8.cpu.registers.PC);
}, 5);