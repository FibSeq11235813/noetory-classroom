# Paperdesk Classroom 0.8.2 — Adaptive clean-screen framing

Based on the complete 0.8.1 release. No server, database, or hosting changes.

## How to use

- In the teacher's Slides toolbar, switch **Expand ink: Off** to **Expand ink: On**. This is opt-in, and the preference is saved in the browser.
- **Follow view: Off + Expand ink: On** is the recommended adaptive presentation mode: the current page and its frame remain fixed while you navigate privately, but the projected region grows when new or changed annotations on that page cross the frame. It never moves the opposite edge inward. The clean screen refits the enlarged area automatically.
- **Follow view: On + Expand ink: On** follows the teacher viewport as before, while allowing expansion for new ink within each framing interval. An intentional pan/zoom, page change, or new Present action establishes a new baseline.
- **Both Off** preserves a fixed frame. Turning Expand ink off with Follow view off retains the expanded region, rather than jumping back to the initial region.
- Manual frame editing takes precedence over expansion. The existing full-page and standard-slide frame controls remain available.

The adaptive frame works for slide annotations, including in-progress strokes, shapes, arrows, text and image objects. It considers changes to annotation bounds, not merely the pen tip. It adds a small margin at crossed edges, never shrinks automatically when marks are removed, and remains within the underlying PDF page. Existing off-frame annotations do not expand a newly presented page merely because they exist. The Graph desk keeps its previous follow/lock behavior; floating teaching-tool widgets are not included in PDF ink bounds. Expansion is a presentation-only change, not a change to student work or the saved PDF-wide frame.

## Verification

39/39 automated tests passed (34 previous tests and 5 new adaptive-framing tests), including page boundary clamping, live growth, no automatic shrink, existing off-frame marks, reframing, disabled behavior and full-page views. JavaScript syntax checks passed. A live browser test was attempted, but Chromium blocked access to the local test server (`ERR_BLOCKED_BY_ADMINISTRATOR`), so full teacher/clean-window visual integration remains unverified.

## Suggested deployment check

Open a PDF, zoom to a smaller portion, open the clean screen, disable Follow view, enable Expand ink, then draw just outside the initial projected region. Verify that all new ink and the prior region remain visible. Erase the stroke and confirm the frame stays expanded. Disable Expand ink and confirm the view remains fixed. Re-enable Follow view and verify intentional pan/zoom and page changes still track the teacher.

Deploy between classes to avoid disrupting an active room on Render Free.
