const fs = require('fs');
const content = fs.readFileSync('apps/web/app/pos/page.tsx', 'utf8');
const lines = content.split('\n');

const messages = new Set();
lines.forEach(l => {
  const match = l.match(/showNotification\s*\(\s*['"](success|error|warning|info)['"]\s*,\s*([^)]+)\)/);
  if (match) {
    const raw = match[2].trim();
    if (raw.startsWith("'") || raw.startsWith('"')) {
      messages.add(raw.slice(1, -1));
    }
  }
});

console.log('Total unique notification literals in pos/page.tsx:', messages.size);
Array.from(messages).forEach(m => console.log('  -', m));

