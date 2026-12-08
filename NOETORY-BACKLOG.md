# Noetory Classroom experiment, cycle 1

Based on the supplied 0.8.15 source with Instrument and Blueprint appearances,
a separate teacher Board workspace, page guides, and clean-screen presentation.
These are candidates. Check the current behavior before each change and replace
duplicates or oversized ideas with an equally scoped improvement. Take one
unchecked item at a time and record the implementing commit here or in the changelog.

## Board and projection

- [x] 01. Indicate which workspace the clean screen is following beside its controls.
- [x] 02. Keep the chosen page guide visible in the collapsed Guides control. Already present in 0.8.15 through the Guides select.
- [x] 03. Offer a light or strong guide contrast for bright projectors.
- [x] 04. Make the auxiliary Board's current page and total readable at a glance. (Already present.)
- [x] 05. Save the preferred auxiliary Board page count for future sessions.
- [x] 06. Add a one-tap return to the last-used PDF page from Board. (Already available through Slides.)
- [x] 07. Distinguish an empty auxiliary page from a page containing ink.
- [x] 08. Add a presentation shortcut to center the visible whiteboard area.
- [x] 09. Show a clear status when a new clean-screen window is blocked. (Already available through the popup notice.)
- [x] 10. Preview the reveal title alongside the action that sends it to students.

## Whiteboard tools

- [x] 11. Show the active tool name when its icon receives keyboard focus.
- [x] 12. Keep footer disclosure controls keyboard-visible in a horizontally scrolling footer.
- [x] 13. Add a contextual tip on the first use of selection handles.
- [x] 14. Offer a width step suitable for fine ink without typing a decimal. (The width field already steps by 0.1.)
- [x] 15. Indicate mixed values when a selection contains multiple stroke weights.
- [x] 16. Add horizontal alignment for multiple selected annotations.
- [x] 17. Add vertical alignment for multiple selected annotations.
- [x] 18. Add a one-step undo affordance immediately after deleting selected ink.
- [x] 19. Let users switch between a filled and outlined rectangle where supported.
- [x] 20. Use a compact pen preset picker for quickly distinguishing worked examples.

## Student workspace

- [x] 21. Show how many slides match the current search and filters.
- [x] 22. Keep the selected slide visible when students reopen the list.
- [x] 23. Allow slide search to match the reveal number.
- [x] 24. Give students a compact action to return to the latest revealed slide. (Already available through Go to new slide.)
- [x] 25. Preserve the last selected scratch paper for newly opened slides.
- [x] 26. Offer a compact scratch-space paper preview in the existing picker.
- [x] 27. Show whether the current slide has a note on the Slide actions control.
- [x] 28. Add a character count to the existing personal note editor.
- [x] 29. Distinguish an initial share from an updated share before submitting.
- [x] 30. Show the current slide's feedback availability beside its title control.

## Teaching and review

- [x] 31. Link a revealed slide to its Shared work filter.
- [x] 32. Display the total number of students with work in the filtered review queue.
- [x] 33. Show review position in the submission viewer when a queue is active.
- [x] 34. Add a way to move to the previous submission without closing the viewer.
- [x] 35. Keep the current review item visible if the submission list refreshes.
- [x] 36. Clarify when feedback is attached to an older version of a student's work.
- [x] 37. Add a one-step way to expand or collapse the filtered student groups.
- [x] 38. Show the timer preset choice beside the existing classroom timer control.
- [x] 39. Make the participation picker's remaining count easier to scan.
- [x] 40. Add a compact keyboard-accessible copy action beside the existing join link.

## Graph mechanics and visual polish

- [x] 41. Show the traced x value beside the plot while the values table is open.
- [x] 42. Distinguish an out-of-view trace from an undefined function value.
- [x] 43. Add a first-quadrant viewport preset to Graph view.
- [x] 44. Add an origin-and-unit-grid preset for graphing introductory functions.
- [x] 45. Offer a line pattern for a curve so color isn't the only distinction.
- [x] 46. Give equations and plots a shared visual focus indicator across both palettes.
- [x] 47. Tune compact toolbar wrapping for landscape tablet widths.
- [x] 48. Give dialogs and floating menus consistent touch targets, spacing, and focus rings.
- [x] 49. Refine the Instrument palette's inactive controls for stronger contrast.
- [x] 50. Reduce visual noise around the Blueprint board while preserving guide visibility.

When all items are completed or replaced, review the resulting branch and write
the next cycle of approximately 50 items. Preserve the history of completed work.

## Cycle 2

