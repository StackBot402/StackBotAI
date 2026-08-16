const j=JSON.parse(require('fs').readFileSync(require('os').homedir()+'/.hibidmcp/config.json','utf8'));
const d=j.databases;
if (Array.isArray(d)) d.forEach(x => console.log(x.name || x.slug, x.host?.slice(0,20)));
else console.log(JSON.stringify(d, (k,v) => k==='password'?'***':v, 2).slice(0,2000));
