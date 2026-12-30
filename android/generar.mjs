/**
 * Crea el proyecto de Android de la app de Google Play a partir de twa-manifest.json, con las plantillas de Bubblewrap (Google).
 * La app solo abre la guía publicada: no lleva páginas dentro. Uso: node android/generar.mjs <carpeta de destino>
 * Lo lanza .github/workflows/app-android.yml, que instala antes @bubblewrap/core. Cómo se publica: README, «La app de Google Play».
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import core from '@bubblewrap/core';

const { ConsoleLog, TwaGenerator, TwaManifest } = core;
const out = path.resolve(process.argv[2] || 'android/proyecto');
const data = JSON.parse(await readFile(new URL('twa-manifest.json', import.meta.url), 'utf8'));
await mkdir(out, { recursive: true });
await new TwaGenerator().createTwaProject(out, new TwaManifest(data), new ConsoleLog('android'));
// La plantilla pide las bibliotecas a jcenter(), que cerró.
const gradle = path.join(out, 'build.gradle');
await writeFile(gradle, (await readFile(gradle, 'utf8')).replaceAll('jcenter()', 'mavenCentral()'));
console.log(`${data.packageId} ${data.appVersion} (${data.appVersionCode}) → ${out}`);
