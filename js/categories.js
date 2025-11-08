// Shared categories and subcategories used by admin and public site
// This file defines a global `CATEGORIES` object so non-module pages can read it.
(function () {
  window.CATEGORIES = {
    ppt: { name: 'PowerPoint', subcategories: [] },
    web: {
      name: 'Web Design',
      subcategories: ['ecommerce', 'portfolio', 'education', 'business', 'blog', 'preloader', 'login']
    },
    logo: { name: 'Logos', subcategories: [] },
    ui: { name: 'UI Kits', subcategories: [] },
    mobile: { name: 'Mobile Apps', subcategories: [] },
    docs: { name: 'Documentation', subcategories: [] },
    video: { name: 'Video Templates', subcategories: [] },
    social: { name: 'Social Media', subcategories: [] },
    cards: { name: 'Cards', subcategories: [] },
    invitations: { name: 'Invitations', subcategories: [] },
    pamphlets: { name: 'Pamphlets', subcategories: [] }
  };
})();
