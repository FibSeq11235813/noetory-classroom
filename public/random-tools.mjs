export const randomUnit=()=>crypto.getRandomValues(new Uint32Array(1))[0]/4294967296;
export function diceRoll(faces,count,rng=randomUnit){
 if(!Number.isInteger(faces)||faces<2||faces>1000||!Number.isInteger(count)||count<1||count>20)throw new Error('Choose 2–1000 faces and 1–20 dice.');
 return Array.from({length:count},()=>Math.floor(rng()*faces)+1);
}
export function isPrime(n){if(n<2||!Number.isInteger(n))return false;for(let d=2;d*d<=n;d++)if(n%d===0)return false;return true;}
export function randomNumbers({min,max,count,type='integer',unique=false},rng=randomUnit){
 if(!Number.isFinite(min)||!Number.isFinite(max)||min>max||Math.abs(min)>1e6||Math.abs(max)>1e6||!Number.isInteger(count)||count<1||count>100)throw new Error('Use a valid range within ±1,000,000 and 1–100 results.');
 if(!['integer','even','odd','prime','decimal'].includes(type))throw new Error('Unknown number type.');
 if(type==='decimal'){
  const low=Math.ceil(min*100),high=Math.floor(max*100),size=high-low+1;
  if(size<1||unique&&count>size)throw new Error('Not enough two-decimal values in this range.');
  const output=[],seen=new Set();while(output.length<count){const n=low+Math.floor(rng()*size);if(!unique||!seen.has(n)){output.push(n/100);seen.add(n);}}return output;
 }
 const low=Math.ceil(min),high=Math.floor(max);
 if(high-low>100000)throw new Error('For integer types, use a range spanning at most 100,000.');
 const pool=[];for(let n=low;n<=high;n++)if(type==='integer'||type==='even'&&n%2===0||type==='odd'&&Math.abs(n%2)===1||type==='prime'&&isPrime(n))pool.push(n);
 if(!pool.length||unique&&count>pool.length)throw new Error('Not enough matching numbers in this range.');
 return Array.from({length:count},()=>{const i=Math.floor(rng()*pool.length);return unique?pool.splice(i,1)[0]:pool[i];});
}
export function wheelSectors(count,text,weighted){
 if(!Number.isInteger(count)||count<2||count>40)throw new Error('Choose 2–40 sectors.');
 const lines=text.trim()?text.trim().split('\n').map(s=>s.trim()).filter(Boolean):Array.from({length:count},(_,i)=>String(i+1));
 if(lines.length<2||lines.length>40)throw new Error('Enter 2–40 sector labels, one per line.');
 return lines.map(line=>{
  const index=line.lastIndexOf(':'),label=weighted&&index>=0?line.slice(0,index).trim():line;
  const weight=weighted&&index>=0?Number(line.slice(index+1)):1;
  if(!label||!Number.isFinite(weight)||weight<=0||weight>1e6)throw new Error('Weights must be positive; use Label:weight.');
  return {label:label.slice(0,60),weight};
 });
}
export function weightedPick(sectors,rng=randomUnit){
 const total=sectors.reduce((sum,s)=>sum+s.weight,0),draw=rng()*total;let start=0;
 for(let i=0;i<sectors.length;i++){const end=start+sectors[i].weight;if(draw<end||i===sectors.length-1)return {index:i,label:sectors[i].label,angle:(start+sectors[i].weight/2)/total*360};start=end;}
}

const NAME_BANK=[
 'Abbie,Aaron,Amelia,Avery,Alex','Brian,Bella,Ben,Bianca,Blake','Calvin,Chloe,Casey,Cameron,Clara','Dylan,Daisy,Daniel,Diana,Drew','Evan,Emma,Eli,Elena,Ellis','Finn,Freya,Felix,Fiona,Frankie','Grace,Gavin,Gia,George,Gabriel','Hannah,Henry,Hazel,Hugo,Harper','Isaac,Isla,Ivy,Ian,Indigo','Jack,Jade,Jordan,Julia,Jasper','Kai,Kira,Kevin,Kate,Kendall','Liam,Lena,Leo,Lily,Luca','Maya,Miles,Mia,Max,Morgan','Noah,Nina,Nolan,Nora,Nico','Owen,Olivia,Oscar,Opal,Orion','Piper,Peter,Penny,Parker,Paige','Quinn,Quincy,Quentin,Quilla,Quinlan','Riley,Ruby,Ryan,Rose,Rowan','Sam,Sofia,Sebastian,Sadie,Sage','Theo,Tessa,Tyler,Tara,Taylor','Uma,Uri,Uriah,Ulysses,Una','Violet,Victor,Vera,Vincent,Vivian','Will,Wren,Wendy,Wyatt,Willow','Xavier,Xena,Xander,Xia,Ximena','Yara,Yusuf,Yvonne,Yuri,Yasmin','Zoe,Zach,Zara,Zane,Zion'];
export function alphabeticalNames(count,rng=randomUnit){if(!Number.isInteger(count)||count<1||count>26)throw new Error('Choose 1–26 names.');return NAME_BANK.slice(0,count).map(row=>{const options=row.split(',');return options[Math.min(options.length-1,Math.floor(rng()*options.length))];});}
export function randomNumberSets(text,rng=randomUnit){const lines=String(text).trim().split(/\n/).filter(l=>l.trim());if(!lines.length||lines.length>30)throw new Error('Enter 1–30 sets.');let total=0;return lines.map((line,index)=>{const [count,min,max,type='integer',unique='false',...rest]=line.split(',').map(s=>s.trim());if(rest.length||!count||!min||!max||!['true','false','yes','no','unique'].includes(unique.toLowerCase()))throw new Error('Set '+(index+1)+': use count, min, max, type, unique (optional).');total+=Number(count);if(total>100)throw new Error('Use at most 100 numbers in total.');return randomNumbers({count:+count,min:+min,max:+max,type:type.toLowerCase(),unique:['true','yes','unique'].includes(unique.toLowerCase())},rng);});}
