export function robotsAllows(text,url){
 const groups=[];let group=null,hasRules=false;
 for(const line of text.split(/\r?\n/)){const m=line.split('#')[0].trim().match(/^([^:]+):\s*(.*)$/);if(!m)continue;const key=m[1].trim().toLowerCase(),value=m[2].trim();
  if(key==='user-agent'){if(!group||hasRules){group={agents:[],rules:[]};groups.push(group);hasRules=false}group.agents.push(value.toLowerCase())}
  else if(group&&(key==='allow'||key==='disallow')){hasRules=true;if(value)group.rules.push({allow:key==='allow',pattern:value})}
 }
 const target=new URL(url).pathname+new URL(url).search,rules=[];
 for(const group of groups.filter(g=>g.agents.includes('*')))for(const rule of group.rules){let pattern=rule.pattern,anchored=pattern.endsWith('$');if(anchored)pattern=pattern.slice(0,-1);const expression=pattern.split('*').map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('.*');if(new RegExp('^'+expression+(anchored?'$':'')).test(target))rules.push({...rule,length:pattern.replace(/\*/g,'').length})}
 rules.sort((a,b)=>b.length-a.length||Number(b.allow)-Number(a.allow));return !rules.length||rules[0].allow;
}
