'use client';

import { useEffect, useState, type CSSProperties } from 'react';

// Layout: factories (-80-27) -> product display (x 31-199) -> truck stop (rear x=200) -> warehouse (x 480+).
// Truck art is drawn in local units (ground y=0, rear x=0) inside a 0.85 scale wrapper on the road line y=214.
const FACTORY_X = [-80, -24];
const FACTORY_SMOKE_DELAYS = ['-0.4s', '-2.1s'];

function CargoAircraft() {
  return (
    <g className="dv-aircraft-art">
      <path d="m47 15 13-13 9 1-7 14m-7 0 12 11 8 0-9-13" fill="#17140e" stroke="#bb9144" strokeWidth=".8" strokeLinejoin="round" />
      <path d="m78 14 14-10 10-1-8 13m-27 2 8 8 8 0-6-9" fill="#19160f" stroke="#d5aa55" strokeWidth=".75" strokeLinejoin="round" />
      <path d="M1 17q5-5 17-6l57 1q14 0 25-8l9-1-9 12q-4 5-15 6l-61 1Q7 21 1 18z" fill="#17140e" stroke="#e0b85e" strokeWidth="1" strokeLinejoin="round" />
      <path d="m10 15 9-3 6 .2-1 5.2-13 .1z" fill="#8b805f" fillOpacity=".42" stroke="#f1d17d" strokeWidth=".6" />
      <path d="M30 13h31m5 0h8M18 19l56 0" fill="none" stroke="#f0cd78" strokeOpacity=".65" strokeWidth=".55" />
      <path d="M79 13v6q0 1 2 1h5v-8" fill="none" stroke="#ffe4a3" strokeOpacity=".82" strokeWidth=".65" />
      <path d="M46 18h7q2 0 2 2l-1 2h-7l-1-2zm15 0h7q2 0 2 2l-1 2h-7l-1-2z" fill="#14120d" stroke="#c49a4b" strokeWidth=".55" />
      <path d="M48 20h5m10 0h5" stroke="#f0cd78" strokeOpacity=".55" strokeWidth=".45" />
      <path d="M23 20v8m2 0 1 4m39-13v8m2 0 1 4" fill="none" stroke="#d4b05a" strokeWidth=".75" strokeLinecap="round" />
      <circle cx="27" cy="33" r="2" fill="#100f0b" stroke="#e0bd64" strokeWidth=".7" />
      <circle cx="68" cy="33" r="2" fill="#100f0b" stroke="#e0bd64" strokeWidth=".7" />
      <path d="M5 18h5" stroke="#ffe3a0" strokeWidth="1" strokeLinecap="round" />
    </g>
  );
}

