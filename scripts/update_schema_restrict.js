const fs = require('fs');
const path = require('path');

const schemaPath = path.join(__dirname, '../prisma/schema.prisma');
let content = fs.readFileSync(schemaPath, 'utf8');

// 1. Replace existing onDelete: Cascade / onDelete: SetNull / onDelete: NoAction with onDelete: Restrict
content = content.replace(/(@relation\([^)]*?)onDelete:\s*\w+([^)]*\))/g, (match, p1, p2) => {
  return p1 + 'onDelete: Restrict' + p2;
});

// 2. For any @relation(fields: ...) that doesn't have onDelete:, add , onDelete: Restrict
const lines = content.split('\n');
const newLines = lines.map(line => {
  if (line.includes('@relation(') && line.includes('fields:') && !line.includes('onDelete:')) {
    // replace the closing paren of @relation(...) with , onDelete: Restrict)
    return line.replace(/(@relation\([^)]+)\)/, '$1, onDelete: Restrict)');
  }
  return line;
});

fs.writeFileSync(schemaPath, newLines.join('\n'), 'utf8');
console.log('Successfully updated prisma/schema.prisma with onDelete: Restrict on all foreign key relations.');
