/* Viivaikonit (24 × 24). Kategorian ikoni valitaan Sheetin Kategoriat-välilehdellä. */
(function () {
  function circle(x, y, r) { return 'M' + (x - r) + ' ' + y + 'a' + r + ' ' + r + ' 0 1 0 ' + 2 * r + ' 0a' + r + ' ' + r + ' 0 1 0 ' + -2 * r + ' 0'; }
  var P = {
    home: 'M3 11l9-8 9 8v10H3V11zM9 21v-6h6v6',
    shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3zM9 12l2 2 4-4',
    heart: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z',
    loan: 'M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18',
    truck: 'M2 6h12v10H2zM14 9h4l3 3v4h-7' + circle(6, 18, 2) + circle(17, 18, 2),
    cart: 'M3 9h18l-2 11H5L3 9zM8 9l4-6 4 6',
    play: 'M3 5h18v12H3zM10 8.5l5 2.5-5 2.5zM8 21h8',
    plane: 'M10.5 13.5L3 16v-2l7.5-5V4.5a1.5 1.5 0 0 1 3 0V9l7.5 5v2l-7.5-2.5V18l2.5 2v1.5L12 20.5l-4 1V20l2.5-2z',
    gift: 'M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7S10.5 3 8 3.5 7.5 7 12 7zM12 7s1.5-4 4-3.5S16.5 7 12 7z',
    cutlery: 'M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 0-3 2-3 6h3v12',
    card: 'M3 6h18v12H3zM3 10h18M7 15h4',
    star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9L12 3z',
    dots: 'M6 12h.01M12 12h.01M18 12h.01',
    smile: circle(12, 12, 9) + 'M8.5 14.5c1.8 2 5.2 2 7 0M9 9.5h.01M15 9.5h.01',
    phone: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2',
    bolt: 'M13 2L4 14h7l-1 8 9-12h-7l1-8z',
    glass: 'M7 3h10l-1 7a4 4 0 0 1-8 0L7 3zM12 14v6M8 21h8',
    bag: 'M5 8h14l-1 12H6L5 8zM9 8V6a3 3 0 0 1 6 0v2',
    paw: circle(7, 9, 1.6) + circle(11, 6, 1.6) + circle(15, 6.5, 1.6) + circle(18, 10, 1.6) + 'M8 17c0-3 2-5 4.5-5s4.5 2 4 5c-.4 2-2.5 2-4 1.5S8 19 8 17z',
    baby: circle(12, 7, 4) + 'M5 21c0-4 3-7 7-7s7 3 7 7M11 6.5h.01M13 6.5h.01',
    book: 'M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z',
    coffee: 'M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v3M12 3v3',
    fuel: 'M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M4 10h10M14 8l4 3v7a1.5 1.5 0 0 0 3 0v-8l-3-3',
    tool: 'M14.5 6.5a4 4 0 0 1 5 5L10 21l-4 0 0-4 9.5-9.5zM13 8l3 3',
    sport: circle(12, 12, 9) + 'M3.5 9h17M3.5 15h17M12 3c-3 3-3 15 0 18M12 3c3 3 3 15 0 18',
    plus: 'M12 5v14M5 12h14',
    transfer: 'M4 8h13l-3-3M20 16H7l3 3',
    bank: 'M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18',
    receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3',
    piggy: 'M5 11a7 6 0 0 1 12-3l3-1-1 4a6 6 0 0 1 0 4h-2l-1 3h-2.5l-.5-2h-4l-.5 2H6l-1-3.5A6 6 0 0 1 5 11zM14 10h.01M3 10.5c0-1 .5-1.5 1.5-1.5',
    coins: circle(9, 9, 5) + 'M15.5 7.6A5 5 0 1 1 9.6 15.5M9 7v4M7.5 9h3',
    trend: 'M3 17l6-6 4 4 8-8M15 7h6v6',
    wallet: 'M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l12-4v4M16 13.5h.01',
    cash: 'M3 7h18v10H3z' + circle(12, 12, 2.5) + 'M6 10v4M18 10v4',
    clock: circle(12, 12, 9) + 'M12 7v5l3 2',
    cloudOff: 'M3 3l18 18M8 8a5 5 0 0 0-1 9.9h10M17.5 17.5A4 4 0 0 0 16 10a6 6 0 0 0-6.6-3.8',
    alert: 'M12 3l10 18H2L12 3zM12 10v4M12 17h.01',
    logout: 'M15 4h4v16h-4M10 17l5-5-5-5M15 12H3',
    refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
    edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
    trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
    check: 'M5 12l5 5L19 7'
  };
  window.Icon = function (name, extraClass) {
    var d = P[name] || P.dots;
    var heavy = name === 'dots' ? ' style="stroke-width:3.2"' : '';
    return '<svg viewBox="0 0 24 24" aria-hidden="true"' + heavy + (extraClass ? ' class="' + extraClass + '"' : '') + '><path d="' + d + '"/></svg>';
  };
  window.Icon.names = Object.keys(P);
})();
