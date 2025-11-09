/**
 * Stress Tests
 * High-frequency writes, memory pressure, and edge cases
 */

import { TestRunner } from './utils/runner.js';
import { InMemoryTransport } from './utils/in-memory-transport.js';
import {
  createMemoryDistributor,
  createPeers,
  compareBuffers,
  generateRandomData,
  writeToBuffer,
  getMemoryUsage,
  forceGarbageCollection
} from './utils/test-utils.js';

export async function runStressTests() {
  const runner = new TestRunner('Stress Tests');

  // Test 3.1: High-Frequency Writes
  runner.test('High-Frequency Writes (10 seconds, 10% loss)', async () => {
    const peers = createPeers(3, 256 * 1024);
    const transport = new InMemoryTransport({ lossRate: 0.1 });

    // Register peers
    for (const peer of peers) {
      transport.registerPeer(peer.peerId, (message) => {
        peer.applyPatches(message.data);
      });
    }

    // Record initial state (not used for this test, just ensuring clean state)
    // const initialStates = peers.map((p) => copyBuffer(p.memory));

    // High-frequency writes from all peers for 10 seconds
    const duration = 10000;
    const startTime = performance.now();
    let writeCount = 0;

    while (performance.now() - startTime < duration) {
      for (const peer of peers) {
        const offset = Math.floor(Math.random() * (256 * 1024 - 256));
        const data = generateRandomData(256);
        writeToBuffer(peer.memory, data, offset);
        writeCount++;
      }

      // Scan at 100ms intervals
      if (writeCount % 300 === 0) {
        for (let i = 0; i < peers.length; i++) {
          const patches = peers[i].scan();
          if (patches.length > 0) {
            transport.broadcast(peers[i].peerId, patches);
          }
        }
        transport.flush();
      }
    }

    // Final flush
    for (let i = 0; i < peers.length; i++) {
      const patches = peers[i].scan();
      if (patches.length > 0) {
        transport.broadcast(peers[i].peerId, patches);
      }
    }
    transport.flush();

    // Verify convergence despite packet loss
    runner.assert(compareBuffers(peers[0].memory, peers[1].memory), 'Peers 0 and 1 should converge');
    runner.assert(compareBuffers(peers[0].memory, peers[2].memory), 'Peers 0 and 2 should converge');

    console.log(`  Completed ${writeCount} writes with packet loss`);
  });

  // Test 3.2: Memory Pressure (256MB if system allows)
  runner.test('Memory Pressure - Large Allocations', async () => {
    const largeSize = 256 * 1024 * 1024; // 256MB
    let distributor = null;

    try {
      forceGarbageCollection();
      const memBefore = getMemoryUsage();

      distributor = createMemoryDistributor('peer-1', largeSize);

      // Perform 100 scan iterations
      for (let i = 0; i < 100; i++) {
        const pagesToDirty = Math.floor((largeSize / 8192) * 0.01);
        for (let j = 0; j < pagesToDirty; j++) {
          const offset = Math.floor(Math.random() * (largeSize - 256));
          const data = generateRandomData(256);
          writeToBuffer(distributor.memory, data, offset);
        }
        distributor.scan();
      }

      const memAfter = getMemoryUsage();
      distributor.destroy();
      forceGarbageCollection();

      runner.assert(true, 'Large memory allocation succeeded');
      console.log(`  Memory usage: ${(memAfter.heapUsed - memBefore.heapUsed) / (1024 * 1024)} MB`);
    } catch (error) {
      runner.assert(
        false,
        `Memory pressure test failed: ${error.message}. This may be expected on systems without enough RAM.`
      );
    }
  });

  // Test 3.3: Patch Backlog
  runner.test('Patch Backlog (100 patches queued)', async () => {
    const peers = createPeers(2, 1024 * 1024);

    // Generate 100 patches on peer 0
    const allPatches = [];
    for (let i = 0; i < 100; i++) {
      const offset = (i % 128) * 8192;
      const data = generateRandomData(8192);
      writeToBuffer(peers[0].memory, data, offset);

      const patches = peers[0].scan();
      allPatches.push(...patches);
    }

    // Apply all patches at once to peer 1
    const startTime = performance.now();
    peers[1].applyPatches(allPatches);
    const applyDuration = performance.now() - startTime;

    // Verify correctness
    runner.assert(compareBuffers(peers[0].memory, peers[1].memory), 'Final state should match after backlog');

    console.log(`  Applied ${allPatches.length} patches in ${applyDuration.toFixed(2)}ms`);

    peers[0].destroy();
    peers[1].destroy();
  });

  // Test 3.4: Memory Growth / Resize
  runner.test('Memory Growth / Resize', async () => {
    const initialSize = 64 * 1024;
    const peer1 = createMemoryDistributor('peer-1', initialSize);
    const peer2 = createMemoryDistributor('peer-2', initialSize);

    // Write data to initial memory
    const data1 = generateRandomData(512);
    writeToBuffer(peer1.memory, data1, 1024);
    let patches = peer1.scan();
    peer2.applyPatches(patches);

    // Grow peer 1's memory
    const newSize = 128 * 1024;
    const newBuffer = new ArrayBuffer(newSize);
    const view = new Uint8Array(newBuffer);
    const oldView = new Uint8Array(peer1.buffer);
    view.set(oldView);

    peer1.resizeMemory(view);

    // Write to new region on peer 1
    const data2 = generateRandomData(512);
    writeToBuffer(peer1.memory, data2, 100 * 1024);
    patches = peer1.scan();

    // Grow peer 2's memory
    const newBuffer2 = new ArrayBuffer(newSize);
    const view2 = new Uint8Array(newBuffer2);
    const oldView2 = new Uint8Array(peer2.buffer);
    view2.set(oldView2);
    peer2.resizeMemory(view2);

    // Apply patches to peer 2
    peer2.applyPatches(patches);

    runner.assert(compareBuffers(peer1.buffer, peer2.buffer), 'Peers should match after resize');

    peer1.destroy();
    peer2.destroy();
  });

  // Test 3.5: Repeated Writes Same Location
  runner.test('Repeated Writes to Same Location', async () => {
    const peers = createPeers(2, 64 * 1024);
    const transport = new InMemoryTransport();

    for (const peer of peers) {
      transport.registerPeer(peer.peerId, (message) => {
        peer.applyPatches(message.data);
      });
    }

    const testOffset = 1024;

    // Write 50 times to the same location
    for (let i = 0; i < 50; i++) {
      const data = generateRandomData(256);
      writeToBuffer(peers[0].memory, data, testOffset);

      const patches = peers[0].scan();
      if (patches.length > 0) {
        transport.broadcast(peers[0].peerId, patches);
        transport.flush();
      }
    }

    runner.assert(compareBuffers(peers[0].memory, peers[1].memory), 'Repeated writes should converge');

    peers[0].destroy();
    peers[1].destroy();
  });

  // Test 3.6: Many Small Patches
  runner.test('Many Small Patches (1000 single-byte updates)', async () => {
    const peer1 = createMemoryDistributor('peer-1', 64 * 1024);
    const peer2 = createMemoryDistributor('peer-2', 64 * 1024);

    // Generate 1000 single-byte updates
    const allPatches = [];
    for (let i = 0; i < 1000; i++) {
      const offset = Math.floor(Math.random() * (64 * 1024));
      const data = generateRandomData(1);
      writeToBuffer(peer1.memory, data, offset);

      if (i % 100 === 0) {
        const patches = peer1.scan();
        allPatches.push(...patches);
      }
    }

    // Final scan
    const patches = peer1.scan();
    allPatches.push(...patches);

    // Apply all patches
    peer2.applyPatches(allPatches);

    runner.assert(compareBuffers(peer1.memory, peer2.memory), 'Many small patches should converge');

    peer1.destroy();
    peer2.destroy();
  });

  // Test 3.7: Full Memory Overwrites
  runner.test('Full Memory Overwrite', async () => {
    const memSize = 64 * 1024;
    const peers = createPeers(2, memSize);
    const transport = new InMemoryTransport();

    for (const peer of peers) {
      transport.registerPeer(peer.peerId, (message) => {
        peer.applyPatches(message.data);
      });
    }

    // Overwrite all memory
    const fullData = generateRandomData(memSize);
    writeToBuffer(peers[0].memory, fullData, 0);

    const patches = peers[0].scan();
    runner.assert(patches.length > 0, 'Full overwrite should generate patches');

    transport.broadcast(peers[0].peerId, patches);
    transport.flush();

    runner.assert(compareBuffers(peers[0].memory, peers[1].memory), 'Full overwrite should synchronize');

    peers[0].destroy();
    peers[1].destroy();
  });

  return await runner.run();
}
