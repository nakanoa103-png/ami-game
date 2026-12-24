'use strict';

const CONFIG = {
  initial: 5, limit: 7, weights: {unit: 70, spell: 15, army: 5, king: 5, major: 5},
  massHealMode: 'temp', // temp: 一時HP強化、permanent: 回復のみ
  tempBuffDuration: 'endOfTurn', // endOfTurn: 発動ターン終了、untilNextOwnTurn: 次の自ターン開始
  kingSpellAmount: 4,
  prayerMainHP: 12, prayerMainMissing: 6, prayerResponseHP: 8,
  stackStepMs: 850, stackDoneHoldMs: 1200,
  initialMinimumUnits: 1, firstTurnDraw: true, arrowDamage: 2, arrowKingDamage: 1,
  firstHP: 20, secondHP: 24, spellsPerTurn: 1, interruptsEnabled: true,
  interruptsPerTurn: 1, arrowBonusMode: 'mainOnly',
  // スタック最上段の魔法IDごとに、割り込みから除外する魔法IDを指定。
  interruptExcludedSpells: {
    spell_call_dead: ['spell_judgement'],
    spell_judgement: ['spell_white_blessing', 'spell_call_dead', 'spell_mass_heal', 'spell_mass_ap']
  },
  allowMultiBlock: false, resurrectionMode: 'reviveBoth', dangerHP: 8,
  whiteSpell: 'A', // A: 光の加護、B: 盾の加護
  assets: Object.fromEntries([
    'white_soldier', 'black_soldier', 'spell_white_blessing', 'spell_black_arrow',
    'spell_judgement', 'spell_call_dead', 'spell_mass_heal', 'spell_mass_ap',
    'spell_king_prayer', 'spell_king_curse', 'stock_back', 'king_white', 'king_black', 'board_bg'
  ].map(id => [id, './assets/images/' + id + (id==='spell_judgement'||id==='spell_call_dead'?'.svg':'.png')]))
};

