# Paperdesk Classroom 0.8.1

Baseline: complete v0.8.0 release. Existing features are retained.

## Text boxes
- Type text using Text and click the whiteboard. New text objects wrap automatically to a maximum initial width of 360 logical units, or less if the available page width is smaller.
- Use Select, click the text box, and drag one of its corner handles sideways. Narrowing the box wraps words and grows its height; widening the box reduces the number of lines. The top edge and selected font size stay fixed. The opposite horizontal edge stays fixed. Explicit line breaks remain.
- Text can be moved, selected, deleted and undone/redone. It is rendered as text for whiteboard views, and rasterized for annotated PDF export. The native mark is supported by the Render live-monitor and submission APIs. Generated lists and existing text placed in v0.8.0 are still image objects and retain their old proportional resize behavior; recreate old text using Text for reflow.
- Very long text can extend below the page if the box is made too narrow. Widen or move it to fit. The hosted Worker adapter is not updated for new Render API features; use the standalone Node server.

## Workspace focus
The Exit workspace focus button occupies a small reserved bottom row instead of overlapping the color toolbar. Escape still exits focus mode. Works on the slide and graph panels.

## Class lifetime
- There was no inactivity expiration in v0.8.0. Rooms already persisted in the SQLite database and were deleted by the teacher's End class button. The bug was that a missing-room response (404) caused the browser to abandon the room.
- End class now deletes room content and records a small ended-code marker atomically. Explicitly ended classes return HTTP 410; missing classes return HTTP 404. Ended codes are not reissued in the same database.
- Active browsers keep their session credentials and retry on connection failures or unavailable rooms, rather than treating them as ended. On reconnect with the same database, the same room and student identities remain valid. Resume teaching retains credentials on a missing-room error. The create form resumes an existing authenticated class instead of silently abandoning it; if the saved class is missing, the teacher can explicitly choose to start a replacement.
- IMPORTANT: Render Free's local filesystem is ephemeral, including the default SQLite database. Code cannot restore a database that Render has deleted. For true persistence across Render spin-downs/restarts/deploys, use a paid web service with a disk mounted at /var/data and PAPERDESK_DATA=/var/data, or migrate to an external durable database. The existing render.yaml already describes a paid persistent-disk configuration; no billing or hosting settings are changed by this update. Do not deploy a new blueprint just for this update if you intend to remain on Free. Deploy between classes, since a free redeploy may erase existing sessions. Official documentation: https://render.com/docs/free and https://render.com/docs/disks.

## Validation
34 automated tests passed on Node 22.16 (SQLite experimental in this test environment; production targets Node 24). Includes original tests, text wrapping/reflow/rendering, text marks in live work and submissions, authorized termination, and stopping/restarting the server against the same SQLite directory. The end marker and class/student identities survive the tested restart. Chromium could not navigate to localhost due to environment policy; visual UI, physical tablet behavior and full browser reconnection still need deployment testing.
