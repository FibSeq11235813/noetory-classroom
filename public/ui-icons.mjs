const paths={
 text:"M4 5h16 M12 5v15 M8 20h8 M4 5v4 M20 5v4",
 usersGear:"M8 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6 M2 20v-3a5 5 0 0 1 10-1 M18 13a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M18 10v3 M18 19v3 M12 16h3 M21 16h3",
 usersDoc:"M7 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6 M1 20v-3a5 5 0 0 1 10-1 M14 9h8v13h-8z M16 13h4 M16 16h4 M16 19h3",
 shuffle:"M3 6h3c5 0 7 12 12 12h3 M18 15l3 3-3 3 M3 18h3c2 0 4-3 5-6 M14 8c1-2 2-2 4-2h3 M18 3l3 3-3 3",

 coin:'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20 M12 5a7 7 0 1 0 0 14 7 7 0 1 0 0-14 M15 9c-4-3-7 3-3 6 1 1 3 0 3 0',
 dice:'M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1 M7 7h.01 M17 7h.01 M12 12h.01 M7 17h.01 M17 17h.01',
 point:'M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6 M12 2v4 M12 18v4 M2 12h4 M18 12h4',
 trash:'M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7',
 select:'M4 2v18l5-5 4 7 3-2-4-7h7L4 2z',
 pen:"m3 21 2-8 7-3 2 2-3 7-8 2z M3 21l5-5 M8 16h.01 M12 10l4-6a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3l-6 4",
 pencil:"m4 16 12-12a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L8 20l-5 1z M14 6l4 4 M4 16l4 4",
 highlighter:"m6 13 9-10 6 5-9 10z M6 13l-3 5 4 3 5-3 M3 22h15",
 eraser:"m3 13 9-10a2 2 0 0 1 3 0l6 6a2 2 0 0 1 0 3l-8 9H9l-6-6a2 2 0 0 1 0-2z M8 8l9 9 M13 21h9",
 line:"M5 19 19 5 M5 17a2 2 0 1 0 0 4 2 2 0 1 0 0-4 M19 3a2 2 0 1 0 0 4 2 2 0 1 0 0-4",
 rect:"M4 4h16v16H4z",ellipse:"M21 12a9 7 0 1 1-18 0 9 7 0 1 1 18 0",
 protractor:"M3 18a9 9 0 0 1 18 0H3z M8 18a4 4 0 0 1 8 0 M12 9v2 M6 12l2 2 M18 12l-2 2",
 compass:"M12 2v3 M12 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4 M11 9 5 22 M13 9l6 13 M8 16h8",
 coordinatePlane:"M3 15h18 M18 12l3 3-3 3 M9 21V3 M6 6l3-3 3 3 M14 13v4 M7 10h4",
 ruler:"m3 17 14-14 4 4L7 21z M7 13l2 2 M10 10l2 2 M13 7l2 2",
 pan:"M7 13V7a1.5 1.5 0 0 1 3 0v4-7a1.5 1.5 0 0 1 3 0v7-8a1.5 1.5 0 0 1 3 0v8-5a1.5 1.5 0 0 1 3 0v8-3a1.5 1.5 0 0 1 3 0v4a7 7 0 0 1-7 7h-1c-3 0-5-1-7-4l-3-4a1.7 1.7 0 0 1 2-2z",
 zoom:"M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6 M8 12h8 M12 8v8",
 undo:'M9 4 3 10l6 6 M3 10h10a7 7 0 0 1 7 7',redo:'m15 4 6 6-6 6 M21 10H11a7 7 0 0 0-7 7',minus:'M5 12h14',plus:'M5 12h14 M12 5v14',fit:'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6',width:'M3 6v12 M21 6v12 M3 12h18 M7 8l-4 4 4 4 M17 8l4 4-4 4',timer:'M9 2h6 M12 5a8 8 0 1 0 0 16 8 8 0 1 0 0-16 M12 9v4l3 2',frame:'M3 7V3h4 M17 3h4v4 M21 17v4h-4 M7 21H3v-4 M7 7h10v10H7z',screen:'M2 3h20v14H2z M8 22h8 M12 17v5',upload:'M12 16V2 M7 7l5-5 5 5 M3 14v7h18v-7',download:'M12 2v14 M7 11l5 5 5-5 M3 17v4h18v-4',left:'m15 5-7 7 7 7',right:'m9 5 7 7-7 7',users:'M9 11a4 4 0 1 0 0-8 4 4 0 1 0 0 8 M2 21v-3a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v3 M17 3a4 4 0 0 1 0 8 M19 14a5 5 0 0 1 3 4v3',copy:'M8 8h13v13H8z M16 4V1H1v15h3',settings:'M4 7h16 M4 17h16 M9 4v6 M16 14v6',reveal:'M12 3v12 M7 10l5 5 5-5 M3 16v5h18v-5'};
export function icon(name){return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]||paths.settings}"/></svg>`;}
export function iconButton(button,name,label){if(!button)return;label=label||button.getAttribute("aria-label")||button.textContent.trim();button.title=label;button.setAttribute('aria-label',label);button.classList.add('icon-button');button.innerHTML=icon(name);}
