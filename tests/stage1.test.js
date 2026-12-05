// Run: node --test tests/*.test.js   (set CBB_ROOT to test another checkout)
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),vm=require('vm'),path=require('path');
const root=process.env.CBB_ROOT||path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const engine=()=>{const w={};vm.runInNewContext(read('ratings-engine.js'),{window:w});return w.CBBAdjustedRatings};

// Four teams; true offensive/defensive rebounding strength is known and additive.
function reboundLeague(){
  const orb={A:8,B:3,C:-3,D:-8},drb={A:8,B:-3,C:3,D:-8},games=[];
  const order=['A','B','C','D'];let i=0;
  for(let r=0;r<2;r++)for(const h of order)for(const a of order)if(h!==a){
    // unbalanced schedule: the strongest pair meet far more often
    const times=(h<'C'&&a<'C')||(h>'B'&&a>'B')?4:1;
    for(let k=0;k<times;k++)games.push({id:i++,season:'2026',gameDate:'2026-01-'+String(1+(i%28)).padStart(2,'0'),homeTeam:h,awayTeam:a,neutralSite:true,homeScore:70,awayScore:70,home_pace:70,away_pace:70,
      home_orb:30+orb[h]-drb[a],away_orb:30+orb[a]-drb[h]});
  }
  return {games,orb,drb};
}
test('rebounding adjustment moves toward true strength',()=>{
  const {games,orb,drb}=reboundLeague(),R=engine().build(games,{maxPerTeam:Infinity,paceGames:games});
  // A and D each play 24 games, so the engine keeps 24/(24+8) = 75% of the signal.
  // Undo that shrinkage before comparing with the true A-minus-D gap of 16.
  const gap=k=>(R.get('A')[k]-R.get('D')[k])/0.75;
  assert.ok(Math.abs(gap('orb')-(orb.A-orb.D))<2.5,'offensive rebounding gap '+gap('orb').toFixed(2));
  assert.ok(Math.abs(gap('oppOrb')-(drb.A-drb.D))<2.5,'defensive rebounding gap '+gap('oppOrb').toFixed(2));
});
test('schedule import covers every hour of the season',async()=>{
  const spans=[],els={};
  const el=id=>els[id]??={value:'',textContent:'',options:[],addEventListener(e,f){this[e]=f}};
  const store={};
  vm.runInNewContext(read('schedule.js'),{console,URLSearchParams,Intl,Date,confirm:()=>true,document:{getElementById:el},
    localStorage:{getItem:k=>store[k]||null,setItem:(k,v)=>store[k]=v},
    fetch:async url=>{const q=new URL(url,'http://x').searchParams;if(q.get('startDateRange'))spans.push([Date.parse(q.get('startDateRange')),Date.parse(q.get('endDateRange'))]);
      return {ok:true,json:async()=>[{id:1,homeTeam:'A',awayTeam:'B',startDate:'2026-11-02T00:00:00Z'}]}}});
  el('scheduleDate').value='';spans.length=0;
  await el('importSchedule').click();
  spans.sort((a,b)=>a[0]-b[0]);
  assert.ok(spans.length>3);
  for(let i=1;i<spans.length;i++)assert.ok(spans[i][0]-spans[i-1][1]<=1000,'gap after '+new Date(spans[i-1][1]).toISOString());
});
test('occasional non-Division I opponents are removed',()=>{
  const d1=Array.from({length:12},(_,i)=>'T'+i),games=[];
  for(let r=0;r<2;r++)for(let i=0;i<12;i++)for(let j=i+1;j<12;j++)games.push({season:'2026',homeTeam:d1[i],awayTeam:d1[j]});
  games.push({season:'2026',homeTeam:'T0',awayTeam:'NAIA School'});
  const out=engine().divisionOne(games);
  assert.strictEqual(out.length,games.length-1);
});
test('small datasets are left alone',()=>{
  const g=[{season:'2026',homeTeam:'A',awayTeam:'B'}];
  assert.strictEqual(engine().divisionOne(g).length,1);
});
test('Independent conference is accepted',()=>{
  const s=read('cbbd-import.js'),pre=s.slice(s.indexOf('const D1='),s.indexOf('const num='));
  assert.ok(new Function(pre+'return isD1')()('Independent'));
});
test('distribution titles use team names, not code text',()=>{
  assert.ok(!/"'\+targetTeam[AB]\+'/.test(read('matchup-lab.js')));
});
test('70%+ count includes the 70-79 tier',()=>{
  assert.match(read('matchup-lab.js'),/strongCount=audit\.tier70_79\+/);
});
test('clearing data also resets import progress',()=>{
  const clear=read('app.js').split('$("clearData")')[1];
  assert.match(clear,/removeItem\("cbb-lab-cbbd-import-v3"\)/);
});
test('page and service worker request the same file versions',()=>{
  const page=[...read('index.html').matchAll(/src="([\w-]+\.js(?:\?v=[\w-]+)?)"/g)].map(m=>'/'+m[1]);
  for(const f of page)assert.ok(read('sw.js').includes('"'+f+'"'),f);
});
test('inline page script parses',()=>{
  const inline=[...read('index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.ok(inline.length);
  for(const m of inline)new vm.Script(m[1]);
});
