
const menu=document.querySelector('#menu');
const nav=document.querySelector('#nav');
const topBtn=document.querySelector('#top');
function closeMenu(){nav.classList.remove('open');menu.setAttribute('aria-expanded','false');}
menu.onclick=()=>{const open=nav.classList.toggle('open');menu.setAttribute('aria-expanded',String(open));};
nav.querySelectorAll('a').forEach(a=>a.onclick=closeMenu);
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMenu();});
function updateUI(){
  const max=document.documentElement.scrollHeight-innerHeight;
  document.querySelector('#progress').style.width=(max>0?scrollY/max*100:0)+'%';
  topBtn.hidden=scrollY<500;
  let id='';
  document.querySelectorAll('section[id]').forEach(s=>{if(s.getBoundingClientRect().top<140) id=s.id;});
  nav.querySelectorAll('a').forEach(a=>a.classList.toggle('active',a.hash==='#'+id));
}
addEventListener('scroll',updateUI,{passive:true});
addEventListener('resize',updateUI);
updateUI();
topBtn.onclick=()=>window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
const revealTargets=[...document.querySelectorAll('.reveal, .gallery figure, .snapshot article, .timeline span, .news-grid article')];
if('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches){
  const revealObserver=new IntersectionObserver(entries=>{
    entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add('visible'); revealObserver.unobserve(entry.target);}});
  },{threshold:.12});
  revealTargets.forEach(el=>{el.classList.add('reveal'); revealObserver.observe(el);});
}
const videos=[...document.querySelectorAll('video')];
if('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches){
  const videoObserver=new IntersectionObserver(entries=>{
    for(const entry of entries){
      const video=entry.target;
      if(entry.isIntersecting && entry.intersectionRatio>=0.72){
        if(!video.dataset.autoplayStarted){
          video.muted=true;
          video.play().then(()=>video.dataset.autoplayStarted='1').catch(()=>{});
        }
      } else if(!video.paused){
        video.pause();
      }
    }
  },{threshold:[0,.72]});
  videos.forEach(videoObserver.observe.bind(videoObserver));
}
videos.forEach(video=>video.addEventListener('play',()=>videos.filter(v=>v!==video).forEach(v=>v.pause())));

// Galeria com visualização ampliada: fotos originais, sem recorte.
(() => {
  const viewer=document.getElementById('photo-viewer');
  if (!viewer || !viewer.showModal) return;
  const photo=document.getElementById('photo-full');
  const counter=document.getElementById('photo-counter');
  const description=document.getElementById('photo-description');
  const buttons=[...document.querySelectorAll('.gallery-open')];
  const list=buttons.map(b=>({img:b.querySelector('img')}));
  let index=0;
  function show(i){
    if(!list.length)return;
    index=(i+list.length)%list.length;
    photo.src=list[index].img.getAttribute('src');
    photo.alt=list[index].img.alt;
    counter.textContent=`Foto ${index+1} de ${list.length}`;
    description.textContent=list[index].img.alt;
  }
  buttons.forEach((button,i)=>button.addEventListener('click',()=>{show(i);viewer.showModal();}));
  document.getElementById('photo-close').addEventListener('click',()=>viewer.close());
  document.getElementById('photo-prev').addEventListener('click',()=>show(index-1));
  document.getElementById('photo-next').addEventListener('click',()=>show(index+1));
  viewer.addEventListener('click',e=>{if(e.target===viewer)viewer.close()});
  viewer.addEventListener('keydown',e=>{
    if(e.key==='ArrowLeft'){e.preventDefault();show(index-1)}
    if(e.key==='ArrowRight'){e.preventDefault();show(index+1)}
  });
  viewer.addEventListener('close',()=>{photo.removeAttribute('src')});
})();


// Players do YouTube possuem src diretamente no HTML, funcionando mesmo sem este script.
// Tentamos autoplay silenciado ao aparecerem. Se o navegador bloquear, o usuário dá play normalmente.
(() => {
  const frames = [...document.querySelectorAll('.video-frame--youtube')];
  if (!frames.length || !('IntersectionObserver' in window)) return;

  let activeFrame = null;
  const tellPlayer = (frame, command) => {
    const iframe = frame && frame.querySelector('iframe.video-embed');
    if (!iframe || !iframe.contentWindow) return;
    iframe.contentWindow.postMessage(JSON.stringify({event:'command',func:command,args:[]}), 'https://www.youtube.com');
  };

  const observer = new IntersectionObserver(entries => {
    if (document.hidden) return;
    const candidate = entries
      .filter(entry => entry.isIntersecting && entry.intersectionRatio >= .70)
      .sort((a,b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (!candidate) {
      if (activeFrame && !frames.some(f => {
        const r = f.getBoundingClientRect();
        return f === activeFrame && r.top < innerHeight * .80 && r.bottom > innerHeight * .20;
      })) {
        tellPlayer(activeFrame, 'pauseVideo');
        activeFrame = null;
      }
      return;
    }
    const frame = candidate.target;
    if (activeFrame && activeFrame !== frame) tellPlayer(activeFrame, 'pauseVideo');
    activeFrame = frame;
    if (frame.dataset.autoplayAttempted === '1') return;
    frame.dataset.autoplayAttempted = '1';
    const iframe = frame.querySelector('iframe.video-embed');
    if (!iframe) return;
    const url = new URL(iframe.getAttribute('src'), location.href);
    url.searchParams.set('autoplay','1');
    url.searchParams.set('mute','1');
    url.searchParams.set('playsinline','1');
    iframe.src = url.toString();
  }, { threshold: [0, .7, 1] });

  frames.forEach(f => observer.observe(f));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && activeFrame) tellPlayer(activeFrame, 'pauseVideo');
  });
})();

