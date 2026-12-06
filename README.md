# Paperdesk Classroom 0.8.13

See [RELEASE-0.8.13.md](RELEASE-0.8.13.md) for repeat-share handling on Render.

See [RELEASE-0.8.12.md](RELEASE-0.8.12.md) for the updated student drawing defaults.

See [RELEASE-0.8.11.md](RELEASE-0.8.11.md) for wheel-adjustable settings, a compact student desk, and a graph layout that keeps controls in view.

See [RELEASE-0.8.8.md](RELEASE-0.8.8.md) for the smaller default coordinate plane.

See [RELEASE-0.8.7.md](RELEASE-0.8.7.md) for linked coordinate-plane lines.

See [RELEASE-0.8.6.md](RELEASE-0.8.6.md) for coordinate-plane snapping.

See [RELEASE-0.8.5.md](RELEASE-0.8.5.md) for the coordinate plane and toolbar updates.

See [RELEASE-0.8.4.md](RELEASE-0.8.4.md) for the student slide fix and simplified default frame.

See [RELEASE-0.8.2.md](RELEASE-0.8.2.md) for adaptive clean-screen framing.

See [RELEASE-0.8.1.md](RELEASE-0.8.1.md) for the consolidated update, controls, verification and rollout notes.

# paperdesk-classroom

## Live student monitoring

This build adds teacher-side live student monitoring without removing the newer classroom features in this branch.

- Students register a persistent per-room browser identity when they join.
- The Class panel shows joined students with Connected / Idle / Disconnected presence.
- Student whiteboard work syncs after edits and is rendered as live thumbnails for the teacher.
- Graph work is represented by a lightweight JPEG preview.
- Clicking a student opens a larger live preview; disconnected students remain visible with their last known work until the room ends.
- Teacher monitoring endpoints require the teacher token; student heartbeat updates require the student's private participant token.

The live monitor polls the existing HTTP API rather than introducing a second transport layer. Work is versioned, so the teacher fetches a student's full board only when that student's work changes.

See RELEASE-0.8.1.md for text-box, focus-mode, and class persistence updates.
