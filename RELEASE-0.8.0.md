# Paperdesk Classroom 0.8.0 — consolidated classroom update

Baseline: November 27, 2026, `paperdesk-classroom-live-monitor-zoom.zip`. This release targets the Node/SQLite Render service (`node server.mjs`); the experimental hosted Worker alternative has not been ported to the new activity and feedback endpoints. Do not replace your Render environment variables, data directory, or existing database. The server adds nullable feedback fields and activity metadata automatically on startup.

## Clean screen — follow or lock

- **Follow view: On** is the default. The clean screen follows the active PDF page and the visible portion of the teacher canvas as you zoom, pan, scroll, or resize the workspace. It also follows the graph desk. Only the canvas region, not the teacher's UI, is shown; different screen aspect ratios can leave margins.
- Click **Follow view: On** in the teacher workbar to lock the displayed page and framing. Live annotations still update on that projected page; navigating to a different slide does not replace it. Click **Follow view: Off** to resume automatic following. The preference is stored in the teacher's browser.
- Existing **Present page**, manual frame, standard slide, and full-page options remain. Choosing a manual frame option turns automatic following off. In workspace-focus mode, exit focus to access the top workbar and follow toggle. Floating teaching tools and the class timer retain their existing separate synchronization.
- Viewport-only changes carry a small coordinate rectangle, not a new PDF or screenshot. Native PDF rendering is retained. Graph snapshots follow the graph's view; locking holds its camera while graph expression changes continue to update.

## Student management

- Participation picker: paste or load a comma/newline-separated roster, save named classes, import joined students, exclude absent students, randomly select without repeats in a round, and record correct, partial, incorrect, no response, or skipped interactions. Undo and reset rounds; separate lesson and cumulative statistics. Stored locally in the teacher browser with JSON backup/import; not a cloud student-record system.
- Live monitor: adds activity type and recent activity to the existing connected/idle/disconnected roster, thumbnails, and zoomable inspector. It reflects interaction with Paperdesk, not student activity outside the app.
- Student tools and shared work have separate icon-triggered flyouts. Shared submissions are grouped by student; each submission supports thumbs-up/down ratings and comments, with private student feedback. Older submissions without an authenticated participant ID can be rated/commented on by the teacher but cannot be delivered privately.
- A join link with a syntactically valid pre-filled code hides the code field. Direct visits to Join still allow manual code entry.

## Drawing and workspace

- Geometry snapping prioritizes finite line/line, line/circle, and circle/circle intersections, including compass arcs; then existing points/endpoints and curve/line projections. Hover previews snap targets before placing points or starting lines.
- Text tool places a text object using the selected font size, color and alignment. Text is stored as a high-resolution transparent image mark so the existing move/resize, undo, ink synchronization, student submissions and PDF export paths can handle it. Editing the wording after placement requires replacing the object.
- Compass radius is set with the pencil tip; the obsolete radius arm has been removed.
- Compact teacher workbar, floating student-management panels, collapsible advanced drawing settings and a workspace-focus button reclaim screen space. Exit focus or press Escape to bring the header back. The PDF canvas itself is not extended.

## Mathematics tools

- **Alphabetical names**: choose 1–26 names, one per successive initial starting at A. Each letter has multiple possible names; Generate selects fresh names. A stacked list opens in a movable/resizable floating window. Choose **Place on whiteboard**, then click (or drag to size), and use Select to move/resize the placed list. This is distinct from the class participation picker.
- **Random numbers**: choose count, range, integer/even/odd/prime/two-decimal type and uniqueness. Individual sets allow different parameters on separate lines, one number or multiple numbers per set. Results can be placed as a stacked whiteboard list.
- **Tree diagrams**: preserves original counting and restriction logic. Drag each tree's title to move it and the corner handle to resize it. Each card has its own +/-/Fit controls, Ctrl-wheel zoom and scroll/pan. Click a branch to focus on its subtree, then zoom in further; return to the full tree using Back. Tree layouts and viewports mirror to the clean screen.

## Verification and rollout

- 31 automated tests pass: the previous 20 plus tests for intersection snapping, roster/round statistics, alphabetical and numeric generators, tree counting, compass handles, visible-page frame geometry and the actual Node/SQLite server's activity, feedback authorization and tool policy APIs.
- JavaScript syntax checks pass for the public modules and Node server.
- A complete two-window browser integration test was attempted but the browser environment blocked navigation (`ERR_BLOCKED_BY_ADMINISTRATOR`). Real-device pen/touch behavior, tree dragging, live follow/lock and overall UI therefore need a staging smoke test before use with paying students.
- Suggested smoke test: create a room, open the example PDF and clean screen, zoom and pan, toggle Follow off, navigate to a different slide, switch Follow on, then draw a line and test a second browser as a student. Share a page, rate it, check private feedback, generate a 12-name list, and drag/resize/zoom two trees. Test on your iPad and Bamboo tablet as well.
- Deploy to a staging Render service or branch first. Keep your previous working ZIP or Git commit for rollback. Existing database migrations are additive. Use Node 24 as specified by the project.
