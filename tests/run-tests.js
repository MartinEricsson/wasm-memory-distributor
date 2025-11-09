#!/usr/bin/env node

/**
 * Main test runner - orchestrates all test suites
 * Run with: node tests/run-tests.js
 */

import { runConsistencyTests } from './consistency.test.js';
import { runPerformanceTests } from './performance.test.js';
import { runStressTests } from './stress.test.js';
import { TestReporter } from './utils/reporter.js';

async function main() {
  console.log(`
╔════════════════════════════════════════════════════════════════╗
║            a2dmem Test Suite - Full Execution                  ║
║                                                                ║
║ Phase 1: Eventual Consistency Tests                            ║
║ Phase 2: Performance Benchmarks                                ║
║ Phase 3: Stress Tests                                          ║
╚════════════════════════════════════════════════════════════════╝
  `);

  const reporter = new TestReporter('./test-results');
  const startTime = performance.now();

  try {
    // Phase 1: Consistency Tests
    console.log('PHASE 1: Running Eventual Consistency Tests...\n');
    const consistencyResults = await runConsistencyTests();
    reporter.addResults({ name: 'Eventual Consistency', ...consistencyResults });

    // Phase 2: Performance Tests
    console.log('\nPHASE 2: Running Performance Benchmarks...\n');
    const performanceResults = await runPerformanceTests();
    reporter.addResults({ name: 'Performance Benchmarks', ...performanceResults });

    // Phase 3: Stress Tests
    console.log('\nPHASE 3: Running Stress Tests...\n');
    const stressResults = await runStressTests();
    reporter.addResults({ name: 'Stress Tests', ...stressResults });

    // Report results
    console.log('\n');
    reporter.printSummary();

    // Write reports
    const jsonPath = reporter.writeJSON();
    const csvPath = reporter.writeCSV();
    const htmlPath = reporter.writeHTML();

    console.log('Reports written to:');
    console.log(`  JSON: ${jsonPath}`);
    console.log(`  CSV:  ${csvPath}`);
    console.log(`  HTML: ${htmlPath}\n`);

    const totalTime = (performance.now() - startTime) / 1000;
    console.log(`✓ All tests completed in ${totalTime.toFixed(2)} seconds\n`);

    // Check for failures
    const summary = reporter.getSummary();
    if (summary.totalFailed > 0) {
      process.exit(1);
    }
  } catch (error) {
    console.error('FATAL ERROR:', error);
    process.exit(1);
  }
}

main();
