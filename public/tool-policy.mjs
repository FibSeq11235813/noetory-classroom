export const TOOL_CATALOG={pen:'Pen',pencil:'Pencil',highlighter:'Highlighter',eraser:'Eraser',select:'Select / resize',point:'Point',text:'Text',coordinatePlane:'Coordinate plane',line:'Line / arrows',rect:'Rectangle',ellipse:'Ellipse',compass:'Compass',protractor:'Protractor',ruler:'Ruler',pan:'Pan',zoom:'Zoom box',graph:'Graphing',coin:'Coin flip',dice:'Dice',random:'Random numbers',spinner:'Spinner wheel',names:'Name picker',alphabet:'Alphabetical names',counter:'Counter',tree:'Tree Diagram'};
export const WIDGET_TOOLS=['coin','dice','random','spinner','names','alphabet','counter','tree'];
export const defaultToolPolicy=()=>Object.fromEntries(Object.keys(TOOL_CATALOG).map(key=>[key,true]));
const STUDENT_DRAWING_TOOLS=new Set(['pen','pencil','highlighter','eraser','select','point','text','line','rect','ellipse','pan']);
export const defaultStudentToolPolicy=()=>Object.fromEntries(
 Object.keys(TOOL_CATALOG).map(key=>[key,STUDENT_DRAWING_TOOLS.has(key)])
);
export function studentToolPolicy(value){
 const policy={...defaultStudentToolPolicy(),...value};
 if(value?.pencil===undefined&&value?.pen!==undefined)policy.pencil=value.pen;
 return policy;
}
export function normalizeToolPolicy(value){
 if(value===null||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid tool settings.');
 for(const [key,enabled] of Object.entries(value))if(!Object.hasOwn(TOOL_CATALOG,key)||typeof enabled!=='boolean')throw new Error('Invalid tool setting.');
 return studentToolPolicy(value);
}
