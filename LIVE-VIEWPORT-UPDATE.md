# Live student board: zoom and pan

Based on `paperdesk-classroom-main-live-monitor.zip`, the November 21 merged build. No server or student synchronization changes.

- Open a student card in the teacher's Class panel. The enlarged live inspector now fills most of the browser window.
- Use the +/− buttons, Ctrl/Command + mouse wheel, or touch pinch to zoom. Scroll or drag the board to pan. Fit page and Fit width reset the viewport. Zoom percentage is relative to the last fit mode; range 50–1200%.
- Incoming student work is rendered offscreen before replacing the displayed bitmap. New work on the same slide/view retains zoom and scroll; changing students or switching slides/graph resets to fit page. Vector annotations are rerendered at higher resolution up to a bounded bitmap size; the existing slide image and graph preview remain raster sources.
- The inspector is read-only. These controls do not affect the student's workspace.

Deployment: replace the files in the repository from the full archive, or apply the four public files in the patch together (index.html, classroom.css, classroom.mjs, live-viewport.mjs). Commit and redeploy on Render. No dependencies or database changes.

Verification: all 20 existing Node tests pass; JavaScript syntax checks pass. An isolated Chromium test of the actual viewport module and stylesheet verified zoom, overflow, drag, Ctrl-wheel, fit reset and preservation of scroll/zoom when a new frame arrived. Full browser navigation to the local classroom was blocked by the execution environment; touch pinch and end-to-end browser integration still need a check on the deployed classroom.