export default function DeliveryLoadingScene() {
  const [isCompact, setIsCompact] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)');
    const updateViewport = () => setIsCompact(media.matches);
    updateViewport();
    media.addEventListener('change', updateViewport);
    return () => media.removeEventListener('change', updateViewport);
  }, []);

  return (
    <svg
      className="delivery-scene"
      viewBox={isCompact ? '-80 60 900 180' : '0 60 1000 180'}
      preserveAspectRatio={isCompact ? 'none' : 'xMidYMax meet'}
      role="img"
      aria-labelledby="delivery-title delivery-description"
    >
      <title id="delivery-title">Demiray malzeme yükleme ve teslimat</title>
      <desc id="delivery-description">
        Fabrikalar ve ürün standından yüklenen teslimat kamyonu depoya ilerler; kompakt kargo uçağı sağdan yaklaşarak aynı anda depoya iner.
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
        <linearGradient id="dv-aircraft-trail" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffe4a3" stopOpacity=".9" />
          <stop offset=".38" stopColor="#f0c56a" stopOpacity=".58" />
          <stop offset="1" stopColor="#8e6424" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="logistics-route-glint" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#8e6424" stopOpacity=".45" />
          <stop offset=".5" stopColor="#ffe4a3" stopOpacity=".95" />
          <stop offset="1" stopColor="#8e6424" stopOpacity=".45" />
        </linearGradient>
        <linearGradient id="logistics-road-sweep" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#c49a45" stopOpacity="0" />
          <stop offset=".48" stopColor="#c49a45" stopOpacity=".12" />
          <stop offset=".5" stopColor="#ffe4a3" stopOpacity=".9" />
          <stop offset=".52" stopColor="#c49a45" stopOpacity=".12" />
          <stop offset="1" stopColor="#c49a45" stopOpacity="0" />
        </linearGradient>

        <g id="dv-factory">
          <path d="M0 72V30l20-13v12l20-12v12l20-12v55H0Z" fill="url(#logistics-metal)" stroke="#c49a45" strokeWidth="1.2" />
          <path d="M6 69V36l14-9v10l20-13v10l14-9v44" fill="none" stroke="#f0c56a" strokeOpacity=".52" strokeWidth=".75" />
          <path d="M8 48h10v10H8zm22-8h10v10H30zm20-8h8v10h-8z" fill="#d4b05a" fillOpacity=".2" stroke="#f0c56a" strokeOpacity=".7" strokeWidth=".7" />
          <path d="M5 61h51" stroke="#c49a45" strokeOpacity=".55" strokeWidth=".7" />
          <path d="M42 17V2h7v15" fill="url(#logistics-metal)" stroke="#c49a45" strokeWidth="1" />
          <g className="logistics-smoke" fill="none" stroke="#c3a45a" strokeLinecap="round" strokeWidth="1">
            <path d="M45 0c-4-4 4-6 0-10m7 9c-4-4 4-6 0-10" />
          </g>
          <path d="M0 72h64" stroke="#f0c56a" strokeWidth="1.2" />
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

      <path className="delivery-horizon" d="M0 196H1000" />

      {FACTORY_X.map((x, i) => (
        <g className="dv-factory" key={x} transform={`translate(${x} 138.4) scale(.8)`}>
          <use href="#dv-factory" style={{ '--dv-smoke-delay': FACTORY_SMOKE_DELAYS[i] } as CSSProperties} />
        </g>
      ))}

      <g className="dv-display" transform="translate(-165 0)">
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

      <path className="delivery-road-shadow" d="M0 214H1000" />
      <path className="delivery-road-glow" d="M0 214H1000" />
      <path className="delivery-route-base" d="M0 214H1000" />
      <path className="delivery-route-dashes" d="M0 214H1000" />
      <path className="delivery-road-sweep" d="M0 214H1000" />
      <g aria-hidden="true">
        <circle className="delivery-road-light delivery-road-light-a" cx="74" cy="214" r=".75" />
        <circle className="delivery-road-light delivery-road-light-b" cx="418" cy="214" r=".75" />
        <circle className="delivery-road-light delivery-road-light-c" cx="706" cy="214" r=".75" />
        <circle className="delivery-road-light delivery-road-light-d" cx="972" cy="214" r=".75" />
      </g>
      <path d="M0 223h1000" stroke="#d4b05a" strokeOpacity=".07" strokeWidth=".7" />

      <g transform="translate(-61 0)">
        <rect className="dv-zone" x="262" y="203" width="116" height="9" rx="1" />

        <g className="dv-stock">
          <g transform="translate(276 196) scale(.85)"><use href="#dv-p3" /></g>
          <g transform="translate(302 196) scale(.85)"><use href="#dv-p2" /></g>
          <g transform="translate(328 196) scale(.85)"><use href="#dv-p1" /></g>
        </g>

      </g>

      <g className="dv-truck-motion">
        <g transform="translate(200 214) scale(.85)">
          <ellipse cx="75" cy="1" rx="80" ry="4" fill="#000" fillOpacity=".42" />
          <ellipse className="dv-truck-reflection" cx="75" cy="1.8" rx="66" ry="2.2" fill="#c49a45" fillOpacity=".2" />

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

      <g transform="translate(-61 0)">
        <g className="dv-moving">
          <g className="dv-item dv-item-1"><g transform="translate(328 196) scale(.85)"><use href="#dv-p1" /></g></g>
          <g className="dv-item dv-item-2"><g transform="translate(302 196) scale(.85)"><use href="#dv-p2" /></g></g>
          <g className="dv-item dv-item-3"><g transform="translate(276 196) scale(.85)"><use href="#dv-p3" /></g></g>
        </g>
      </g>

      <g className="dv-aircraft-flight">
        <g transform="translate(620 176)">
          <g className="dv-aircraft-trail">
            <path d="M103 8c24-5 38-5 57-3" fill="none" stroke="url(#dv-aircraft-trail)" strokeWidth="4" strokeLinecap="round" opacity=".22" />
            <path d="M103 8c24-5 38-5 57-3m-55 7c18-3 31-3 45-2" fill="none" stroke="url(#dv-aircraft-trail)" strokeWidth="1.1" strokeLinecap="round" />
            <path d="M111 17c16-2 25-2 37 0" fill="none" stroke="#c49a45" strokeOpacity=".42" strokeWidth=".55" strokeLinecap="round" />
            <circle cx="151" cy="4" r=".8" fill="#ffe4a3" />
            <circle cx="139" cy="16" r=".55" fill="#f0c56a" />
          </g>
          <ellipse className="dv-aircraft-shadow" cx="55" cy="37" rx="31" ry="1.8" fill="#d5a94d" />
          <CargoAircraft />
        </g>
      </g>

      <g className="dv-warehouse" transform="translate(480 130) scale(.9)">
        <path d="m0 23 47-20 47 20v69H0z" fill="url(#logistics-metal)" stroke="#9a8045" strokeWidth="1.25" />
        <path d="m-3 23 50-23 50 23" fill="none" stroke="#d4b05a" strokeWidth="1.45" />
        <path d="M8 29h78v57H8z" fill="#0a0a08" stroke="#79683e" strokeWidth=".8" />
        <path d="M16 37h62v46H16z" fill="#11100c" stroke="#b99a52" strokeWidth=".8" />
        <path d="M21 42h52v36H21z" fill="none" stroke="#d4b05a" strokeOpacity=".23" strokeWidth=".65" />
        <path d="M25 47h44m-44 6h44m-44 6h44m-44 6h44m-44 6h44M42 47v31m10-31v31m10-31v31" stroke="#a98e4f" strokeOpacity=".26" strokeWidth=".65" />
        <path d="M11 88h70m-68 4h66" stroke="#d4b05a" strokeOpacity=".55" strokeWidth=".8" />
        <path d="M0 93h96" stroke="#d4b05a" strokeWidth="1.2" />
        <path className="delivery-warehouse-glow" d="m0 23 47-20 47 20v69H0z" fill="none" stroke="#e3bc4b" strokeWidth="2.1" />
      </g>

      <g className="delivery-confirmation" transform="translate(486 105)" aria-hidden="true">
        <g className="delivery-confirmation-pop">
          <circle r="7.5" fill="#11100c" stroke="#d4b05a" strokeWidth="1" />
          <path className="delivery-confirm-check" d="m-3 0 2 2 4-5" fill="none" stroke="#f0cf75" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.3" />
          <text x="12" y="2" fill="#ffe4a3" fontFamily="Inter, Arial, sans-serif" fontSize="5.6" fontWeight="700" letterSpacing=".35">TESLİMAT ONAYLANDI</text>
        </g>
      </g>

      <g aria-hidden="true">
        <circle className="dv-sparkle dv-sparkle-a" cx="105" cy="71" r="1" />
        <circle className="dv-sparkle dv-sparkle-b" cx="257" cy="58" r=".8" />
        <circle className="dv-sparkle dv-sparkle-c" cx="359" cy="89" r="1.1" />
        <circle className="dv-sparkle dv-sparkle-d" cx="446" cy="61" r=".75" />
        <circle className="dv-sparkle dv-sparkle-e" cx="709" cy="73" r="1" />
        <circle className="dv-sparkle dv-sparkle-f" cx="806" cy="105" r=".8" />
        <circle className="dv-sparkle dv-sparkle-g" cx="942" cy="55" r="1" />
        <path className="dv-sparkle-streak" d="M740 121h24m-327 31h17" fill="none" />
      </g>
    </svg>
  );
}