### Teacher review and projection

- [x] 51. Show the slide title and filter state next to the shared work count.
- [x] 52. Show when the open submission is no longer in the filtered queue.
- [x] 53. Include last refresh time in the live students panel.
- [x] 54. Keep the review filter selected after an empty result. (Existing filters stay selected until cleared or the selected slide disappears.)
- [x] 55. Show the number of updated submissions awaiting feedback.
- [x] 56. Add a quick filter for submissions with feedback.
- [x] 57. Show the selected student in the live preview controls. (Already displayed in the live viewer header.)
- [x] 58. Label the source page of a copied snippet.
- [x] 59. Add a visible loading state when returning to a parked board.
- [x] 60. Add a projection status showing whether the clean screen opened.

### Student workflow

- [x] 61. Show the ordinal of the current slide beside its title on narrow screens. (Already available in the slide jump control.)
- [x] 62. Keep the review list toggle available while a slide loads. (The toggle stays enabled when navigating between slides.)
- [x] 63. Show the title of the latest revealed slide beside the jump action.
- [x] 64. Add a filter for slides with unreviewed teacher feedback.
- [x] 65. Explain how scratch paper settings carry forward to new slides.
- [x] 66. Separate the note export controls from the note editing status.
- [x] 67. Group downloaded notes under their corresponding reveal numbers.
- [x] 68. Add a shortcut to open feedback for the current slide.
- [x] 69. Show the time of the last successful share in the current session.
- [x] 70. Keep a failed slide load message associated with its retry action.

### Whiteboard editing

- [x] 71. Add a shortcut to clear the current selection without changing tools.
- [x] 72. Move selected annotations to the right edge of their group.
- [x] 73. Move selected annotations to the bottom edge of their group.
- [x] 74. Align selected objects to a shared horizontal center.
- [x] 75. Align selected objects to a shared vertical center.
- [x] 76. Show when the ink color differs across the current selection.
- [x] 77. Include pen width in each preset label.
- [x] 78. Add a filled rectangle editing control to Selection.
- [x] 79. Keep the selected note box in view when wrapping long text.
- [x] 80. Surface the active eraser width beside the canvas on keyboard focus.

### Graph controls

- [x] 81. Show which equations have undefined values at the selected trace.
- [x] 82. Add a clear trace control to the graph toolbar.
- [x] 83. Keep the traced row visible when table settings change.
- [x] 84. Show the line pattern next to each function in the values table.
- [x] 85. Render line pattern samples alongside equations in PNG exports.
- [x] 86. Allow restoring the previous view after applying a graph preset.
- [x] 87. Show the horizontal and vertical ranges in graph position settings.
- [x] 88. Keep the keyboard focus on the neighboring row after deleting a function.
- [x] 89. Show the graph center after touch panning ends.
- [x] 90. Add a compact axis label visibility control beside the plot.

### Classroom layout and appearance

- [x] 91. Keep long lesson titles from crowding the join code. (The existing title already truncates in the flexible header.)
- [x] 92. Show the classroom appearance name in its collapsed settings control.
- [x] 93. Give teacher and student view toggles a consistent focus outline.
- [x] 94. Make inactive Blueprint controls easier to distinguish from disabled controls.
- [x] 95. Make toolbar separators less prominent in Instrument.
- [x] 96. Keep flyout headings visible while scrolling long class lists.
- [x] 97. Constrain long slide labels in navigation at narrow widths.
- [x] 98. Improve contrast for secondary graph controls in Blueprint.
- [x] 99. Group note and feedback statuses by the actions that update them.
- [x] 100. Consolidate overlapping toolbar styles while preserving touch target sizes.

## Cycle 3

### Teacher lesson flow

- [x] 101. Label the auxiliary Board tab with its current page.
- [x] 102. Add an option to name the auxiliary Board.
- [x] 103. Reopen the last-used teacher workspace after closing Graph.
- [x] 104. Show the next PDF page title in the navigation tooltip.
- [x] 105. Add a compact page thumbnail preview on demand.
- [x] 106. Offer a quick jump to the first PDF page.
- [x] 107. Warn when a reveal would duplicate the same page and title.
- [x] 108. Show the last reveal time beside the reveal control.
- [x] 109. Offer a keyboard shortcut to toggle the teacher workspace focus mode.
- [x] 110. Copy the lesson title and join code together.

### Projection

