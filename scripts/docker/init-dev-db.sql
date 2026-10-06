-- Auto-initialization script for RjPOS MySQL Development Container
-- Ensures users are created with mysql_native_password for seamless Prisma connectivity
ALTER USER IF EXISTS 'rjpos_dev'@'%' IDENTIFIED WITH mysql_native_password BY 'devpassword123';
ALTER USER IF EXISTS 'root'@'%' IDENTIFIED WITH mysql_native_password BY 'devrootpassword123';
FLUSH PRIVILEGES;
