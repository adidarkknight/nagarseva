# Mumbai (MUM) Ward Boundary Sources

- **Current status**: `data_quality: "synthetic"` (9 contiguous demo grid wards centered on `19.076, 72.8777`).
- **How to upgrade to real municipal boundaries**: Replace `wards.geojson` with official Brihanmumbai Municipal Corporation (BMC / MCGM) / Datameet / OSM ward polygons (EPSG:4326), keeping `ward_number`, `name`, `zone_code`, and setting `data_quality: "real"`.
