'use client';

import { Suspense, useEffect, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Environment, useGLTF } from '@react-three/drei';
import type { Mesh } from 'three';

const warehouseUrl = '/models/scene/polyhaven/modular_factory_facade/warehouse.glb';
const boxUrl = '/models/scene/polyhaven/cardboard_box_01/cardboard_box_01_1k.gltf';
const hdriUrl = '/models/scene/polyhaven/industrial_pipe_and_valve_01/industrial_pipe_and_valve_01_2k.hdr';

useGLTF.setDecoderPath('/models/scene/draco/');

function WarehouseModel() {
  const { scene } = useGLTF(warehouseUrl);

  useEffect(() => {
    scene.traverse((object) => {
      if (object.type === 'Mesh') {
        const mesh = object as Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
  }, [scene]);

  return (
    <group position={[5, 0, 0]} scale={1.43}>
      <primitive object={scene} />
    </group>
  );
}

function MaterialPallets() {
  const { scene } = useGLTF(boxUrl);
  const positions: Array<[number, number, number]> = [
    [-13.5, 0.2, 6],
    [-12.5, 0.2, 6],
    [-13, 1.15, 6],
    [16, 0.2, 5],
    [17, 0.2, 5],
    [16.5, 1.15, 5],
  ];

  useEffect(() => {
    scene.traverse((object) => {
      if (object.type === 'Mesh') {
        const mesh = object as Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
  }, [scene]);

  return (
    <group>
      {positions.map((position, index) => (
        <primitive
          key={index}
          object={scene.clone(true)}
          position={position}
          scale={0.75}
          rotation={[0, index % 2 ? Math.PI / 2 : 0, 0]}
          castShadow
          receiveShadow
        />
      ))}
    </group>
  );
}

function LoadingStage() {
  return (
    <mesh position={[0, 0, 0]}>
      <planeGeometry args={[80, 46]} />
      <meshStandardMaterial color="#11110f" roughness={0.82} metalness={0.24} />
    </mesh>
  );
}

function SceneContent() {
  return (
    <>
      <color attach="background" args={['#080807']} />
      <fog attach="fog" args={['#090908', 60, 120]} />
      <ambientLight intensity={0.48} />
      <hemisphereLight args={['#bcb9ac', '#13110b', 0.7]} />
      <directionalLight
        castShadow
        position={[24, 35, 18]}
        intensity={2.2}
        color="#f4d18a"
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-40}
        shadow-camera-right={40}
        shadow-camera-top={35}
        shadow-camera-bottom={-35}
        shadow-bias={-0.00015}
      />
      <directionalLight position={[-25, 16, -24]} intensity={1.15} color="#92a5bd" />
      <pointLight position={[4, 8, 24]} intensity={38} distance={50} color="#e1ae48" />
      <Environment files={hdriUrl} background={false} environmentIntensity={0.58} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.5, 0]} receiveShadow>
        <planeGeometry args={[180, 130]} />
        <meshStandardMaterial color="#11100c" metalness={0.52} roughness={0.32} />
      </mesh>
      <WarehouseModel />
      <MaterialPallets />
    </>
  );
}

export default function IndustrialSceneCanvas() {
  const [settings, setSettings] = useState({ dpr: 1.25, shadows: true });

  useEffect(() => {
    const updateSettings = () => {
      const mobile = window.matchMedia('(max-width: 760px)').matches;
      const lowCoreCount = navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4;
      setSettings({
        dpr: mobile || lowCoreCount ? 1 : 1.4,
        shadows: !mobile && !lowCoreCount,
      });
    };

    updateSettings();
    window.addEventListener('resize', updateSettings);
    return () => window.removeEventListener('resize', updateSettings);
  }, []);

  return (
    <Canvas
      className="industrial-scene-canvas"
      camera={{ position: [0, 29, 100], fov: 40, near: 0.1, far: 220 }}
      dpr={settings.dpr}
      frameloop="demand"
      shadows={settings.shadows}
      gl={{ antialias: settings.dpr > 1, alpha: false, powerPreference: 'low-power' }}
      onCreated={({ camera }) => camera.lookAt(0, 12, 0)}
      aria-label="Poly Haven CC0 model ile oluşturulmuş 3D lojistik merkezi sahnesi"
    >
      <Suspense fallback={<LoadingStage />}>
        <SceneContent />
      </Suspense>
    </Canvas>
  );
}

useGLTF.preload(warehouseUrl);
useGLTF.preload(boxUrl);
