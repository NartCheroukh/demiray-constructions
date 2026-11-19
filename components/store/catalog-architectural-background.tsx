export default function CatalogArchitecturalBackground() {
  return (
    <svg
      className="catalog-architecture"
      viewBox="0 0 1600 1000"
      preserveAspectRatio="xMidYMin slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <pattern id="catalog-architecture-grid" width="72" height="72" patternUnits="userSpaceOnUse">
          <path d="M 72 0 L 0 0 0 72" className="catalog-architecture-grid-line" />
          <circle cx="0" cy="0" r="1" className="catalog-architecture-grid-point" />
        </pattern>
        <linearGradient id="catalog-architecture-light" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#c5a564" stopOpacity=".12" />
          <stop offset=".48" stopColor="#c5a564" stopOpacity="0" />
          <stop offset="1" stopColor="#c5a564" stopOpacity=".05" />
        </linearGradient>
      </defs>
      <rect width="1600" height="1000" fill="url(#catalog-architecture-grid)" />
      <rect width="1600" height="1000" fill="url(#catalog-architecture-light)" />
      <g className="catalog-architecture-plan">
        <path d="M1010 154h366v268h-366zM1010 218h156v204M1166 154v64h210M1254 218v204M1010 326h244M1166 282h210" />
        <path d="M1080 154v-34h226v34M1010 422v44h366v-44M1376 154h44v312h-44M1010 154h-44v312h44" />
        <path d="M1130 218v64h72v-64M1254 282h122M1080 326v96M1254 282v44h-88" />
        <path d="M206 670h284v-192h-284zM206 734h284M286 478v192M390 478v110h100M206 590h80v144M390 588h100" />
        <path d="M170 670v40h356v-40M206 478v-34h284v34M490 478h36v232h-36M170 478h36v232h-36" />
        <path d="M780 536h102v102H780zM831 536v-86h51M831 638v84h120M882 587h92" />
      </g>
      <g className="catalog-architecture-dimensions">
        <path d="M1010 132h366M996 154v268M1418 154v268M1010 442h366M206 456h284M188 478v192M508 478v192M206 752h284" />
        <path d="m1010 126 7 6-7 6m366-12-7 6 7 6M990 154l6 7 6-7m-12 268 6-7 6 7M200 450l6 6-6 6m284-12-6 6 6 6" />
        <path d="M1022 144h44m-44 10h24m-40 24v36m10-36v18m32 292h50m-50 10h24" />
      </g>
    </svg>
  );
}
