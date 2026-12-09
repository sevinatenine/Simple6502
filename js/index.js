import { CPU6502 } from "./cpu.js";
import { Bus } from "./bus.js";
import { C64Bus } from "./c64bus.js";
import { Machine } from "./machine.js";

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

function dec(v, p = 3) {
    return v.toString().padStart(p, "0");
}

function hex(v, p = 2) {
    return "0x" + v.toString(16).padStart(p, "0");
}

const memoryStart = 0x0000;
const memoryEnd = 0x10000;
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
}

const vic = {
    regs: new Uint8Array(64),
    cycles: 0,
    raster: 0,
    advance(c) {
        this.cycles += c;
        while (this.cycles >= 63) {
            this.cycles -= 63;
            this.raster = (this.raster + 1) % 263;
        }
    },
    read(r) {
        if (r === 0x11) return (this.regs[0x11] & 0x7F) | ((this.raster >> 8) << 7);
        if (r === 0x12) return this.raster & 0xFF;
        return this.regs[r];
    },
    write(r, v) { this.regs[r] = v; },
};

const colorRam = new Uint8Array(0x400);

function c64IoRead(addr) {
    if (addr < 0xD400) return vic.read(addr & 0x3F);
    if (addr >= 0xD800 && addr < 0xDC00) return colorRam[addr - 0xD800] | 0xF0;
    return 0;
}

function c64IoWrite(addr, value) {
    if (addr < 0xD400) vic.write(addr & 0x3F, value);
    else if (addr >= 0xD800 && addr < 0xDC00) colorRam[addr - 0xD800] = value & 0x0F;
}

const bus = new C64Bus();
bus.ioRead = c64IoRead;
bus.ioWrite = c64IoWrite;

function refreshMemory() {
    for (let i = 0; i < 0x10000; i++) updateMemory(i, bus.peek(i));
}

bus.onWrite = (addr) => updateMemory(addr, bus.peek(addr));
bus.onBankChange = refreshMemory;

const cpu = new CPU6502(bus);
const machine = new Machine({ cpu, clockHz: 1_022_727, onFrame: update, devices: [vic] });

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

async function resetFully() {
    machine.stop();
    startStopButton.textContent = "Start";

    bus.ram.fill(0);
    colorRam.fill(0);
    vic.regs.fill(0);
    vic.raster = 0;
    vic.cycles = 0;
    bus.ddr = 0x2F;
    bus.port = 0x37;

    try {
        bus.basic.set(await loadBinary("roms/basic.bin"));
        bus.kernal.set(await loadBinary("roms/kernal.bin"));
        bus.chars.set(await loadBinary("roms/chars.bin"));
    } catch (err) {
        console.error(err);
    }

    console.log("kernal bytes:", bus.kernal.length,
    "nonzero:", bus.kernal.some(b => b !== 0),
    "vector:", hex(bus.peek(0xFFFD), 2), hex(bus.peek(0xFFFC), 2));
    cpu.reset();
    refreshMemory();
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

const img = c64Ctx.createImageData(320, 200);

function renderC64Screen() {
    const bg = palette[vic.regs[0x21] & 15];
    const screenBase = ((vic.regs[0x18] >> 4) & 15) * 0x400;
    const charSet = (vic.regs[0x18] & 2) ? 0x800 : 0;   // uppercase/graphics vs lowercase
    const d = img.data;

    for (let row = 0; row < 25; row++) {
        for (let col = 0; col < 40; col++) {
            const code = bus.ram[screenBase + row * 40 + col];
            const fg = palette[colorRam[row * 40 + col] & 15];
            for (let y = 0; y < 8; y++) {
                const bits = bus.chars[charSet + code * 8 + y];
                for (let x = 0; x < 8; x++) {
                    const c = (bits & (0x80 >> x)) ? fg : bg;
                    const i = ((row * 8 + y) * 320 + col * 8 + x) * 4;
                    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
                }
            }
        }
    }
    c64Ctx.putImageData(img, 0, 0);
}

setInterval(renderC64Screen, 50);