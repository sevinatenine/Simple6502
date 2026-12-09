export class Machine {
    constructor({ cpu, clockHz = 1_000_000, onFrame, devices = [] }) {
        this.cpu = cpu; this.clockHz = clockHz;
        this.onFrame = onFrame; this.devices = devices;
        this.running = false; this.budget = 0; this.lastTime = 0; this.raf = null;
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
    frame(now) {
        const dt = Math.min(now - this.lastTime, 100);
        this.lastTime = now;
        this.budget += dt / 1000 * this.clockHz;
        while (this.budget > 0 && this.running) {
            const used = this.cpu.tick();
            this.budget -= used;
            for (const d of this.devices) d.advance(used);
        }
        this.onFrame?.(this.cpu);
    }
    step() { this.cpu.tick(); this.onFrame?.(this.cpu); }
}