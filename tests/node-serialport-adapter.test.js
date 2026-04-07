import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { NodeSerialPortAdapter } from '../node/serialport-adapter.js';

class FakeSerialPort extends EventEmitter {
	constructor() {
		super();
		this.isOpen = false;
		this.writes = [];
	}

	open(callback) {
		this.isOpen = true;
		callback(null);
	}

	close(callback) {
		this.isOpen = false;
		this.emit('close');
		callback(null);
	}

	write(data, callback) {
		this.writes.push(new Uint8Array(data));
		callback(null);
	}

	drain(callback) {
		callback(null);
	}

	off(event, listener) {
		this.removeListener(event, listener);
		return this;
	}
}

describe('NodeSerialPortAdapter', () => {
	it('reads serial data through a WebSerial-like reader', async () => {
		const serialPort = new FakeSerialPort();
		const adapter = new NodeSerialPortAdapter(serialPort, { path: '/dev/ttyUSB0' });

		await adapter.open({ baudRate: 115200 });
		const reader = adapter.readable.getReader();
		serialPort.emit('data', Uint8Array.from([1, 2, 3]));

		await expect(reader.read()).resolves.toEqual({
			value: Uint8Array.from([1, 2, 3]),
			done: false,
		});
		expect(adapter.getInfo()).toEqual({ path: '/dev/ttyUSB0' });
		reader.releaseLock();
	});

	it('writes data through a WebSerial-like writer', async () => {
		const serialPort = new FakeSerialPort();
		const adapter = new NodeSerialPortAdapter(serialPort);

		await adapter.open({ baudRate: 115200 });
		const writer = adapter.writable.getWriter();
		await writer.write(Uint8Array.from([0xf1, 0xa1]));

		expect(serialPort.writes).toEqual([Uint8Array.from([0xf1, 0xa1])]);
		writer.releaseLock();
	});

	it('ends pending reads when the adapter closes', async () => {
		const serialPort = new FakeSerialPort();
		const adapter = new NodeSerialPortAdapter(serialPort);

		await adapter.open({ baudRate: 115200 });
		const reader = adapter.readable.getReader();
		const pendingRead = reader.read();

		await adapter.close();

		await expect(pendingRead).resolves.toEqual({ value: undefined, done: true });
		reader.releaseLock();
	});
});
