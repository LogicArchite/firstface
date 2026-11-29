const buttons = [...document.querySelectorAll('button')];
const target = buttons.find((b) => b.textContent.trim() === '二维码');
if (!target) return 'no-qr-button';
target.click();
return 'clicked';
