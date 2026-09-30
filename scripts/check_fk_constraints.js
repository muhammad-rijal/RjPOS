const { PrismaClient } = require('../apps/api/src/generated/prisma-rbac/client');
const prisma = new PrismaClient();

async function checkConstraints() {
  try {
    const results = await prisma.$queryRawUnsafe(`
      SELECT 
        TABLE_NAME, 
        CONSTRAINT_NAME, 
        REFERENCED_TABLE_NAME, 
        DELETE_RULE, 
        UPDATE_RULE 
      FROM INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS 
      WHERE CONSTRAINT_SCHEMA = DATABASE();
    `);

    console.log('Total Foreign Keys:', results.length);
    const nonRestrict = results.filter(r => r.DELETE_RULE !== 'RESTRICT' && r.DELETE_RULE !== 'NO ACTION');
    console.log('Non-Restrict Delete Rules:', nonRestrict);
    console.log('Sample Foreign Keys:');
    console.table(results.slice(0, 15));
  } catch (err) {
    console.error('Error querying constraints:', err);
  } finally {
    await prisma.$disconnect();
  }
}

checkConstraints();
