-- Auto-initialization script for RjPOS MySQL Production Container
-- Uses variables from environment or defaults
ALTER USER IF EXISTS 'rjpos'@'%' IDENTIFIED WITH mysql_native_password BY 'RootProdSecret123!';
ALTER USER IF EXISTS 'root'@'%' IDENTIFIED WITH mysql_native_password BY 'RootProdSecret123!';
FLUSH PRIVILEGES;