- [x] 111. Show when the clean screen is presenting a frozen view.
- [x] 112. Show the projected page number within Projection options.
- [x] 113. Add a one-click blank screen for transitions.
- [x] 114. Restore the previous projection after blanking. (Show clean screen already removes the cover.)
- [x] 115. Offer a dark backdrop for letterboxed projection.
- [x] 116. Add a quiet status when projection switches to Graph. (Projection options already names Graph as the clean-screen source.)
- [x] 117. Show when the teacher is editing the projection frame.
- [x] 118. Preview the projection aspect ratio in frame settings.
- [x] 119. Provide an accessible label for projection guides.
- [x] 120. Show a compact indicator when Expand ink changes the projected frame.

### Student navigation

- [x] 121. Offer a clear action inside slide search.
- [x] 122. Keep the bookmarked filter discoverable on narrow screens.
- [x] 123. Show the current and total slide counts on the collapsed list toggle.
- [x] 124. Show keyboard hints for moving through the slide list.
- [x] 125. Preserve slide list scroll after a successful retry.
- [x] 126. Distinguish blank note drafts from saved personal notes.
- [x] 127. Warn before closing a note held only in the current tab.
- [x] 128. Add a shortcut to the first bookmarked slide.
- [x] 129. Show when a new slide is revealed while the slide list is closed.
- [x] 130. Make the selected slide row identifiable without color.

### Student work

- [x] 131. Show a local-save timestamp for the active slide.
- [x] 132. Explain storage limitations beside the workspace status.
- [x] 133. Add a quick scratch visibility toggle in Slide actions.
- [x] 134. Provide a lined-paper option with wider ruling.
- [x] 135. Keep the scratch navigation label visible on narrow screens.
- [x] 136. Add an explicit confirmation when copying a graph table. (Copy table already shows and announces Table copied.)
- [x] 137. Give downloaded student work a reveal number in its filename. (Download my work already includes the slide’s reveal position.)
- [x] 138. Show whether the active student workspace is Slide or Graph in the share action.
- [x] 139. Show an in-progress label while rendering a share snapshot.
- [x] 140. Offer a concise empty state for notes on a graph slide.

### Teacher review

- [x] 141. Show which filters can be cleared in one action.
- [x] 142. Add a result count beside the reviewed filter.
- [x] 143. Announce when the review queue becomes empty.
- [x] 144. Show when a submission has a saved feedback draft.
- [x] 145. Give the review queue a shortcut to its first item. (Start review already opens the first pending submission.)
- [x] 146. Preserve a collapsed student group when unrelated filters change. (Shared work already retains expansion by student.)
- [x] 147. Show the reveal number in duplicated slide titles in the viewer.
- [x] 148. Highlight the active queue item when the viewer closes.
- [x] 149. Give feedback rating choices explanatory labels.
- [x] 150. Show a timestamp beside delivered feedback in the teacher viewer.

### Whiteboard editing

- [x] 151. Group alignment actions under one disclosure.
- [x] 152. Add a compact numerical stroke count for a selection. (The Selection disclosure already displays its selected annotation count.)
- [x] 153. Show a color name beside keyboard-focused ink swatches.
- [x] 154. Add keyboard shortcuts for increasing and decreasing pen width.
- [x] 155. Show whether a selected line has arrows at both ends.
- [x] 156. Allow applying arrowheads to selected lines.
- [x] 157. Add a one-step duplicate-and-offset action to the toolbar. (Selection → Duplicate already offsets copies.)
- [x] 158. Offer a quick way to select overlapping annotations in layer order.
- [x] 159. Show which selection members support width changes.
- [x] 160. Add a quick action to center the canvas on the selected annotation.

### Geometry and mathematics

- [x] 161. Show the active geometry snap type near the cursor.
- [x] 162. Add a snap toggle for integer coordinates on coordinate planes.
- [x] 163. Show slope between a line's two snapped points.
- [x] 164. Display compass radius units in its settings.
- [x] 165. Add a semicircle template to the geometry tool group.
- [x] 166. Offer quarter-turn steps for the protractor rotation control.
- [x] 167. Show the active axis spacing of a selected plane. (The selected plane already populates X spacing and Y spacing.)
- [x] 168. Label coordinate-plane axes independently.
- [x] 169. Offer a right-angle marker as an annotation.
- [x] 170. Provide a ruler reset action beside its rotation control.

### Graph exploration

- [x] 171. Show a short keyboard hint next to trace controls.
- [x] 172. Offer a zero-centered values table preset.
- [x] 173. Copy only the selected values-table row.
- [x] 174. Show the active equation count in the graph PNG legend.
- [x] 175. Add domain-aware sample examples for square root and reciprocal functions.
- [x] 176. Show which equations use a parameter next to its control.
- [x] 177. Offer a one-step reset for only the graph zoom.
- [x] 178. Add accessible focus feedback to the graph display disclosures.
- [x] 179. Mark the current viewport preset when it still matches the camera.
- [x] 180. Keep a graph equation's text visible while changing its color.

