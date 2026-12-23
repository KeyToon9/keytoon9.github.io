(() => {
  const $ = s => document.querySelector(s);
  const stage = $('#main'), rows = [...document.querySelectorAll('.record')];
  const list = $('.files'), count = rows.length, status = $('#status');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const sound = detail => document.dispatchEvent(new CustomEvent('kt:audio',{detail}));
  // The CRT restores its own scrolling list after the final fonts and
  // bezel layout are known. Do not let the browser restore a provisional row.
  try{history.scrollRestoration='manual'}catch{}
  let current = 0, job = 0, href = '', phase = 'idle', lastPointer = '';
  const go = p => {
    phase = stage.dataset.phase = p;
    status.textContent = ({fetch:'取档中',open:'展开中',scan:'扫描中',return:'归档中',idle:'就绪'})[p];
  };
  function ensureVisible(link) {
    // Use layout pixels. The start-up sweep temporarily scales the entire
    // CRT, so projected client rectangles would only scroll a fraction.
    const top=link.offsetTop-rows[0].offsetTop;
    const bottom=top+link.offsetHeight;
    if(top<list.scrollTop-1)list.scrollTop=top;
    else if(bottom>list.scrollTop+list.clientHeight+1)list.scrollTop=bottom-list.clientHeight;
  }
  function choose(value,reveal=false,silent=false) {
    if (phase!=='idle') return;
    const i = (value+count)%count;
    if(i===current&&rows[i].classList.contains('selected')){
      if(reveal)ensureVisible(rows[i]);
      return;
    }
    if(i!==current&&!silent)sound('hover');
    rows[current].classList.remove('selected');
    current=i;
    rows[i].classList.add('selected');
    $('#pos').textContent=String(i+1).padStart(2,'0');
    if (reveal) ensureVisible(rows[i]);
    window.armature?.select(i);
  }
  function remember() {
    try { sessionStorage.setItem('kt:slot',JSON.stringify({index:current,url:href,scroll:list.scrollTop})); } catch {}
  }
  const restore = (state=history.state) => {
    if (state && Number.isInteger(state.slot) && rows[state.slot]) {
      choose(state.slot,false,true);
      list.scrollTop=state.offset||0;
      ensureVisible(rows[current]);
    } else choose(0);
  };
  function boot() {
    if(phase!=='idle')return;
    stage.classList.remove('boot');
    void stage.offsetWidth;
    stage.classList.add('boot');
    window.armature?.boot();
    sound('boot');
  }
  let preview=null, pos=0, lastTime=null, direction=0, queued=null, landed=false;
  function resetPage(){
    preview?.remove();
    preview=null;
  }
  function preload(url){
    const old=preview?.querySelector('iframe');
    if(old&&old.src===url)return;
    resetPage();
    const page=document.createElement('div');
    page.className='imprint';
    page.inert=true;page.setAttribute('aria-hidden','true');
    const frame=document.createElement('iframe');
    frame.className='paper-scan';frame.name='kt-paper';
    frame.tabIndex=-1;frame.title='文章扫描预览';
    const sheen=document.createElement('div');
    sheen.className='sheen';
    frame.addEventListener('load',()=>page.classList.add('ready'),{once:true});
    frame.src=url;
    page.append(frame,sheen);
    stage.append(page);
    preview=page;
  }
  function leave(){
    if(!href||landed)return;
    landed=true;
    cancelAnimationFrame(job);
    try{history.replaceState({slot:current,offset:list.scrollTop},'')}catch{}
    remember();
    const url=href;href='';
    location.assign(url);
  }
  function rest(){
    cancelAnimationFrame(job);
    resetPage();lastTime=null;direction=0;pos=0;href='';
    go('idle');window.armature?.stop();
    if(queued){
      const next=queued;queued=null;
      openPost(next.index,next.url);
    }
  }
  function tick(){
    // A navigation/GL warm-up can leave the first rAF timestamp a full
    // compilation behind. Use the time at delivery to keep the first sweep.
    const now=performance.now();
    if(document.hidden){lastTime=null;job=requestAnimationFrame(tick);return}
    const rig=window.armature;
    if(!rig||motion.matches){
      direction>0?leave():rest();
      return;
    }
    const seconds=lastTime===null?0:Math.max(0,Math.min(.128,(now-lastTime)/1000));
    lastTime=now;
    const old=pos;
    pos=Math.min(rig.end,Math.max(Math.min(pos,0),pos+seconds*direction));
    if(direction>0){
      if(pos>=3.08&&phase==='fetch')go('open');
      if(pos>=4.365&&phase==='open')go('scan');
    }
    for(const [at,action] of direction>0?rig.marks:rig.returns){
      if(direction>0?(old<at&&pos>=at):(old>at&&pos<=at))sound(action);
    }
    rig.at(pos);
    if(direction>0&&pos>=rig.end){leave();return}
    if(direction<0&&pos<=0){rest();return}
    job=requestAnimationFrame(tick);
  }
  function cancel(){
    if(phase==='idle')return;
    queued=null;
    if(direction<0){direction=-3.25;return}
    href='';
    if(pos<=0){rest();return}
    // Never remove a file between its berth and the scanner. Reverse the
    // already traversed part of the same drive profile, including the jaws.
    go('return');
    direction=-1.56;lastTime=null;
    sound('cancel');
  }
  function play(returning=false){
    cancelAnimationFrame(job);
    lastTime=null;
    const rig=window.armature;
    preload(returning?rows[current].href:href);
    const align=rig.begin(current,returning);
    pos=returning?rig.end:-align;
    direction=returning?-1.31:1;
    go(returning?'return':'fetch');
    if(returning||!align)sound(returning?'return':'pick');
    rig.at(pos);
    job=requestAnimationFrame(tick);
  }
  function openPost(index,url){
    if(phase==='return'){queued={index,url};return}
    if(phase!=='idle')return;
    choose(index,true);
    href=url;
    if(motion.matches||!window.armature)leave();
    else play();
  }

  function hit(event,i){
    if(!event.clientX&&!event.clientY)return i;
    const slot=window.armature?.hit(event.clientX,event.clientY);
    return rows[slot]?slot:i;
  }
  rows.forEach((link,i) => {
    link.addEventListener('focus',()=>choose(i,true));
    link.addEventListener('pointermove',event=>{
      const key=event.clientX+','+event.clientY;
      if(event.pointerType!=='touch' && lastPointer!==key) choose(hit(event,i));
      lastPointer=key;
    });
    link.addEventListener('pointerenter',event=>{if(event.pointerType!=='touch'&&phase!=='return')choose(hit(event,i))});
    link.addEventListener('click',event=>{
      if (event.button||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
      event.preventDefault(); const slot=hit(event,i);openPost(slot,rows[slot].href);
    });
  });
  $('#search').addEventListener('click',event=>{
    const link=event.target.closest('.match');
    if(!link||event.ctrlKey||event.metaKey||event.shiftKey)return;
    const i=rows.findIndex(a=>a.href===link.href);
    if(i<0)return;
    event.preventDefault();
    $('#search').close();
    openPost(i,link.href);
  });
  $('[data-previous]').onclick=()=>choose(current-1,true);
  $('[data-next]').onclick=()=>choose(current+1,true);
  $('[data-cancel]').onclick=cancel;
  $('[data-skip]').onclick=leave;
  $('.power').onclick=boot;
  $('#replay').onclick=e=>{e.preventDefault();boot()};
  document.addEventListener('keydown',e=>{
    if($('dialog[open]')||e.isComposing||e.ctrlKey||e.altKey||e.metaKey)return;
    if(e.key==='Escape'&&phase!=='idle'){cancel();return}
    if(phase!=='idle')return;
    const step = {ArrowUp:-1,ArrowLeft:-1,ArrowDown:1,ArrowRight:1}[e.key];
    if(step){e.preventDefault();choose(current+step,true);rows[current].focus({preventScroll:true})}
    if(e.key==='Enter'&&e.target===document.body){e.preventDefault();rows[current].click()}
  });
  function resize(){
    const n=Math.max(2,Math.min(count,Math.round(list.clientHeight/Math.max(43,Math.min(76,innerHeight*.064)))));
    stage.style.setProperty('--line-height',list.clientHeight/n+'px');
    if(!window.armature){
      for(const link of rows)link.classList.remove('long');
      const long=rows.filter(link=>{
        const label=link.querySelector('strong');
        return label.scrollWidth>label.clientWidth+1;
      });
      for(const link of long)link.classList.add('long');
    }
    ensureVisible(rows[current]);
  }
  new ResizeObserver(resize).observe(list);
  document.fonts.ready.then(resize);
  let shine=0;
  document.addEventListener('pointermove',e=>{
    if(motion.matches||e.pointerType==='touch')return;
    const u=e.clientX/innerWidth-.5;
    cancelAnimationFrame(shine);
    shine=requestAnimationFrame(()=>{
      stage.style.setProperty('--shine',u*24+'px');
      stage.style.setProperty('--sun',u*82+'px');
    });
  },{passive:true});
  window.addEventListener('pagehide',()=>{
    cancelAnimationFrame(job);lastTime=null;
  });
  function arrive(persisted){
    landed=false;direction=0;queued=null;href='';
    go('idle');
    let prior=null;
    try{
      prior=JSON.parse(sessionStorage.getItem('kt:slot'));
      sessionStorage.removeItem('kt:slot');
    }catch{}
    const back=persisted||performance.getEntriesByType('navigation')[0]?.type==='back_forward';
    // Use the exact URL first. Re-sorting or adding articles must not send
    // a returning reader to a different article at the old ordinal.
    const i=prior?rows.findIndex(row=>row.href===prior.url):-1;
    const isReturn=prior && i>=0 && (prior.returning||back);
    const state=isReturn?{slot:i,offset:prior.scroll}:history.state;
    resize();
    restore(state);
    if(state&&current===state.slot){
      const row=current;
      document.fonts.ready.then(()=>{
        if(row!==current||landed)return;
        resize();
        list.scrollTop=state.offset||0;
        ensureVisible(rows[current]);
      });
    }
    if(isReturn&&window.armature&&!motion.matches)play(true);
    else{
      if(persisted)rest();
      boot();
    }
  }
  window.addEventListener('pageshow',e=>{if(e.persisted)arrive(true)});
  document.addEventListener('DOMContentLoaded',()=>arrive(false),{once:true});
  restore();
})();
