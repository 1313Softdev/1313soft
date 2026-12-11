const button = document.querySelector('.menu-button');
const menu = document.getElementById('site-menu');

if (button && menu) {
  const supportsPopover = Object.hasOwn(HTMLElement.prototype, 'popover');
  const mobileQuery = window.matchMedia('(max-width: 820px)');

  const syncPopoverAttr = () => {
    if (mobileQuery.matches && supportsPopover) {
      menu.setAttribute('popover', 'auto');
    } else {
      if (supportsPopover && menu.matches(':popover-open')) {
        menu.hidePopover();
      }
      menu.removeAttribute('popover');
      menu.classList.remove('is-open');
      button.setAttribute('aria-expanded', 'false');
    }
  };

  if (supportsPopover) {
    menu.addEventListener('toggle', (event) => {
      button.setAttribute('aria-expanded', String(event.newState === 'open'));
    });
  } else {
    menu.removeAttribute('popover');
    button.addEventListener('click', () => {
      const open = menu.classList.toggle('is-open');
      button.setAttribute('aria-expanded', String(open));
    });
  }

  menu.addEventListener('click', (event) => {
    if (event.target.closest('a') && mobileQuery.matches) {
      if (supportsPopover && menu.matches(':popover-open')) {
        menu.hidePopover();
      }
      menu.classList.remove('is-open');
      button.setAttribute('aria-expanded', 'false');
    }
  });

  syncPopoverAttr();
  mobileQuery.addEventListener('change', syncPopoverAttr);
}