### Touch and accessibility

- [x] 181. Keep the active drawing tool visible when its rail scrolls.
- [x] 182. Enlarge touch targets for selection layer actions.
- [x] 183. Make horizontal toolbar overflow discoverable without a tooltip.
- [x] 184. Support Escape to close an open footer disclosure.
- [x] 185. Restore focus to a floating tool's launcher when it closes.
- [x] 186. Make share success visible without relying on color. (The workspace already shows and announces a text confirmation.)
- [x] 187. Increase contrast of the disabled page navigation arrows.
- [x] 188. Expose the class timer completion message without shifting the layout.
- [x] 189. Respect reduced motion for classroom transitions.
- [x] 190. Keep the selected text field visible when the on-screen keyboard opens.

### Visual polish and reliability

- [x] 191. Reduce repeated labels in the teacher header at narrow widths.
- [x] 192. Align numeric page and timer readouts across appearances.
- [x] 193. Unify empty-state spacing across teacher flyouts.
- [x] 194. Give keyboard shortcut help consistent keycap styling.
- [x] 195. Use a shared spacing rule for Graph and Slide navigation rows.
- [x] 196. Limit long teacher feedback labels without hiding the full title from assistive technology.
- [x] 197. Show an explicit unavailable state when a live preview cannot load.
- [x] 198. Clarify the difference between an offline connection and an ended class.
- [x] 199. Preserve the last successful live preview if a refresh fails. (The live viewer already retains the last available view on a failed refresh.)
- [x] 200. Avoid rebuilding unchanged graph table rows while a control is focused.

## Cycle 4

### Teacher lesson flow

- [x] 201. Jump to the last page from Page options.
- [x] 202. Show when a PDF is being read before rendering starts.
- [x] 203. Remember the most recent page-options expansion within a lesson. (The Page thumbnail disclosure already retains its expansion when the popover closes.)
- [x] 204. Offer a quick action to replace a custom reveal title with its default.
- [x] 205. Show which PDFs have local annotations in the open-file history.
- [x] 206. Offer a one-page rehearsal mode before starting class.
- [x] 207. Display the annotated page count before downloading a deck.
- [x] 208. Show the active PDF filename inside Page options.
- [x] 209. Let teachers queue a reveal title for the next page.
- [x] 210. Offer a compact lesson checklist with locally saved ticks.

### Projection and pacing

- [x] 211. Show a separate status when the clean screen is blanked.
- [x] 212. Offer a keyboard shortcut for blanking the clean screen.
- [x] 213. Add a small projected-content preview to Projection options.
- [x] 214. Explain the difference between following a viewport and presenting a page.
- [x] 215. Allow the teacher to choose a warm neutral backdrop.
- [x] 216. Keep the clean-screen control available from classroom focus mode.
- [x] 217. Provide a confirmation cue when projection returns from blank.
- [x] 218. Format elapsed stopwatch time with hours when needed.
- [x] 219. Allow quick addition of thirty seconds to a countdown.
- [x] 220. Add a keyboard shortcut to pause the class timer.

### Student navigation

- [x] 221. Add a go-to-last-viewed-slide action.
- [x] 222. Show a bookmark count on the bookmark toggle.
- [x] 223. Match student slide search across accents.
- [x] 224. Show which filters exclude the current slide.
- [x] 225. Remember slide search only within the active class session.
- [x] 226. Open slide notes from the keyboard shortcut help.
- [x] 227. Offer a first-slide jump in student navigation.
- [x] 228. Show the reveal number alongside bookmarked search results.
- [x] 229. Put the retry action next to its failed slide row.
- [x] 230. Make the current slide visible after clearing all filters.

### Student work and notes

- [x] 231. Name the current slide in the share confirmation message.
- [x] 232. Offer an export action for a plain copy of the current graph equations.
- [x] 233. Restore focus to the notes launcher after closing the editor.
- [x] 234. Warn when the note editor reaches its character limit.
- [x] 235. Include the lesson title in a graph download filename.
- [x] 236. Add a manual retry for a failed student share.
- [x] 237. Remember the student’s last pen width within a lesson.
- [x] 238. Show a short status when switching between Slide and Graph.
- [x] 239. Offer a shortcut to copy the current note text.
- [x] 240. Explain where local notes will be available after class ends.

