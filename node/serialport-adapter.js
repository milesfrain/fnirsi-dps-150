import { SerialPort } from 'serialport';

function deferred() {
	let resolve;
	let reject;
	const promise = new Promise((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

class ReadQueue {
	constructor() {
		this.chunks = [];
		this.waiters = [];
		this.ended = false;
		this.error = null;
	}

	push(chunk) {
		if (this.ended || this.error) {
			return;
		}
		if (this.waiters.length) {
			this.waiters.shift().resolve({ value: new Uint8Array(chunk), done: false });
			return;
		}
		this.chunks.push(new Uint8Array(chunk));
	}

	end() {
		if (this.ended) {
			return;
		}
		this.ended = true;
		for (const waiter of this.waiters.splice(0)) {
			waiter.resolve({ value: undefined, done: true });
		}
	}

	reject(error) {
		this.error = error;
		for (const waiter of this.waiters.splice(0)) {
			waiter.reject(error);
		}
	}

	async read() {
		if (this.error) {
			throw this.error;
		}
		if (this.chunks.length) {
			return { value: this.chunks.shift(), done: false };
		}
		if (this.ended) {
			return { value: undefined, done: true };
		}
		const waiter = deferred();
		this.waiters.push(waiter);
		return waiter.promise;
	}

	cancel() {
		this.end();
	}
}

function callbackPromise(fn) {
	return new Promise((resolve, reject) => {
		fn((error, result) => {
			if (error) {
				reject(error);
				return;
			}
			resolve(result);
		});
	});
}

export class NodeSerialPortAdapter {
	constructor(serialPort, info = {}) {
		this.serialPort = serialPort;
		this.info = info;
		this.readQueue = new ReadQueue();
		this.handleData = (chunk) => this.readQueue.push(chunk);
		this.handleClose = () => this.readQueue.end();
		this.handleError = (error) => this.readQueue.reject(error);
		this.readerLocked = false;
		this.writerLocked = false;
		this.readable = {
			getReader: () => {
				if (this.readerLocked) {
					throw new Error('Reader already locked');
				}
				this.readerLocked = true;
				return {
					read: () => this.readQueue.read(),
					cancel: async () => {
						this.readQueue.cancel();
					},
					releaseLock: () => {
						this.readerLocked = false;
					},
				};
			},
		};
		this.writable = {
			getWriter: () => {
				if (this.writerLocked) {
					throw new Error('Writer already locked');
				}
				this.writerLocked = true;
				return {
					write: async (data) => {
						await callbackPromise((cb) => {
							this.serialPort.write(Buffer.from(data), cb);
						});
						if (typeof this.serialPort.drain === 'function') {
							await callbackPromise((cb) => {
								this.serialPort.drain(cb);
							});
						}
					},
					releaseLock: () => {
						this.writerLocked = false;
					},
				};
			},
		};
	}

	getInfo() {
		return this.info;
	}

	async open(options) {
		if (this.serialPort.isOpen) {
			return;
		}
		this.serialPort.on('data', this.handleData);
		this.serialPort.on('close', this.handleClose);
		this.serialPort.on('error', this.handleError);
		this.openOptions = options;
		await callbackPromise((cb) => {
			this.serialPort.open(cb);
		});
	}

	async close() {
		if (!this.serialPort.isOpen) {
			return;
		}
		this.serialPort.off('data', this.handleData);
		this.serialPort.off('close', this.handleClose);
		this.serialPort.off('error', this.handleError);
		await callbackPromise((cb) => {
			this.serialPort.close(cb);
		});
		this.readQueue.end();
	}
}

export async function listSerialPorts() {
	return await SerialPort.list();
}

export function createSerialPortAdapter(path) {
	const serialPort = new SerialPort({
		path,
		autoOpen: false,
		baudRate: 115200,
		dataBits: 8,
		stopBits: 1,
		parity: 'none',
		rtscts: true,
	});
	return new NodeSerialPortAdapter(serialPort, { path });
}
