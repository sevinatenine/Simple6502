import { CPU6502 } from "./cpu.js";
import { C64Bus } from "./c64bus.js";
import { C64CIA } from "./c64cia.js";
import { Machine } from "./machine.js";
import { buildStallTables, cpuStalled } from "./vicstall.js";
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

const vicBank = () => (~cia2.pra & cia2.ddra) & 3;

function vicReadBank(bank, a) {
    a &= 0x3FFF;
    if ((bank === 0 || bank === 2) && a >= 0x1000 && a < 0x2000) return bus.chars[a - 0x1000];
    return bus.ram[bank * 0x4000 + a];
}

function vicRead(a) { return vicReadBank(vicBank(), a); }

const VIC_UNUSED = new Uint8Array(64);
VIC_UNUSED[0x16] = 0xC0; VIC_UNUSED[0x18] = 0x01; VIC_UNUSED[0x1A] = 0xF0;
for (let i = 0x20; i <= 0x2E; i++) VIC_UNUSED[i] = 0xF0;
for (let i = 0x2F; i < 0x40; i++) VIC_UNUSED[i] = 0xFF;

let vicTrace = null, vicTraceFrames = 0;
let diagRec = null;                            // active window.diag() recording       // diagnostic: window.vicTrace(frames)
const vic = {
    regs: new Uint8Array(64),
    draw: new Uint8Array(64),   // register values as the renderer sees them (written on the exact cycle of the CPU write)
    pending: [],                // unused now; kept so older debug code that clears it still works
    cycleExact: true,           // Machine runs this device one cycle at a time and lets it stall the CPU
    stallCount: 0, stallTables: null,
    cycles: 0,
    raster: 0,
    cyclesPerLine: 65,      // set by applyStandard()
    lines: 263,
    advance(c) {
        for (let i = 0; i < c; i++) {
            vicCycle(this.raster, ++this.cycles);       // cycle number within the line, 1-based
            if (this.cycles >= this.cyclesPerLine) {
                if (diagRec) diagLine(this.raster);
                this.cycles = 0;
                this.raster = (this.raster + 1) % this.lines;
                if (this.raster === 0 && vicTrace) vicTraceTick();
                if (this.raster === 0 && diagRec) diagFrameEnd();
                if (this.raster === this.rasterCompare) this.irqFlags |= 1;
            }
        }
    },
    // Does the VIC own the bus for the next cycle? isWrite: the CPU cycle about to run is a write.
    cpuStalled(isWrite) {
        if (!this.stallTables || this.stallTables.cpl !== this.cyclesPerLine) this.stallTables = buildStallTables(this.cyclesPerLine);
        const k = this.cycles + 1;
        const bad = k >= 12 && k <= 54 && (vicLine.baBad || badCond(this.raster));
        const st = cpuStalled(this.stallTables, k, isWrite, bad, vicSprites);
        if (st) this.stallCount++;
        return st;
    },
    read(r) {
        if (r === 0x11) return (this.regs[0x11] & 0x7F) | ((this.raster >> 8) << 7);
        if (r === 0x12) return this.raster & 0xFF;
        if (r === 0x19) return this.irqFlags | 0x70 | (this.irq ? 0x80 : 0);
        if (r === 0x1E) { const v = this.ssColl; this.ssColl = 0; return v; }
        if (r === 0x1F) { const v = this.sbColl; this.sbColl = 0; return v; }
        return this.regs[r] | VIC_UNUSED[r];
    },
    write(r, v) {
        if (vicTrace && vicTrace.length < 600) vicTrace.push([this.raster, this.cycles, r, v]);
        if (diagRec && diagRec.w.length < 20000) diagRec.w.push([this.raster, this.cycles, r, v, cpu.curPC]);
        if (r === 0x19) { this.irqFlags &= ~(v & 0x0F); return; }
        if (r >= 0x2F || r === 0x13 || r === 0x14 || r === 0x1E || r === 0x1F) return;
        this.regs[r] = v;
        this.draw[r] = v;
    },
    irqFlags: 0,
    ssColl: 0, sbColl: 0,    // $D01E / $D01F latches
    get irq() { return (this.irqFlags & this.regs[0x1A] & 0x0F) !== 0; },
    get rasterCompare() { return this.regs[0x12] | ((this.regs[0x11] & 0x80) << 1); },
};

const colorRam = new Uint8Array(0x400);

// VIC-II display state machine (VC / VCBASE / RC, video matrix line buffer, border flip-flop)
const vicLine = {
    vcBase: 0, vc: 0, rc: 0,
    display: false,          // display state (true) vs idle state
    denLatch: false,         // DEN as seen on raster line $30
    vBorder: true,           // vertical border flip-flop
    mainBorder: true,        // main (horizontal) border flip-flop
    bad: false, baBad: false, visible: false, row: 0, anySpr: false,
    codes: new Uint8Array(40), colors: new Uint8Array(40),
};
const vicSprites = Array.from({ length: 8 }, () => ({ dma: false, display: false, mcBase: 0, expFF: true, data: 0 }));
const resetSprites = () => { for (const sp of vicSprites) Object.assign(sp, { dma: false, display: false, mcBase: 0, expFF: true, data: 0 }); };
// badline condition for raster line r with the current $D011 (DEN must have been seen on line $30)
const badCond = r => vicLine.denLatch && r >= 0x30 && r <= 0xF7 && (r & 7) === (vic.draw[0x11] & 7);
let frameDone = false, haveFrame = false;
function resetVicLine() {
    resetSprites();
    vic.ssColl = vic.sbColl = 0;
    vic.draw.fill(0); vic.pending.length = 0;
    Object.assign(vicLine, { vcBase: 0, vc: 0, rc: 0, display: false, denLatch: false, vBorder: true, mainBorder: true, bad: false, baBad: false, visible: false, row: 0, anySpr: false });
    vicLine.codes.fill(0); vicLine.colors.fill(0);
    frameDone = false; haveFrame = false;
}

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

