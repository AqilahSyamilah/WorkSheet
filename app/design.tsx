type IconName = 'Home' | 'Calendar' | 'Worksheets' | 'Settings' | 'Notes' | 'leaf' | 'lock' | 'arrow' | 'logout';
const paths: Record<IconName, string> = {
  Home: 'M3 10.5 12 3l9 7.5M5 9v11h5v-6h4v6h5V9',
  Calendar: 'M7 3v4m10-4v4M4 10h16M5 5h14a1 1 0 0 1 1 1v14H4V6a1 1 0 0 1 1-1ZM8 14h1m6 0h1m-8 3h1',
  Worksheets: 'M6 3h9l4 4v14H6V3Zm8 0v5h5M9 12h7m-7 4h5M3 7v14',
  Notes: 'M5 3h14v18H5V3ZM3 7h4m-4 5h4m-4 5h4m3-10h6m-6 4h6m-6 4h4',
  Settings: 'M4 7h9m4 0h3M4 17h3m4 0h9M13 4v6M7 14v6',
  leaf: 'M5 19c8 0 14-5 14-14C10 5 5 10 5 19Zm0 0L15 9',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5V10Zm7 5v2',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  logout: 'M9 4H4v16h5m4-12 4 4-4 4m-5-4h13',
};

export function Icon({ name, className = '' }: { name: IconName; className?: string }) {
  return <svg className={`icon ${className}`} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

export function GardenArt({ className = '' }: { className?: string }) {
  return <svg className={`garden-art ${className}`} width="220" height="180" viewBox="0 0 220 180" fill="none" aria-hidden="true">
    <circle cx="171" cy="37" r="22" fill="#e3b554" />
    <path d="M167 8v-6m0 70v-6m-32-29h-6m70 0h-6" stroke="#aa782f" strokeWidth="2" strokeLinecap="round" />
    <rect x="25" y="35" width="116" height="130" rx="13" transform="rotate(-8 25 35)" fill="#eee4c9" stroke="#7d8662" strokeWidth="1.5" />
    <rect x="38" y="25" width="116" height="130" rx="13" fill="#fffdf5" stroke="#596c50" strokeWidth="1.5" />
    <path d="M57 52h62M57 65h45M57 107h56M57 120h38" stroke="#c9c2ac" strokeWidth="3" strokeLinecap="round" />
    <rect x="56" y="80" width="17" height="15" rx="4" fill="#dfe6c5" />
    <path d="m60 87 3 3 6-7" stroke="#536442" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M83 87h36" stroke="#c9c2ac" strokeWidth="3" strokeLinecap="round" />
    <path d="M165 145c-5-27 2-52 12-68m-10 38c-17 0-28-10-29-23 18-1 29 8 29 23Zm4-17c1-18 10-29 27-31-1 17-10 28-27 31Z" fill="#7e9265" />
    <path d="M166 145c-5-27 1-49 11-68" stroke="#425940" strokeWidth="2" strokeLinecap="round" />
    <path d="M148 135h37l-5 30h-27l-5-30Z" fill="#b95e42" />
    <path d="M147 136h39" stroke="#8b4533" strokeWidth="3" strokeLinecap="round" />
    <path d="m24 17 3 5 5 2-5 2-3 5-2-5-5-2 5-2 2-5Z" fill="#b95e42" />
    <path d="M23 166h176" stroke="#bab598" strokeWidth="1.5" strokeLinecap="round" />
  </svg>;
}
