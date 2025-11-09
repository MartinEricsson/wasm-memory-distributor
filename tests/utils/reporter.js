/**
 * Test result collection and reporting
 */

import fs from 'node:fs';
import path from 'node:path';

export class TestReporter {
    constructor(outputDir = './test-results') {
        this.outputDir = outputDir;
        this.results = [];
        this.ensureOutputDir();
    }

    /**
     * Ensure output directory exists
     */
    ensureOutputDir() {
        if (!fs.existsSync(this.outputDir)) {
            fs.mkdirSync(this.outputDir, { recursive: true });
        }
    }

    /**
     * Add test results
     * @param {object} testResult - Result from TestRunner or PerformanceTestRunner
     */
    addResults(testResult) {
        this.results.push(testResult);
    }

    /**
     * Write results to JSON file
     * @returns {string} Path to written file
     */
    writeJSON() {
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const filename = `results-${timestamp}.json`;
        const filepath = path.join(this.outputDir, filename);

        const data = {
            timestamp: new Date().toISOString(),
            results: this.results,
            summary: this.getSummary()
        };

        fs.writeFileSync(filepath, JSON.stringify(data, null, 2));
        return filepath;
    }

    /**
     * Write results to CSV file
     * @returns {string} Path to written file
     */
    writeCSV() {
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const filename = `results-${timestamp}.csv`;
        const filepath = path.join(this.outputDir, filename);

        const rows = [];
        rows.push('Suite,Test,Status,Duration(ms),Error');

        for (const suite of this.results) {
            for (const result of suite.results || []) {
                const duration = result.duration || result.timing?.avg || '';
                const error = result.error ? `"${result.error.replace(/"/g, '""')}"` : '';
                rows.push(`${suite.name},${result.name},${result.status},${duration},${error}`);
            }
        }

        fs.writeFileSync(filepath, rows.join('\n'));
        return filepath;
    }

    /**
     * Get summary statistics
     * @returns {object} Summary
     */
    getSummary() {
        let totalTests = 0;
        let totalPassed = 0;
        let totalFailed = 0;
        let totalDuration = 0;

        for (const suite of this.results) {
            totalTests += suite.summary?.total || 0;
            totalPassed += suite.summary?.passed || 0;
            totalFailed += suite.summary?.failed || 0;

            for (const result of suite.results || []) {
                totalDuration += result.duration || result.timing?.avg || 0;
            }
        }

        return {
            totalSuites: this.results.length,
            totalTests,
            totalPassed,
            totalFailed,
            totalDuration,
            passRate: totalTests > 0 ? `${((totalPassed / totalTests) * 100).toFixed(2)}%` : 'N/A'
        };
    }

    /**
     * Print summary to console
     */
    printSummary() {
        const summary = this.getSummary();
        console.log(`\n${'='.repeat(60)}`);
        console.log('TEST SUMMARY');
        console.log(`${'='.repeat(60)}`);
        console.log(`Total Suites: ${summary.totalSuites}`);
        console.log(`Total Tests: ${summary.totalTests}`);
        console.log(`Passed: ${summary.totalPassed}`);
        console.log(`Failed: ${summary.totalFailed}`);
        console.log(`Pass Rate: ${summary.passRate}`);
        console.log(`Total Duration: ${summary.totalDuration.toFixed(2)}ms`);
        console.log(`${'='.repeat(60)}\n`);

        if (summary.totalFailed > 0) {
            console.log('FAILED TESTS:');
            for (const suite of this.results) {
                for (const result of suite.results || []) {
                    if (result.status === 'FAIL') {
                        console.log(`  - ${suite.name}: ${result.name}`);
                        if (result.error) {
                            console.log(`    ${result.error}`);
                        }
                    }
                }
            }
            console.log();
        }
    }

    /**
     * Get baseline comparison
     * @param {string} baselineFile - Path to baseline results
     * @returns {object} Comparison data
     */
    compareToBaseline(baselineFile) {
        if (!fs.existsSync(baselineFile)) {
            console.warn(`Baseline file not found: ${baselineFile}`);
            return null;
        }

        const baselineData = JSON.parse(fs.readFileSync(baselineFile, 'utf-8'));
        const comparison = { suites: [] };

        for (const currentSuite of this.results) {
            const baselineSuite = baselineData.results?.find((s) => s.name === currentSuite.name);

            if (!baselineSuite) {
                comparison.suites.push({
                    name: currentSuite.name,
                    status: 'NEW'
                });
                continue;
            }

            const suiteComparison = {
                name: currentSuite.name,
                tests: []
            };

            for (const currentResult of currentSuite.results || []) {
                const baselineResult = baselineSuite.results?.find((r) => r.name === currentResult.name);

                if (!baselineResult) {
                    suiteComparison.tests.push({
                        name: currentResult.name,
                        status: 'NEW'
                    });
                    continue;
                }

                const currentDuration = currentResult.duration || currentResult.timing?.avg || 0;
                const baselineDuration = baselineResult.duration || baselineResult.timing?.avg || 0;

                if (baselineDuration === 0) {
                    suiteComparison.tests.push({
                        name: currentResult.name,
                        status: 'SAME'
                    });
                    continue;
                }

                const percentChange = ((currentDuration - baselineDuration) / baselineDuration) * 100;
                const status = Math.abs(percentChange) < 5 ? 'SAME' : percentChange > 0 ? 'SLOWER' : 'FASTER';

                suiteComparison.tests.push({
                    name: currentResult.name,
                    baseline: baselineDuration.toFixed(2),
                    current: currentDuration.toFixed(2),
                    change: `${percentChange.toFixed(2)}%`,
                    status
                });
            }

            comparison.suites.push(suiteComparison);
        }

        return comparison;
    }