const UNITS = {
  white_soldier: {side:'white', name:'白の兵士', image:'white_soldier', atk:1, hp:2},
  black_soldier: {side:'black', name:'黒の兵士', image:'black_soldier', atk:1, hp:2}
};
function tempBuffDurationText() {
  return CONFIG.tempBuffDuration==='untilNextOwnTurn'?'次の自分のターン開始まで':'このターン終了まで';
}
const SPELLS = {
  spell_white_blessing: {
    side:'white', name:'光の加護', image:'spell_white_blessing', target:'ally',
    help:'味方1体の攻撃力・現在HP・最大HPを永続的に1ずつ増やします。',
    apply(u) { u.atk++; u.hp++; u.max++; return '攻撃力とHPが1上昇'; }
  },
  spell_black_arrow: {
    side:'black', name:'闇の矢', image:'spell_black_arrow', target:'enemy',
    help:'敵の兵士1体に'+CONFIG.arrowDamage+'ダメージ。'+(CONFIG.arrowBonusMode==='never'?'':(CONFIG.arrowBonusMode==='always'?'撃破すると':'通常使用で撃破すると')+'敵の王にも'+CONFIG.arrowKingDamage+'ダメージ。'),
    apply(u,g,meta = {}) {
      u.hp -= CONFIG.arrowDamage;
      const bonus = CONFIG.arrowBonusMode === 'always' || (CONFIG.arrowBonusMode === 'mainOnly' && !meta.interrupt);
      if (u.hp <= 0 && bonus && CONFIG.arrowKingDamage) {
        g[other(meta.side || g.side)].hp -= CONFIG.arrowKingDamage;
        return CONFIG.arrowDamage+'ダメージ、王に'+CONFIG.arrowKingDamage+'ダメージ';
      }
      return CONFIG.arrowDamage+'ダメージ';
    }
  },
  spell_mass_heal: {
    side:'white', get name() { return CONFIG.massHealMode==='temp'?'聖なる防壁':'聖なる回復'; },
    image:'spell_mass_heal', category:'army', target:'global', scope:'army', theme:'emerald',
    get help() { return CONFIG.massHealMode==='temp'?tempBuffDurationText()+'味方全員の現在HP・最大HP＋1。効果解除時は元の最大HPを上限にします。':'味方全員のHPを1回復します（最大HPまで）。'; },
    available:g=>g.white.army.length>0,
    apply(u,g) {
      const army=g.white.army;
      for(const ally of army) {
        if(CONFIG.massHealMode==='temp') {
          ally.max++; ally.hp++; ally.tempHP=(ally.tempHP||0)+1;
        } else ally.hp=Math.min(ally.max,ally.hp+1);
      }
      return CONFIG.massHealMode==='temp'?'一時防衛：'+army.length+'体（+0/+1）':'全体回復：'+army.length+'体（HP＋1まで）';
    }
  },
  spell_mass_ap: {
    side:'black',name:'戦意高揚',image:'spell_mass_ap',category:'army',target:'global',scope:'army',theme:'fire',
    get help() { return tempBuffDurationText()+'味方全員の攻撃力を1増やします。'; },
    available:g=>g.black.army.length>0,
    apply(u,g) {
      for(const ally of g.black.army) { ally.atk++; ally.tempAP=(ally.tempAP||0)+1; }
      return '一時強化：'+g.black.army.length+'体（+1/+0）';
    }
  },
  spell_king_prayer: {
    side:'white',name:'王の祈り',image:'spell_king_prayer',category:'king',target:'global',scope:'king',kingTarget:'ally',theme:'gold',
    get help() { return '白の王のHPを'+CONFIG.kingSpellAmount+'回復します（初期最大HPまで）。'; },
    available:g=>g.white.hp<g.white.maxHP,
    apply(u,g,entry={}) {
      const before=g.white.hp;
      g.white.hp=Math.min(g.white.maxHP,before+CONFIG.kingSpellAmount);
      if(entry.interrupt && before<=CONFIG.kingSpellAmount && g.white.hp>CONFIG.kingSpellAmount) {
        const curse=g.spellStack?.find(e=>e.id==='spell_king_curse');
        if(curse) curse.savedByPrayer=true;
      }
      return '王HP +'+(g.white.hp-before)+'（'+before+' → '+g.white.hp+'）';
    }
  },
  spell_king_curse: {
    side:'black',name:'王への呪撃',image:'spell_king_curse',category:'king',target:'global',scope:'king',kingTarget:'enemy',theme:'curse',
    get help() { return '白の王に直接'+CONFIG.kingSpellAmount+'ダメージを与えます。'; },
    available:g=>g.white.hp>0,
    apply(u,g,entry={}) {
      const before=g.white.hp;
      g.white.hp-=CONFIG.kingSpellAmount;
      if(g.white.hp<=0) {g.winner='black';g.phase='over';}
      return '敵王へ -'+CONFIG.kingSpellAmount+'（'+before+' → '+Math.max(0,g.white.hp)+'）'+
        (g.winner?' 撃破！':entry.savedByPrayer?' 生存！':'');
    }
  },
  spell_judgement: {
    side:'white', name:'審判の光', image:'spell_judgement', category:'major', target:'global',
    help:'場の白・黒すべての兵士を破壊します。場が空のときは使えません。',
    available:g=>g.white.army.length+g.black.army.length>0,
    apply(u,g) {
      const w=g.white.army.length,b=g.black.army.length;
      for(const side of ['white','black']) for(const unit of g[side].army) unit.hp=0;
      return '全破壊：白'+w+'・黒'+b;
    }
  },
  spell_call_dead: {
    side:'black', name:'死者の呼び声', image:'spell_call_dead', category:'major', target:'global',
    help:(CONFIG.resurrectionMode==='swap'?'場の全兵士を破壊し、それ以前の墓地の兵士を復活。':'双方の墓地から兵士を復活。')+'復活兵は次に倒れると消滅します。',
    available:g=>CONFIG.resurrectionMode==='swap' ? g.white.grave.length+g.black.grave.length+g.white.army.length+g.black.army.length>0 : g.white.grave.length+g.black.grave.length>0,
    apply(u,g) {
      const saved={white:g.white.grave.splice(0),black:g.black.grave.splice(0)};
      let destroyed={white:0,black:0};
      if(CONFIG.resurrectionMode==='swap') {
        for(const side of ['white','black']) {
          destroyed[side]=g[side].army.length;
          for(const unit of g[side].army) unit.hp=0;
        }
        clearDead(g);
      }
      for(const side of ['white','black']) for(const type of saved[side]) {
        const def=UNITS[type];
        g[side].army.push({id:++g.serial,type,atk:def.atk,hp:def.hp,max:def.hp,sick:true,tired:false,revived:true});
      }
      return (CONFIG.resurrectionMode==='swap'?'全破壊：白'+destroyed.white+'・黒'+destroyed.black+' / ':'')+
        '復活：白'+saved.white.length+'・黒'+saved.black.length;
    }
  }
};
if (CONFIG.whiteSpell === 'B') {
  Object.assign(SPELLS.spell_white_blessing, {
    name:'盾の加護', all:true,
    help:'味方全員の現在HPと最大HPを永続的に1ずつ増やします。',
    apply(u,g) {
      for (const ally of g.white.army) { ally.hp++; ally.max++; }
      return '味方全員のHPが1上昇';
    }
  });
} else if (CONFIG.whiteSpell !== 'A') {
  throw new Error('CONFIG.whiteSpell は A または B を指定してください');
}
const other = side => side === 'white' ? 'black' : 'white';
const sideName = side => side === 'white' ? '白' : '黒';
const ready = u => !u.tired && !u.sick;
const sumAtk = army => army.reduce((n,u) => n + u.atk, 0);
function drawCategory(side, category, random = Math.random) {
  const pool = category === 'unit' ? UNITS : SPELLS;
  const ids = Object.keys(pool).filter(k => pool[k].side === side &&
    (category === 'unit' || (pool[k].category || 'spell') === category));
  if (!ids.length) throw new Error('抽選対象がありません: '+side+' '+category);
  return ids.length === 1 ? ids[0] : ids[Math.floor(random() * ids.length)];
}
function weightedCategory(categories,random) {
  const entries=categories.filter(([,weight])=>weight>0);
  let roll=random()*entries.reduce((sum,[,weight])=>sum+weight,0);
  for(const [category,weight] of entries) {
    if(roll<weight) return category;
    roll-=weight;
  }
  return entries.at(-1)?.[0];
}
function drawWeights() {
  return ['unit','spell','army','king','major'].map(category=>[category,CONFIG.weights[category]||0]);
}
function draw(side, random = Math.random) {
  return drawCategory(side,weightedCategory(drawWeights(),random),random);
}
function initialStock(side) {
  const stock = [];
  const minimum = Math.min(CONFIG.initial, CONFIG.initialMinimumUnits);
  const weights=drawWeights();
  const probability = CONFIG.weights.unit / weights.reduce((sum,[,weight])=>sum+weight,0);
  const spellWeights=weights.filter(([category,weight])=>category!=='unit'&&weight>0);
  if (minimum > 0 && probability <= 0) throw new Error('初期兵士を保証するには兵士の抽選率を正にしてください');
  // 条件付き抽選。残り枠で必要数を満たせる確率を使う。
  function chance(n,k) {
    if (k <= 0) return 1;
    if (k > n) return 0;
    let sum = 0, term = Math.pow(1-probability,n);
    if (probability === 1) return 1;
    for (let j=0;j<=n;j++) {
      if (j>=k) sum += term;
      term *= (n-j)/(j+1)*probability/(1-probability);
    }
    return sum;
  }
  let need = minimum;
  for (let i=0;i<CONFIG.initial;i++) {
    const remaining = CONFIG.initial-i;
    const p = need > 0 ? probability*chance(remaining-1,need-1)/chance(remaining,need) : probability;
    const isUnit = Math.random() < p;
    const category = isUnit ? 'unit' : spellWeights.length===1 ? spellWeights[0][0] : weightedCategory(spellWeights,Math.random);
    stock.push(drawCategory(side,category));
    if (isUnit) need--;
  }
  return stock;
}
function newGame(first, setup = false) {
  const team = side => ({
    hp:side===first?CONFIG.firstHP:CONFIG.secondHP,
    maxHP:side===first?CONFIG.firstHP:CONFIG.secondHP, stock:initialStock(side), army:[], grave:[]
  });
  const g = {white:team('white'), black:team('black'), turn:0, serial:0, logs:[]};
  if (setup) {
    Object.assign(g,{first,side:'white',phase:'setup',attacks:[],blocks:new Map()});
    record(g,'初期配置　兵士を配置して開戦');
  } else startTurn(g, first);
  return g;
}
function setupPlace(g, side, i) {
  if (g.phase !== 'setup' || !UNITS[g[side].stock[i]]) return;
  const type = g[side].stock.splice(i,1)[0], def = UNITS[type];
  const u = {id:++g.serial,type,atk:def.atk,hp:def.hp,max:def.hp,sick:false,tired:false};
  g[side].army.push(u);
  return u;
}
function setupReturn(g,side,u) {
  if (g.phase !== 'setup') return;
  const i=g[side].army.indexOf(u);
  if (i<0) return;
  g[side].army.splice(i,1);
  g[side].stock.push(u.type);
}
function setupFinish(g) {
  if (g.phase !== 'setup') return;
  let i;
  while ((i=g.black.stock.findIndex(id=>UNITS[id]))>=0) setupPlace(g,'black',i);
  record(g,'初期配置を公開　白'+g.white.army.length+'体・黒'+g.black.army.length+'体');
  startTurn(g,g.first);
}
function record(g, msg) {
  g.logs.unshift({turn:g.turn, msg});
  if (g.logs.length > 120) g.logs.pop();
}
function startTurn(g, side) {
  if(g.turn>0) expireTurnEffects(g,side);
  g.turn++;
  Object.assign(g, {side, phase:'main', attacks:[], blocks:new Map()});
  g.spellUses = 0;
  g.interruptUses = {white:0, black:0};
  g.spellStack = [];
  g.spellPriority = null;
  const team = g[side];
  for (const u of team.army) {
    u.sick = u.tired = false;
    UNITS[u.type].onStart?.(u,g);
  }
  let info = '先攻のため補充なし';
  if (g.turn > 1 || CONFIG.firstTurnDraw) {
    if (team.stock.length < CONFIG.limit) {
      const item = draw(side);
      team.stock.push(item);
      info = side === 'white' ? (UNITS[item] || SPELLS[item]).name + 'を補充' : 'ストックを1個補充';
    } else info = 'ストック上限のため補充なし';
  }
  record(g, sideName(side) + 'のターン開始　' + info);
}
function expireTurnEffects(g,nextSide) {
  // 次の自ターンまでの効果は、手番を迎える陣営だけ解除する。
  const sides=CONFIG.tempBuffDuration==='untilNextOwnTurn'&&nextSide?[nextSide]:['white','black'];
  for(const side of sides) for(const u of g[side].army) {
    if(u.tempHP) {
      u.max-=u.tempHP;u.hp=Math.min(u.hp,u.max);delete u.tempHP;
    }
    if(u.tempAP) {u.atk-=u.tempAP;delete u.tempAP;}
  }
}
function summon(g, i) {
  const team = g[g.side], type = team.stock[i], def = UNITS[type];
  if (g.phase !== 'main' || !def) return;
  team.stock.splice(i,1);
  const u = {id:++g.serial, type, atk:def.atk, hp:def.hp, max:def.hp, sick:true, tired:false};
  team.army.push(u);
  def.onSummon?.(u,g);
  record(g, def.name + 'を召喚');
  return u;
}
function targets(g, spell) {
  if(spell.target==='global') return [];
  return g[spell.target === 'ally' ? g.side : other(g.side)].army;
}
function clearDead(g) {
  for (const team of [g.white,g.black]) {
    for(const u of team.army) if(u.hp<=0 && !u.revived) team.grave.push(u.type);
    team.army = team.army.filter(u => u.hp > 0);
  }
}
function cast(g, i, u) {
  const stock = g[g.side].stock, spell = SPELLS[stock[i]];
  if (g.phase !== 'main' || !spell || !targets(g,spell).includes(u)) return;
  stock.splice(i,1);
  const result = spell.apply(u,g);
  record(g, spell.name + '　' + (spell.all ? result : UNITS[u.type].name + 'に' + result + (u.hp <= 0 ? '、撃破' : '')));
  clearDead(g);
  if (g[other(g.side)].hp <= 0) { g.winner = g.side; g.phase = 'over'; }
  return true;
}
function spellTargets(g,side,spell) {
  return g[spell.target==='ally'?side:other(side)].army;
}
function canRespond(g, side) {
  return interruptOptions(g,side).length>0;
}
function spellAvailable(g,side,spell) {
  return spell.target==='global' ? spell.available(g) : spellTargets(g,side,spell).length>0;
}
function interruptOptions(g,side) {
  const top=g.spellStack?.at(-1);
  if (!CONFIG.interruptsEnabled || g.phase!=='main' || !top ||
      g.spellPriority!==side || g.interruptUses[side]>=CONFIG.interruptsPerTurn) return [];
  const excluded=CONFIG.interruptExcludedSpells[top.id] || [];
  const grouped=new Map();
  g[side].stock.forEach((id,i)=>{
    const spell=SPELLS[id];
    if (!spell || spell.side!==side || excluded.includes(id)) return;
    if (grouped.has(id)) grouped.get(id).count++;
    else grouped.set(id,{id,i,count:1});
  });
  const options=[];
  for (const group of grouped.values()) {
    const spell=SPELLS[group.id];
    if (!spellAvailable(g,side,spell)) continue;
    const units=spell.target==='global' ? [null] : spellTargets(g,side,spell);
    const choices=spell.all ? units.slice(0,1) : units;
    for (const u of choices) options.push({...group,u});
  }
  return options;
}
function queueSpell(g,side,i,u,interrupt=false) {
  const id=g[side].stock[i], spell=SPELLS[id];
  if (g.phase!=='main' || !spell || spell.side!==side) return false;
  if (spell.target==='global' ? !spellAvailable(g,side,spell) : !spellTargets(g,side,spell).includes(u)) return false;
  if (interrupt) {
    if (!interruptOptions(g,side).some(option=>option.id===id)) return false;
    g.interruptUses[side]++;
  } else {
    if (side!==g.side || g.spellStack.length || g.spellUses>=CONFIG.spellsPerTurn) return false;
    g.spellUses++;
  }
  g[side].stock.splice(i,1);
  g.spellStack.push({id,side,target:u,interrupt});
  g.spellPriority=other(side);
  const targetLabel=u?UNITS[u.type].name+' #'+u.id:spell.scope==='king'?
    sideName(spell.kingTarget==='ally'?side:other(side))+'の王':spell.scope==='army'?'味方兵士全員':'全体';
  record(g,sideName(side)+'が'+spell.name+'を'+(interrupt?'割り込み':'使用')+'（対象 '+targetLabel+'）');
  return true;
}
function resolveSpellStep(g) {
  if (g.spellStack.length && !g.winner) {
    const entry=g.spellStack.pop(), spell=SPELLS[entry.id];
    if(spell.target==='global') {
      if(spell.scope==='army' && !g[entry.side].army.length) {
        const result='不発（味方消滅）';
        record(g,spell.name+'　'+result);
        return {entry,result,global:true,fizzle:true,targetCount:0};
      }
      const targetCount=spell.scope==='army'?g[entry.side].army.length:undefined;
      const kingSide=spell.scope==='king'?(spell.kingTarget==='ally'?entry.side:other(entry.side)):null;
      const before=kingSide?g[kingSide].hp:undefined;
      const result=spell.apply(null,g,entry);
      clearDead(g);
      record(g,spell.name+'　'+result);
      return {entry,result,global:true,targetCount,kingSide,before,after:kingSide?g[kingSide].hp:undefined};
    }
    const candidates=spellTargets(g,entry.side,spell);
    const u=spell.all ? candidates[0] : entry.target;
    if (!u || !candidates.includes(u)) {
      record(g,spell.name+'（対象 #'+entry.target.id+'）は不発');
      return {entry,fizzle:true,result:'不発（対象消滅）'};
    }
    const before=u.hp;
    const result=spell.apply(u,g,entry);
    record(g,spell.name+'　'+(spell.all?result:UNITS[u.type].name+' #'+u.id+'に'+result+(u.hp<=0?'、撃破':'')));
    clearDead(g);
    const event={entry,before,after:u.hp,result};
    if (g[other(entry.side)].hp<=0) { g.winner=entry.side; g.phase='over'; }
    return event;
  }
  return null;
}
function resolveSpellStack(g) {
  const events=[];
  while (g.spellStack.length && !g.winner) events.push(resolveSpellStep(g));
  g.spellPriority=null;
  return events;
}
function forecastSpellStack(g) {
  const forecast=new Map();
  if(!g.spellStack?.length || g.winner) return forecast;
  const copy=structuredClone(g);
  while(copy.spellStack.length && !copy.winner) {
    const entry=g.spellStack[copy.spellStack.length-1];
    forecast.set(entry,resolveSpellStep(copy));
  }
  return forecast;
}
function declare(g, chosen) {
  if (!['main','attack'].includes(g.phase)) return;
  g.attacks = g[g.side].army.filter(u => ready(u) && chosen.includes(u));
  for (const u of g.attacks) {
    u.tired = true;
    UNITS[u.type].onAttack?.(u,g);
  }
  g.phase = g.attacks.length ? 'block' : 'end';
  record(g, sideName(g.side) + (g.attacks.length ? 'の兵士' + g.attacks.length + '体が攻撃' : 'は攻撃せずに終了'));
}
function assign(g, a, b) {
  if (g.phase !== 'block' || !g.attacks.includes(a)) return;
  if (!b) return g.blocks.delete(a);
  if (b.tired || !g[other(g.side)].army.includes(b)) return;
  const existing=blockersFor(g,a);
  if (!CONFIG.allowMultiBlock && existing.length && !existing.includes(b)) return false;
  for (const [prev] of g.blocks) {
    const remaining=blockersFor(g,prev).filter(u=>u!==b);
    if (!remaining.length) g.blocks.delete(prev);
    else g.blocks.set(prev,CONFIG.allowMultiBlock?remaining:remaining[0]);
  }
  const updated=blockersFor(g,a);
  updated.push(b);
  g.blocks.set(a,CONFIG.allowMultiBlock?updated:b);
  return true;
}
function blockersFor(g,a) {
  const value=g.blocks.get(a);
  return value ? Array.isArray(value)?value:[value] : [];
}
function resolve(g) {
  if (g.phase !== 'block') return;
  g.phase = 'end';
  const side = other(g.side), hits = [];
  let direct = 0;
  function hit(from,to) {
    const amount = UNITS[from.type].damage?.(from,to,g) ?? from.atk;
    hits.push({to,amount});
  }
  for (const a of g.attacks) {
    const blockers=blockersFor(g,a);
    if (blockers.length) {
      let remaining=a.atk;
      for(const b of blockers) {
        const amount=Math.min(remaining,Math.max(0,b.hp));
        if(amount>0) {hits.push({to:b,amount});remaining-=amount;}
        hit(b,a);
      }
    }
    else direct += a.atk;
  }
  for (const {to,amount} of hits) to.hp -= amount;
  g[side].hp -= direct;
  const lost = hits.filter(h => h.to.hp <= 0).map(h => UNITS[h.to.type].name);
  clearDead(g);
  if (lost.length) record(g, '撃破　' + lost.join('・'));
  record(g, g.blocks.size + '体をブロック　' + sideName(side) + 'の王に' + direct + 'ダメージ');
  if (g[side].hp <= 0) {
    g.phase = 'over';
    g.winner = g.side;
  }
  return {hits,direct,side};
}

