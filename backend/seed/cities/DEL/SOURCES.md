# Delhi (DEL) Ward Boundary Sources

- **Current status**: `data_quality: "synthetic"` (9 contiguous demo grid wards centered on `28.6139, 77.209`).
- **How to upgrade to real municipal boundaries**: Replace `wards.geojson` with official Municipal Corporation of Delhi (MCD); NDMC and Delhi Jal Board where relevant / Datameet / OSM ward polygons (EPSG:4326), keeping `ward_number`, `name`, `zone_code`, and setting `data_quality: "real"`.
