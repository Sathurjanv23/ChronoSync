-- Create separate test database alongside default demo/development database
SELECT 'CREATE DATABASE chronosync_test OWNER chronosync'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'chronosync_test')\gexec
