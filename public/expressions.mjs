// A small expression parser. Expressions are interpreted as arithmetic, never JavaScript.
const functions = {
  sin:Math.sin, cos:Math.cos, tan:Math.tan, asin:Math.asin, acos:Math.acos, atan:Math.atan,
  sqrt:Math.sqrt, abs:Math.abs, exp:Math.exp, ln:Math.log, log:Math.log10,
  floor:Math.floor, ceil:Math.ceil, round:Math.round
};
const constants={pi:Math.PI,e:Math.E};
export function compileExpression(source, {linear=false}={}) {
  const text=(linear?source.trim():source.trim().replace(/^y\s*=/i,"")).replaceAll("π","pi").replaceAll("−","-")
    .replaceAll("×","*").replaceAll("÷","/");
  if(!text || text.length>300)throw new Error("Enter a function of x (up to 300 characters).");
  const tokens=[];
  let offset=0;
  while(offset<text.length){
    const char=text[offset];
    if(/\s/.test(char)){offset++;continue;}
    const number=/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(text.slice(offset));
    if(number){tokens.push({type:"number",value:Number(number[0])});offset+=number[0].length;continue;}
    const name=/^[A-Za-z]+/.exec(text.slice(offset));
    if(name){tokens.push({type:"name",value:name[0].toLowerCase()});offset+=name[0].length;continue;}
    if("+-*/^()".includes(char)){tokens.push({type:char});offset++;continue;}
    throw new Error("Use numbers, x, a–z parameters, + − * / ^, and functions such as sin(x).");
  }
  if(tokens.length>200)throw new Error("That expression is too long.");
  tokens.push({type:"end"});
  const variables=new Set();
  let cursor=0,usesX=false;
  const peek=()=>tokens[cursor].type;
  function atom(){
    const token=tokens[cursor++];
    if(token.type==="number")return {kind:"value",value:token.value};
    if(token.type==="("){
      const node=expression();
      if(peek()!==")")throw new Error("Close the parenthesis.");
      cursor++;return node;
    }
    if(token.type==="name"){
      if(Object.hasOwn(functions,token.value)){
        if(peek()!=="(")throw new Error("Write "+token.value+"(x) with parentheses.");
        cursor++;const input=expression();
        if(peek()!==")")throw new Error("Close the function’s parenthesis.");
        cursor++;return {kind:"call",name:token.value,input};
      }
      if(Object.hasOwn(constants,token.value))return {kind:"value",value:constants[token.value]};
      // Adjacent one-letter variables, such as ax, mean a*x.
      if(!(linear && token.value==="y") && !/^[a-df-hj-z]x?$/.test(token.value))throw new Error("Unknown name. Try sin(x), sqrt(x), or a single-letter parameter.");
      const letters=[...token.value];
      const nodes=letters.map(name=>{
        if(name==="x")usesX=true;
        else variables.add(name);
        return {kind:"variable",name};
      });
      return nodes.reduce((left,right)=>({kind:"binary",operator:"*",left,right}));
    }
    throw new Error("Expected a number, variable, or parenthesis.");
  }
  function power(){
    const left=atom();
    if(peek()!=="^")return left;
    cursor++;return {kind:"binary",operator:"^",left,right:unary()};
  }
  function unary(){
    if(peek()==="+" || peek()==="-"){
      const operator=tokens[cursor++].type;
      return {kind:"unary",operator,input:unary()};
    }
    return power();
  }
  function product(){
    let left=unary();
    while(true){
      let operator=peek(),implicit=false;
      if(["number","name","("].includes(operator)){operator="*";implicit=true;}
      if(operator!=="*" && operator!=="/")return left;
      if(!implicit)cursor++;
      left={kind:"binary",operator,left,right:unary()};
    }
  }
  function expression(){
    let left=product();
    while(peek()==="+" || peek()==="-"){
      const operator=tokens[cursor++].type;
      left={kind:"binary",operator,left,right:product()};
    }
    return left;
  }
  const tree=expression();
  if(peek()!=="end")throw new Error("Unexpected symbol or unmatched parenthesis.");
  function evaluate(node,x,parameters){
    if(node.kind==="value")return node.value;
    if(node.kind==="variable")return node.name==="x"?x:Number(parameters[node.name]??0);
    if(node.kind==="call")return functions[node.name](evaluate(node.input,x,parameters));
    if(node.kind==="unary"){
      const value=evaluate(node.input,x,parameters);
      return node.operator==="-"?-value:value;
    }
    const a=evaluate(node.left,x,parameters),b=evaluate(node.right,x,parameters);
    switch(node.operator){
      case "+":return a+b;
      case "-":return a-b;
      case "*":return a*b;
      case "/":return a/b;
      case "^":return Math.pow(a,b);
    }
  }
  if(linear){
    const invalid=()=>new Error("Use a linear equation with numeric coefficients, such as 3x + 4y = 3.");
    function coefficients(node){
      if(node.kind==="value")return [0,0,node.value];
      if(node.kind==="variable"){
        if(node.name==="x")return [1,0,0];
        if(node.name==="y")return [0,1,0];
        throw invalid();
      }
      if(node.kind==="unary"){
        const values=coefficients(node.input);
        return node.operator==="-"?values.map(value=>-value):values;
      }
      if(node.kind==="call"){
        const [a,b,c]=coefficients(node.input);
        if(a||b)throw invalid();
        return [0,0,functions[node.name](c)];
      }
      const left=coefficients(node.left),right=coefficients(node.right);
      const leftConstant=!left[0]&&!left[1],rightConstant=!right[0]&&!right[1];
      switch(node.operator){
        case "+":return left.map((value,index)=>value+right[index]);
        case "-":return left.map((value,index)=>value-right[index]);
        case "*":
          if(leftConstant)return right.map(value=>value*left[2]);
          if(rightConstant)return left.map(value=>value*right[2]);
          break;
        case "/":
          if(rightConstant&&right[2]!==0)return left.map(value=>value/right[2]);
          break;
        case "^":
          if(leftConstant&&rightConstant)return [0,0,left[2]**right[2]];
          break;
      }
      throw invalid();
    }
    const values=coefficients(tree);
    if(!values.every(Number.isFinite))throw invalid();
    return values;
  }
  return {usesX,variables:[...variables].sort(),evaluate:(x,parameters={})=>evaluate(tree,x,parameters)};
}
