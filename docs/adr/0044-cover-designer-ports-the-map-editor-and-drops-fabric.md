---
status: accepted
---

# The Cover Designer ports the Map editor and drops Fabric

The Cover Designer moves off Fabric 7 onto a host copy of the Maps Built-in Plugin's editor: an SVG stage drawn from the Cover scene JSON, with the Map editor's layout, handles, zoom and pan, in-place Label editing, Pencil, Pen, Shapes, Eraser, and Bucket. We want the Cover to look and behave exactly like the Map editor. That editor already does everything Fabric does for the Cover (selection, transform handles, curved text, raster export) and adds what Fabric lacks (Bucket fills over enclosed areas, an Eraser that cuts lines, pinch and twist on touch). Fabric was used in only four files, about 660 lines, and the PDF export embeds a PNG through pdf-lib without needing Fabric.

## Considered Options

- Add the Map features to the Fabric Cover Designer: about 5 to 7 thousand lines against about 1.3 to 1.5 times that for the port. Rejected because Bucket still needs the Map's face detection, Fabric 7 core has no Eraser or pinch and twist, auto and fixed width Labels and the bend handle need custom Fabric controls, and the result would only approximate the Map editor.
- Turn the Cover into a Built-in Plugin: rejected. A Cover is Book data that syncs and lives in Book Versions, and Plugin storage does not sync (ADR 0023, ADR 0039).

## Consequences

- The Plugin cannot import host code and the host must not depend on a Plugin, so the pure Map modules (history, geometry, faces, fills, label layout) are copied into the host, not shared. The two copies can drift; a fix in one should be checked against the other.
- The Label layout used by the Cover and the Canvas Label measures fonts with the browser, because Cover fonts are not bundled font files as the Map's are.
- Cover `schemaVersion` 2 migrates every older Cover, including those in Book Versions, on read. The legacy Fabric JSON import stays, since it never depended on Fabric itself.
