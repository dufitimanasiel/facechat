const fs = require('fs');
const path = require('path');
const db = require('../config/database');

async function runMigration() {
  try {
    console.log('Running AI Monitoring migration...');
    
    const sqlPath = path.join(__dirname, '../../database/supabase.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');

    const marker = '-- SECTION: AI_SECURITY_MONITORING';
    const start = sql.indexOf(marker);
    if (start === -1) {
      throw new Error(`AI Monitoring section not found in supabase.sql (expected marker: ${marker})`);
    }
    const aiMonitoringSection = sql.slice(start);
    
    // Split SQL into individual statements
    const statements = aiMonitoringSection.split(';').filter(stmt => stmt.trim());
    
    for (const statement of statements) {
      if (statement.trim()) {
        try {
          await db.query(statement);
          console.log('✓ Executed statement');
        } catch (error) {
          if (error.code !== '42P07' && error.code !== '42710') {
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
