import { DPS150, CURRENT_SET, VOLTAGE_SET } from '../dps-150.js';
import { createSerialPortAdapter, listSerialPorts } from './serialport-adapter.js';

function sleep(ms) {
	return new Promise((resolve) => {
		setTimeout(resolve, ms);
	});
}

export class NodeBackend {
	constructor({
		portFactory = createSerialPortAdapter,
		listPorts = listSerialPorts,
		dpsFactory = (port, callback) => new DPS150(port, callback),
	} = {}) {
		this.portFactory = portFactory;
		this.listPorts = listPorts;
		this.dpsFactory = dpsFactory;
		this.deviceState = {};
		this.updateWaiters = [];
		this.callback = null;
		this.dps = null;
	}

	async getPorts() {
		return await this.listPorts();
	}

	async startSerialPort(opts, callback) {
		if (!opts?.path) {
			throw new Error('Serial port path is required');
		}
		this.callback = callback;
		this.port = this.portFactory(opts.path);
		this.dps = this.dpsFactory(this.port, (data) => {
			if (!data) {
				return;
			}
			Object.assign(this.deviceState, data);
			for (const waiter of this.updateWaiters.splice(0)) {
				waiter.resolve({ ...this.deviceState });
			}
			if (this.callback) {
				this.callback(data);
			}
		});
		await this.dps.start();
	}

	async stopSerialPort() {
		if (!this.dps) {
			return;
		}
		await this.dps.stop();
		this.dps = null;
		this.port = null;
	}

	waitForNextUpdate(timeout = 500) {
		return new Promise((resolve) => {
			const timer = setTimeout(() => {
				this.updateWaiters = this.updateWaiters.filter((waiter) => waiter.resolve !== resolveUpdate);
				resolve({ ...this.deviceState });
			}, timeout);

			const resolveUpdate = (value) => {
				clearTimeout(timer);
				resolve(value);
			};

			this.updateWaiters.push({ resolve: resolveUpdate });
		});
	}

	async refresh(timeout = 500) {
		const waitForUpdate = this.waitForNextUpdate(timeout);
		await this.dps.getAll();
		return await waitForUpdate;
	}

	async enable() {
		await this.dps.enable();
	}

	async disable() {
		await this.dps.disable();
	}

	async setVoltage(value) {
		await this.dps.setFloatValue(VOLTAGE_SET, value);
	}

	async setCurrent(value) {
		await this.dps.setFloatValue(CURRENT_SET, value);
	}

	async watch(interval = 1000, onUpdate) {
		while (true) {
			const snapshot = await this.refresh();
			onUpdate(snapshot);
			await sleep(interval);
		}
	}
}