// Mobile: expansão opcional da história e das reportagens.
(() => {
  const storyButton = document.getElementById('story-toggle');
  const storySection = document.getElementById('historia');
  if (storyButton && storySection) {
    storyButton.addEventListener('click', () => {
      const expanded = storySection.classList.toggle('story-expanded');
      storyButton.setAttribute('aria-expanded', String(expanded));
      storyButton.innerHTML = expanded
        ? 'Mostrar menos <span aria-hidden="true">−</span>'
        : 'Conheça a trajetória completa <span aria-hidden="true">+</span>';
    });
  }
})();



// V5.9: no celular, mostra primeiro a apresentação e a doação;
// o conteúdo complementar aparece somente por escolha do visitante.
(() => {
  const main=document.getElementById('conteudo');
  const hero=document.getElementById('inicio');
  const donations=document.getElementById('doacoes');
  const more=document.getElementById('mobile-more-card');
  const toggle=document.getElementById('mobile-more-toggle');
  const mobile=matchMedia('(max-width:767px)');
  if(!main||!hero||!donations||!more||!toggle)return;
  let expanded=false;
  const sync=()=>{
    if(mobile.matches){
      hero.insertAdjacentElement('afterend',donations);
      donations.insertAdjacentElement('afterend',more);
      document.documentElement.classList.toggle('mobile-more-open',expanded);
    }else{
      main.insertBefore(donations,more);
      document.documentElement.classList.remove('mobile-more-open');
    }
    toggle.setAttribute('aria-expanded',String(expanded));
    toggle.innerHTML=expanded
      ? 'Recolher conteúdo <span aria-hidden="true">−</span>'
      : 'Ver conteúdo completo <span aria-hidden="true">+</span>';
    updateUI();
  };
  toggle.addEventListener('click',()=>{
    expanded=!expanded;
    sync();
    if(expanded)document.getElementById('proposta')?.scrollIntoView({behavior:'auto',block:'start'});
    else more.scrollIntoView({behavior:'auto',block:'start'});
  });
  const openFor=(hash)=>{
    const id=decodeURIComponent(hash.slice(1));
    if(!mobile.matches||!['proposta','historia','galeria','acoes','noticias','projetos'].includes(id))return;
    expanded=true;sync();
  };
  document.querySelectorAll('a[href^="#"]').forEach(link=>{
    link.addEventListener('click',()=>openFor(link.getAttribute('href')));
  });
  document.querySelectorAll('[data-open-more]').forEach(btn=>{
    btn.addEventListener('click',()=>{expanded=true;sync();
      document.getElementById('proposta')?.scrollIntoView({behavior:'auto',block:'start'});
    });
  });
  if(location.hash)openFor(location.hash);
  mobile.addEventListener('change',sync);
  sync();
})();

// Slides móveis de verdade. O desktop continua mostrando o layout completo.
(() => {
  const mobile=matchMedia('(max-width:767px)');
  const configs=[
    {id:'videos-rail', selector:'.video-feature, .video-item'},
    {id:'news-list', selector:'article'}
  ];
  for(const config of configs){
    const rail=document.getElementById(config.id);
    const bar=document.querySelector(`.swipe-toolbar[data-controls-for="${config.id}"]`);
    if(!rail||!bar)continue;
    const cards=[...rail.querySelectorAll(config.selector)];
    const prev=bar.querySelector('[data-swipe="-1"]');
    const next=bar.querySelector('[data-swipe="1"]');
    const counter=bar.querySelector('[data-swipe-count]');
    if(!cards.length||!prev||!next||!counter)continue;
    let index=0;
    function show(nextIndex){
      index=Math.max(0,Math.min(cards.length-1,nextIndex));
      cards.forEach((card,i)=>{
        card.classList.toggle('is-mobile-active',i===index);
        if(mobile.matches && i!==index){
          const iframe=card.querySelector('iframe.video-embed');
          if(iframe?.contentWindow) iframe.contentWindow.postMessage(
            JSON.stringify({event:'command',func:'pauseVideo',args:[]}),
            'https://www.youtube.com');
        }
      });
      counter.textContent=`${index+1}/${cards.length}`;
      prev.disabled=!mobile.matches||index===0;
      next.disabled=!mobile.matches||index===cards.length-1;
    }
    prev.addEventListener('click',()=>show(index-1));
    next.addEventListener('click',()=>show(index+1));
    let touchX=null;
    rail.addEventListener('touchstart',e=>{touchX=e.touches[0]?.clientX??null},{passive:true});
    rail.addEventListener('touchend',e=>{
      if(!mobile.matches||touchX===null)return;
      const end=e.changedTouches[0]?.clientX;
      if(typeof end==='number'&&Math.abs(end-touchX)>55)show(index+(end<touchX?1:-1));
      touchX=null;
    },{passive:true});
    mobile.addEventListener('change',()=>show(index));
    show(0);
  }
})();
