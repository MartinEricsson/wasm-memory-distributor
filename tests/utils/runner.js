/**
 * Test runner and reporter
 */

export class TestRunner {
    constructor(name, config = {}) {
        this.name = name;
        this.tests = [];
        this.results = [];
        this.config = {
            verbose: config.verbose !== false,
            showProgress: config.showProgress !== false,
            ...config
        };
        this.currentTest = 0;
    }

    /**
     * Add a test case
     * @param {string} testName - Name of test
     * @param {Function} testFn - Test function (should throw on failure)
     */
    test(testName, testFn) {
        this.tests.push({ name: testName, fn: testFn });
    }

    /**
     * Run all tests
     * @returns {Promise<Array>} Array of results
     */
    async run() {
        console.log(`\n${'='.repeat(60)}`);
        console.log(`Running: ${this.name}`);
        console.log(`${'='.repeat(60)}\n`);

        this.results = [];
        let passed = 0;
        let failed = 0;

        for (let idx = 0; idx < this.tests.length; idx++) {
            const test = this.tests[idx];
            this.currentTest = idx + 1;

            // Show progress
            if (this.config.showProgress) {
                const progress = `[${this.currentTest}/${this.tests.length}]`;
                process.stdout.write(`${progress} `);
            }

            try {
                const start = performance.now();
                await test.fn();
                const duration = performance.now() - start;

                this.results.push({
                    name: test.name,
                    status: 'PASS',
                    duration,
                    timestamp: new Date().toISOString()
                });

                if (this.config.verbose) {
                    console.log(`✓ ${test.name} (${duration.toFixed(2)}ms)`);
                } else if (this.config.showProgress) {
                    console.log('✓');
                }
                passed++;
            } catch (error) {
                const result = {
                    name: test.name,
                    status: 'FAIL',
                    error: error.message,
                    stack: error.stack,
                    timestamp: new Date().toISOString()
                };

                this.results.push(result);

                if (this.config.verbose) {
                    console.log(`✗ ${test.name}`);
                    console.log(`  Error: ${error.message}`);
                } else if (this.config.showProgress) {
                    console.log('✗');
                }
                failed++;
            }
        }

        console.log(`\n${'='.repeat(60)}`);
        console.log(`Results: ${passed} passed, ${failed} failed`);
        console.log(`${'='.repeat(60)}\n`);

        return this.results;
    }

    /**
     * Assert a condition
     * @param {boolean} condition - Condition to assert
     * @param {string} message - Error message if false
     */
    assert(condition, message) {
        if (!condition) {
            throw new Error(message || 'Assertion failed');
        }
    }

    /**
     * Assert equality
     * @param {any} actual - Actual value
     * @param {any} expected - Expected value
     * @param {string} message - Error message
     */
    assertEqual(actual, expected, message) {
        if (actual !== expected) {
            throw new Error(message || `Expected ${expected}, got ${actual}`);
        }
    }

    /**
     * Assert arrays are equal
     * @param {Array} actual - Actual array
     * @param {Array} expected - Expected array
     * @param {string} message - Error message
     */
    assertArrayEqual(actual, expected, message) {
        if (actual.length !== expected.length) {
            throw new Error(message || `Array lengths differ: ${actual.length} vs ${expected.length}`);
        }
        for (let i = 0; i < actual.length; i++) {
            if (actual[i] !== expected[i]) {
                throw new Error(message || `Array differs at index ${i}: ${actual[i]} vs ${expected[i]}`);
            }
        }
    }

    /**
     * Get results as JSON
     * @returns {object} JSON results
     */
    toJSON() {
        const passed = this.results.filter((r) => r.status === 'PASS').length;
        const failed = this.results.filter((r) => r.status === 'FAIL').length;

        return {
            name: this.name,
            timestamp: new Date().toISOString(),
            summary: { passed, failed, total: this.results.length },
            results: this.results
        };
    }
}

/**
 * Performance test runner with benchmarking
 */
