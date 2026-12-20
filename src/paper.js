import './paper.css';

// Small reading aids for the preprint page: progress bar and TOC highlight.
const progress = document.getElementById('readProgress');
const tocLinks = Array.from(document.querySelectorAll('.toc-list a[href^="#"]'));
const targets = tocLinks
  .map((a) => ({ link: a, el: document.getElementById(a.getAttribute('href').slice(1)) }))
  .filter((item) => item.el);

function updateProgress() {
  if (!progress) return;
  const doc = document.documentElement;
  const max = doc.scrollHeight - window.innerHeight;
  const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
  progress.style.transform = `scaleX(${ratio.toFixed(4)})`;
}

let ticking = false;
function updateActive() {
  ticking = false;
  const marker = window.scrollY + 140;
  let active = targets[0];
  for (const item of targets) {
    if (item.el.offsetTop <= marker) active = item;
  }
  for (const item of targets) item.link.classList.toggle('active', item === active);
}

function onScroll() {
  updateProgress();
  if (!ticking) {
    ticking = true;
    window.requestAnimationFrame(updateActive);
  }
}

window.addEventListener('scroll', onScroll, { passive: true });
window.addEventListener('resize', onScroll, { passive: true });
updateProgress();
updateActive();
