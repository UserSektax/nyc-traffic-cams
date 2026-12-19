// The Crossings board: NYC's river and harbour crossings, in the order shown, and how to find each one's
// cameras by name (a case-insensitive pattern; NYC DOT names bridge cameras BB-, MHB-, WBB, QBB...).
// A camera that matches two crossings goes under the first. New cameras with matching names join by themselves.
window.NYC_CROSSINGS = [
  {name: 'Brooklyn Bridge', match: '^BB ?-|Brooklyn Bridge|^Br Br-'},
  {name: 'Manhattan Bridge', match: '^MHB'},
  {name: 'Williamsburg Bridge', match: '^WBB|Williamsburg Bridge'},
  {name: 'Ed Koch Queensboro Bridge', match: 'QBB|Queensboro'},
  {name: 'Queens-Midtown Tunnel', match: 'Midtown Tunnel|QMT'},
  {name: 'RFK Bridge', match: 'Triboro|RFK'},
  {name: 'Third Avenue Bridge', match: 'Third Ave Bridge|3 Ave Br'},
  {name: 'Macombs Dam Bridge', match: 'Macombs_?Dam'},
  {name: 'George Washington Bridge', match: 'GWB|Washington Br'},
  {name: 'Lincoln Tunnel', match: 'Lincoln Tun|^Dyer Ave'},
  {name: 'Holland Tunnel', match: 'Holland'},
  {name: 'Hugh L. Carey Tunnel', match: 'Battery tunnel|BBT'},
  {name: 'Verrazzano-Narrows Bridge', match: 'Verrazano|Vrrazano'},
  {name: 'Kosciuszko Bridge', match: 'Kosc'},
  {name: 'Throgs Neck Bridge', match: 'Throgs ?neck'},
  {name: 'Cross Bay Bridge', match: 'North Channel Bridge'},
  {name: 'Bayonne Bridge', match: 'Bayonne'},
  {name: 'Outerbridge Crossing', match: 'Outerbridge|Outrbr'},
];
