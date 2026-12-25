'use strict';

const $ = id => document.getElementById(id);
const icon = id => '<svg aria-hidden="true"><use href="#'+id+'"/></svg>';
const loaded = {};
const fallback = {
  king_white:'♔', king_black:'♚', white_soldier:'♙', black_soldier:'♟',
  spell_white_blessing:'✨', spell_black_arrow:'🏹', spell_judgement:'☀', spell_call_dead:'☠',
  spell_mass_heal:'🌿',spell_mass_ap:'🔥',spell_king_prayer:'👑✨',spell_king_curse:'💥',stock_back:'🔮'
};
function art(id) {
  const img = new Image();
  img.alt = '';
  img.draggable = false;
  img.onerror = () => {
    img.onerror = null;
    const glyph = fallback[id] || '◆';
    const white = id.startsWith('white') || id.endsWith('white');
    const size=id==='spell_king_prayer'?47:80;
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text font-size="'+size+'" text-anchor="middle" x="50" y="'+(size===47?65:78)+'" fill="'+(white?'ivory':'#241c38')+'" stroke="'+(white?'navy':'lavender')+'" stroke-width="2">'+glyph+'</text></svg>';
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    if (loaded[id]) loaded[id].src = img.src;
  };
  img.src = loaded[id]?.src || CONFIG.assets[id] || './assets/images/'+id+'.png';
  return img;
}
for (const id in CONFIG.assets) {
  if (id === 'board_bg') {
    const bg = new Image();
    bg.onload = () => $('field').style.setProperty('--board','url("'+bg.src+'")');
    bg.src = CONFIG.assets[id];
  } else loaded[id] = art(id);
}
loaded.white_soldier.addEventListener('load', () => {
  document.querySelector('link[rel=icon]').href = loaded.white_soldier.src;
});

