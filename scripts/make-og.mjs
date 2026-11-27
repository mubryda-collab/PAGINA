// Genera public/og-default.png (las redes sociales no muestran bien imágenes SVG en Open Graph).
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
await sharp(readFileSync('public/og-default.svg')).png().toFile('public/og-default.png');
console.log('public/og-default.png generado');
