import type { CSSProperties } from 'react';

// Layout: factories (x 20-185) -> product display (x 196-372) -> truck stop (rear x=400) -> warehouse (x 868+).
// Truck art is drawn in local units (ground y=0, rear x=0) inside a 0.85 scale wrapper on the road line y=214.
const FACTORY_X = [20, 76, 132];
const FACTORY_SMOKE_DELAYS = ['-0.4s', '-2.1s', '-3.3s'];

export default function DeliveryLoadingScene() {
  return (
    <svg
      className="delivery-scene"
      viewBox="0 0 1000 240"
      role="img"
      aria-labelledby="delivery-title delivery-description"
    >
      <title id="delivery-title">Demiray malzeme yükleme ve teslimat</title>
      <desc id="delivery-description">
        Üç fabrikanın önünde teslimat aracı yükleme alanına yanaşır, arka rampası iner, ürünler rampadan kasaya yüklenir, rampa kapanır ve araç yola çıkar.
      </desc>
      <defs>
        <linearGradient id="logistics-metal" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#211e16" />
          <stop offset="1" stopColor="#0b0b09" />
        </linearGradient>
        <linearGradient id="logistics-van-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#242116" />
          <stop offset=".55" stopColor="#12120f" />
          <stop offset="1" stopColor="#090908" />
        </linearGradient>

        <g id="dv-factory">
          <path d="M0 72V30l20-13v12l20-12v12l20-12v55H0Z" fill="url(#logistics-metal)" stroke="#9a8045" strokeWidth="1.2" />
          <path d="M6 69V36l14-9v10l20-13v10l14-9v44" fill="none" stroke="#d4b05a" strokeOpacity=".36" strokeWidth=".75" />
          <path d="M8 48h10v10H8zm22-8h10v10H30zm20-8h8v10h-8z" fill="#d4b05a" fillOpacity=".14" stroke="#a98e4f" strokeOpacity=".52" strokeWidth=".7" />
          <path d="M5 61h51" stroke="#a98e4f" strokeOpacity=".32" strokeWidth=".7" />
          <path d="M42 17V2h7v15" fill="url(#logistics-metal)" stroke="#a98e4f" strokeWidth="1" />
          <g className="logistics-smoke" fill="none" stroke="#c3a45a" strokeLinecap="round" strokeWidth="1">
            <path d="M45 0c-4-4 4-6 0-10m7 9c-4-4 4-6 0-10" />
          </g>
          <path d="M0 72h64" stroke="#d4b05a" strokeWidth="1.2" />
        </g>

        <g id="dv-p1">
          <path d="M0-21h26v21H0z" fill="#45381f" stroke="#e0bd64" strokeWidth=".9" />
          <path d="M13-21v21M0-10h26" stroke="#e0bd64" strokeOpacity=".62" strokeWidth=".65" />
        </g>
        <g id="dv-p2">
          <path d="M0-19h26v19H0z" fill="#3d3220" stroke="#e0bd64" strokeWidth=".9" />
          <path d="M0-12.5h26m-26 6h26M6-19v19m14-19v19" stroke="#e0bd64" strokeOpacity=".45" strokeWidth=".6" />
        </g>
        <g id="dv-p3">
          <path d="M0-23h26v23H0z" fill="#4a3c22" stroke="#e0bd64" strokeWidth=".9" />
          <path d="m0-23 26 23m0-23L0 0" stroke="#e0bd64" strokeOpacity=".5" strokeWidth=".6" />
        </g>
      </defs>

      <path className="delivery-horizon" d="M20 196H980" />

      {FACTORY_X.map((x, i) => (
        <g className="dv-factory" key={x} transform={`translate(${x} 138.4) scale(.8)`}>
          <use href="#dv-factory" style={{ '--dv-smoke-delay': FACTORY_SMOKE_DELAYS[i] } as CSSProperties} />
        </g>
      ))}

      <g className="dv-display">
        <path className="dv-rack" d="M200 196v-42m80 42v-42m80 42v-42M196 196h168" />
        <path className="dv-rack" d="M200 158h160m-160 18h160" />
        <g className="dv-shelf-goods">
          <path d="M205 158v-9h14v9zm17 0v-12h14v12zm17 0v-8h14v8zm34 0v-11h16v11zm19 0v-8h16v8zm19 0v-12h14v12z" />
          <path d="M205 176v-10h18v10zm21 0v-8h18v8zm21 0v-11h18v11zm36 0v-9h14v9zm17 0v-11h16v11zm19 0v-8h14v8z" />
          <path d="M205 190h30m-30-3h30m-30-3h30" className="dv-pipe" />
        </g>
        <path className="dv-pallet" d="M266 196h96v5h-96z" />
        <path className="dv-pallet-feet" d="M270 201v2m42-2v2m46-2v2" />
        <path className="dv-pallet" d="M204 196h54v5h-54z" />
        <g className="dv-bags"><path d="M207 196v-9h14v9zm16 0v-9h14v9zm16 0v-9h14v9zm-24-9v-9h14v9zm16 0v-9h14v9z" /></g>
      </g>

      <path className="delivery-road-shadow" d="M20 214H980" />
      <path className="delivery-route-base" d="M20 214H980" />
      <path className="delivery-route-dashes" d="M20 214H980" />
      <path d="M30 223h940" stroke="#d4b05a" strokeOpacity=".07" strokeWidth=".7" />

      <rect className="dv-zone" x="262" y="203" width="116" height="9" rx="1" />

      <g className="dv-stock">
        <g transform="translate(276 196) scale(.85)"><use href="#dv-p3" /></g>
        <g transform="translate(302 196) scale(.85)"><use href="#dv-p2" /></g>
        <g transform="translate(328 196) scale(.85)"><use href="#dv-p1" /></g>
      </g>

      <g className="dv-truck-motion">
        <g transform="translate(400 214) scale(.85)">
          <ellipse cx="75" cy="1" rx="80" ry="4" fill="#000" fillOpacity=".42" />

          <path d="M3-60h104v46H3z" fill="#0b0b09" stroke="#a98e4f" strokeOpacity=".35" strokeWidth=".65" />

          <path d="M0-14h150v4H0z" fill="#17150f" stroke="#a98e4f" strokeWidth=".8" />

          <g className="dv-cargo-loaded">
            <g transform="translate(16.5 -14)"><use href="#dv-p3" /></g>
            <g transform="translate(44.7 -14)"><use href="#dv-p2" /></g>
            <g transform="translate(72.9 -14)"><use href="#dv-p1" /></g>
          </g>

          <path d="M0-62h110v48H0z" fill="url(#logistics-van-body)" fillOpacity=".38" stroke="#c5a452" strokeWidth="1.35" strokeLinejoin="round" />
          <path d="M8-58h94v6H8z" fill="none" stroke="#a98e4f" strokeOpacity=".3" strokeWidth=".6" />
          <text x="55" y="-53.4" textAnchor="middle" fill="#e0bd64" fontFamily="Inter, Arial, sans-serif" fontSize="6" fontWeight="800" letterSpacing="1.35">DEMIRAY</text>
          <path d="M107-62v48" stroke="#a98e4f" strokeOpacity=".5" strokeWidth=".8" />

          <path d="M110-14V-48h18q5 0 8 5l14 19v10Z" fill="url(#logistics-van-body)" stroke="#c5a452" strokeWidth="1.35" strokeLinejoin="round" />
          <path d="M116-43h11q3 0 4.5 2.5L141-26h-25z" fill="#10120f" stroke="#a98e4f" strokeWidth=".8" />
          <path d="M119-40h7l5 9h-12z" fill="#d4b05a" fillOpacity=".09" />
          <path d="M147-20h3m-1 5h1" stroke="#e6c56b" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M0-10h150" stroke="#e0bd64" strokeWidth="1.3" strokeLinecap="round" />

          <g transform="translate(0 -14)">
            <g className="dv-ramp">
              <path d="M-3-48h3V0h-3z" fill="#17150f" stroke="#c5a452" strokeWidth=".9" strokeLinejoin="round" />
              <path d="M0-44v40" stroke="#d4b05a" strokeOpacity=".55" strokeWidth=".7" strokeDasharray="2 4" />
            </g>
          </g>

          <g transform="translate(28 -9.5)">
            <g className="dv-wheel">
              <circle r="9.5" fill="#080807" stroke="#8e825f" strokeWidth="1.15" />
              <circle r="5.4" fill="#15140f" stroke="#d4b05a" strokeWidth=".9" />
              <circle r="1.5" fill="#d4b05a" />
              <path d="M0-4v8m-4-4h8" stroke="#bdb8a9" strokeOpacity=".58" strokeWidth=".55" />
            </g>
          </g>
          <g transform="translate(122 -9.5)">
            <g className="dv-wheel">
              <circle r="9.5" fill="#080807" stroke="#8e825f" strokeWidth="1.15" />
              <circle r="5.4" fill="#15140f" stroke="#d4b05a" strokeWidth=".9" />
              <circle r="1.5" fill="#d4b05a" />
              <path d="M0-4v8m-4-4h8" stroke="#bdb8a9" strokeOpacity=".58" strokeWidth=".55" />
            </g>
          </g>
        </g>
      </g>

      <g className="dv-moving">
        <g className="dv-item dv-item-1"><g transform="translate(328 196) scale(.85)"><use href="#dv-p1" /></g></g>
        <g className="dv-item dv-item-2"><g transform="translate(302 196) scale(.85)"><use href="#dv-p2" /></g></g>
        <g className="dv-item dv-item-3"><g transform="translate(276 196) scale(.85)"><use href="#dv-p3" /></g></g>
      </g>

      <g transform="translate(868 130) scale(.9)">
        <path d="m0 23 47-20 47 20v69H0z" fill="url(#logistics-metal)" stroke="#9a8045" strokeWidth="1.25" />
        <path d="m-3 23 50-23 50 23" fill="none" stroke="#d4b05a" strokeWidth="1.45" />
        <path d="M8 29h78v57H8z" fill="#0a0a08" stroke="#79683e" strokeWidth=".8" />
        <path d="M16 37h62v46H16z" fill="#11100c" stroke="#b99a52" strokeWidth=".8" />
        <path d="M21 42h52v36H21z" fill="none" stroke="#d4b05a" strokeOpacity=".23" strokeWidth=".65" />
        <path d="M25 47h44m-44 6h44m-44 6h44m-44 6h44m-44 6h44M42 47v31m10-31v31m10-31v31" stroke="#a98e4f" strokeOpacity=".26" strokeWidth=".65" />
        <path d="M11 88h70m-68 4h66" stroke="#d4b05a" strokeOpacity=".55" strokeWidth=".8" />
        <path d="M0 93h96" stroke="#d4b05a" strokeWidth="1.2" />
        <path className="delivery-warehouse-glow" d="m0 23 47-20 47 20v69H0z" fill="none" stroke="#e3bc4b" strokeWidth="2.1" />
        <g transform="translate(82 13)">
          <g className="delivery-confirmation">
            <circle r="8" fill="#11100c" stroke="#d4b05a" strokeWidth="1" />
            <path className="delivery-confirm-check" d="m-3 0 2 2 4-5" fill="none" stroke="#f0cf75" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.3" />
          </g>
        </g>
      </g>
    </svg>
  );
}
