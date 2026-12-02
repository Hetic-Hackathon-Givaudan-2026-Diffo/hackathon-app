import { StrictMode, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Canvas } from '@react-three/fiber';
import { PerspectiveCamera, View } from '@react-three/drei';
// Polices de D13, servies depuis le projet (licence OFL) : aucun appel extérieur.
import '@fontsource/familjen-grotesk/600.css';
import '@fontsource/familjen-grotesk/700.css';
import '@fontsource/atkinson-hyperlegible-next/400.css';
import '@fontsource/atkinson-hyperlegible-next/700.css';
import '../../style.css';
import '../../commun/commun.css';
import './produits.css';
import {
  LABOS,
  PRODUITS,
  PRODUITS_FICTIFS,
  type Produit,
} from '../../donnees/fictives';
import { Produit3D } from './Produit3D';
import { PlaqueProduit } from './PlaqueProduit';

// LE PRÉSENTOIR DE CONTRÔLE (C21) ET LA TECHNIQUE DE L'ÉTAGÈRE (§5).
//
// Technique : UN SEUL <Canvas> partagé, fixe, plein écran, posé au-dessus de la page (pointer-events: none, donc
// la page reste cliquable) ; chaque case est un bloc DOM ordinaire qui contient un <div ref> vide, et une <View track={ref as RefObject<HTMLElement>}>
// de drei qui dessine l'objet dans le rectangle de ce div (le canvas est découpé à la volée). La plaque (nom, picto) est
// du DOM sous la case. Le canvas est transparent : ce qui est dessiné en CSS (l'étagère, le fond) se voit derrière.
//
// Pour la réutiliser (étagère de l'interface, vue labo) :
//   1. mettre UN <Canvas eventSource={racineDeLaPage} style={{position:'fixed', inset:0, pointerEvents:'none'}}> avec
//      <View.Port /> comme seul enfant (les <View> y arrivent par un « tunnel », où qu'elles soient dans l'arbre React) ;
//   2. par produit : un bloc DOM de taille fixe avec <div ref={ref}/> et <View track={ref as RefObject<HTMLElement>}> contenant une caméra
//      (<PerspectiveCamera makeDefault …/>), deux lumières et <Produit3D produit={p} survol={…} />. Les View défilent
//      avec la page (drei suit le rectangle à chaque image) : un défilement horizontal de l'étagère marche tel quel ;
//   3. le survol vient du DOM (onPointerEnter / onPointerLeave sur la case) et se passe à Produit3D par la prop `survol` ;
//   4. la plaque est <PlaqueProduit produit={p} /> en DOM sous la case ; limite connue : le canvas étant AU-DESSUS du DOM,
//      une infobulle qui déborde sur le rectangle d'une autre case passe sous l'objet qui s'y trouve.
// Les composants 3D n'ont besoin que d'une caméra et de lumières : lumières douces (ambiante + une directionnelle), car
// le canvas est « flat » (sans correction de tons) pour garder les couleurs exactes des labos et des paliers.

const SCORES = [82, 67, 49] as const;
const NOM_PALIER = [
  '82 : opportunité forte (vert)',
  '67 : à qualifier (ambre)',
  '49 : en dessous de 60 (gris)',
];

// Un produit d'exemple par segment et par score : le vrai produit du segment, rebaptisé « Exemple … », avec un score
// imposé et des arômes tous au catalogue (éclair) ou non (fiole), en alternance. Un segment sans produit (données du
// pipeline) prend son produit inventé : le présentoir montre les objets des 7 segments quelles que soient les données.
const NOM_COURT: Record<string, string> = {
  'labo-laitiers': 'laitiers',
  'labo-complements': 'compléments',
  'labo-animal': 'animaux',
};
function exemple(
  labo: (typeof LABOS)[number],
  score: number,
  i: number,
): Produit {
  const base =
    PRODUITS.find((p) => p.labo === labo.id) ??
    PRODUITS_FICTIFS.find((p) => p.labo === labo.id)!;
  const surEtagere = i % 2 === 0;
  return {
    ...base,
    id: `exemple-${labo.id}-${score}`,
    nom: `Exemple ${NOM_COURT[labo.id] ?? labo.court} ${score}`,
    scoreOpportunite: score,
    aromes: base.aromes.map((a, k) => ({
      ...a,
      catalogue: surEtagere || k > 0,
    })),
  };
}

function Case({ produit }: { produit: Produit }) {
  const [survol, setSurvol] = useState(false);
  return (
    <div
      className="pr-case"
      data-case
      onPointerEnter={() => setSurvol(true)}
      onPointerLeave={() => setSurvol(false)}
    >
      <View className="pr-vue">
        <PerspectiveCamera
          makeDefault
          position={[0, 0.8, 5.4]}
          fov={14.5}
          onUpdate={(c) => c.lookAt(0, 0.6, 0)}
        />
        <ambientLight intensity={1.5} />
        <directionalLight position={[2, 4, 3]} intensity={1.6} />
        <Produit3D produit={produit} survol={survol} rotation={[0, -0.4, 0]} />
      </View>
      <PlaqueProduit produit={produit} />
    </div>
  );
}

function Presentoir() {
  const rangees = useMemo(
    () => SCORES.map((s, r) => LABOS.map((l, i) => exemple(l, s, i + r))),
    [],
  );
  return (
    <div className="pr-page">
      <header className="pr-entete">
        <h1>Présentoir des objets 3D</h1>
        <p>
          Les sept objets, un score par palier. Survolez un objet ou un picto.
        </p>
      </header>
      {rangees.map((r, k) => (
        <section className="pr-rangee" key={k} aria-label={NOM_PALIER[k]}>
          <div className="pr-etiquette-rangee">{NOM_PALIER[k]}</div>
          <div className="pr-etagere" />
          <div className="pr-cases">
            {r.map((p) => (
              <Case key={p.id} produit={p} />
            ))}
          </div>
        </section>
      ))}
      <Canvas
        flat
        dpr={[1, 2]}
        eventSource={document.getElementById('racine')!}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 5,
          pointerEvents: 'none',
        }}
      >
        <View.Port />
      </Canvas>
    </div>
  );
}

document.body.classList.add('presentoir');
createRoot(document.getElementById('racine')!).render(
  <StrictMode>
    <Presentoir />
  </StrictMode>,
);
