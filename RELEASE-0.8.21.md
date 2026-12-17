# Noetory Classroom 0.8.21

- **Guides** contains the pattern and spacing controls. Spacing starts at 0.7% of page width and adjusts by 0.1 percentage points. Saved spacing still applies to its document.
- The teaching toolbar distributes space fluidly and wraps control groups on narrower windows. Annotated page and deck downloads are in **Projection options**. Opacity is alongside ink width.
- Projection defaults to **Locked** with **Expand ink** on. Previously saved projection settings still apply.
- Use **Page Up** and **Page Down** for navigation and **Alt+Shift+P** for **Present / Reveal**, including in workspace focus. A page recorded by this release retains its original student slide when presented again.
- Teacher annotations are retained by document and page in the open workspace and written to browser storage when available.

Apply over v0.8.20. The Node/Render server adds the slide source column at startup. For a Worker deployment, apply `drizzle/0002_slide_source.sql` to D1 before deploying the Worker.
