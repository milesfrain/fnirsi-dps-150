import { Command } from 'commander';
import { NodeBackend } from '../node/backend.js';

function formatNumber(value, digits = 3) {
	return typeof value === 'number' ? value.toFixed(digits) : 'n/a';
}

export function formatDeviceState(state) {
	const lines = [
		`model: ${state.modelName || 'unknown'}`,
		`firmware: ${state.firmwareVersion || 'unknown'}`,
		`hardware: ${state.hardwareVersion || 'unknown'}`,
		`set voltage: ${formatNumber(state.setVoltage)} V`,
		`set current: ${formatNumber(state.setCurrent)} A`,
		`output voltage: ${formatNumber(state.outputVoltage)} V`,
		`output current: ${formatNumber(state.outputCurrent)} A`,
		`output power: ${formatNumber(state.outputPower)} W`,
		`input voltage: ${formatNumber(state.inputVoltage)} V`,
		`temperature: ${formatNumber(state.temperature, 1)} C`,
		`output: ${state.outputClosed ? 'on' : 'off'}`,
		`mode: ${state.mode || 'unknown'}`,
	];
	return lines.join('\n');
}

async function resolvePortPath(portPath, backend) {
	if (portPath) {
		return portPath;
	}
	const ports = await backend.getPorts();
	if (ports.length === 1) {
		return ports[0].path;
	}
	if (ports.length === 0) {
		throw new Error('No serial ports found. Pass --port <path>.');
	}
	throw new Error(`Multiple serial ports found: ${ports.map((port) => port.path).join(', ')}. Pass --port <path>.`);
}

async function withBackend(command, handler) {
	const backend = command.backendFactory();
	const portPath = await resolvePortPath(command.opts().port, backend);
	await backend.startSerialPort({ path: portPath });
	try {
		return await handler(backend, portPath);
	} finally {
		await backend.stopSerialPort();
	}
}

export function createCli({
	backendFactory = () => new NodeBackend(),
	stdout = process.stdout,
	stderr = process.stderr,
} = {}) {
	const program = new Command();
	program
		.name('fnirsi-dps-150')
		.description('CLI control for the FNIRSI DPS-150 power supply')
		.option('-p, --port <path>', 'serial device path')
		.showHelpAfterError();

	program.backendFactory = backendFactory;
	program.configureOutput({
		writeOut: (text) => stdout.write(text),
		writeErr: (text) => stderr.write(text),
	});

	program
		.command('status')
		.description('Read and print current device state')
		.action(async function () {
			await withBackend(program, async (backend) => {
				const state = await backend.refresh();
				stdout.write(`${formatDeviceState(state)}\n`);
			});
		});

	program
		.command('on')
		.description('Enable output')
		.action(async function () {
			await withBackend(program, async (backend) => {
				await backend.enable();
				const state = await backend.refresh();
				stdout.write(`output: ${state.outputClosed ? 'on' : 'off'}\n`);
			});
		});

	program
		.command('off')
		.description('Disable output')
		.action(async function () {
			await withBackend(program, async (backend) => {
				await backend.disable();
				const state = await backend.refresh();
				stdout.write(`output: ${state.outputClosed ? 'on' : 'off'}\n`);
			});
		});

	program
		.command('set')
		.description('Set voltage or current')
		.argument('<kind>', 'voltage or current')
		.argument('<value>', 'numeric value')
		.action(async function (kind, rawValue) {
			const value = Number(rawValue);
			if (!Number.isFinite(value)) {
				throw new Error(`Invalid numeric value: ${rawValue}`);
			}
			await withBackend(program, async (backend) => {
				if (kind === 'voltage') {
					await backend.setVoltage(value);
				} else if (kind === 'current') {
					await backend.setCurrent(value);
				} else {
					throw new Error(`Unsupported setting: ${kind}`);
				}
				const state = await backend.refresh();
				stdout.write(`${formatDeviceState(state)}\n`);
			});
		});

	program
		.command('watch')
		.description('Poll and print device state continuously')
		.option('-i, --interval <ms>', 'poll interval in milliseconds', '1000')
		.action(async function (options) {
			const backend = program.backendFactory();
			const portPath = await resolvePortPath(program.opts().port, backend);
			const interval = Number(options.interval);
			if (!Number.isFinite(interval) || interval <= 0) {
				throw new Error(`Invalid interval: ${options.interval}`);
			}
			await backend.startSerialPort({ path: portPath });
			const cleanup = async () => {
				process.off('SIGINT', handleSigint);
				await backend.stopSerialPort();
			};
			const handleSigint = async () => {
				await cleanup();
				process.exit(0);
			};
			process.on('SIGINT', handleSigint);
			try {
				await backend.watch(interval, (state) => {
					stdout.write(`${new Date().toISOString()} ${formatNumber(state.outputVoltage)} V ${formatNumber(state.outputCurrent)} A ${formatNumber(state.outputPower)} W ${state.outputClosed ? 'on' : 'off'}\n`);
				});
			} finally {
				await cleanup();
			}
		});

	return program;
}

export async function runCli(argv = process.argv) {
	const program = createCli();
	await program.parseAsync(argv);
}
