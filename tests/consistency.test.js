/**
 * Eventual Consistency Tests
 * Tests for convergence, conflict resolution, and causal ordering
 */

import { TestRunner } from './utils/runner.js';
import { InMemoryTransport } from './utils/in-memory-transport.js';
import {
  createPeers,
  compareBuffers,
  writeToBuffer,
  generateRandomData
} from './utils/test-utils.js';

export async function runConsistencyTests() {
  const runner = new TestRunner('Eventual Consistency Tests');

  // Test 1.1: Basic Convergence
  runner.test('Basic Convergence (64KB, 2 peers)', async () => {
    const peers = createPeers(2, 64 * 1024);
    const transport = new InMemoryTransport();

    // Register peers
    const peerHandlers = {};
    for (const peer of peers) {
      peerHandlers[peer.peerId] = (message) => {
        peer.applyPatches(message.data);
      };
      transport.registerPeer(peer.peerId, peerHandlers[peer.peerId]);
    }

    // Peer 0 writes data
    const testData = generateRandomData(512);
    writeToBuffer(peers[0].memory, testData, 1024);

    // Scan and distribute
    const patches = peers[0].scan();
    runner.assert(patches.length > 0, 'Patches should be generated');

    transport.broadcast(peers[0].peerId, patches);
    transport.flush();

    // Verify convergence
    runner.assert(compareBuffers(peers[0].buffer, peers[1].buffer), 'Peers should have identical memory');
  });

  // Test 1.2: Concurrent Writes
  runner.test('Concurrent Writes (64KB, 3 peers)', async () => {
    const peers = createPeers(3, 64 * 1024);
    const transport = new InMemoryTransport();

    // Register peers
    for (const peer of peers) {
      transport.registerPeer(peer.peerId, (message) => {
        peer.applyPatches(message.data);
      });
    }

    // All peers write to overlapping regions
    const writes = [
      { data: generateRandomData(256), offset: 1024, peer: 0 },
      { data: generateRandomData(256), offset: 1024, peer: 1 },
      { data: generateRandomData(256), offset: 1024, peer: 2 }
    ];

    for (const write of writes) {
      writeToBuffer(peers[write.peer].memory, write.data, write.offset);
    }

    // All scan and broadcast
    for (let i = 0; i < peers.length; i++) {
      const patches = peers[i].scan();
      transport.broadcast(peers[i].peerId, patches);
    }

    transport.flush();

    // Verify all peers converged to same state
    for (let i = 1; i < peers.length; i++) {
      runner.assert(
        compareBuffers(peers[0].memory, peers[i].memory),
        `Peers should converge after concurrent writes (peer 0 vs peer ${i})`
      );
    }
  });

  // Test 1.3: Causality Preservation
  runner.test('Causality Preservation (Vector Clocks)', async () => {
    const peers = createPeers(3, 64 * 1024);
    const transport = new InMemoryTransport();

    // Register peers
    for (const peer of peers) {
      transport.registerPeer(peer.peerId, (message) => {
        peer.applyPatches(message.data);
      });
    }

    // Peer A writes (version 1)
    const data1 = generateRandomData(256);
    writeToBuffer(peers[0].memory, data1, 1024);
    let patches = peers[0].scan();
    transport.broadcast(peers[0].peerId, patches);
    transport.flush();

    // Peer B receives and writes to same location (version 2)
    const data2 = generateRandomData(256);
    writeToBuffer(peers[1].memory, data2, 1024);
    patches = peers[1].scan();
    transport.broadcast(peers[1].peerId, patches);
    transport.flush();

    // Verify: both peers should see version 2 (Peer B's write wins via LWW)
    runner.assert(compareBuffers(peers[0].memory, peers[1].memory), 'Peers A and B should converge');

    // Peer C should also converge
    runner.assert(compareBuffers(peers[0].memory, peers[2].memory), 'Peer C should converge to same state');

    // Verify vector clocks are consistent
    const vc0 = peers[0].getVectorClock();
    const vc1 = peers[1].getVectorClock();
    const vc2 = peers[2].getVectorClock();

    runner.assert(Array.isArray(vc0) && vc0.length > 0, 'Vector clocks should be populated');
    runner.assert(Array.isArray(vc1) && vc1.length > 0, 'Vector clocks should be populated');
    runner.assert(Array.isArray(vc2) && vc2.length > 0, 'Vector clocks should be populated');
  });

  // Test 1.4: Partition Healing
  runner.test('Partition Healing', async () => {
    const peers = createPeers(2, 64 * 1024);
    const transport = new InMemoryTransport();

    // Register peers
    for (const peer of peers) {
      transport.registerPeer(peer.peerId, (message) => {
        peer.applyPatches(message.data);
      });
    }

    // Initial sync - both peers start with same data
    const initData = generateRandomData(512);
    writeToBuffer(peers[0].memory, initData, 1024);
    writeToBuffer(peers[1].memory, initData, 1024);

    // Partition: Peer A writes to one location
    const dataA = generateRandomData(256);
    writeToBuffer(peers[0].memory, dataA, 2048);

    // Peer B writes to different location
    const dataB = generateRandomData(256);
    writeToBuffer(peers[1].memory, dataB, 4096);

    // Heal: exchange patches
    let patches = peers[0].scan();
    if (patches.length > 0) {
      transport.broadcast(peers[0].peerId, patches);
    }
    transport.flush();

    patches = peers[1].scan();
    if (patches.length > 0) {
      transport.broadcast(peers[1].peerId, patches);
    }
    transport.flush();

    // Verify convergence - each has both writes
    runner.assert(compareBuffers(peers[0].buffer, peers[1].buffer), 'Peers should converge after partition heal');
  });

  // Test 1.5: Variable Data Patterns
  runner.test('Variable Data Patterns - Sequential Writes', async () => {
    const peers = createPeers(2, 64 * 1024);
    const transport = new InMemoryTransport();

    for (const peer of peers) {
      transport.registerPeer(peer.peerId, (message) => {
        peer.applyPatches(message.data);
      });
    }

    // Sequential writes of increasing size
    const baseOffset = 1024;
    for (let i = 0; i < 5; i++) {
      const size = 64 * (i + 1);
      const data = generateRandomData(size);
      writeToBuffer(peers[0].memory, data, baseOffset + i * 256);

      const patches = peers[0].scan();
      transport.broadcast(peers[0].peerId, patches);
      transport.flush();
    }

    runner.assert(compareBuffers(peers[0].memory, peers[1].memory), 'Sequential writes should converge');
  });

  runner.test('Variable Data Patterns - Random Sparse Writes', async () => {
    const peers = createPeers(2, 64 * 1024);
    const transport = new InMemoryTransport();

    for (const peer of peers) {
      transport.registerPeer(peer.peerId, (message) => {
        peer.applyPatches(message.data);
      });
    }

    // Random sparse writes
    for (let i = 0; i < 10; i++) {
      const offset = Math.floor(Math.random() * (64 * 1024 - 256));
      const size = Math.floor(Math.random() * 256) + 1;
      const data = generateRandomData(size);
      writeToBuffer(peers[0].memory, data, offset);

      const patches = peers[0].scan();
      transport.broadcast(peers[0].peerId, patches);
      transport.flush();
    }

    runner.assert(compareBuffers(peers[0].memory, peers[1].memory), 'Random sparse writes should converge');
  });

  runner.test('Variable Data Patterns - Single Byte Updates', async () => {
    const peers = createPeers(2, 64 * 1024);
    const transport = new InMemoryTransport();

    for (const peer of peers) {
      transport.registerPeer(peer.peerId, (message) => {
        peer.applyPatches(message.data);
      });
    }

    // Many single-byte updates
    for (let i = 0; i < 50; i++) {
      const offset = Math.floor(Math.random() * (64 * 1024));
      const data = generateRandomData(1);
      writeToBuffer(peers[0].memory, data, offset);
    }

    const patches = peers[0].scan();
    runner.assert(patches.length > 0, 'Single byte updates should generate patches');

    transport.broadcast(peers[0].peerId, patches);
    transport.flush();

    runner.assert(compareBuffers(peers[0].memory, peers[1].memory), 'Single byte updates should converge');
  });

  // Run all tests
  return await runner.run();
}
