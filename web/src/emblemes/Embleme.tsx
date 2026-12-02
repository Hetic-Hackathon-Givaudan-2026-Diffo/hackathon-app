import { Component, Suspense, useMemo, type ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { SpecEmbleme } from '../donnees/fictives';
import {
  Baies,
  Baton,
  Bonbon,
  Bouteille,
  Coque,
  Feuilles,
  Fleur,
  FruitRond,
  Graine,
  Pot,
  Tasse,
  Tranche,
} from './familles';
import { Repli } from './Repli';

// Un emblème mesure 1 de haut, posé sur sa base, centré : c'est le contrat (emblemes.md).

// Registre automatique : tout fichier déposé dans ./fichiers/<id>.glb est disponible, sans autre déclaration.
const FICHIERS: Record<string, string> = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('./fichiers/*.glb', {
      eager: true,
      query: '?url',
      import: 'default',
    }),
  ).map(([chemin, url]) => [
    chemin
      .split('/')
      .pop()!
      .replace(/\.glb$/, ''),
    url,
  ]),
);

class Garde extends Component<
  { repli: ReactNode; nom: string; children: ReactNode },
  { echec: boolean }
> {
  state = { echec: false };
  static getDerivedStateFromError() {
    return { echec: true };
  }
  componentDidCatch() {
    console.info(
      `Emblème « ${this.props.nom} » absent ou illisible : repli utilisé.`,
    );
  }
  render() {
    return this.state.echec ? this.props.repli : this.props.children;
  }
}

// Le contrat est aussi appliqué à l'exécution : un fichier mal calibré s'affiche quand même juste.
function normaliser(source: THREE.Object3D): THREE.Object3D {
  const objet = source.clone(true);
  const boite = new THREE.Box3().setFromObject(objet);
  const taille = boite.getSize(new THREE.Vector3());
  const centre = boite.getCenter(new THREE.Vector3());
  objet.position.set(-centre.x, -boite.min.y, -centre.z);
  const groupe = new THREE.Group();
  groupe.add(objet);
  groupe.scale.setScalar(1 / (taille.y || 1));
  objet.traverse((n) => {
    const maille = n as THREE.Mesh;
    if (!maille.isMesh) return;
    maille.castShadow = true;
    maille.receiveShadow = true;
    const matieres = Array.isArray(maille.material)
      ? maille.material
      : [maille.material];
    for (const m of matieres) {
      const s = m as THREE.MeshStandardMaterial;
      if (s.isMeshStandardMaterial) {
        s.roughness = Math.max(s.roughness, 0.7);
        s.metalness = 0;
      }
    }
  });
  return groupe;
}

function DepuisFichier({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  const objet = useMemo(() => normaliser(scene), [scene]);
  return <primitive object={objet} />;
}

export function Embleme({
  spec,
  couleurRepli,
}: {
  spec: SpecEmbleme;
  couleurRepli: string;
}) {
  const repli = <Repli couleur={couleurRepli} />;
  switch (spec.type) {
    case 'fichier': {
      const url = FICHIERS[spec.nom];
      if (!url) return repli; // emblème déclaré mais pas encore déposé
      return (
        <Garde repli={repli} nom={spec.nom}>
          <Suspense fallback={repli}>
            <DepuisFichier url={url} />
          </Suspense>
        </Garde>
      );
    }
    case 'fruit-rond':
      return <FruitRond {...spec} />;
    case 'fleur':
      return <Fleur {...spec} />;
    case 'feuilles':
      return <Feuilles {...spec} />;
    case 'pot':
      return <Pot {...spec} />;
    case 'tasse':
      return <Tasse {...spec} />;
    case 'bonbon':
      return <Bonbon {...spec} />;
    case 'graine':
      return <Graine {...spec} />;
    case 'coque':
      return <Coque {...spec} />;
    case 'bouteille':
      return <Bouteille {...spec} />;
    case 'baies':
      return <Baies {...spec} />;
    case 'baton':
      return <Baton {...spec} />;
    case 'tranche':
      return <Tranche {...spec} />;
    default:
      return repli;
  }
}
