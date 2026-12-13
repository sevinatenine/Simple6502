export class Machine {
    constructor({ cpu, clockHz = 1_000_000, onFrame, devices = [], irqDevices = [], nmiDevices = [] }) {
        this.cpu = cpu; this.clockHz = clockHz;
        this.onFrame = onFrame; this.devices = devices;
        this.irqDevices = irqDevices; this.nmiDevices = nmiDevices;
        this.nmiLine = false;
        this.nmiPending = false;
        this.running = false; this.budget = 0; this.lastTime = 0; this.raf = null;
        this.speed = 1;

        this.pos = 0;
        this.n = 0; this.w = 0;
        this.lag = 0;
        this.stalls = 0;
        this.totalStalls = 0;
        this._exact = []; this._lazy = []; this._devCount = -1;
        cpu.ioHook = (c, writes) => this.syncTo(c, writes);
    }

    _classify() {
        if (this._devCount === this.devices.length) return;
        this._exact = this.devices.filter(d => d.cycleExact);
        this._lazy = this.devices.filter(d => !d.cycleExact);
        this._devCount = this.devices.length;
    }

    cycle1() {
        for (const d of this._exact) d.advance(1);
        this.lag++;
    }
    flush() {
        if (this.lag) { for (const d of this._lazy) d.advance(this.lag); this.lag = 0; }
        this.sampleNmi();
    }

    sampleNmi() {
        const nmi = this.nmiDevices.some(d => d.irq);
        if (nmi && !this.nmiLine) this.nmiPending = true;
        this.nmiLine = nmi;
    }

    stallBefore(isWrite) {
        for (const d of this._exact)
            if (d.cpuStalled) while (d.cpuStalled(isWrite)) { this.cycle1(); this.stalls++; }
    }

    runTo(target) {
        while (this.pos < target) {
            this.stallBefore(this.pos + 1 > this.n - this.w);
            this.cycle1(); this.pos++;
        }
    }

    syncTo(c, writes) {
        this.n = this.cpu._n; this.w = writes;
        const isWrite = writes > 0 && c > this.n - writes;
        this.runTo(c - 1);
        this.stallBefore(isWrite);
        if (isWrite) { this.cycle1(); this.pos++; }
        this.flush();
    }

    tick() {
        this._classify();
        const cpu = this.cpu;
        this.pos = 0; this.stalls = 0; this.lag = 0; this.n = 0; this.w = 0;
        cpu.lastWrites = 0;
        const used = cpu.tick();
        this.n = used; this.w = cpu.lastWrites;
        this.runTo(used);
        this.flush();
        const stalls = this.stalls;
        this.totalStalls += stalls;

        let extra = 0;
        this.sampleNmi();
        if (this.nmiPending) { this.nmiPending = false; extra = cpu.nmi(); }
        else if (this.irqDevices.some(d => d.irq)) extra = cpu.irq();
        if (extra) { for (let i = 0; i < extra; i++) this.cycle1(); this.flush(); }
        return used + stalls + extra;
    }

    frame(now) {
        const dt = Math.min(now - this.lastTime, 100);
        this.lastTime = now;
        this.budget += dt / 1000 * this.clockHz * this.speed;
        while (this.budget > 0 && this.running) {
            this.budget -= this.tick();
        }
        this.onFrame?.(this.cpu);
    }

    step() {
        this.tick();
        this.onFrame?.(this.cpu);
    }
    start() {
        if (this.running) return;
        this.running = true;
        this.lastTime = performance.now(); this.budget = 0;
        const frame = (now) => {
            if (!this.running) return;
            this.frame(now);
            this.raf = requestAnimationFrame(frame);
        };
        this.raf = requestAnimationFrame(frame);
    }
    stop() { this.running = false; cancelAnimationFrame(this.raf); }
}