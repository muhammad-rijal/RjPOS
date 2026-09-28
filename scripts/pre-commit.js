const { execSync } = require('child_process');

console.log('🚀  Executing RjPOS Git Pre-Commit Quality Gate...\n');

try {
  console.log('1️⃣   Running TypeScript typecheck...');
  execSync('npm run typecheck', { stdio: 'inherit' });

  console.log('\n2️⃣   Running Security & SAST Static Analysis...');
  execSync('npm --workspace apps/api run scan:security', { stdio: 'inherit' });

  console.log('\n✅  Pre-Commit Quality Gate passed! Proceeding with commit.\n');
} catch (err) {
  console.error('\n❌  Pre-Commit Quality Gate failed! Fix errors before committing.');
  process.exit(1);
}
