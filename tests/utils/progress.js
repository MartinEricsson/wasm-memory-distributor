/**
 * Progress bar utility for long-running operations
 */

export class ProgressBar {
    constructor(label, total, options = {}) {
        this.label = label;
        this.total = total;
        this.current = 0;
        this.startTime = Date.now();
        this.lastUpdate = this.startTime;
        this.width = options.width || 30;
        this.updateInterval = options.updateInterval || 100; // ms between updates
    }

    /**
     * Update progress
     * @param {number} current - Current progress value
     * @param {string} extra - Optional extra info to display
     */
    update(current, extra = '') {
        this.current = current;
        const now = Date.now();

        // Only update display every N milliseconds to avoid excessive output
        if (now - this.lastUpdate < this.updateInterval) {
            return;
        }
        this.lastUpdate = now;

        this.draw(extra);
    }

    /**
     * Increment progress by 1
     * @param {string} extra - Optional extra info
     */
    tick(extra = '') {
        this.update(this.current + 1, extra);
    }

    /**
     * Draw the progress bar
     * @private
     */
    draw(extra = '') {
        const percentage = (this.current / this.total) * 100;
        const filledWidth = Math.round((this.current / this.total) * this.width);
        const emptyWidth = this.width - filledWidth;

        const filled = '█'.repeat(filledWidth);
        const empty = '░'.repeat(emptyWidth);
        const bar = `${filled}${empty}`;

        const elapsed = (Date.now() - this.startTime) / 1000;
        const rate = this.current / elapsed;
        const remaining = (this.total - this.current) / rate;

        let output = `\r${this.label}: [${bar}] ${percentage.toFixed(0)}%`;

        if (extra) {
            output += ` ${extra}`;
        }

        output += ` (${this.current}/${this.total})`;

        if (this.current > 0 && this.current < this.total) {
            output += ` ETA: ${remaining.toFixed(1)}s`;
        }

        process.stdout.write(output);
    }

    /**
     * Complete the progress bar
     * @param {string} extra - Optional final message
     */
    complete(extra = '') {
        this.current = this.total;
        this.draw(extra);
        process.stdout.write('\n');
    }
}

/**
 * Time-based progress tracker for operations without discrete iterations
 */
export class TimeProgressBar {
    constructor(label, totalSeconds, options = {}) {
        this.label = label;
        this.totalMs = totalSeconds * 1000;
        this.startTime = Date.now();
        this.lastUpdate = this.startTime;
        this.width = options.width || 30;
        this.updateInterval = options.updateInterval || 500; // Update every 500ms
    }

    /**
     * Update display if enough time has passed
     * @param {string} extra - Optional extra info
     */
    update(extra = '') {
        const now = Date.now();

        if (now - this.lastUpdate < this.updateInterval) {
            return;
        }
        this.lastUpdate = now;

        const elapsed = now - this.startTime;
        const percentage = Math.min(100, (elapsed / this.totalMs) * 100);
        const filledWidth = Math.round((percentage / 100) * this.width);
        const emptyWidth = this.width - filledWidth;

        const filled = '█'.repeat(filledWidth);
        const empty = '░'.repeat(emptyWidth);
        const bar = `${filled}${empty}`;

        const remaining = Math.max(0, (this.totalMs - elapsed) / 1000);

        let output = `\r${this.label}: [${bar}] ${percentage.toFixed(0)}%`;

        if (extra) {
            output += ` ${extra}`;
        }

        output += ` (${(elapsed / 1000).toFixed(1)}s/${(this.totalMs / 1000).toFixed(1)}s)`;

        if (elapsed < this.totalMs * 0.95) {
            output += ` ETA: ${remaining.toFixed(1)}s`;
        }

        process.stdout.write(output);
    }

    /**
     * Complete the progress bar
     * @param {string} extra - Optional final message
     */
    complete(extra = '') {
        const elapsed = (Date.now() - this.startTime) / 1000;
        let output = `\r${this.label}: [${'█'.repeat(this.width)}] 100%`;

        if (extra) {
            output += ` ${extra}`;
        }

        output += ` (${elapsed.toFixed(1)}s)`;

        process.stdout.write(output);
        process.stdout.write('\n');
    }
}

/**
 * Spinner for indeterminate progress
 */
export class Spinner {
    constructor(label, options = {}) {
        this.label = label;
        this.frames = options.frames || ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
        this.current = 0;
        this.interval = null;
        this.speed = options.speed || 80;
    }

    /**
     * Start the spinner
     */
    start() {
        let count = 0;
        this.interval = setInterval(() => {
            const frame = this.frames[count % this.frames.length];
            process.stdout.write(`\r${frame} ${this.label}`);
            count++;
        }, this.speed);
    }

    /**
     * Stop the spinner with optional final message
     * @param {string} message - Final message to display
     */
    stop(message = 'Done') {
        if (this.interval) {
            clearInterval(this.interval);
            this.interval = null;
        }
        process.stdout.write(`\r✓ ${message}\n`);
    }
}
