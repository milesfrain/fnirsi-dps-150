WebSerial / JavaScript implementation for FNIRSI - DPS-150 
=========================================================

<img src="./docs/demo.png">

[![Demo on YouTube](https://img.youtube.com/vi/_RqsPEhD9YM/0.jpg)](https://www.youtube.com/watch?v=_RqsPEhD9YM )


This is a simple implementation of the FNIRSI - DPS-150 protocol in JavaScript. It is intended to be used with the WebSerial API, which is currently only available in Chrome.

The repository now also includes a small Node.js CLI for basic device control over a serial port.

https://www.fnirsi.com/products/dps-150

## FNIRSI - DPS-150 

The FNIRSI - DPS-150 is a CNC power supply working with USB-PD.

This power supply can be controlled via USB. Officially, however, only software for Windows is provided.

## Project File Structure

This project consists of the following main files and directories:

- **dps-150.js**  
  JavaScript implementation of the FNIRSI DPS-150 protocol. Handles serial communication, command construction, and parsing.

- **index.html**  
  The main web application interface. Provides the UI for interacting with the power supply via the browser.

- **script.js**  
  Contains the frontend logic, including device connection, UI state management, and data visualization.

- **worker.js**  
  Runs as a Web Worker to handle background serial communication and device control, using Comlink for messaging.

This structure separates protocol logic, UI, and background processing for maintainability and clarity.

```mermaid
---
config:
  theme: 'base'
  themeVariables:
    fontFamily: "Noto Sans"
    primaryColor: '#073359'
    primaryTextColor: '#fff'
    primaryBorderColor: '#333'
    lineColor: '#333'
    secondaryColor: '#006100'
    textColor: '#333'
---
sequenceDiagram
    actor User as User
    participant Frontend as Frontend (script.js)
    participant Worker as Worker (worker.js)
    participant Device as Device (DPS-150)

    User->>Frontend: UI operation (connect/get/set)
    Frontend->>Worker: Send command via Comlink
    Worker->>Device: Send command via Serial
    Device-->>Worker: Response data (Serial)
    Worker-->>Frontend: Response data via Comlink
    Frontend-->>User: Update UI / Show data
```

## Getting Started

To run this project locally, simply start a static file server in the project root. For example, using [serve](https://www.npmjs.com/package/serve):

```sh
npx serve .
```

Then open the displayed local URL in Google Chrome.

## Node CLI

Install dependencies:

```sh
npm install
```

Run the CLI with a specific serial device path:

```sh
node ./bin/fnirsi-dps-150.js --port /dev/ttyUSB0 status
node ./bin/fnirsi-dps-150.js --port /dev/ttyUSB0 on
node ./bin/fnirsi-dps-150.js --port /dev/ttyUSB0 off
node ./bin/fnirsi-dps-150.js --port /dev/ttyUSB0 set voltage 12.0
node ./bin/fnirsi-dps-150.js --port /dev/ttyUSB0 set current 1.5
node ./bin/fnirsi-dps-150.js --port /dev/ttyUSB0 watch
```

If exactly one serial port is available, `--port` can be omitted and the CLI will select it automatically.

Available commands:

- `status` prints the current device state.
- `on` enables the output.
- `off` disables the output.
- `set voltage <value>` updates the voltage setpoint.
- `set current <value>` updates the current setpoint.
- `watch` polls and prints live output readings until interrupted.

## Protocol

*All of this is speculative and not accurate.*

The protocol is via serial communication. The command has the following format for both input and output.


| byte | description |
|------|-------------|
|    0 | start byte 0xf1 (out) or 0xf0 (in) |
|    1 | command |
|    2 | type |
|    3 | length of data |
|  4-n | data |
|    n | checksum |

all `float` value is in little-endian format.

### Command

| byte | decimal | description |
|------|---------|-------------|
| 0xa1 |     161 | get value   |
| 0xb0 |     176 | ?           |
| 0xb1 |     177 | set value |
| 0xc0 |     192 | ? |
| 0xc1 |     193 | connection? |


### Calculation of the checksum

```
checksum = (bytes[2] + bytes[3] ... bytes[n-1]) % 256
```
