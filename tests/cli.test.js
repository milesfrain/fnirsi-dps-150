import { describe, expect, it, vi } from 'vitest';
import { createCli, formatDeviceState } from '../cli/index.js';

function createOutputBuffer() {
	let text = '';
	return {
		stream: {
			write(chunk) {
				text += chunk;
			},
		},
		read() {
			return text;
		},
	};
}

class FakeBackend {
	constructor() {
		this.startSerialPort = vi.fn(async () => {});
		this.stopSerialPort = vi.fn(async () => {});
		this.getPorts = vi.fn(async () => [{ path: '/dev/ttyUSB0' }]);
		this.refresh = vi.fn(async () => ({
			modelName: 'DPS-150',
			firmwareVersion: 'v1.0',
			hardwareVersion: 'v1.1',
			setVoltage: 12,
			setCurrent: 1.5,
			outputVoltage: 12,
			outputCurrent: 1.2,
			outputPower: 14.4,
			inputVoltage: 20,
			temperature: 32,
			outputClosed: true,
			mode: 'CV',
		}));
		this.enable = vi.fn(async () => {});
		this.disable = vi.fn(async () => {});
		this.setVoltage = vi.fn(async () => {});
		this.setCurrent = vi.fn(async () => {});
	}
}

describe('CLI', () => {
	it('formats human-readable device state', () => {
		expect(formatDeviceState({ outputClosed: false, mode: 'CC' })).toContain('output: off');
		expect(formatDeviceState({ outputClosed: false, mode: 'CC' })).toContain('mode: CC');
	});

	it('prints status output using an auto-detected port', async () => {
		const stdout = createOutputBuffer();
		const stderr = createOutputBuffer();
		const backend = new FakeBackend();
		const program = createCli({
			backendFactory: () => backend,
			stdout: stdout.stream,
			stderr: stderr.stream,
		});

		await program.parseAsync(['node', 'fnirsi-dps-150', 'status']);

		expect(backend.getPorts).toHaveBeenCalled();
		expect(backend.startSerialPort).toHaveBeenCalledWith({ path: '/dev/ttyUSB0' });
		expect(stdout.read()).toContain('model: DPS-150');
		expect(stderr.read()).toBe('');
	});

	it('routes set voltage to the backend', async () => {
		const stdout = createOutputBuffer();
		const backend = new FakeBackend();
		const program = createCli({
			backendFactory: () => backend,
			stdout: stdout.stream,
			stderr: createOutputBuffer().stream,
		});

		await program.parseAsync(['node', 'fnirsi-dps-150', '--port', '/dev/custom', 'set', 'voltage', '13.2']);

		expect(backend.startSerialPort).toHaveBeenCalledWith({ path: '/dev/custom' });
		expect(backend.setVoltage).toHaveBeenCalledWith(13.2);
		expect(stdout.read()).toContain('set voltage: 12.000 V');
	});

	it('rejects unsupported set kinds', async () => {
		const program = createCli({
			backendFactory: () => new FakeBackend(),
			stdout: createOutputBuffer().stream,
			stderr: createOutputBuffer().stream,
		});

		await expect(program.parseAsync(['node', 'fnirsi-dps-150', 'set', 'power', '10'])).rejects.toThrow('Unsupported setting: power');
	});
});
