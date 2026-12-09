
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


// V5.5: os MP4 foram substituídos por players externos.
// Apenas um YouTube é reproduzido de cada vez, sem som quando iniciado automaticamente.
(() => {
  const frames = Array.from(document.querySelectorAll('.video-frame--youtube'));
  if (!frames.length) return;
  let current = null;
  let pending = false;

  function visibilityRatio(frame) {
    const rect = frame.getBoundingClientRect();
    const visible = Math.max(0, Math.min(rect.bottom, innerHeight) - Math.max(rect.top, 0));
    return rect.height > 0 ? visible / rect.height : 0;
  }

  function stop(frame) {
    if (!frame) return;
    const iframe = frame.querySelector('iframe');
    const poster = frame.querySelector('.video-poster');
    iframe.removeAttribute('src');
    poster.hidden = false;
    if (current === frame) current = null;
  }

  function start(frame, manual) {
    if (current === frame) return;
    if (current) stop(current);
    current = frame;
    const id = frame.dataset.youtube;
    const iframe = frame.querySelector('iframe');
    frame.querySelector('.video-poster').hidden = true;
    // A reprodução automática silenciada pode ser bloqueada em alguns navegadores.
    iframe.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) +
      '?autoplay=1&mute=' + (manual ? '0' : '1') +
      '&playsinline=1&controls=1&rel=0';
  }

  frames.forEach(frame => {
    frame.querySelector('.video-poster').addEventListener('click', () => start(frame, true));
  });

  function checkVisible() {
    pending = false;
    if (document.hidden) {
      if (current) stop(current);
      return;
    }
    if (current && visibilityRatio(current) < 0.30) stop(current);
    if (current) return;
    const candidates = frames
      .map(frame => ({ frame, ratio: visibilityRatio(frame) }))
      .filter(item => item.ratio >= .72)
      .sort((a, b) => b.ratio - a.ratio);
    if (candidates.length) start(candidates[0].frame, false);
  }

  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(checkVisible);
  }
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule);
  document.addEventListener('visibilitychange', schedule);
  // Ao abrir o site diretamente na seção de vídeos, a reprodução também começa.
  schedule();
})();
