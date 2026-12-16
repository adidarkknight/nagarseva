# Indore (IND) Ward Boundary Sources

- **Current status**: `data_quality: "synthetic"` (9 contiguous demo grid wards centered on `22.7196, 75.8577`).
- **How to upgrade to real municipal boundaries**: Replace `wards.geojson` with official Indore Municipal Corporation (IMC) / Datameet / OSM ward polygons (EPSG:4326), keeping `ward_number`, `name`, `zone_code`, and setting `data_quality: "real"`.
