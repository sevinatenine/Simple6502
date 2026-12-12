export class Machine {
    constructor({ cpu, clockHz = 1_000_000, onFrame, devices = [], irqDevices = [], nmiDevices = [] }) {
        this.cpu = cpu; this.clockHz = clockHz;
        this.onFrame = onFrame; this.devices = devices;
        this.irqDevices = irqDevices; this.nmiDevices = nmiDevices;
        this.nmiLine = false;
        this.running = false; this.budget = 0; this.lastTime = 0; this.raf = null;
        this.speed = 1;

    }
    tick() {
        const used = this.cpu.tick();
        for (const d of this.devices) d.advance(used);
        if (this.irqDevices.some(d => d.irq)) this.cpu.irq();
        const nmi = this.nmiDevices.some(d => d.irq);
        if (nmi && !this.nmiLine) this.cpu.nmi();
        this.nmiLine = nmi;
        return used;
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