function cpuTarget(g, spell) {
  const rank = u => (u.hp <= 2 ? 1000 : 0) + 10*u.atk - u.hp;
  return [...targets(g,spell)].sort((a,b) => rank(b) - rank(a))[0];
}
function cpuWantsMajor(g,side) {
  if(side==='white') {
    const diff=g.black.army.length-g.white.army.length;
    return diff>=2 || (g.white.hp<=CONFIG.dangerHP && diff>0);
  }
  const diff=g.black.grave.length-g.white.grave.length;
  return CONFIG.resurrectionMode==='swap' ? diff+g.white.army.length-g.black.army.length>=2 :
    diff>=2 || (g.black.hp<=CONFIG.dangerHP && diff>=0 && g.black.grave.length>0);
}
function cpuMainSpell(g,side=g.side) {
  const own=g[side];
  const global=id=>{
    const i=own.stock.indexOf(id);
    return i>=0 && spellAvailable(g,side,SPELLS[id])?{id,i,u:null}:null;
  };
  const major=side==='white'?'spell_judgement':'spell_call_dead';
  const curse=side==='black'?global('spell_king_curse'):null;
  if(curse && g.white.hp<=CONFIG.kingSpellAmount) return curse;
  if(cpuWantsMajor(g,side) && global(major)) return global(major);
  const attackers=cpuAttack(g,side);
  if(side==='white') {
    const missing=own.maxHP-own.hp;
    if(missing>0 && (own.hp<=CONFIG.prayerMainHP || missing>=CONFIG.prayerMainMissing)) {
      const prayer=global('spell_king_prayer');
      if(prayer) return prayer;
    }
    const wantsHeal=CONFIG.massHealMode==='temp' ? own.army.length>=2 :
      own.army.filter(u=>u.hp<u.max).length>=2 || attackers.some(u=>u.hp===1);
    if(wantsHeal && global('spell_mass_heal')) return global('spell_mass_heal');
    const id='spell_white_blessing',i=own.stock.indexOf(id);
    if(i>=0 && own.army.length) return {id,i,u:[...own.army].sort((a,b)=>b.atk-a.atk||b.hp-a.hp)[0]};
  } else {
    if(curse) return curse;
    const canTrade=attackers.some(u=>u.hp===1 &&
      g.white.army.some(enemy=>!enemy.tired && enemy.hp<=u.atk+1));
    if((own.army.filter(ready).length>=2 || canTrade) && global('spell_mass_ap')) return global('spell_mass_ap');
    const id='spell_black_arrow',i=own.stock.indexOf(id);
    if(i>=0 && g.white.army.length) return {id,i,u:cpuTarget(g,SPELLS[id])};
  }
  return null;
}
function cpuInterruptSpell(g,side) {
  const options=interruptOptions(g,side), top=g.spellStack.at(-1);
  if(!options.length) return null;
  const find=(id,u=null)=>options.find(o=>o.id===id && o.u===u);
  if(side==='white' && top.id==='spell_king_curse' &&
    g.white.hp<g.white.maxHP && (g.white.hp<=CONFIG.kingSpellAmount || g.white.hp<=CONFIG.prayerResponseHP)) {
    const prayer=find('spell_king_prayer');
    if(prayer) return prayer;
  }
  if(side==='white' && top.id==='spell_black_arrow' && top.target?.hp===CONFIG.arrowDamage) {
    const blessing=find('spell_white_blessing',top.target);
    if(blessing) return blessing;
    const shield=CONFIG.massHealMode==='temp' && find('spell_mass_heal');
    if(shield) return shield;
  }
  if(side==='black' && top.id==='spell_white_blessing' && top.target?.hp<=CONFIG.arrowDamage) {
    const arrow=find('spell_black_arrow',top.target);
    if(arrow) return arrow;
  }
  return cpuWantsMajor(g,side)?find(side==='white'?'spell_judgement':'spell_call_dead')||null:null;
}
function cpuAttack(g, side = 'black') {
  const opponent = other(side), army = g[side].army, attackers = army.filter(ready);
  const blockers = g[opponent].army.filter(u => !u.tired);
  if (attackers.length - blockers.length >= g[opponent].hp) return attackers;
  const threat = [...g[opponent].army].sort((a,b) => b.atk-a.atk);
  let reserve = army.length - attackers.length;
  while (attackers.length && sumAtk(threat.slice(reserve)) >= g[side].hp) {
    attackers.pop();
    reserve++;
  }
  if (g[side].hp <= 5 && attackers.length > 1 && reserve === 0 && threat.length) attackers.pop();
  return attackers;
}
function cpuBlock(g, side = 'black') {
  const available = g[side].army.filter(u => !u.tired).sort((a,b) => b.hp-a.hp);
  const priority = u => u.atk * 10 + (u.hp <= 1 ? 1 : 0);
  for (const a of [...g.attacks].sort((a,b) => priority(b) - priority(a))) {
    if (!available.length) break;
    assign(g,a,a.atk >= available[0].hp ? available.pop() : available.shift());
  }
  if(CONFIG.allowMultiBlock) {
    for(const a of [...g.attacks].sort((x,y)=>y.atk-x.atk)) {
      let assigned=blockersFor(g,a);
      while(available.length && assigned.length && sumAtk(assigned)<a.hp) {
        assign(g,a,available.shift()); assigned=blockersFor(g,a);
      }
    }
  }
}
if (typeof module !== 'undefined') module.exports = {
  CONFIG, UNITS, SPELLS, draw, newGame, setupPlace, setupReturn, setupFinish, startTurn, summon, cast, spellTargets,spellAvailable,interruptOptions,canRespond,queueSpell,resolveSpellStep,resolveSpellStack, declare, assign,blockersFor,clearDead,
  resolve, cpuAttack, cpuBlock, cpuTarget, cpuMainSpell,cpuInterruptSpell,expireTurnEffects,tempBuffDurationText,forecastSpellStack,drawWeights, other, ready
};
