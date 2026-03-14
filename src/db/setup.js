require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
const fs = require('fs');
const path = require('path');
const { pool } = require('../config/database');
const { generateInstancesNow } = require('../services/scheduler');

async function setup() {
  const reset = process.argv.includes('--reset');

  try {
    console.log('Connecting to database...');

    if (reset) {
      console.log('Dropping all tables...');
      await pool.query(`
        DROP SCHEMA public CASCADE;
        CREATE SCHEMA public;
        GRANT ALL ON SCHEMA public TO postgres;
        GRANT ALL ON SCHEMA public TO public;
      `);
    }

    console.log('Running schema...');
    const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    await pool.query(schema);
    console.log('Schema created successfully');

    console.log('Running seed data...');
    const seed = fs.readFileSync(path.join(__dirname, 'seed.sql'), 'utf8');
    await pool.query(seed);
    console.log('Seed data inserted');

    console.log('Generating class instances for next 14 days...');
    const created = await generateInstancesNow();
    console.log(`Created ${created} class instances`);

    console.log('\nDatabase setup complete!');
    console.log('Admin login: admin@mova.app / admin123');

  } catch (err) {
    console.error('Setup error:', err.message);
    if (err.message.includes('already exists')) {
      console.log('\nTables already exist. Use --reset to drop and recreate.');
    }
    process.exit(1);
  } finally {
    await pool.end();
  }
}

setup();
