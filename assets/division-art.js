import { createArtwork } from './gold-art.js';

const canvas = document.querySelector('[data-art]');
const paint = createArtwork(canvas.getContext('2d'));
const chapter = Number(canvas.dataset.art);
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let frame = 0;
function render() {
  frame = 0;
  const movement = motion.matches ? 0 : Math.min(scrollY / innerHeight, 1);
  paint(chapter, movement * (chapter === 0 ? 1.2 : .24));
}
function schedule() {
  if (!frame && canvas.getBoundingClientRect().bottom >= 0) frame = requestAnimationFrame(render);
}
addEventListener('resize', schedule);
addEventListener('scroll', schedule, {passive:true});
motion.onchange = schedule;
render();