export class PerformanceTestRunner {
    constructor(name, config = {}) {
        this.name = name;
        this.benchmarks = [];
        this.results = [];
        this.config = {
            verbose: config.verbose !== false,
            showProgress: config.showProgress !== false,
            ...config
        };
        this.currentBench = 0;
    }

    /**
     * Add a benchmark
     * @param {string} benchmarkName - Name of benchmark
     * @param {Function} benchmarkFn - Function that returns result
     * @param {object} options - Options like { iterations, setup, teardown }
     */
    benchmark(benchmarkName, benchmarkFn, options = {}) {
        this.benchmarks.push({
            name: benchmarkName,
            fn: benchmarkFn,
            iterations: options.iterations || 1,
            setup: options.setup,
            teardown: options.teardown
        });
    }

    /**
     * Run all benchmarks
     * @returns {Promise<Array>} Array of results
     */
    async run() {
        console.log(`\n${'='.repeat(60)}`);
        console.log(`Performance: ${this.name}`);
        console.log(`${'='.repeat(60)}\n`);

        this.results = [];

        for (let idx = 0; idx < this.benchmarks.length; idx++) {
            const bench = this.benchmarks[idx];
            this.currentBench = idx + 1;

            // Show progress
            if (this.config.showProgress) {
                const progress = `[${this.currentBench}/${this.benchmarks.length}]`;
                process.stdout.write(`${progress} ${bench.name}... `);
            }

            const times = [];

            try {
                // Run iterations
                for (let i = 0; i < bench.iterations; i++) {
                    if (bench.setup) {
                        await bench.setup();
                    }

                    const start = performance.now();
                    await bench.fn();
                    const duration = performance.now() - start;
                    times.push(duration);

                    if (bench.teardown) {
                        await bench.teardown();
                    }

                    // Show iteration progress for long-running benchmarks
                    if (duration > 5000 && bench.iterations > 1) {
                        const progress = ((i + 1) / bench.iterations) * 100;
                        process.stdout.write(
                            `\r[${this.currentBench}/${this.benchmarks.length}] ${bench.name}... ${progress.toFixed(0)}% (${(duration / 1000).toFixed(1)}s)`
                        );
                    }
                }

                // Clear progress line
                if (this.config.showProgress || this.config.verbose) {
                    process.stdout.write('\r');
                }

                // Calculate statistics
                const min = Math.min(...times);
                const max = Math.max(...times);
                const avg = times.reduce((a, b) => a + b, 0) / times.length;
                const stdDev = Math.sqrt(times.reduce((a, t) => a + (t - avg) ** 2, 0) / times.length);

                this.results.push({
                    name: bench.name,
                    status: 'PASS',
                    iterations: bench.iterations,
                    timing: { min, max, avg, stdDev },
                    timestamp: new Date().toISOString()
                });

                if (this.config.verbose) {
                    console.log(`${bench.name}:`);
                    console.log(`  avg: ${avg.toFixed(2)}ms | min: ${min.toFixed(2)}ms | max: ${max.toFixed(2)}ms | std: ${stdDev.toFixed(2)}ms`);
                } else if (this.config.showProgress) {
                    console.log('✓');
                }
            } catch (err) {
                this.results.push({
                    name: bench.name,
                    status: 'FAIL',
                    error: err.message,
                    timestamp: new Date().toISOString()
                });

                if (this.config.verbose) {
                    console.log(`${bench.name}: ERROR - ${err.message}`);
                } else if (this.config.showProgress) {
                    console.log('✗');
                }
            }
        }

        console.log(`\n${'='.repeat(60)}\n`);

        return this.results;
    }

    /**
     * Get results as JSON
     * @returns {object} JSON results
     */
    toJSON() {
        const passed = this.results.filter((r) => r.status === 'PASS').length;
        const failed = this.results.filter((r) => r.status === 'FAIL').length;

        return {
            name: this.name,
            timestamp: new Date().toISOString(),
            summary: { passed, failed, total: this.results.length },
            results: this.results
        };
    }
}
