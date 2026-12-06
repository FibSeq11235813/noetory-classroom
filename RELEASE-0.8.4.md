# Paperdesk Classroom 0.8.4

Hotfix based on v0.8.3. No server, database, hosting or toolbar layout changes.

- Restored the missing `standardSlideFrame` import in the classroom client. The student native PDF path, compatibility image path, and teacher shared-work viewer all use this helper.
- The initial frame for 24 × 12-inch PDFs is now approximately x=65, y=4, width=305, height=158 in the 1000-unit-wide page coordinate system, estimated from the teacher's screenshot. Other PDF formats retain full-page initial framing.
- One persistent default preference: adjust the dotted frame and use Save current frame as default to replace the previous preference. Apply default to this PDF is still available for existing documents. Removed the separate Restore factory default control. Existing browser preferences and document-specific frames remain intact. New installations start with the compact region above. Students and submission viewers use that built-in region independently of the teacher's browser-local preference.
- Updated entry-point cache version so a refreshed browser requests the new classroom module.

Verification: 44/44 automated tests passed, including the import regression and default menu tests. Syntax checks passed. Actual deployed student PDF rendering and exact screenshot alignment have not been verified in a browser. After deploying, refresh the teacher and student tabs and reopen the revealed slide. For existing PDFs, apply the saved default or adjust and save the desired frame once.
