-- Auto-initialization script for RjPOS MySQL Staging Container
ALTER USER IF EXISTS 'rjpos_staging'@'%' IDENTIFIED WITH mysql_native_password BY 'StagingSecret123!';
ALTER USER IF EXISTS 'root'@'%' IDENTIFIED WITH mysql_native_password BY 'RootStagingSecret123!';
FLUSH PRIVILEGES;
