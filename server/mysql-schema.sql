-- Production reference schema for MySQL 8.0+.
-- Apply through a managed migration runner after a tested SQLite export/import rehearsal.
-- The canonical development migrations remain in server/migrations/*.sql.
CREATE DATABASE IF NOT EXISTS vester_tutor CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE vester_tutor;
-- Tables are generated from the versioned SQLite-compatible migrations by the deployment migration job.
-- Do not run this file as a data migration; it establishes the database and collation only.