const restoreKey = {
    left: 0,
    get irq() { return this.left > 0; },
    press() { this.left = 20000; },
    advance(c) { if (this.left > 0) this.left -= c; },
};
machine.devices.push(restoreKey);
machine.nmiDevices.push(restoreKey);

// ---- video standard: NTSC / PAL --------------------------------------------------------
// Picks the CPU clock, VIC raster geometry, CIA TOD rate and 1541 clock ratio together.
// Choose with the Video dropdown, ?std=pal in the URL, or setStandard("PAL") in the console.
const VIDEO_STANDARDS = {
    NTSC: { clockHz: 1_022_727, cyclesPerLine: 65, lines: 263 },
    PAL:  { clockHz:   985_248, cyclesPerLine: 63, lines: 312 },
};
const standardSelect = document.getElementById("standard");
let videoStandard = "NTSC";

function applyStandard(name) {
    const s = VIDEO_STANDARDS[name];
    if (!s) return console.warn("unknown video standard:", name);
    videoStandard = name;
    machine.clockHz = s.clockHz;
    vic.cyclesPerLine = s.cyclesPerLine;
    vic.lines = s.lines;
    for (const cia of [cia1, cia2]) cia.cyclesPerTenth = Math.round(s.clockHz / 10);
    drive8.ratio = 1_000_000 / s.clockHz;                 // 1541 runs at 1 MHz regardless
    standardSelect.value = name;
    try { localStorage.setItem("c64Standard", name); } catch {}
}

// Switching resets the machine: the KERNAL detects PAL/NTSC from the raster counter at boot.
window.setStandard = async name => { applyStandard(name); await resetFully(); };
standardSelect.addEventListener("change", () => window.setStandard(standardSelect.value));

{
    let want = null;
    try { want = new URLSearchParams(location.search).get("std") ?? localStorage.getItem("c64Standard"); } catch {}
    applyStandard(VIDEO_STANDARDS[want?.toUpperCase()] ? want.toUpperCase() : "NTSC");
}

drive8.via1.readPortB = () =>
    (iec.data ? 0 : 0x01) | (iec.clk ? 0 : 0x04) | (iec.atn ? 0 : 0x80);

document.getElementById("d64Upload8").addEventListener("change", async e => {
    const f = e.target.files[0];
    if (!f) return;
    const bytes = new Uint8Array(await f.arrayBuffer());
    window.lastD64 = bytes;
    drive8.insertDisk(new Disk(bytes));

    const fe = d64ReadFile(window.lastD64, window.dumpFileIdx ?? 47);
    if (fe) {
        console.log("load $" + fe.start.toString(16), fe.data.length + " bytes");
        for (let i = 0; i < fe.data.length; i += 16)
            console.log(((fe.start + i) & 0xFFFF).toString(16).padStart(4, "0") + ": " +
                Array.from(fe.data.slice(i, i + 16), b => b.toString(16).padStart(2, "0")).join(" "));
    }
});

const JOY_KEYS = {
    Numpad8: 0x01, Numpad2: 0x02, Numpad4: 0x04, Numpad6: 0x08,
    Numpad7: 0x05, Numpad9: 0x09, Numpad1: 0x06, Numpad3: 0x0A,
    Numpad0: 0x10, ControlRight: 0x10,
};
const joyHeld = new Map();
function joy2Value() {
    let m = 0;
    for (const bits of joyHeld.values()) m |= bits;
    return 0xE0 | (~m & 0x1F);
}

cia1.readPortA = () => {
    const rowsSel = (cia1.prb | ~cia1.ddrb) & 0xFF;
    let cols = 0xFF;
    for (let c = 0; c < 8; c++) if ((matrix[c] | rowsSel) !== 0xFF) cols &= ~(1 << c);
    return cols & joy2Value();
};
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
    held.clear(); shiftCodes.clear(); joyHeld.clear(); rebuildMatrix();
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

function isBrowserShortcut(e) {
    if (!(e.ctrlKey || e.metaKey)) return false;
    if (/^(Control|Meta)/.test(e.code)) return false;
    return e.shiftKey || e.code === "KeyR" || e.code === "KeyL" || e.code === "F5";
}

window.addEventListener("keydown", e => {
    if (e.target instanceof HTMLInputElement) return;
    if ((e.ctrlKey || e.metaKey) && e.code === "KeyV") { releaseAllKeys(); return; }
    if (isBrowserShortcut(e)) return;
    if (e.code === "Escape") cancelPaste();
    if (e.code === "PageUp") { restoreKey.press(); e.preventDefault(); return; }
    const jm = JOY_KEYS[e.code];
    if (jm) { joyHeld.set(e.code, jm); e.preventDefault(); return; }
    if (e.code.startsWith("Shift")) { shiftCodes.add(e.code); rebuildMatrix(); return; }
    const k = lookup(e); if (!k) return;
    held.set(e.code, k); rebuildMatrix(); e.preventDefault();
});

window.addEventListener("keyup", e => {
    if (e.code.startsWith("Shift")) { shiftCodes.delete(e.code); rebuildMatrix(); return; }
    if (joyHeld.delete(e.code)) { e.preventDefault(); return; }
    if (held.delete(e.code)) { rebuildMatrix(); e.preventDefault(); }
});
window.addEventListener("blur", releaseAllKeys);

