const buttons = [...document.querySelectorAll('button')];
const target = buttons.find((b) => b.textContent.trim() === '批改');
if (!target) return 'no-grade-button';
target.click();
return 'clicked';
