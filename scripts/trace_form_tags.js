const fs = require('fs');
const content = fs.readFileSync('apps/web/app/restaurant/stations/page.tsx', 'utf8');
const lines = content.split('\n');

// Let's inspect between lines 1878 and 2740
// We will look for <div> and </div> and <section> etc.
let openDivs = [];
for (let i = 1877; i < 2740; i++) {
  const line = lines[i];
  // Count '<div' and '</div'
  const opens = (line.match(/<div(\s|>)/g) || []).length;
  const closes = (line.match(/<\/div>/g) || []).length;
  for (let o = 0; o < opens; o++) openDivs.push(i + 1);
  for (let c = 0; c < closes; c++) {
    if (openDivs.length === 0) {
      console.log('Extra </div> at line', i + 1);
    } else {
      openDivs.pop();
    }
  }
}
console.log('Unclosed <div> count:', openDivs.length);
console.log('Lines where unclosed <div> opened:', openDivs);

