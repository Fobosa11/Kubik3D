import fs from 'node:fs';
const data = fs.readFileSync('src/assets/font.json', 'utf8');
fs.writeFileSync('src/assets/font-data.js', '// Сгенерировано tools/ttf2typeface.py — не редактировать вручную.\nexport default ' + data + ';\n');
console.log('written', fs.statSync('src/assets/font-data.js').size, 'bytes');