### Teacher review

- [x] 241. Sort Shared work by newest submission within each student group. (Already present.)
- [x] 242. Show the review count on the Shared work header button.
- [x] 243. Offer a filter for unsent feedback drafts.
- [x] 244. Display the original share time during a re-review.
- [x] 245. Identify previous and next students by name in review button tooltips.
- [x] 246. Keep the feedback editor available while zooming on a submission. (Already present.)
- [x] 247. Add a shortcut to focus the feedback comment field.
- [x] 248. Show a text confirmation when feedback draft content is discarded.
- [x] 249. Keep the selected filter visible in the viewer when a submission leaves the queue.
- [x] 250. Label the live preview zoom percentage as the teacher’s view.

### Whiteboard annotation

- [x] 251. Allow selecting a single drawn object with a keyboard-accessible list.
- [x] 252. Show a hint when the eraser tool has no effect on selected text.
- [x] 253. Expose zoom percentage in the whiteboard shortcut dialog.
- [x] 254. Add a small-size preset for the eraser.
- [ ] 255. Allow a selected text box to cycle through alignment styles.
- [ ] 256. Show the chosen opacity in the active pen focus label.
- [ ] 257. Include the current guide pattern in the canvas accessibility description.
- [ ] 258. Offer a safe clear-page action with one-step undo.
- [ ] 259. Show when copied annotations were pasted onto a different page.
- [ ] 260. Add an optional point label beside a plotted dot.

### Geometry tools

- [ ] 261. Show the compass diameter next to its radius.
- [ ] 262. Offer a dashed baseline when using the protractor.
- [ ] 263. Provide a compass reset action for radius and angle.
- [ ] 264. Display how rotation direction is measured on the ruler.
- [ ] 265. Add one-click horizontal and vertical stroke presets.
- [ ] 266. Give line endpoints distinct focus labels when keyboard editing is available.
- [ ] 267. Show the coordinate pair at a snapped grid intersection.
- [ ] 268. Offer compact 1:1 scale reset for coordinate plane tick spacing.
- [ ] 269. Add an option to label only the positive coordinate axes.
- [ ] 270. Display the horizontal and vertical dimensions of a selected rectangle.

### Graph exploration

- [ ] 271. Show the current sampling step in the table heading.
- [ ] 272. Add a toolbar action to copy the graph center coordinates.
- [ ] 273. Include the active domain example in values-table help when it fits.
- [ ] 274. Name the axis range when keyboard zoom changes.
- [ ] 275. Provide a compact note explaining radians in the sine example.
- [ ] 276. Indicate when a vertical line cannot appear in the values table.
- [ ] 277. Show the last equation compilation error beside its numbered row.
- [ ] 278. Allow restoring the original color of a duplicated curve.
- [ ] 279. Use distinct line patterns when an equation is duplicated.
- [ ] 280. Allow closing the values table from its bottom edge.

### Accessibility and touch

- [ ] 281. Keep keyboard focus visible when a whiteboard footer is scrolled sideways.
- [ ] 282. Add a larger touch target for the graph equation visibility checkbox.
- [ ] 283. Label the copy class code action in the keyboard shortcut help.
- [ ] 284. Let touchscreen users close the controls flyout by tapping its backdrop.
- [ ] 285. Add keyboard access to a hidden-on-hover fullscreen control.
- [ ] 286. Show the active workspace type in the teacher canvas accessibility label.
- [ ] 287. Make the notes dialog close button easier to find at high zoom.
- [ ] 288. Improve focus contrast for controls over a dark clean-screen backdrop.
- [ ] 289. Keep graph values headers readable at large text sizes.
- [ ] 290. Expose the whiteboard drawing mode to assistive technology.

### Appearance and reliability

- [ ] 291. Use a consistent border shape for status labels across appearances.
- [ ] 292. Make page and graph loading messages less likely to shift surrounding controls.
- [ ] 293. Give the selected scratch pattern stronger contrast in Blueprint.
- [ ] 294. Use a shared spacing rule for form fields in teacher dialogs.
- [ ] 295. Keep narrow teacher headers readable with long join codes.
- [ ] 296. Add an explicit outcome when a projection popover fails to open.
- [ ] 297. Preserve the teacher review scroll position during filter count updates.
- [ ] 298. Use a stable empty graph legend without adding blank export space.
- [ ] 299. Avoid refreshing the teacher header when its text is unchanged.
- [ ] 300. Show a compact reconnecting message in the teacher flyout.