let g, busy, selected, spellIndex, focusUnit, soundOn = false, audio;
const delay = ms => new Promise(done => setTimeout(done,ms));
function beep(freq, duration=.13) {
  if (!soundOn || !window.AudioContext) return;
  audio ||= new AudioContext();
  const osc = audio.createOscillator(), gain = audio.createGain();
  osc.connect(gain).connect(audio.destination);
  osc.frequency.value = freq;
  gain.gain.value = .07;
  gain.gain.exponentialRampToValueAtTime(.0001,audio.currentTime + duration);
  osc.start();
  osc.stop(audio.currentTime + duration);
}
function updateSound() {
  $('volume').innerHTML = icon(soundOn ? 'sound' : 'mute');
  $('volume').title = soundOn ? '効果音をオフ' : '効果音をオン';
  $('volume').setAttribute('aria-pressed', soundOn);
}
$('volume').onclick = () => { soundOn = !soundOn; updateSound(); beep(620); };
updateSound();
function setGame(first) {
  g = newGame(first,true);
  busy = false; selected = new Set(); spellIndex = -1; focusUnit = null;
  render();
}
function enterTurn() {
  selected = new Set();
  spellIndex = -1;
  focusUnit = null;
  busy = g.side === 'black';
  render();
  if (busy) cpuMain(g);
}
function advance() {
  startTurn(g,other(g.side));
  enterTurn();
}
function king(side) {
  const el = $(side+'King'), cpu = side === 'black', team = g[side];
  el.classList.remove('king-hit','king-heal');
  el.classList.toggle('king-critical',team.hp<=CONFIG.kingSpellAmount);
  el.classList.toggle('king-danger',team.hp>CONFIG.kingSpellAmount && team.hp<=8);
  el.classList.toggle('stack-king-target',!!g.spellStack?.some(e=>kingTargetSide(e)===side));
  el.innerHTML = '<div class="portrait"></div><div class="vitals"><div class="who">'+
    sideName(side)+'の王 <small>'+(cpu?'CPU':'あなた')+'</small><span class="grave-count">墓地 '+team.grave.length+'</span></div>'+
    '<div class="health">'+icon('heart')+Math.max(team.hp,0)+'<small> / '+team.maxHP+'</small>'+
    '<div class="meter"><i style="width:'+Math.max(0,Math.min(team.hp,team.maxHP))*100/team.maxHP+'%"></i></div></div></div>';
  el.firstChild.append(art('king_'+side));
}
function hand() {
  const stock = g.white.stock;
  $('hidden').innerHTML = g.phase==='setup' ? '<span>黒の初期配置は非公開</span><div></div>' : '<span>ストック <b>'+g.black.stock.length+'</b></span><div></div>';
  if (g.phase!=='setup') for (let i=0;i<g.black.stock.length;i++) $('hidden').lastChild.append(art('stock_back'));
  $('count').innerHTML = stock.length+' <small>/ '+CONFIG.limit+'</small>';
  const box = $('hand');
  box.replaceChildren();
  if (!stock.length) box.textContent = 'ストックなし';
  stock.forEach((id,i) => {
    const unit = UNITS[id], def = unit || SPELLS[id];
    const b = document.createElement('button');
    b.title = unit ? def.name+'　攻撃力 '+def.atk+' ／ HP '+def.hp : def.help;
    const unavailable=!unit && def.target==='global' && !spellAvailable(g,'white',def);
    b.disabled = busy || !(g.phase === 'main' || (g.phase === 'setup' && unit)) ||
      (g.phase==='main' && !unit && (g.spellUses>=CONFIG.spellsPerTurn || unavailable));
    if(unavailable && def.scope==='king') b.title+=' 現在は王のHPが最大です。';
    if(unavailable && def.scope==='army') b.title+=' 現在は味方兵士がいません。';
    b.className = (unit?'unit':'spell') + (spellIndex===i?' chosen':'')+(def.theme?' theme-'+def.theme:'');
    b.innerHTML = '<span></span>'+def.name;
    b.firstChild.append(art(def.image));
    b.onclick = () => useStock(i);
    box.append(b);
  });
}
const node = u => $('piece'+u.id);
function lane(side) {
  const lane = $(side), army = g[side].army, defending = g.phase === 'block';
  lane.classList.toggle('stack-army-target',!!g.spellStack?.some(e=>SPELLS[e.id].scope==='army'&&e.side===side));
  const spell = SPELLS[g.white.stock[spellIndex]];
  const offset = lane.scrollLeft;
  lane.replaceChildren();
  for (const u of army) {
    const def = UNITS[u.type], b = document.createElement('button');
    const attacker = g.attacks.includes(u), attacking = attacker || selected.has(u);
    const pair = [...g.blocks].find(([a]) => u===a || blockersFor(g,a).includes(u));
    const can = !busy && ((g.phase==='setup' && side==='white') || (spell && targets(g,spell).includes(u)) ||
      (g.phase==='attack' && side==='white' && ready(u)) ||
      (defending && (attacker || side==='white' && !u.tired)));
    b.disabled = !can;
    b.id = 'piece'+u.id;
    b.className = ['piece',u.tired && 'tired',u.sick && 'sick',u.max-(u.tempHP||0)>def.hp && 'buff',
      u.tempHP && 'temp-hp',u.tempAP && 'temp-ap',
      u.hp<u.max && 'hurt',u.revived && 'revived',can && 'can', (u===focusUnit || attacking) && 'chosen',
      u===focusUnit && 'focused', pair && 'paired',
      g.spellStack?.some(e=>e.target===u) && 'stack-target'].filter(Boolean).join(' ');
    const state = attacking ? '攻撃' : u.tired ? '疲労' : u.sick ? 'Zzz' : '';
    b.title = def.name+' #'+u.id+'　攻撃力 '+u.atk+' ／ HP '+u.hp+' / '+u.max+' '+state+(u.tired?'　防御不可':'　防御可能');
    if(u.tempHP||u.tempAP) b.title+='　'+tempBuffDurationText()+(u.tempHP?' HP+'+u.tempHP:'')+(u.tempAP?' 攻撃力+'+u.tempAP:'');
    b.setAttribute('aria-label',b.title);
    b.innerHTML = '<span class="base"></span><span class="figure"></span>'+
      '<small class="piece-id">#'+u.id+'</small>'+
      (u.revived?'<small class="revived-badge">復活</small>':'')+
      (u.tempHP||u.tempAP?'<span class="temp-flags">'+(u.tempHP?'<small class="temp-hp-flag">'+(CONFIG.tempBuffDuration==='untilNextOwnTurn'?'🛡️+'+u.tempHP:'↑1T')+'</small>':'')+
        (u.tempAP?'<small class="temp-ap-flag">🔥+'+u.tempAP+'</small>':'')+'</span>':'')+
      '<span class="stat atk">'+icon('sword')+u.atk+'</span><span class="stat hp">'+icon('heart')+u.hp+'</span>'+
      (state || u===focusUnit ? '<small class="state">'+(u===focusUnit?'選択中':state)+'</small>' : '')+
      (!u.tired ? '<span class="guard" aria-hidden="true">'+icon('shield')+'</span>' : '')+
      (pair?'<small class="pair">'+(g.attacks.indexOf(pair[0])+1)+'</small>':'');
    b.querySelector('.figure').append(art(def.image));
    b.onclick = () => choose(u);
    lane.append(b);
  }
  lane.scrollLeft = offset;
}
function links() {
  const svg = $('links');
  svg.replaceChildren();
  if (!g || !['attack','block'].includes(g.phase)) return;
  const box = svg.getBoundingClientRect(), down = g.side==='black' ? 1 : -1;
  const paths = [];
  function anchor(u, dir) {
    const r = node(u).getBoundingClientRect();
    return [Math.max(5, Math.min(box.width-5,r.x+r.width/2-box.x)),r.y-box.y+r.height*(.5+dir*.42)];
  }
  for (const a of g.phase==='attack' ? selected : g.attacks) {
    const [x,y] = anchor(a,down);
    const blockers=blockersFor(g,a);
    for(const b of blockers.length?blockers:[null]) {
    const [ex,ey] = b ? anchor(b,-down) : [x,box.height/2+down*14];
    const c = b ? '#88ffed' : down===1 ? '#ff7768' : '#ffe084';
    const angle = Math.atan2(ey-y,ex-x)*180/Math.PI;
    paths.push('<g stroke="'+c+'" fill="'+c+'"><path stroke-width="3" d="M'+x+' '+y+'L'+ex+' '+ey+'"/>'+
      '<path transform="translate('+ex+' '+ey+') rotate('+angle+')" d="M0 0L-12 6L-9 0L-12 -6Z"/></g>');
    }
  }
  svg.innerHTML = paths.join('');
}
for (const side of ['white','black']) $(side).onscroll = links;
window.addEventListener('resize',links);
function controls() {
  let action, alt, msg, label;
  const def = SPELLS[g.white.stock[spellIndex]];
  if (g.phase==='setup') {
    action = '開戦！'; label = '初期配置'; msg = '兵士を押して配置・回収　配置した兵士はすぐ攻撃できます';
  } else if (g.phase==='over') {
    action = 'もう一度'; label = '決着'; msg = g.winner==='white' ? 'あなたの勝利！' : '黒の王の勝利';
  } else if (busy) {
    action = '進行中'; label = g.phase==='main' ? 'メイン' : '戦闘';
    msg = g.phase==='main' ? (g.side==='black'?'黒の王が行動中…':'魔法を解決中…') : '戦闘を解決中…';
  } else if (def) {
    action = '選択を解除'; label = def.name; msg = def.help + ' 強化する兵士を選択';
  } else if (g.phase==='main') {
    label = 'メイン';
    action = g.white.army.some(ready) ? '戦闘へ' : 'ターン終了';
    msg = g.spellUses>=CONFIG.spellsPerTurn ? 'このターンの魔法は使用済み' : g.white.stock.length ? 'ストックから兵士や魔法を使えます' : '行動を終えたら「'+action+'」へ';
    if (!g.white.army.length && g.white.stock.some(id=>UNITS[id])) msg = 'ストックの白の兵士を押して召喚';
  } else if (g.phase==='attack') {
    action = selected.size ? '攻撃確定（'+selected.size+'）' : '攻撃せず終了';
    alt = '戻る'; label = '攻撃'; msg = selected.size ? '攻撃する兵士を確認して「攻撃確定」' : '兵士を選ぶか「全員攻撃」を押してください';
  } else {
    label = '防御'; action = g.blocks.size ? '防御確定' : '防御しない';
    const dmg = sumAtk(g.attacks.filter(a => !g.blocks.has(a)));
    msg = (focusUnit ? '組み合わせる兵士を選択' : '白の兵士をタップで防御を追加・解除')+'　王 −'+dmg;
    if (focusUnit || g.blocks.size) alt = '割当解除';
  }
  $('message').innerHTML = '<b>'+label+'</b><span>'+msg+'</span>';
  $('go').innerHTML = action+icon('next');
  document.querySelector('.actions').classList.toggle('selection-empty',!busy &&
    (g.phase==='attack' && selected.size===0 || g.phase==='block' && g.blocks.size===0));
  $('go').disabled = busy && g.phase!=='over';
  $('secondary').hidden = !alt;
  $('secondary').textContent = alt||'';
  $('bulk').hidden = busy || !['attack','block'].includes(g.phase);
  $('bulk').textContent = g.phase==='attack' ? '全員攻撃' : '一括防御';
  $('bulk').title = g.phase==='attack' ? '攻撃できる兵士を全員選択します' : '防御できる兵士を攻撃に順番に割り当てます';
}
function render() {
  $('number').textContent = g.phase==='setup' ? '開戦前' : 'TURN '+g.turn;
  $('turn').textContent = g.phase==='setup' ? '初期配置' : g.phase==='over' ? '対戦終了' :
    (!busy && g.phase==='block') ? 'あなたの防御' : (g.side==='white'?'あなた':'CPU')+'のターン';
  $('turn').className = g.side;
  $('latest').textContent = g.logs[0].msg;
  king('black'); king('white'); hand();
  lane('black'); lane('white'); controls(); links();
}
function useStock(i) {
  if (!busy && g.phase==='setup') { setupPlace(g,'white',i); render(); return; }
  if (busy || g.phase !== 'main') return;
  const id = g.white.stock[i];
  if (UNITS[id]) {
    spellIndex = -1;
    animateSummon(summon(g,i));
  } else if (SPELLS[id].target==='global') {
    spellIndex=-1;
    if (spellAvailable(g,'white',SPELLS[id])) playMagic(g,'white',i,null);
  } else if (!targets(g,SPELLS[id]).length) {
    $('message').lastChild.textContent = '先に白の兵士を召喚してください';
    beep(160);
  } else if (SPELLS[id].all) {
    spellIndex = -1;
    playMagic(g,'white',i,targets(g,SPELLS[id])[0]);
  } else {
    spellIndex = spellIndex === i ? -1 : i;
    beep(700); render();
  }
}
function choose(u) {
  if (busy) return;
  if (g.phase==='setup') { setupReturn(g,'white',u); render(); return; }
  if (spellIndex>=0) {
    const i = spellIndex;
    spellIndex = -1;
    playMagic(g,'white',i,u);
    return;
  }
  if (g.phase==='attack') {
    if (selected.has(u)) selected.delete(u);
    else selected.add(u);
  } else if (g.phase==='block') {
    const isAttacker = g.attacks.includes(u);
    if (focusUnit && isAttacker !== g.attacks.includes(focusUnit)) {
      const [a,b] = isAttacker ? [u,focusUnit] : [focusUnit,u];
      if (blockersFor(g,a).includes(b)) {
        if(CONFIG.allowMultiBlock) {const remain=blockersFor(g,a).filter(x=>x!==b);if(remain.length)g.blocks.set(a,remain);else g.blocks.delete(a);}
        else assign(g,a,null);
      } else if(!assign(g,a,b)) {
        $('message').lastChild.textContent='この攻撃には防御兵が割り当て済みです';
        focusUnit=null;beep(160);return;
      }
      focusUnit = null;
    } else if (!isAttacker) {
      const existing = [...g.blocks].find(([a]) => blockersFor(g,a).includes(u));
      if (existing) {
        if(CONFIG.allowMultiBlock) {const remain=blockersFor(g,existing[0]).filter(x=>x!==u);if(remain.length)g.blocks.set(existing[0],remain);else g.blocks.delete(existing[0]);}
        else assign(g,existing[0],null);
        focusUnit = null;
      } else {
        const open = g.attacks.find(a => !g.blocks.has(a));
        if (open) {
          assign(g,open,u);
          focusUnit = null;
        } else {
          focusUnit = focusUnit === u ? null : u;
        }
      }
    } else focusUnit = focusUnit===u ? null : u;
  }
  beep(550); render();
}
$('secondary').onclick = () => {
  if (busy) return;
  focusUnit = null;
  if (g.phase==='attack') { selected.clear(); g.phase='main'; }
  else g.blocks.clear();
  render();
};
$('bulk').onclick = () => {
  if (busy) return;
  if (g.phase==='attack') {
    for (const u of g.white.army) if (ready(u)) selected.add(u);
    render();
    return;
  }
  if (g.phase!=='block') return;
  focusUnit = null;
  const used = new Set(g.attacks.flatMap(a => blockersFor(g,a)));
  const available = g.white.army.filter(u=>!u.tired && !used.has(u));
  for (const a of g.attacks) {
    if (!available.length) break;
    if (!blockersFor(g,a).length) assign(g,a,available.shift());
  }
  if (CONFIG.allowMultiBlock && g.attacks.length) {
    let index = 0;
    while (available.length) assign(g,g.attacks[index++ % g.attacks.length],available.shift());
  }
  render();
  if (available.length) $('message').lastChild.textContent =
    available.length+'体は待機中　白の兵士をタップで防御を追加・解除';
};
$('go').onclick = () => {
  if (g.phase==='setup') { setupFinish(g); enterTurn(); return; }
  if (g.phase==='over') return restart();
  if (busy) return;
  beep(410);
  if (spellIndex>=0) { spellIndex = -1; render(); return; }
  if (g.phase==='block') return battle(g);
  if (g.phase==='main' && g.white.army.some(ready)) {
    g.phase='attack'; render(); return;
  }
  declare(g,[...selected]);
  selected.clear();
  if (!g.attacks.length) return advance();
  cpuBlock(g);
  battle(g);
};

