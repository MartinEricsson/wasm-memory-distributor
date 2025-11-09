/**
 * In-memory message transport for simulating multi-peer communication
 * Allows injecting delays and packet loss for stress testing
 */

export class InMemoryTransport {
    constructor(config = {}) {
        this.peers = new Map(); // peerId -> queue of messages
        this.config = {
            delay: config.delay || 0, // ms delay per message
            lossRate: config.lossRate || 0, // 0-1, probability of dropping message
            ...config
        };
        this.messageLog = []; // for debugging
    }

    /**
     * Register a peer to receive messages
     * @param {string} peerId - Unique peer identifier
     * @param {Function} handler - Function to handle received messages
     */
    registerPeer(peerId, handler) {
        if (this.peers.has(peerId)) {
            throw new Error(`Peer ${peerId} already registered`);
        }
        this.peers.set(peerId, {
            handler,
            messageQueue: [],
            processing: false
        });
    }

    /**
     * Send a message from one peer to all other peers
     * @param {string} senderId - ID of sending peer
     * @param {any} message - Message to send
     */
    broadcast(senderId, message) {
        for (const [peerId] of this.peers.entries()) {
            if (peerId !== senderId) {
                this._queueMessage(peerId, { from: senderId, data: message });
            }
        }
    }    /**
     * Send a message from one peer to another
     * @param {string} senderId - ID of sending peer
     * @param {string} receiverId - ID of receiving peer
     * @param {any} message - Message to send
     */
    send(senderId, receiverId, message) {
        if (!this.peers.has(receiverId)) {
            throw new Error(`Peer ${receiverId} not registered`);
        }
        this._queueMessage(receiverId, { from: senderId, data: message });
    }

    /**
     * Queue a message for delivery
     * @private
     */
    _queueMessage(peerId, message) {
        // Simulate packet loss
        if (Math.random() < this.config.lossRate) {
            this.messageLog.push({ type: 'dropped', peerId, message, time: Date.now() });
            return;
        }

        const peer = this.peers.get(peerId);
        peer.messageQueue.push(message);
        this.messageLog.push({ type: 'queued', peerId, message, time: Date.now() });

        // Process immediately if no delay, otherwise schedule
        if (this.config.delay === 0) {
            this._processMessages(peerId);
        } else {
            setTimeout(() => this._processMessages(peerId), this.config.delay);
        }
    }

    /**
     * Process all queued messages for a peer
     * @private
     */
    _processMessages(peerId) {
        const peer = this.peers.get(peerId);
        if (peer.processing || peer.messageQueue.length === 0) {
            return;
        }

        peer.processing = true;
        while (peer.messageQueue.length > 0) {
            const message = peer.messageQueue.shift();
            try {
                this.messageLog.push({ type: 'delivered', peerId, message, time: Date.now() });
                peer.handler(message);
            } catch (error) {
                this.messageLog.push({ type: 'error', peerId, error, time: Date.now() });
                console.error(`Error processing message for peer ${peerId}:`, error);
            }
        }
        peer.processing = false;
    }

    /**
     * Flush all pending messages synchronously (for deterministic testing)
     */
    flush() {
        let iterations = 0;
        const maxIterations = 1000; // prevent infinite loops

        while (this._hasPendingMessages() && iterations < maxIterations) {
            for (const [peerId] of this.peers.entries()) {
                this._processMessages(peerId);
            }
            iterations++;
        }

        if (iterations >= maxIterations) {
            console.warn('Transport flush reached max iterations - possible deadlock');
        }
    }

    /**
     * Check if any peer has pending messages
     * @private
     */
    _hasPendingMessages() {
        for (const peer of this.peers.values()) {
            if (peer.messageQueue.length > 0) {
                return true;
            }
        }
        return false;
    }

    /**
     * Get statistics about message delivery
     */
    getStats() {
        const stats = {
            total: this.messageLog.length,
            delivered: 0,
            queued: 0,
            dropped: 0,
            errors: 0
        };

        for (const entry of this.messageLog) {
            stats[entry.type] = (stats[entry.type] || 0) + 1;
        }

        return stats;
    }

    /**
     * Clear all state for a fresh test
     */
    reset() {
        for (const peer of this.peers.values()) {
            peer.messageQueue = [];
            peer.processing = false;
        }
        this.messageLog = [];
    }

    /**
     * Get message log for debugging
     */
    getMessageLog() {
        return this.messageLog;
    }

    /**
     * Unregister a peer
     */
    unregisterPeer(peerId) {
        this.peers.delete(peerId);
    }
}
