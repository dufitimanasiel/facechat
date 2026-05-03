const fs = require('fs');
const path = require('path');
const db = require('../config/database');

async function runMigration() {
  try {
    console.log('Running AI Monitoring migration...');
    
    const sqlPath = path.join(__dirname, '../../database/schema.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    
    // Extract only AI monitoring tables from schema.sql
    const aiMonitoringSection = sql.split('-- ============================================================\n-- AI Security Monitoring System Tables\n-- ============================================================')[1];
    
    if (!aiMonitoringSection) {
      throw new Error('AI Monitoring section not found in schema.sql');
    }
    
    // Split SQL into individual statements
    const statements = aiMonitoringSection.split(';').filter(stmt => stmt.trim());
    
    for (const statement of statements) {
      if (statement.trim()) {
        try {
          await db.query(statement);
          console.log('✓ Executed statement');
        } catch (error) {
          if (error.code !== 'ER_TABLE_EXISTS_ERROR' && error.code !== 'ER_DUP_KEYNAME') {
            console.error('Error executing statement:', error.message);
          }
        }
      }
    }
    
    console.log('✓ AI Monitoring migration completed successfully');
    process.exit(0);
  } catch (error) {
    console.error('Migration failed:', error);
    process.exit(1);
  }
}

runMigration();
