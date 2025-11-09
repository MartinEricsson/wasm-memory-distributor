/**
 * Performance Tests
 * Benchmarks for throughput, latency, and resource consumption
 */

import { PerformanceTestRunner } from './utils/runner.js';
import { InMemoryTransport } from './utils/in-memory-transport.js';
import {
  createMemoryDistributor,
  createPeers,
  generateRandomData,
  writeToBuffer,
  readFromBuffer,
  formatBytes,
  getMemoryUsage,
  forceGarbageCollection,
  timingStats
} from './utils/test-utils.js';

export async function runPerformanceTests() {
  const runner = new PerformanceTestRunner('Performance Tests');

  const memorySizes = [64, 256, 1024, 10240, 102400]; // KB

  // 2.1: Write Throughput
  for (const sizeKB of memorySizes) {
    const sizeBytes = sizeKB * 1024;
    runner.benchmark(
      `Write Throughput - ${formatBytes(sizeBytes)}`,
      async () => {
        const distributor = createMemoryDistributor('peer-1', sizeBytes);
        const duration = 5000; // 5 seconds
        let bytesWritten = 0;

        const startTime = performance.now();
        let lastProgressUpdate = startTime;

        while (performance.now() - startTime < duration) {
          const offset = Math.floor(Math.random() * (sizeBytes - 256));
          const data = generateRandomData(256);
          writeToBuffer(distributor.memory, data, offset);
          bytesWritten += 256;

          // Update progress every 500ms
          const now = performance.now();
          if (now - lastProgressUpdate > 500) {
            const elapsed = (now - startTime) / 1000;
            const percentage = (elapsed / 5) * 100;
            const filledWidth = Math.round((percentage / 100) * 30);
            const bar = `${'█'.repeat(filledWidth)}${'░'.repeat(30 - filledWidth)}`;
            const mbWritten = (bytesWritten / (1024 * 1024)).toFixed(1);
            const remaining = Math.max(0, 5 - elapsed);
            process.stdout.write(
              `\r  ${formatBytes(sizeBytes)}: [${bar}] ${percentage.toFixed(0)}% ${mbWritten} MB (${remaining.toFixed(1)}s left)`
            );
            lastProgressUpdate = now;
          }
        }

        // Final progress update
        const totalTime = (performance.now() - startTime) / 1000;
        const filledWidth = 30;
        const bar = `${'█'.repeat(filledWidth)}${'░'.repeat(0)}`;
        const mbWritten = (bytesWritten / (1024 * 1024)).toFixed(1);
        process.stdout.write(
          `\r  ${formatBytes(sizeBytes)}: [${bar}] 100% ${mbWritten} MB (0.0s left)\n`
        );

        distributor.destroy();

        // Calculate throughput
        const throughputMBs = (bytesWritten / (1024 * 1024)) / totalTime;

        return { bytesWritten, throughputMBs, totalTime };
      },
      { iterations: 1 }
    );
  }

  // 2.2: Scan Performance
  for (const sizeKB of memorySizes) {
    const sizeBytes = sizeKB * 1024;
    runner.benchmark(
      `Scan Performance - ${formatBytes(sizeBytes)}`,
      async () => {
        const distributor = createMemoryDistributor('peer-1', sizeBytes);
        let scanned = 0;
        let lastProgressUpdate = performance.now();
        const startTime = lastProgressUpdate;

        for (let i = 0; i < 1000; i++) {
          const offset = Math.floor(Math.random() * (sizeBytes - 64));
          const chunk = readFromBuffer(distributor.memory, offset, 64);
          scanned += chunk.length;

          // Update progress every 500ms (approximately every 100 iterations)
          const now = performance.now();
          if (now - lastProgressUpdate > 500) {
            const percentage = ((i + 1) / 1000) * 100;
            const filledWidth = Math.round((percentage / 100) * 30);
            const bar = `${'█'.repeat(filledWidth)}${'░'.repeat(30 - filledWidth)}`;
            process.stdout.write(`\r  Scan: [${bar}] ${percentage.toFixed(0)}% (${i + 1}/1000)`);
            lastProgressUpdate = now;
          }
        }

        // Final progress update
        const filledWidth = 30;
        const bar = `${'█'.repeat(filledWidth)}${'░'.repeat(0)}`;
        process.stdout.write(`\r  Scan: [${bar}] 100% (1000/1000)\n`);

        distributor.destroy();

        const totalTime = (performance.now() - startTime) / 1000;

        return { scanned, totalTime };
      },
      { iterations: 1 }
    );
  }

  // 2.3: Patch Application Performance
  const patchSizes = [
    { name: 'Small (1 page)', count: 1 },
    { name: 'Medium (10 pages)', count: 10 },
    { name: 'Large (100 pages)', count: 100 }
  ];

  for (const patchSpec of patchSizes) {
    for (const memKB of [64, 1024, 102400]) {
      const sizeBytes = memKB * 1024;

      runner.benchmark(
        `Patch Application - ${formatBytes(sizeBytes)} ${patchSpec.name}`,
        async () => {
          const peers = createPeers(2, sizeBytes);

          // Generate patches by writing to pages
          const totalPages = sizeBytes / 8192;
          const patchesCount = Math.min(patchSpec.count, totalPages);
          const pagesPerPatch = Math.max(1, totalPages / patchesCount);

          for (let i = 0; i < patchesCount; i++) {
            const offset = Math.floor(i * pagesPerPatch * 8192);
            if (offset + 8192 <= sizeBytes) {
              const data = generateRandomData(8192);
              writeToBuffer(peers[0].memory, data, offset);
            }
          }

          const patches = peers[0].scan();

          // Apply patches 100 times
          const iterations = 100;
          const stats = timingStats(() => peers[1].applyPatches(patches), iterations);

          peers[0].destroy();
          peers[1].destroy();
          return stats;
        },
        { iterations: 1 }
      );
    }
  }

  // 2.4: Multi-Peer Synchronization Latency
  for (const peerCount of [2, 5, 10]) {
    runner.benchmark(
      `Multi-Peer Sync - ${peerCount} peers (1MB memory)`,
      async () => {
        const memSizeBytes = 1024 * 1024; // 1MB
        const peers = createPeers(peerCount, memSizeBytes);
        const transport = new InMemoryTransport();

        // Register all peers
        for (const peer of peers) {
          transport.registerPeer(peer.peerId, (message) => {
            peer.applyPatches(message.data);
          });
        }

        const startTime = performance.now();

        // Peer 0 writes 1% of memory
        const dataSize = Math.floor(memSizeBytes * 0.01);
        const data = generateRandomData(dataSize);
        writeToBuffer(peers[0].memory, data, 0);

        // Scan and broadcast
        const patches = peers[0].scan();
        transport.broadcast(peers[0].peerId, patches);

        // Each peer broadcasts to others as they receive
        let iterations = 0;
        while (iterations < 100) {
          let newPatchCount = 0;
          for (const peer of peers) {
            const p = peer.scan();
            if (p.length > 0) {
              transport.broadcast(peer.peerId, p);
              newPatchCount += p.length;
            }
          }
          transport.flush();

          if (newPatchCount === 0) break;
          iterations++;
        }

        const duration = performance.now() - startTime;

        for (const peer of peers) {
          peer.destroy();
        }
        return { duration, iterations };
      },
      { iterations: 1 }
    );
  }

  // 2.5: Memory Efficiency
  for (const memKB of [64, 1024, 10240, 102400]) {
    const sizeBytes = memKB * 1024;

    runner.benchmark(
      `Memory Overhead - ${formatBytes(sizeBytes)}`,
      async () => {
        forceGarbageCollection();
        const memBefore = getMemoryUsage().heapUsed;

        const distributor = createMemoryDistributor('peer-1', sizeBytes);

        // Run 1000 scans to populate tracking data
        for (let i = 0; i < 1000; i++) {
          // Dirty 10% of pages
          const pagesToDirty = Math.floor((sizeBytes / 8192) * 0.1);
          for (let j = 0; j < pagesToDirty; j++) {
            const offset = Math.floor(Math.random() * (sizeBytes - 256));
            const data = generateRandomData(256);
            writeToBuffer(distributor.memory, data, offset);
          }
          distributor.scan();
        }

        forceGarbageCollection();
        const memAfter = getMemoryUsage().heapUsed;
        const overhead = memAfter - memBefore;
        const overheadPercent = (overhead / sizeBytes) * 100;

        distributor.destroy();

        return {
          overheadBytes: overhead,
          overheadPercent: overheadPercent.toFixed(2),
          memBefore,
          memAfter
        };
      },
      { iterations: 1 }
    );
  }

  return await runner.run();
}
