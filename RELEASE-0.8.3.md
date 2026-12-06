# Paperdesk Classroom 0.8.3

Based directly on v0.8.2. No hosting, server API or database changes.

## Focus mode
The Exit workspace focus button now sits at the right of the existing dark-blue slide footer, instead of a separate row. Graph focus uses its existing graph-navigation controls. Escape still exits focus mode. No new permanent vertical space is reserved.

## Default clean-screen frame
1. Open a PDF and select the **Adjust clean-screen frame** icon in the bottom toolbar. Drag the dotted frame or its corners to the desired area. This disables Follow view, as before.
2. Select the adjacent **Default frame settings** icon (settings/sliders), then **Save current frame as default**. If Follow view is enabled instead, the saved region is the visible teaching viewport. Saving applies the default to the current PDF and switches to manual framing.
3. Newly opened PDFs without a per-PDF frame use the saved global default. The crop scales to differing PDF heights using the same proportional coordinates used for per-PDF frames. Previously saved PDF-specific frames take priority.
4. **Apply default to this PDF** replaces its saved frame and disables Follow view. **Restore factory default** clears the global preference and applies the original default to this PDF (the original small teaching area for 24 × 12-inch PDFs; full page otherwise). A full-page frame can also be saved as a global default.

The global default is stored in localStorage in the teacher's browser; it is not a server or cross-device setting. Expand ink remains independent. Existing PDF-specific frames are not bulk overwritten. On first presentation with Follow view enabled, the clean screen mirrors the actual teacher viewport as before.

## Verification
42/42 automated tests passed (39 existing plus 3 new). Syntax checks passed. The browser integration attempt was blocked by the browser environment (ERR_BLOCKED_BY_ADMINISTRATOR); visual positioning and pointer interactions must be checked on the deployed site.
