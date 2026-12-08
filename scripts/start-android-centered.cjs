// Inicio local del emulador de pruebas; no compila ni modifica datos financieros.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');

const root = path.resolve(__dirname, '..');
const execute = promisify(execFile);
// Medidas verificadas en la laptop actual: 1920 × 1080, escala de Windows 125 %.
const preview = { avd: 'Medium_Phone_API_37.0', x: 606, y: 116, scale: '0.250000' };
const properties = fs.readFileSync(path.join(root, 'android/local.properties'), 'utf8');
const sdk = properties
  .match(/^sdk\.dir=(.+)$/m)?.[1]
  .trim()
  .replace(/\\\\/g, '\\')
  .replace(/\\:/g, ':');
if (!sdk) throw new Error('Configura sdk.dir desde Android Studio antes de abrir la vista previa.');
const adb = path.join(sdk, 'platform-tools/adb.exe');
const emulator = path.join(sdk, 'emulator/emulator.exe');

/** Ejecuta ADB sobre el único emulador, nunca sobre un teléfono físico. */
async function runAdb(...args) {
  const result = await execute(adb, args, { windowsHide: true, timeout: 10000 });
  return result.stdout.trim();
}

/** Reaplica la posición antes del arranque: API 37 restablece su INI al salir. */
function preparePosition() {
  const profile = process.env.USERPROFILE || os.homedir();
  const avdRoot = path.join(profile, '.android/avd');
  const metadata = fs.readFileSync(path.join(avdRoot, preview.avd + '.ini'), 'utf8');
  const directory = metadata.match(/^path=(.+)$/m)?.[1].trim();
  if (!directory) throw new Error('No se encontró la ruta del dispositivo virtual de pruebas.');
  const filename = path.join(directory, 'emulator-user.ini');
  let content = fs.readFileSync(filename, 'utf8');
  for (const [key, value] of Object.entries({ x: preview.x, y: preview.y, scale: preview.scale })) {
    content = content.replace(
      new RegExp('^window\\.' + key + '\\s*=.*$', 'm'),
      'window.' + key + ' = ' + value,
    );
  }
  fs.writeFileSync(filename, content);
}

/** La espera de arranque no cambia permisos, cuentas ni almacenamiento de la app. */
async function waitForBoot() {
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    try {
      if ((await runAdb('-e', 'shell', 'getprop', 'sys.boot_completed')) === '1') return;
    } catch {
      // ADB puede informar «offline» mientras arranca el emulador; se reconsulta con límite.
    }
    await new Promise((resolve) => setTimeout(resolve, 750));
  }
  throw new Error('Android no terminó de arrancar. Revisa el dispositivo virtual en Studio.');
}

async function main() {
  if (!fs.existsSync(adb) || !fs.existsSync(emulator)) {
    throw new Error('Faltan Emulator o Platform Tools en el SDK.');
  }
  const devices = (await runAdb('devices'))
    .split(/\r?\n/)
    .filter((line) => /^emulator-\d+\s/.test(line));
  if (devices.length > 1) throw new Error('Deja abierto solo el emulador de MiBolsillo.');
  if (!devices.length) {
    preparePosition();
    const child = spawn(emulator, ['-avd', preview.avd, '-no-boot-anim'], {
      stdio: 'ignore',
      detached: true,
      windowsHide: true,
    });
    child.on('error', () => {
      console.error('No se pudo iniciar Android Emulator.');
      process.exitCode = 1;
    });
    child.unref();
  }
  await waitForBoot();
  if ((await runAdb('-e', 'emu', 'avd', 'name')).split(/\r?\n/)[0].trim() !== preview.avd) {
    throw new Error('El emulador abierto no corresponde a esta prueba.');
  }
  await runAdb('-e', 'shell', 'am', 'start', '-W', '-n', 'com.mibolsillo.app/.MainActivity');
  console.log(
    'MiBolsillo abierto. Mantén encendido el servidor HTTPS temporal para usar la cuenta de pruebas.',
  );
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
