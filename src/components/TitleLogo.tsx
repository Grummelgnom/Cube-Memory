export function TitleLogo() {
  return (
    <div className="flex items-center gap-3.5">
      <svg
        width="44"
        height="44"
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Outer beveled glass cube silhouette */}
        <path
          d="M24 4L41 13.8V34.2L24 44L7 34.2V13.8L24 4Z"
          fill="#0F172A"
          fillOpacity="0.88"
          stroke="#94A3B8"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        {/* Inner glowing amber prism core */}
        <path
          d="M24 14L33 19.2V28.8L24 34L15 28.8V19.2L24 14Z"
          fill="#F59E0B"
          fillOpacity="0.22"
          stroke="#F59E0B"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        {/* Isometric glass edge facets */}
        <path
          d="M24 4V14M41 13.8L33 19.2M7 13.8L15 19.2M24 34V44"
          stroke="#64748B"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <circle cx="24" cy="24" r="2.6" fill="#FDE047" />
      </svg>
      <div>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-50 leading-none">
          Cube Memory
        </h1>
        <p className="mt-1.5 text-sm text-slate-400">
          3D-Gedächtnisduell im Licht der 15 Lampen
        </p>
      </div>
    </div>
  );
}