function animateSummon(u) {
  render();
  node(u).scrollIntoView({block:'nearest',inline:'nearest'});
  node(u).classList.add('arrive');
  beep(330);
}
function impact(el, amount, dead) {
  el.classList.add('damage');
  const n = document.createElement('em');
  n.textContent = '−'+amount;
  el.append(n);
  if (dead) el.classList.add('fall');
}
function kingTargetSide(entry) {
  const spell=SPELLS[entry.id];
  if(spell.scope!=='king') return null;
  return spell.kingTarget==='ally'?entry.side:other(entry.side);
}
function stackTargetText(game,entry,event) {
  const spell=SPELLS[entry.id];
  if(spell.scope==='army') return '味方兵士 全員（'+(event?.targetCount??game[entry.side].army.length)+'体）';
  if(spell.scope==='king') {
    const side=kingTargetSide(entry), before=event?.before??game[side].hp;
    const after=event?.after;
    return sideName(side)+'の王（HP '+Math.max(0,before)+(after===undefined?'':' → '+Math.max(0,after))+'）';
  }
  return entry.target?UNITS[entry.target.type].name+' #'+entry.target.id+' HP'+Math.max(0,entry.target.hp):'全体';
}
function showStack(game, cards, current=null) {
  const list=$('stackCards');
  list.replaceChildren();
  $('stackGuide').textContent=CONFIG.interruptsEnabled?'詠唱中にカウンター・後から先に解決':'後から先に解決';
  $('stackPanel').classList.toggle('king-magic',cards.some(c=>kingTargetSide(c.entry)));
  const next=[...game.spellStack].pop();
  const forecast=forecastSpellStack(game);
  for (const c of [...cards].reverse()) {
    const e=c.entry, def=SPELLS[e.id], prediction=forecast.get(e), event=c.event||prediction;
    const valid=(!prediction?.fizzle)&&(def.target==='global'||spellTargets(game,e.side,def).includes(e.target));
    const fatal=def.scope==='king' && !c.status && prediction && prediction.after<=0;
    const row=document.createElement('div');
    row.className=['stack-card',e.side,e===next&&!c.status?'next':'',e===current?'resolving':'',
      c.fizzle?'fizzle':!valid&&!c.status?'invalid':'',def.theme?'theme-'+def.theme:'',fatal?'fatal':''].filter(Boolean).join(' ');
    row.title=def.help;
    row.innerHTML='<span class="order">'+c.order+'</span><span class="stack-icon"></span><span class="stack-info"></span><span class="badge"></span>';
    row.querySelector('.stack-icon').append(art(def.image));
    row.querySelector('.stack-info').innerHTML='<b>'+sideName(e.side)+'・'+def.name+'</b>'+stackTargetText(game,e,event);
    const badge=row.querySelector('.badge');
    badge.textContent=c.status || (!valid?'不発予定'+(def.scope==='army'?'（味方消滅）':''):
      fatal?(e===next?'次に解決・致命傷！':'致命傷！'):e===next?'次に解決':'待機');
    const outcome=def.scope==='king'&&c.status?.match(/ (撃破！|生存！)$/);
    if(outcome) {
      badge.textContent=c.status.slice(0,-outcome[0].length)+' ';
      const label=document.createElement('span');
      label.className='king-outcome';label.textContent=outcome[1];badge.append(label);
    }
    list.append(row);
  }
}
function responseChoice(game, cards, options) {
  if (!options.length) return Promise.resolve(null);
  return new Promise(resolveChoice => {
    const list=$('stackChoices');
    showStack(game,cards);
    list.replaceChildren();
    const top=game.spellStack.at(-1);
    const threatened=top?.id==='spell_black_arrow' && top.side==='black' &&
      game.white.army.includes(top.target) ? top.target : null;
    const priority=[];
    if(top.id==='spell_king_curse' && game.white.hp<=CONFIG.kingSpellAmount) {
      const prayer=options.find(option=>option.id==='spell_king_prayer');
      if(prayer) priority.push(prayer);
    }
    if(threatened) {
      const blessing=options.find(option=>option.id==='spell_white_blessing' &&
        (option.u===threatened || SPELLS[option.id].all));
      if(blessing) priority.push(blessing);
      if(threatened.hp===CONFIG.arrowDamage && CONFIG.massHealMode==='temp') {
        const shield=options.find(option=>option.id==='spell_mass_heal');
        if(shield) priority.push(shield);
      }
    }
    const others=document.createElement('div');
    others.className='stack-other-choices';
    const finish=choice=>{
      list.replaceChildren();
      $('stackPass').hidden=true;
      resolveChoice(choice);
    };
    for (const option of [...priority,...options.filter(o=>!priority.includes(o))]) {
      const {id,i,u,count}=option, spell=SPELLS[id];
      const b=document.createElement('button');
      b.className='stack-choice'+(spell.theme?' theme-'+spell.theme:'');
      b.title=spell.help;
      const title=document.createElement('span');
      title.className='choice-title';
      title.textContent=spell.name+' → '+(spell.scope?stackTargetText(game,{id,side:'white',target:u}):spell.target==='global'?'全体':spell.all?'味方全員':
        UNITS[u.type].name+' #'+u.id+'（攻撃'+u.atk+' / HP'+u.hp+'）');
      const quantity=document.createElement('span');
      quantity.className='choice-count';
      quantity.textContent='×'+count;
      b.append(title,quantity);
      if (priority.includes(option)) {
        const hint=document.createElement('span');
        hint.className='choice-hint';
        if(id==='spell_king_prayer') {
          const after=Math.min(game.white.maxHP,game.white.hp+CONFIG.kingSpellAmount)-CONFIG.kingSpellAmount;
          b.classList.add('choice-priority');
          hint.textContent='致命傷を回避・呪撃後HP '+Math.max(0,after);
        } else if (threatened.hp+1<=CONFIG.arrowDamage) {
          b.classList.add('choice-warning');
          hint.textContent='※ 強化しても撃破（HP'+threatened.hp+'→'+(threatened.hp+1)+'）';
        } else {
          b.classList.add('choice-priority');
          hint.textContent=(threatened.hp<=CONFIG.arrowDamage?'対象を守る・':'対象を強化・')+
            'HP'+threatened.hp+'→'+(threatened.hp+1)+(threatened.hp<=CONFIG.arrowDamage?'で生存':'');
        }
        b.append(hint);
        list.append(b);
      } else others.append(b);
      b.onclick=()=>finish({i,u});
    }
    if (others.childElementCount) list.append(others);
    $('stackPass').hidden=false;
    $('stackPass').onclick=()=>finish(null);
  });
}
function animateKingMagic(event) {
  if(!event.kingSide || event.fizzle) return;
  const target=$(event.kingSide+'King'), healing=event.entry.id==='spell_king_prayer';
  target.classList.add('stack-king-target',healing?'king-heal':'king-hit');
  const floating=document.createElement('span');
  floating.className='king-magic-float '+(healing?'heal':'hit');
  floating.textContent=healing?'+'+(event.after-event.before):'−'+CONFIG.kingSpellAmount;
  target.append(floating);
}
async function playMagic(game,side,i,u) {
  if (!queueSpell(game,side,i,u)) return;
  busy=true; render();
  const cards=[{entry:game.spellStack[0],order:1}];
  $('stackPanel').hidden=false;
  for(const el of [document.querySelector('header'),$('field'),document.querySelector('.dock'),$('log')]) el.inert=true;
  showStack(game,cards);
  while (game.spellStack.length) {
    await delay(180);
    if (g!==game) return;
    const responder=game.spellPriority;
    const options=interruptOptions(game,responder);
    if (!options.length) break;
    if (responder==='white') {
      const choice=await responseChoice(game,cards,options);
      if (g!==game) return;
      if (!choice) break;
      if (!queueSpell(game,'white',choice.i,choice.u,true)) break;
    } else {
      const choice=cpuInterruptSpell(game,'black');
      if(!choice || !queueSpell(game,'black',choice.i,choice.u,true)) break;
    }
    cards.push({entry:game.spellStack[game.spellStack.length-1],order:cards.length+1});
    render();
    showStack(game,cards);
  }
  while (game.spellStack.length && !game.winner) {
    const entry=game.spellStack[game.spellStack.length-1];
    const e=resolveSpellStep(game), card=cards.find(c=>c.entry===entry);
    card.event=e;
    card.fizzle=!!e.fizzle;
    card.status=e.fizzle?e.result:e.global?e.result:e.after<=0&&e.result.includes('王に')?'撃破！王へ+'+CONFIG.arrowKingDamage:e.after<=0?'撃破！':e.result;
    render(); showStack(game,cards,entry);
    if(SPELLS[entry.id].scope==='army' && !e.fizzle) $(entry.side).classList.add('stack-army-target');
    animateKingMagic(e);
    await delay(CONFIG.stackStepMs);
    if (g!==game) return;
  }
  for(const c of cards) if (!c.status) c.status='決着により終了';
  if(game.winner) game.spellStack.length=0;
  showStack(game,cards);
  $('stackClose').hidden=false;
  await new Promise(done=>{
    const timeout=setTimeout(done,CONFIG.stackDoneHoldMs);
    $('stackClose').onclick=()=>{clearTimeout(timeout);done();};
  });
  $('stackClose').hidden=true;
  $('stackPanel').hidden=true;
  for(const el of [document.querySelector('header'),$('field'),document.querySelector('.dock'),$('log')]) el.inert=false;
  game.spellPriority=null;
  if (g!==game) return;
  if (game.winner) {
    busy=false; render();
    if (!$('modal').open) result();
  } else {
    busy=game.side==='black';
    render();
  }
}
async function cpuMain(game) {
  await delay(420);
  if (game!==g) return;
  let i;
  while ((i=g.black.stock.findIndex(id=>UNITS[id]))!==-1) {
    animateSummon(summon(g,i));
    await delay(185);
    if (game!==g) return;
  }
  while (g.spellUses<CONFIG.spellsPerTurn) {
    const choice=cpuMainSpell(g,'black');
    if(!choice) break;
    await playMagic(g,'black',choice.i,choice.u);
    if (game!==g) return;
    if (game.winner) return;
  }
  declare(g,cpuAttack(g));
  if (!g.attacks.length) return advance();
  if (!g.white.army.some(u=>!u.tired)) return battle(g);
  busy = false; beep(270); render();
}
async function battle(game) {
  busy = true; focusUnit = null;
  render();
  await delay(680);
  if (g!==game) return;
  for (const u of g.attacks) node(u).classList.add('charge');
  await delay(180);
  if (g!==game) return;
  const {hits,direct,side} = resolve(game);
  $('links').replaceChildren();
  beep(100,.35);
  for (const {to,amount} of hits) impact(node(to),amount,to.hp<=0);
  if (direct) impact($(side+'King'),direct);
  await delay(600);
  if (g!==game) return;
  $(side+'King').classList.remove('damage');
  if (g.winner) {
    render();
    if (!$('modal').open) result();
  } else advance();
}
function modal(heading,html) {
  $('heading').textContent = heading;
  $('content').innerHTML = html;
  if (!$('modal').open) $('modal').showModal();
  $('modal').scrollTop = 0;
}
function restart() {
  modal('新しい対戦','<p>先攻を選んで対戦を始めます。現在の対戦はリセットされます。</p>'+
    '<button data-first="white">白が先攻（あなた）</button><button data-first="black">黒が先攻（CPU）</button><button data-first="random">ランダム</button>');
}
function result() {
  modal(g.winner==='white'?'あなたの勝利！':'あなたの敗北',
    '<p>'+g.turn+'ターンで'+sideName(other(g.winner))+'の王のHPが0になりました。</p><button id="resultlog">バトルログを見る</button><button id="again">もう一度遊ぶ</button>');
  $('again').onclick = restart;
  $('resultlog').onclick = () => $('log').click();
}
function drawProbabilityText() {
  const labels={unit:'兵士',spell:'既存魔法',army:'盤面中魔法',king:'王直接魔法',major:'大魔法'};
  const weights=drawWeights(),total=weights.reduce((sum,[,weight])=>sum+weight,0);
  return weights.filter(([,weight])=>weight>0).map(([id,weight])=>labels[id]+(100*weight/total)+'%').join('、');
}
$('content').addEventListener('click', e => {
  let first = e.target.dataset.first;
  if (!first) return;
  if (first==='random') first = Math.random()<.5 ? 'white':'black';
  $('modal').close();
  for (const side of ['white','black']) $(side+'King').classList.remove('damage');
  setGame(first);
});
$('restart').onclick = restart;
$('log').onclick = () => modal('バトルログ',g.logs.map(l=>'<p><b>TURN '+l.turn+'</b>　'+l.msg+'</p>').join(''));
$('help').onclick = () => modal('遊び方',
  '<p>あなたは白の王です。黒の王のHPを先に0にすると勝利です。</p>'+
  '<h3>初期配置</h3><p>開戦前に兵士を押して配置します。場の兵士を押すと手元に戻せます。開戦すると黒の配置が公開されます。初期配置の兵士はすぐ攻撃・防御できます。</p><h3>1　召喚と魔法</h3><p>ストックを押すと、兵士を何体でも召喚できます。魔法は通常'+CONFIG.spellsPerTurn+'回までです。兵士は攻撃力1、HP2。左の剣が攻撃力、右のハートが残りHPです。ダメージは残ります。</p>'+
  Object.values(SPELLS).map(s=>'<div class="explain">'+art(s.image).outerHTML+'<span><b>'+s.name+'</b>（'+sideName(s.side)+'）<br>'+s.help+'</span></div>').join('')+
  '<h3>2　攻撃</h3><p>「戦闘へ」を押して攻撃する兵士を選びます。「全員攻撃」で攻撃可能な兵士を一括選択し、兵士を押して個別に外せます。選ばずにターンを終えても構いません。召喚した直後（Zzz）は攻撃できません。攻撃した兵士は疲労し、次の自分のターンまで守れません。</p>'+
  '<h3>カウンター（魔法への割り込み）</h3><p>自分のターンの魔法は'+CONFIG.spellsPerTurn+'回までです。'+(CONFIG.interruptsEnabled?'カウンターは、相手が魔法を詠唱している隙にこちらの魔法を差し込む仕組みです。通常の攻撃には詠唱が間に合わないため、割り込めません。別枠で各ターン'+CONFIG.interruptsPerTurn+'回までカウンターでき、後から唱えた魔法が先に解決します。対象がいなければ不発になります。':'カウンターは無効です。')+'</p>'+
  '<h3>3　防御</h3><p>盾マークのある兵士は防御できます。Zzzでも守れます。「一括防御」で、未割り当ての攻撃に防御できる兵士を順に割り当てます。割り当て済みの白を押すと個別に解除できます。相手を指定するには、先に攻撃中の黒を押してから白を選びます。防御で疲労することはありません。</p>'+
  '<p>組になった兵士は同時に攻撃力分のダメージを与え合います。止めなかった攻撃は王が受けます。</p>'+
  '<h3>補充</h3><p>最初は'+CONFIG.initial+'個。'+(CONFIG.firstTurnDraw?'先攻の初回から':'先攻の初回を除き、')+'手番ごとに1個補充します。上限は'+CONFIG.limit+'個で、'+drawProbabilityText()+'です。</p>');
setGame('black');
