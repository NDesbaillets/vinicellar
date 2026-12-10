// Apparition au défilement : ajoute .vu aux éléments .rev quand ils entrent dans l'écran. Sans JS ou sans IntersectionObserver, tout reste visible.
if ('IntersectionObserver' in window) {
  document.documentElement.classList.add('js');
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('vu'); io.unobserve(e.target); } }), { threshold: 0.12 });
  document.querySelectorAll('.rev').forEach((el) => io.observe(el));
}
