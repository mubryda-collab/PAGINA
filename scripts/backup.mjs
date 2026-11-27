// Copia de seguridad del contenido editable: artículos, categorías, procedencia de imágenes y uploads.
// Uso: npm run backup  → backups/guiapractica-AAAA-MM-DD.zip  (el repo de GitHub ya guarda el historial; esto es un respaldo extra fuera de GitHub)
import { execFileSync } from 'node:child_process';
import { mkdirSync, existsSync } from 'node:fs';
const date = new Date().toISOString().slice(0, 10);
mkdirSync('backups', { recursive: true });
const out = `backups/guiapractica-${date}.zip`;
const items = ['src/content', 'src/data', 'public/uploads'].filter(existsSync);
execFileSync('zip', ['-r', '-q', out, ...items], { stdio: 'inherit' });
console.log(`Respaldo creado: ${out}`);
