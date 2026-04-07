import { describe, expect, it, vi } from 'vitest';
import { CURRENT_SET, VOLTAGE_SET } from '../dps-150.js';
import { NodeBackend } from '../node/backend.js';

class FakeDPS {
	constructor(port, callback) {
		this.port = port;
		this.callback = callback;
		this.start = vi.fn(async () => {
			this.callback({
				modelName: 'DPS-150',
				setVoltage: 5,
				setCurrent: 1,
				outputClosed: false,
			});
		});
		this.stop = vi.fn(async () => {});
		this.getAll = vi.fn(async () => {
			this.callback({ outputVoltage: 5, outputCurrent: 1, outputPower: 5 });
		});
		this.enable = vi.fn(async () => {
			this.callback({ outputClosed: true });
		});
		this.disable = vi.fn(async () => {
			this.callback({ outputClosed: false });
		});
		this.setFloatValue = vi.fn(async (type, value) => {
			if (type === VOLTAGE_SET) {
				this.callback({ setVoltage: value });
			}
			if (type === CURRENT_SET) {
				this.callback({ setCurrent: value });
			}
		});
	}
}

describe('NodeBackend', () => {
	it('starts DPS and refreshes merged device state', async () => {
		const backend = new NodeBackend({
			portFactory: vi.fn(() => ({ path: '/dev/ttyUSB0' })),
			listPorts: vi.fn(async () => [{ path: '/dev/ttyUSB0' }]),
			dpsFactory: (port, callback) => new FakeDPS(port, callback),
		});

		await backend.startSerialPort({ path: '/dev/ttyUSB0' });
		const state = await backend.refresh();

		expect(state).toMatchObject({
			modelName: 'DPS-150',
			setVoltage: 5,
			setCurrent: 1,
			outputVoltage: 5,
			outputCurrent: 1,
			outputPower: 5,
		});
	});

	it('maps high-level voltage and current setters to DPS registers', async () => {
		let dps;
		const backend = new NodeBackend({
			portFactory: () => ({ path: '/dev/ttyUSB0' }),
			listPorts: vi.fn(async () => [{ path: '/dev/ttyUSB0' }]),
			dpsFactory: (port, callback) => {
				dps = new FakeDPS(port, callback);
				return dps;
			},
		});

		await backend.startSerialPort({ path: '/dev/ttyUSB0' });
		await backend.setVoltage(12.3);
		await backend.setCurrent(2.5);

		expect(dps.setFloatValue).toHaveBeenCalledWith(VOLTAGE_SET, 12.3);
		expect(dps.setFloatValue).toHaveBeenCalledWith(CURRENT_SET, 2.5);
	});

	it('stops the DPS session cleanly', async () => {
		let dps;
		const backend = new NodeBackend({
			portFactory: () => ({ path: '/dev/ttyUSB0' }),
			listPorts: vi.fn(async () => [{ path: '/dev/ttyUSB0' }]),
			dpsFactory: (port, callback) => {
				dps = new FakeDPS(port, callback);
				return dps;
			},
		});

		await backend.startSerialPort({ path: '/dev/ttyUSB0' });
		await backend.stopSerialPort();

		expect(dps.stop).toHaveBeenCalled();
		expect(backend.dps).toBeNull();
	});
});
