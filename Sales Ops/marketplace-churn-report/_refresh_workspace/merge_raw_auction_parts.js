const fs = require('fs');
const path = require('path');

const dir = __dirname;
const cols = ['customer_id', 'source_id', 'last_close_dt', 'n12', 'n90', 'np90', 'g90', 'gp90'];
const r1 = require('./auctionPart1.cjs');
const r2 = require('./auctionPart2.cjs');
const rows = r1.concat(r2);
fs.writeFileSync(path.join(dir, 'raw_auction.json'), JSON.stringify({ columns: cols, rows }));
console.log('raw_auction.json rows:', rows.length);
