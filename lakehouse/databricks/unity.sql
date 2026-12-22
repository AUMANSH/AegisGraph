CREATE CATALOG IF NOT EXISTS aegis;
CREATE SCHEMA IF NOT EXISTS aegis.bronze;
CREATE SCHEMA IF NOT EXISTS aegis.silver;
CREATE SCHEMA IF NOT EXISTS aegis.gold;
CREATE VOLUME IF NOT EXISTS aegis.bronze.incoming;
CREATE TABLE IF NOT EXISTS aegis.gold.risk (
  supplier_id STRING NOT NULL,
  lead_variance DOUBLE, entropy DOUBLE, elasticity DOUBLE,
  risk_score DOUBLE, breach_rate DOUBLE, shipments BIGINT, updated_at DATE,
  CONSTRAINT risk_pk PRIMARY KEY (supplier_id)
) USING DELTA COMMENT 'Supplier feature table at current snapshot grain';
CREATE TABLE IF NOT EXISTS aegis.gold.throughput (
  facility_id STRING NOT NULL, volume BIGINT, mean_lead DOUBLE,
  shipments BIGINT, updated_at DATE,
  CONSTRAINT throughput_pk PRIMARY KEY (facility_id)
) USING DELTA;