function c64IoRead(addr) {
    if (addr < 0xD400) return vic.read(addr & 0x3F);
    if (addr < 0xD800) {
        const r = addr & 0x1F;
        if (r === 0x1B) return (Math.random() * 256) | 0;  // OSC3 / random
        if (r === 0x1C) return (Math.random() * 256) | 0;  // ENV3
        return 0;
    }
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
const h4 = n => n.toString(16).padStart(4, "0");
window.stopOnBasicError = false;
window.debugMilestones = false;




const d64Spt = t => t < 18 ? 21 : t < 25 ? 19 : t < 31 ? 18 : 17;
function d64Off(t, s) {
    let n = 0;
    for (let i = 1; i < t; i++) n += d64Spt(i);
    return (n + s) * 256;
}

function d64ReadFile(d64, idx = 0) {
    let t = 18, s = 1, seen = 0;
    while (t) {
        const dir = d64Off(t, s);
        for (let e = 0; e < 8; e++) {
            const o = dir + e * 32;
            if ((d64[o + 2] & 0x0F) === 0) continue;
            if (seen++ !== idx) continue;
            const name = String.fromCharCode(...d64.subarray(o + 5, o + 21)).replace(/\xA0+$/, "");
            const out = [];
            let ft = d64[o + 3], fs = d64[o + 4];
            const guard = new Set();
            while (ft && !guard.has(ft * 64 + fs)) {
                guard.add(ft * 64 + fs);
                const so = d64Off(ft, fs);
                const nt = d64[so], ns = d64[so + 1];
                const end = nt ? 256 : ns + 1;
                for (let i = 2; i < end; i++) out.push(d64[so + i]);
                ft = nt; fs = ns;
            }
            return { name, start: out[0] | (out[1] << 8), data: Uint8Array.from(out.slice(2)) };
        }
        t = d64[dir]; s = d64[dir + 1];
    }
    return null;
}

window.checkLoad = (idx = 0) => {
    const f = d64ReadFile(window.lastD64, idx);
    if (!f) return console.warn("file not found");
    const end = (bus.ram[0xAF] << 8) | bus.ram[0xAE];
    console.log(`"${f.name}" start=$${h4(f.start)} len=${f.data.length} -> expected end=$${h4(f.start + f.data.length)}, KERNAL end ptr=$${h4(end)}, STATUS($90)=$${bus.ram[0x90].toString(16)}`);
    let bad = 0;
    for (let i = 0; i < f.data.length && bad < 16; i++) {
        const got = bus.ram[(f.start + i) & 0xFFFF];
        if (got !== f.data[i]) { bad++; console.log(`  mismatch $${h4(f.start + i)}: disk=${f.data[i].toString(16)} ram=${got.toString(16)}`); }
    }
    console.log(bad ? `${bad}+ mismatches -> IEC/drive transfer problem` : "RAM matches file -> transfer is fine, look at CPU/execution");
};





window.watch = null;
const prevOnWrite = bus.onWrite;
bus.onWrite = (a, v) => {
    prevOnWrite?.(a, v);
    const w = window.watch;
    if (!w || a < w.lo || a > w.hi) return;
    const pc = history[history.length - 1];
    if (pc >= 0xE000) return;
    console.log(`WRITE $${h4(a)}=${v.toString(16).padStart(2, "0")} by instr at $${h4(pc)}`);
};






cpu.tick = () => {
    const pc = cpu.registers.PC;
    history.push(pc);
    if (window.debugMilestones) {
        window._m ??= {};
        if (pc === 0x080D && !_m.sys)   { _m.sys = 1;   console.log("MILESTONE SYS entry $080D, cycle", cpu.cycles); }
        if (pc === 0x0003 && !_m.zp)    { _m.zp = 1;    console.log("MILESTONE decruncher running, cycle", cpu.cycles); }
        if (pc === 0x2000 && !_m.entry) {
            _m.entry = 1;
            console.log("MILESTONE decrunch done, demo entry $2000, cycle", cpu.cycles);
            machine.stop(); startStopButton.textContent = "Start";
        }
    }
    if (history.length > 64) history.shift();

    if (pc === 0xA437 && window.stopOnBasicError) {
        const sp = cpu.registers.SP;
        const stack = Array.from(bus.ram.slice(0x100 + sp + 1, 0x100 + sp + 17), v => v.toString(16).padStart(2, "0"));
        console.warn(`BASIC ERROR #${cpu.registers.X}  CURLIN=${(bus.ram[0x3A] << 8) | bus.ram[0x39]}  TXTPTR=$${h4((bus.ram[0x7B] << 8) | bus.ram[0x7A])}  P=${cpu.registers.P.toString(16)}`);
        console.log("stack (top first):", stack.join(" "));
        console.log("last PCs:", history.map(h4).join(" "));
        window.report?.();
        machine.stop();
        startStopButton.textContent = "Start";
    }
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
    bus.ddr = 0x2F; bus.port = 0x37;
    colorRam.fill(0);
    vic.regs.fill(0);
    vic.raster = 0;
    vic.cycles = 0;
    vic.irqFlags = 0;
    resetVicLine();
    cia1.reset();
    cia2.reset();
    releaseAllKeys();
    cancelPaste();
    machine.budget = 0;
    machine.nmiLine = false;
    restoreKey.left = 0;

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

// ---- VIC-II per-scanline renderer ------------------------------------------------------
// vicCycle(r, k) is called from vic.advance() once per CPU cycle and does what the VIC does in that
// cycle: c-/g-accesses, 8 pixels of border + graphics + sprites, sprite DMA. CPU writes to $D0xx only
// reach the renderer after the writing instruction's cycles (vic.draw), so mid-line register changes
// (raster bars, split screens, XSCROLL / mode switches, FLD via YSCROLL) land on the right pixel.
// Modes: standard/multicolor text, standard/multicolor bitmap, ECM text. Invalid ECM+BMM/MCM combos draw
// black like the real chip.
const fb32 = new Uint32Array(img.data.buffer);
const pal32 = Uint32Array.from(palette, ([r, g, b]) => (255 << 24) | (b << 16) | (g << 8) | r);
const FB_TOP = 51 - OFFSET_Y;            // raster line shown on framebuffer row 0
const gfxIdx = new Uint8Array(W + 16);    // graphics pixels in framebuffer x coordinates; 255 = nothing fetched here (background)
const gfxFg  = new Uint8Array(W + 16);    // 1 = foreground pixel (sprite priority / collisions)
const bgc = new Uint8Array(4);

function latchSS(m) { if (!vic.ssColl) vic.irqFlags |= 4; vic.ssColl |= m; }
function latchSB(m) { if (!vic.sbColl) vic.irqFlags |= 2; vic.sbColl |= m; }

// g-access for text column c (cycle 16 + c): fetch the pixel byte and write 8 pixels at the position
// the current XSCROLL puts them (so an XSCROLL change mid-line duplicates / drops pixels like the real chip).
function gAccess(s, R, c, bank) {
    const d011 = R[0x11], d016 = R[0x16], d018 = R[0x18];
    const ecm = (d011 >> 6) & 1, bmm = (d011 >> 5) & 1, mcm = (d016 >> 4) & 1;
    const mode = (ecm << 2) | (bmm << 1) | mcm;
    const o = OFFSET_X + c * 8 + (d016 & 7);
    bgc[0] = R[0x21] & 15; bgc[1] = R[0x22] & 15; bgc[2] = R[0x23] & 15; bgc[3] = R[0x24] & 15;

    if (!s.display || mode > 4) {                       // idle state (c-data = 0) / invalid mode (black)
        const col = !s.display ? (mode === 2 ? 0 : bgc[0]) : 0;
        for (let x = 0; x < 8; x++) { gfxIdx[o + x] = col; gfxFg[o + x] = 0; }
        return;
    }
    const code = s.codes[c], c4 = s.colors[c], rc = s.rc;
    let bits;
    if (bmm) bits = vicReadBank(bank, ((d018 & 8) ? 0x2000 : 0) + ((((s.vc + c) & 0x3FF) << 3) | rc));
    else bits = vicReadBank(bank, ((d018 >> 1) & 7) * 0x800 + ((ecm ? code & 0x3F : code) << 3) + rc);

    if (mode === 0 || mode === 4 || (mode === 1 && !(c4 & 8))) {          // hires text
        const fg = c4 & (mode === 1 ? 7 : 15), bg = mode === 4 ? bgc[code >> 6] : bgc[0];
        for (let x = 0; x < 8; x++) {
            const on = (bits & (0x80 >> x)) ? 1 : 0;
            gfxIdx[o + x] = on ? fg : bg; gfxFg[o + x] = on;
        }
    } else if (mode === 2) {                                               // hires bitmap
        const fg = code >> 4, bg = code & 15;
        for (let x = 0; x < 8; x++) {
            const on = (bits & (0x80 >> x)) ? 1 : 0;
            gfxIdx[o + x] = on ? fg : bg; gfxFg[o + x] = on;
        }
    } else {                                                               // multicolor (text char with bit 3 set, or bitmap)
        const c3 = mode === 1 ? c4 & 7 : c4;
        for (let k = 0; k < 4; k++) {
            const p = (bits >> (6 - 2 * k)) & 3;
            const c2 = mode === 1
                ? (p === 3 ? c3 : bgc[p])
                : (p === 0 ? bgc[0] : p === 1 ? code >> 4 : p === 2 ? code & 15 : c3);
            gfxIdx[o + 2 * k] = gfxIdx[o + 2 * k + 1] = c2;
            gfxFg[o + 2 * k] = gfxFg[o + 2 * k + 1] = p >= 2 ? 1 : 0;
        }
    }
}

// Output the 8 pixels of cycle k: main border flip-flop, graphics, sprites. Uses the registers as of this cycle.
function composite(s, R, k) {
    const x0 = OFFSET_X + (k - 16) * 8, row = s.row;
    const csel = (R[0x16] & 8) !== 0;
    const rightX = csel ? 344 : 335, leftX = csel ? 24 : 31;
    const border = R[0x20] & 15, bg0 = R[0x21] & 15, lineW = vic.cyclesPerLine * 8;
    for (let j = 0; j < 8; j++) {
        const x = x0 + j, X = x - 8;                    // X = VIC raster x coordinate
        if (X === rightX) s.mainBorder = true;
        if (X === leftX && !s.vBorder) s.mainBorder = false;
        let col, fg = 0;
        if (s.mainBorder) col = border;
        else { const g = gfxIdx[x]; if (g === 255) col = bg0; else { col = g; fg = gfxFg[x]; } }

        if (s.anySpr) {                                 // lowest sprite number wins; priority bit hides it behind foreground
            let m = 0, own = 0, sc = 0;
            for (let n = 0; n < 8; n++) {
                const sp = vicSprites[n];
                if (!sp.display) continue;
                const xx = R[2 * n] | (((R[0x10] >> n) & 1) << 8);
                const ex = (R[0x1D] >> n) & 1 ? 2 : 1;
                let dx = (X - xx) % lineW; if (dx < 0) dx += lineW;
                if (dx >= 24 * ex) continue;
                const p = (dx / ex) | 0;
                let c2;
                if ((R[0x1C] >> n) & 1) {               // multicolor: pairs of pixels
                    const q = (sp.data >> (22 - (p & ~1))) & 3;
                    if (!q) continue;
                    c2 = q === 1 ? R[0x25] & 15 : q === 2 ? R[0x27 + n] & 15 : R[0x26] & 15;
                } else {
                    if (!((sp.data >> (23 - p)) & 1)) continue;
                    c2 = R[0x27 + n] & 15;
                }
                if (!m) { own = n; sc = c2; }
                m |= 1 << n;
            }
            if (m) {
                if (m & (m - 1)) latchSS(m);
                if (fg) latchSB(m);
                if (!(fg && ((R[0x1B] >> own) & 1))) col = sc;
            }
        }
        fb32[row + x] = pal32[col];
    }
}

// One VIC-II cycle (k = 1..cyclesPerLine) of raster line r, following Bauer's timing:
//   1 line setup | 14 badline check, VC<-VCBASE | 15-54 c-accesses (badlines) | 16-55 g-accesses |
//   12-59 pixels visible | 16 sprite MCBASE | 58 VC/RC | 60 sprite DMA/display + data fetch
function vicCycle(r, k) {
    const s = vicLine, R = vic.draw;
    if (r === 0x30) {                                   // DEN is sampled anywhere on line $30
        if (k === 1) s.denLatch = false;
        if (R[0x11] & 0x10) s.denLatch = true;
    }
    if (k === 1) {
        s.baBad = false;
        if (r === 0) { s.vcBase = 0; s.display = false; }
        const d011 = R[0x11], rsel = (d011 & 8) !== 0;
        if (r === (rsel ? 251 : 247)) s.vBorder = true;
        if (r === (rsel ? 51 : 55) && (d011 & 0x10)) s.vBorder = false;
        if (s.vBorder) s.mainBorder = true;
        const y = (r - FB_TOP + vic.lines) % vic.lines;
        s.visible = y < H; s.row = y * W;
        if (s.visible) { gfxIdx.fill(255); gfxFg.fill(0); s.anySpr = vicSprites.some(sp => sp.display); }
        return;
    }
    const condNow = s.denLatch && r >= 0x30 && r <= 0xF7 && (r & 7) === (R[0x11] & 7);
    if (k >= 12 && k <= 54 && condNow) s.baBad = true;
    if (k === 14) {
        s.bad = condNow;
        s.vc = s.vcBase;
        if (s.bad) { s.rc = 0; s.display = true; }
    } else if (k > 14 && k <= 54 && !s.bad && condNow) {
        // late badline (FLI): the matrix fetch starts mid-line. Columns already passed never got fetched,
        // the VIC saw the idle bus instead ($FF) -- the "FLI bug" strip at the left of FLI pictures.
        s.bad = true; s.rc = 0; s.display = true;
        for (let c = 0; c < k - 15 && c < 40; c++) { s.codes[c] = 0xFF; s.colors[c] = 0x0F; }
    }
    if (k === 55) {                                     // sprite DMA start (expansion flip-flop + Y compare), before the data cycles
        for (let n = 0; n < 8; n++) {
            const sp = vicSprites[n], bit = 1 << n;
            const mye = (R[0x17] & bit) !== 0, ym = R[1 + 2 * n] === (r & 0xFF);
            sp.expFF = mye ? !sp.expFF : true;
            if ((R[0x15] & bit) && ym && !sp.dma) { sp.dma = true; sp.mcBase = 0; if (mye) sp.expFF = false; }
        }
    }
    if (k === 16) for (const sp of vicSprites) if (sp.dma && sp.expFF) { sp.mcBase += 3; if (sp.mcBase >= 63) sp.dma = false; }

    if (k >= 15 && k <= 54 && s.bad) {                  // c-access: video matrix + color RAM, with this cycle's $D018
        const c = k - 15, idx = (s.vc + c) & 0x3FF;
        s.codes[c] = vicReadBank(vicBank(), (R[0x18] >> 4) * 0x400 + idx);
        s.colors[c] = colorRam[idx] & 15;
    }
    if (s.visible) {
        if (k >= 16 && k <= 55) gAccess(s, R, k - 16, vicBank());
        if (k >= 12 && k <= 59) composite(s, R, k);
    }
    if (k === 58) {                                     // advance VC / RC
        if (s.display) s.vc = (s.vc + 40) & 0x3FF;
        if (s.rc === 7) { s.vcBase = s.vc; if (!s.bad) s.display = false; }
        if (s.display) s.rc = (s.rc + 1) & 7;
    } else if (k === 60) {                              // sprites: expansion flip-flop, DMA start, display on/off, data fetch
        const bank = vicBank(), screenBase = (R[0x18] >> 4) * 0x400;
        for (let n = 0; n < 8; n++) {
            const sp = vicSprites[n];
            const ym = R[1 + 2 * n] === (r & 0xFF);
            if (sp.dma) {
                if (ym) sp.display = true;
                const p = vicReadBank(bank, screenBase + 0x3F8 + n) * 64 + sp.mcBase;
                sp.data = (vicReadBank(bank, p) << 16) | (vicReadBank(bank, p + 1) << 8) | vicReadBank(bank, p + 2);
            } else sp.display = false;
        }
        if (s.visible && s.row === (H - 1) * W) { frameDone = true; haveFrame = true; }
    }
}

// When paused/stepping, redraw a whole frame from the current state without disturbing it.
function renderSnapshot() {
    const keep = { ...vicLine, codes: vicLine.codes.slice(), colors: vicLine.colors.slice() };
    const keepSpr = vicSprites.map(sp => ({ ...sp }));
    const keepColl = [vic.ssColl, vic.sbColl, vic.irqFlags], keepDraw = vic.draw.slice(), keepFlags = [frameDone, haveFrame];
    vic.draw.set(vic.regs);
    resetSprites(); vicLine.vBorder = true; vicLine.mainBorder = true;
    for (let r = 0; r < vic.lines; r++) for (let k = 1; k <= vic.cyclesPerLine; k++) vicCycle(r, k);
    Object.assign(vicLine, keep);
    vicSprites.forEach((sp, i) => Object.assign(sp, keepSpr[i]));
    [vic.ssColl, vic.sbColl, vic.irqFlags] = keepColl; vic.draw.set(keepDraw); [frameDone, haveFrame] = keepFlags;
}

setInterval(() => {
    if (machine.running) { if (!frameDone) return; frameDone = false; }    // blit only completed frames
    else if (!haveFrame) renderSnapshot();                                  // nothing drawn yet: show the current state
    c64Ctx.putImageData(img, 0, 0);                                         // paused: keep the last real frame
}, 1000 / 60);

// ---- VIC diagnostics -------------------------------------------------------------------
// vicTrace(frames): while running, log VIC register writes as raster/cycle/register/value.
window.vicTrace = (frames = 1) => {
    vicTrace = []; vicTraceFrames = Math.max(1, frames | 0);
    console.log(`VIC trace armed for ${vicTraceFrames} frame(s); the machine has to be running.`);
};
function vicTraceTick() {
    if (--vicTraceFrames > 0) return;
    const t = vicTrace; vicTrace = null;
    const nm = r => "$D0" + r.toString(16).toUpperCase().padStart(2, "0");
    const counts = {};
    for (const [, , r] of t) counts[nm(r)] = (counts[nm(r)] || 0) + 1;
    const lines = t.map(([ras, cyc, r, v]) => `r${ras} c${cyc} ${nm(r)}=${v.toString(16).toUpperCase().padStart(2, "0")}`);
    console.log("VIC trace (" + t.length + (t.length >= 600 ? "+, capped" : "") + " writes)\nper register: " +
        JSON.stringify(counts) + "\n" + lines.join("\n"));
}

// const hist = new Map();
// setInterval(() => {
//     console.log(drive8.cpu.registers.PC);
// }, 5);

// window.drive = drive8;
// setInterval(() => console.log({
//     disk: !!drive8.disk, motor: drive8.motor, led: drive8.led,
//     track: (drive8.halfTrack >> 1) + 1,
//     pc: drive8.cpu.registers.PC.toString(16),
//     first: JSON.stringify(drive.firstBytes),
// }), 1000);

const driveDebug = document.getElementById("driveDebug");
setInterval(() => {
    document.getElementById("driveDebug").textContent = drive8.dump();
}, 200);



























// Written by AI to help me debug cuz stupid c64
// DEBUGGING:


const JOBN = { 0: "idle", 1: "OK", 2: "hdr not found", 3: "no sync", 4: "data blk not found", 5: "data checksum",
    7: "verify err", 8: "write protect", 9: "hdr checksum", 0x0B: "ID mismatch", 0x0F: "drive not ready",
    0x80: "READ", 0x90: "WRITE", 0xA0: "VERIFY", 0xB0: "SEEK", 0xC0: "BUMP", 0xD0: "JUMP", 0xE0: "EXEC" };
const hx = (v, n = 2) => v.toString(16).padStart(n, "0");

const petShow = b =>
    b === 0xA0 ? "" :
    (b >= 0x20 && b <= 0x5F) ? String.fromCharCode(b) :
    (b >= 0xC1 && b <= 0xDA) ? `{shift-${String.fromCharCode(b - 0x80)}}` : `{$${hx(b)}}`;

window.dir = () => {
    const d = window.lastD64;
    if (!d) return console.warn("no D64 saved: re-pick the file (upload handler must set window.lastD64)");
    const TYPES = ["DEL", "SEQ", "PRG", "USR", "REL"];
    const chain = [], guard = new Set();
    let t = 18, s = 1, n = 0;
    while (t && !guard.has(t * 64 + s)) {
        guard.add(t * 64 + s); chain.push(`${t}/${s}`);
        const base = d64Off(t, s);
        for (let e = 0; e < 8; e++) {
            const o = base + e * 32, ty = d[o + 2];
            if ((ty & 0x0F) === 0) continue;
            const nameBytes = Array.from(d.subarray(o + 5, o + 21));
            const name = nameBytes.map(petShow).join("");
            const odd = nameBytes.some(b => b !== 0xA0 && (b < 0x20 || b > 0x5F));
            console.log(`#${n++} ${TYPES[ty & 7] ?? "?"}${ty & 0x80 ? " " : "*(unclosed)"} "${name}" ` +
                `start ${d[o + 3]}/${d[o + 4]} blocks ${d[o + 30] | (d[o + 31] << 8)}` +
                (odd ? "   <-- has non-typeable chars, use wildcards: LOAD\"PART*\",8" : "") +
                `\n     hex: ${nameBytes.map(b => hx(b)).join(" ")}`);
        }
        t = d[base]; s = d[base + 1];
    }
    console.log(`directory sector chain: ${chain.join(" -> ")}  (${n} files)`);
};

const GCR_T = [0x0A,0x0B,0x12,0x13,0x0E,0x0F,0x16,0x17,0x09,0x19,0x1A,0x1B,0x0D,0x1D,0x1E,0x15];
const GCR_INV = new Int8Array(32).fill(-1); GCR_T.forEach((g, i) => GCR_INV[g] = i);
function gcrDec5(b, o) {
    if (o + 5 > b.length) return null;
    const n = [b[o] >> 3, ((b[o] & 7) << 2) | (b[o+1] >> 6), (b[o+1] >> 1) & 31, ((b[o+1] & 1) << 4) | (b[o+2] >> 4),
               ((b[o+2] & 15) << 1) | (b[o+3] >> 7), (b[o+3] >> 2) & 31, ((b[o+3] & 3) << 3) | (b[o+4] >> 5), b[o+4] & 31]
        .map(x => GCR_INV[x]);
    if (n.some(x => x < 0)) return null;
    return [(n[0] << 4) | n[1], (n[2] << 4) | n[3], (n[4] << 4) | n[5], (n[6] << 4) | n[7]];
}

window.gcrCheck = () => {
    const disk = drive8.disk ?? drive8.pendingDisk, d = window.lastD64;
    if (!disk || !d) return console.warn("need a disk in the drive and window.lastD64");
    const id1 = d[0x16500 + 0xA2], id2 = d[0x16500 + 0xA3];
    const bad = []; let hdrs = 0, datas = 0;
    for (let ti = 0; ti < disk.tracks.length; ti++) {
        const tr = disk.tracks[ti], t = ti + 1;
        let i = 0, curS = -1;
        while (i < tr.length) {
            if (tr[i] !== 0xFF) { i++; continue; }
            let j = i; while (j < tr.length && tr[j] === 0xFF) j++;
            if (j - i < 2) { i = j; continue; }
            const a = gcrDec5(tr, j);
            if (!a) { bad.push(`T${t} @${j}: undecodable GCR after sync`); i = j; continue; }
            if (a[0] === 0x08) {
                const b = gcrDec5(tr, j + 5); hdrs++;
                if (!b) { bad.push(`T${t} @${j}: header 2nd half bad`); i = j + 5; continue; }
                const [, chk, s, tt] = a; curS = s;
                if (tt !== t) bad.push(`T${t}/${s}: header says track ${tt}`);
                if (chk !== (s ^ tt ^ b[0] ^ b[1])) bad.push(`T${t}/${s}: header checksum wrong`);
                if (b[0] !== id2 || b[1] !== id1) bad.push(`T${t}/${s}: header ID ${hx(b[1])}${hx(b[0])} != disk ID`);
                i = j + 10;
            } else if (a[0] === 0x07) {
                datas++;
                const out = [];
                let ok = true;
                for (let k = 0; k < 65; k++) { const q = gcrDec5(tr, j + k * 5); if (!q) { ok = false; break; } out.push(...q); }
                if (!ok) { bad.push(`T${t}/${curS}: data block undecodable`); i = j + 5; continue; }
                const so = d64Off(t, curS);
                let diff = 0, ck = 0;
                for (let k = 0; k < 256; k++) { if (out[1 + k] !== d[so + k]) diff++; ck ^= out[1 + k]; }
                if (diff) bad.push(`T${t}/${curS}: ${diff} data bytes differ from .d64`);
                if (ck !== out[257]) bad.push(`T${t}/${curS}: data checksum wrong`);
                i = j + 325;
            } else { bad.push(`T${t} @${j}: unknown block id ${hx(a[0])}`); i = j; }
        }
    }
    console.log(`GCR check: ${hdrs} headers, ${datas} data blocks (a normal 35-track disk has 683 of each), ${bad.length} problems`);
    bad.slice(0, 20).forEach(l => console.log("  " + l));
};

window.jobHist = [];
window.logJobs = false;
const origLogJob = drive8.logJob.bind(drive8);
drive8.logJob = (idx, oldV, newV) => {
    origLogJob(idx, oldV, newV);
    const r = drive8.ram;
    const e = { cyc: drive8.cycles, job: idx, from: oldV, to: newV, t: r[6 + idx * 2], s: r[7 + idx * 2],
                head: (drive8.halfTrack >> 1) + 1 };
    window.jobHist.push(e);
    if (window.jobHist.length > 500) window.jobHist.shift();
    if (window.logJobs) console.log(fmtJob(e));
};
const fmtJob = e => `${e.cyc} job${e.job} T${e.t}/S${e.s} (head on T${e.head})  ${hx(e.from)}->${hx(e.to)} ${JOBN[e.to] ?? "?"}`;
window.jobs = (n = 30) => console.log(window.jobHist.slice(-n).map(fmtJob).join("\n") || "(no jobs yet)");

window.report = () => {
    const r = bus.ram, dr = drive8.ram;
    const nameLen = r[0xB7], ptr = r[0xBB] | (r[0xBC] << 8);
    let name = ""; for (let i = 0; i < nameLen; i++) name += petShow(r[(ptr + i) & 0xFFFF]);
    const st = r[0x90];
    console.log(`KERNAL: filename="${name}" device=${r[0xBA]} secondary=${r[0xB9]} STATUS=$${hx(st)}` +
        (st & 0x02 ? " (bit1 = read timeout: drive sent nothing -> KERNAL says FILE NOT FOUND)" : "") +
        (st & 0x80 ? " (bit7 = device not present)" : "") + (st & 0x40 ? " (EOF)" : ""));
    let cmd = ""; for (let i = 0; i < 32; i++) { const b = dr[0x200 + i]; cmd += (b >= 0x20 && b < 0x7F) ? String.fromCharCode(b) : "."; }
    console.log(`DRIVE cmd buffer $0200: "${cmd}"`);
    console.log(`DRIVE: disk=${!!drive8.disk} motor=${drive8.motor} led=${drive8.led} track=${(drive8.halfTrack >> 1) + 1} ` +
        `pc=$${h4(drive8.cpu.registers.PC)} wps phase=${drive8.wpPhase}`);
    console.log("recent drive jobs (T/S = what DOS asked the mechanism to read):");
    window.jobs(20);
    console.log("drive events:\n" + drive8.events.slice(-10).join("\n"));
};

window.vicInfo = () => {
    const r = vic.regs, x = v => "$" + v.toString(16).padStart(2, "0");
    console.log({ d011: x(r[0x11]), d015_sprites: x(r[0x15]), d016: x(r[0x16]), d018: x(r[0x18]),
                  d01a_irqEn: x(r[0x1A]), border: r[0x20] & 15, bg: r[0x21] & 15,
                  vicBank: (~cia2.read(0)) & 3, port01: x(bus.portValue()) });
};
// ---- debugging handles -----------------------------------------------------------------
// window.c64 gives console / test access to the internals. vicStats() shows how much of each line the
// VIC takes away from the CPU; if a raster-timed demo drifts, compare these numbers with what the
// demo assumes (PAL: 63 cycles/line, badline leaves the CPU 20-23 cycles, 8 sprites cost 19 more).
window.c64 = { machine, vic, vicLine, vicSprites, cpu, bus, cia1, cia2, drive8, fb32, W, H, FB_TOP, OFFSET_X, OFFSET_Y,
               vicCycle, resetFully, applyStandard, pal32 };
window.vicStats = () => {
    const f = machine.totalStalls;
    console.log({
        standard: videoStandard, cyclesPerLine: vic.cyclesPerLine, lines: vic.lines,
        cyclesPerFrame: vic.cyclesPerLine * vic.lines,
        raster: vic.raster, cycleInLine: vic.cycles,
        cpuCyclesStolenByVIC: f, vicStallCycleCount: vic.stallCount,
        denLatch: vicLine.denLatch, baBad: vicLine.baBad, spritesDMA: vicSprites.map(s => +s.dma).join(""),
    });
};
// vicTrace output lines are r<raster> c<cycle> $D0xx=<value>: with the cycle-exact bus the c<cycle> is
// now the VIC cycle the write really happened on (it used to be the cycle the instruction started on).

// ---- window.diag(frames=1) -------------------------------------------------------------
// Run it in the console while the demo is running (and showing the wrong picture). It records `frames`
// frames of VIC activity and prints one text report (also copied to the clipboard and kept in
// window.lastDiag). Paste the report back. diagShot() downloads the current canvas as a PNG.
window.diag = (frames = 1) => {
    diagRec = { frames: Math.max(1, frames | 0), w: [], lines: [], lastCpu: cpu.cycles, lastStall: vic.stallCount, seen: 0 };
    console.log(`diag: recording ${diagRec.frames} frame(s); the machine must be running...`);
    if (!machine.running) console.warn("diag: machine is stopped - press Start");
};
function diagLine(r) {
    const d = diagRec;
    let spr = 0; for (let n = 0; n < 8; n++) if (vicSprites[n].dma) spr |= 1 << n;
    d.lines.push([r, cpu.cycles - d.lastCpu, vic.stallCount - d.lastStall, vicLine.baBad ? 1 : 0, spr, vic.draw[0x11]]);
    d.lastCpu = cpu.cycles; d.lastStall = vic.stallCount;
}
function diagFrameEnd() {
    const d = diagRec;
    if (++d.seen < d.frames) return;
    diagRec = null;
    const X = (v, n = 2) => v.toString(16).toUpperCase().padStart(n, "0");
    const out = [];
    const cpl = vic.cyclesPerLine, R = vic.regs;
    out.push(`== DIAG ${videoStandard} cpl=${cpl} lines=${vic.lines} frames=${d.frames} clock=${machine.clockHz} ==`);
    out.push(`regs now: D011=${X(R[0x11])} D015=${X(R[0x15])} D016=${X(R[0x16])} D017=${X(R[0x17])} D018=${X(R[0x18])} D01C=${X(R[0x1C])} D020=${X(R[0x20])} D021=${X(R[0x21])} bank=${vicBank()} cpuPort=${X(bus.portValue())} irqEn=${X(R[0x1A])} rasterCmp=${vic.rasterCompare}`);
    out.push(`totals: cpuStalledCycles=${machine.totalStalls} vicStallQueries=${vic.stallCount} writes=${d.w.length}${d.w.length >= 20000 ? "+ (capped)" : ""}`);
    // per-line: how many CPU cycles the program got, how many the VIC took
    const hist = {};
    for (const [, c, st, bad] of d.lines) { const k = `cpu=${c} stolen=${st}${bad ? " BAD" : ""}`; hist[k] = (hist[k] || 0) + 1; }
    out.push("lines by (cpu cycles run | cycles stolen):");
    Object.entries(hist).sort((a, b) => b[1] - a[1]).slice(0, 12).forEach(([k, n]) => out.push(`  ${String(n).padStart(4)} x ${k}`));
    const sprLines = d.lines.filter(l => l[4]).length;
    out.push(`lines with sprite DMA: ${sprLines}; sprite mask seen: ${[...new Set(d.lines.map(l => X(l[4])))].join(",")}`);
    // writes per register, with timing regularity
    const by = {};
    for (const w of d.w) (by[w[2]] ??= []).push(w);
    out.push("writes per register (count | distinct cycles | writer PCs):");
    for (const [r, ws] of Object.entries(by).sort((a, b) => b[1].length - a[1].length)) {
        const cyc = {}; for (const w of ws) cyc[w[1]] = (cyc[w[1]] || 0) + 1;
        const pcs = {}; for (const w of ws) pcs[w[4]] = (pcs[w[4]] || 0) + 1;
        const cs = Object.entries(cyc).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([c, n]) => `c${c}x${n}`).join(" ");
        const ps = Object.entries(pcs).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([p, n]) => `$${X(+p, 4)}[${[0, 1, 2].map(o => X(bus.peek((+p + o) & 0xFFFF))).join(" ")}]x${n}`).join(" ");
        out.push(`  $D0${X(+r)}: ${ws.length} | ${cs} | ${ps}`);
    }
    // line-to-line drift of the most frequent register: delta of the write cycle on consecutive lines
    const top = Object.entries(by).sort((a, b) => b[1].length - a[1].length)[0];
    if (top) {
        const ws = top[1].filter(w => true), deltas = [];
        for (let i = 1; i < ws.length && deltas.length < 40; i++)
            if (ws[i][0] === ws[i - 1][0] + 1) { let dd = ws[i][1] - ws[i - 1][1]; if (dd > cpl / 2) dd -= cpl; if (dd < -cpl / 2) dd += cpl; deltas.push(dd); }
        out.push(`drift of $D0${X(+top[0])} between consecutive lines (0 = rock steady): ${deltas.join(" ") || "n/a"}`);
    }
    // first writes in order, so the exact sequence in one line is visible
    out.push("first 80 writes (rRASTER cCYCLE reg=val pc):");
    const first = d.w.filter(w => w[0] >= 0x30).slice(0, 80);
    out.push("  " + first.map(w => `r${w[0]} c${w[1]} ${X(w[2])}=${X(w[3])}@${X(w[4], 4)}`).join("\n  "));
    const text = out.join("\n");
    window.lastDiag = text;
    console.log(text);
    try { navigator.clipboard?.writeText(text).then(() => console.log("(report copied to clipboard)"), () => {}); } catch {}
}
window.diagShot = () => {
    const a = document.createElement("a");
    a.href = c64Display.toDataURL("image/png"); a.download = `c64-${videoStandard}-${Date.now()}.png`; a.click();
};

window.cpu = cpu; window.bus = bus; window.vic = vic;
window.cia2 = cia2; window.cia1 = cia1;
window.drive8 = drive8;