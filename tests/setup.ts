import { config } from 'dotenv';

// Tests always use the separate test database, never the development one.
config({ path: '.env.test', override: true });