    /**
     * Print baseline comparison
     * @param {object} comparison - Comparison object from compareToBaseline
     */
    printComparison(comparison) {
        if (!comparison) return;

        console.log(`\n${'='.repeat(60)}`);
        console.log('BASELINE COMPARISON');
        console.log(`${'='.repeat(60)}`);

        for (const suite of comparison.suites) {
            console.log(`\n${suite.name}`);
            if (suite.status === 'NEW') {
                console.log('  (new suite)');
                continue;
            }

            for (const test of suite.tests) {
                if (test.status === 'NEW') {
                    console.log(`  ${test.name} (new)`);
                } else if (test.status === 'SAME') {
                    console.log(`  ✓ ${test.name}`);
                } else if (test.status === 'FASTER') {
                    console.log(`  ↓ ${test.name} ${test.change} faster`);
                } else {
                    console.log(`  ↑ ${test.name} ${test.change} slower`);
                }
            }
        }

        console.log(`\n${'='.repeat(60)}\n`);
    }

    /**
     * Generate HTML report
     * @returns {string} Path to written file
     */
    writeHTML() {
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const filename = `report-${timestamp}.html`;
        const filepath = path.join(this.outputDir, filename);

        const summary = this.getSummary();
        const html = generateHTMLReport(this.results, summary);

        fs.writeFileSync(filepath, html);
        return filepath;
    }
}

/**
 * Generate HTML report
 * @private
 */
function generateHTMLReport(results, summary) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Test Report</title>
    <style>
        body { font-family: sans-serif; margin: 20px; background: #f5f5f5; }
        h1 { color: #333; }
        .summary { background: white; padding: 20px; border-radius: 5px; margin-bottom: 20px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
        .summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; margin-top: 10px; }
        .metric { background: #f9f9f9; padding: 10px; border-radius: 3px; border-left: 4px solid #007bff; }
        .metric-label { font-size: 0.9em; color: #666; }
        .metric-value { font-size: 1.5em; font-weight: bold; color: #333; }
        .suite { background: white; padding: 20px; margin-bottom: 20px; border-radius: 5px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
        .suite-title { font-size: 1.3em; font-weight: bold; color: #333; margin-bottom: 10px; }
        .test-result { padding: 10px; margin: 5px 0; background: #f9f9f9; border-radius: 3px; }
        .pass { border-left: 4px solid #28a745; }
        .fail { border-left: 4px solid #dc3545; }
        .test-name { font-weight: 500; }
        .test-info { font-size: 0.9em; color: #666; margin-top: 5px; }
        .status-pass { color: #28a745; }
        .status-fail { color: #dc3545; }
    </style>
</head>
<body>
    <h1>Test Report</h1>
    <div class="summary">
        <h2>Summary</h2>
        <div class="summary-grid">
            <div class="metric">
                <div class="metric-label">Total Tests</div>
                <div class="metric-value">${summary.totalTests}</div>
            </div>
            <div class="metric">
                <div class="metric-label">Passed</div>
                <div class="metric-value" style="color: #28a745;">${summary.totalPassed}</div>
            </div>
            <div class="metric">
                <div class="metric-label">Failed</div>
                <div class="metric-value" style="color: #dc3545;">${summary.totalFailed}</div>
            </div>
            <div class="metric">
                <div class="metric-label">Pass Rate</div>
                <div class="metric-value">${summary.passRate}</div>
            </div>
            <div class="metric">
                <div class="metric-label">Total Duration</div>
                <div class="metric-value">${summary.totalDuration.toFixed(2)}ms</div>
            </div>
        </div>
    </div>
    ${results
            .map(
                (suite) => `
    <div class="suite">
        <div class="suite-title">${suite.name}</div>
        ${(suite.results || [])
                        .map(
                            (result) => `
        <div class="test-result ${result.status === 'PASS' ? 'pass' : 'fail'}">
            <div class="test-name">
                <span class="status-${result.status.toLowerCase()}">${result.status}</span>
                ${result.name}
            </div>
            <div class="test-info">
                ${result.duration ? `Duration: ${result.duration.toFixed(2)}ms` : ''}
                ${result.timing ? `Avg: ${result.timing.avg.toFixed(2)}ms | Min: ${result.timing.min.toFixed(2)}ms | Max: ${result.timing.max.toFixed(2)}ms` : ''}
                ${result.error ? `<br/>Error: ${result.error}` : ''}
            </div>
        </div>
        `
                        )
                        .join('')}
    </div>
    `
            )
            .join('')}
</body>
</html>`;
}
