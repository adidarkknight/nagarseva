# Bhopal (BPL) Ward Boundary Sources

- **Current status**: `data_quality: "synthetic"` (9 contiguous demo grid wards centered on `23.2599, 77.4126`).
- **How to upgrade to real municipal boundaries**: Replace `wards.geojson` with official Bhopal Municipal Corporation (BMC) / Datameet / OSM ward polygons (EPSG:4326), keeping `ward_number`, `name`, `zone_code`, and setting `data_quality: "real"`.
